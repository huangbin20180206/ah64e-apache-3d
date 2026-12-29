"""v8-g4 发布前复审：存档备份/导入撤销、数值边界、构建元数据与 dist 自检、存档弹窗可访问性。"""
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DRIVE = ROOT / "tools" / "tests_pure" / "v8_g4_drive.js"


def _run(case):
    r = subprocess.run(["node", str(DRIVE), case], capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout.strip().splitlines()[-1])


def test_progress_import_is_undoable_and_sanitized():
    d = _run("progress")
    assert d["imported"] and d["lostAfterImport"], d
    assert d["hasBackup"] and d["restored"] and d["scoreBack"], "导入后必须能撤销回导入前进度"
    assert d["badGrade"] == "" and d["badDiffLen"] == 0, "原型链键评级/超长难度不得进存档"
    assert d["recGrade"] == "" and d["recScore"] == 5, "record 不得接受 toString 评级或 Infinity 分数"
    assert d["importQuota"] is True and d["persisted"] is False, "写盘失败时 lastImport.persisted 必须为 false"


def test_career_unreadable_backup_and_storage_state():
    d = _run("career")
    assert d["backup"] and d["backupBroken"], "未来版本/损坏的生涯档须先备份"
    assert d["state"] == "saved" and d["stateNull"] == "session"


def test_keybindings_unreadable_backup():
    d = _run("keys")
    assert d["futureBacked"] and d["dupBacked"]


def test_enemy_and_resources_survive_non_finite_dt():
    d = _run("dt")
    assert d["enemyCount"] == 2 and not d["enemyNaNBefore"]
    assert not d["enemyNaN"], "单帧 dt=Infinity 不得把敌机坐标写成 NaN"
    assert d["fuelFinite"] and 0 < d["fuel"] <= 100, "Infinity 倍率/负 dt 不得污染燃油"


def test_build_meta_sort_version_and_verify(tmp_path):
    js = r"""
import { sortAppModules, readAppVersion, versionLabel, injectVersion, verifyDist } from './tools/build_meta.mjs';
import fs from 'node:fs';
const out = {};
out.sorted = sortAppModules(['10-b.js', '2-a.js', '10-A.js', '9-z.js']);
out.ver = readAppVersion('{"version":"0.8.0"}');
try { readAppVersion('{"version":""}'); out.badVer = 'accepted'; } catch (e) { out.badVer = 'rejected'; }
out.label = versionLabel('0.8.0', 'abcdef1234');
out.labelNoSha = versionLabel('0.8.0', 'not-a-sha');
out.inject = injectVersion('<p>__APP_VERSION__</p>', 'v0.8.0 · abcdef1');
try { injectVersion('<p></p>', 'x'); out.injectMissing = 'accepted'; } catch (e) { out.injectMissing = 'rejected'; }
const d = process.argv[1];
out.emptyDist = verifyDist(d);
fs.writeFileSync(d + '/index.html', '<p>__APP_VERSION__</p>');
out.residual = verifyDist(d).join('|');
console.log(JSON.stringify(out));
"""
    r = subprocess.run(["node", "--input-type=module", "-e", js, str(tmp_path)], cwd=ROOT,
                       capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr
    d = json.loads(r.stdout.strip())
    assert d["sorted"] == ["2-a.js", "9-z.js", "10-A.js", "10-b.js"]
    assert d["ver"] == "0.8.0" and d["badVer"] == "rejected"
    assert d["label"] == "v0.8.0 · abcdef1" and d["labelNoSha"] == "v0.8.0 · unknown"
    assert d["inject"] == "<p>v0.8.0 · abcdef1</p>" and d["injectMissing"] == "rejected"
    assert d["emptyDist"] == ["缺少 index.html"]
    for want in ("残留占位符 __APP_VERSION__", "缺少 app-check.mjs", "缺少发布说明文件 LICENSE",
                 "缺少发布说明文件 THIRD-PARTY-NOTICES.md"):
        assert want in d["residual"], d["residual"]


def test_release_docs_and_package_meta():
    pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    assert pkg.get("private") is True and "main" not in pkg
    assert re.fullmatch(r"\d+\.\d+\.\d+", pkg["version"]) and pkg["version"] != "1.0.0"
    notes = (ROOT / "THIRD-PARTY-NOTICES.md").read_text(encoding="utf-8")
    for name in ("three.js", "GLTFLoader", "meshoptimizer", "MIT"):
        assert name in notes
    build = (ROOT / "build.mjs").read_text(encoding="utf-8")
    assert "verifyDist(" in build and "THIRD-PARTY-NOTICES.md" in build


def test_save_modal_accessibility():
    html = (ROOT / "src" / "template.html").read_text(encoding="utf-8")
    m = re.search(r'<div[^>]*id="save-modal"[^>]*>[\s\S]*?</div>\s*</div>', html) or \
        re.search(r'id="save-modal"[\s\S]{0,4000}', html)
    assert m, "未找到存档弹窗"
    block = m.group(0)
    assert 'aria-labelledby="sm-title"' in block and 'aria-describedby="sm-desc"' in block
    assert 'id="sm-title"' in block and 'id="sm-desc"' in block
    assert "..." not in block, "占位符应用中文省略号「…」"
    assert html.count("__APP_VERSION__") == 1
