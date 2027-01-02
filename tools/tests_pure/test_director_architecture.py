# -*- coding: utf-8 -*-
"""2026-12 总监迭代：共享清单、纯逻辑边界与旧工厂 golden 契约。"""
import hashlib
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_app_manifest_is_ordered_complete_and_shared():
    manifest = json.loads((ROOT / "src/app/manifest.json").read_text(encoding="utf-8"))
    files = manifest["files"]
    disk = sorted(p.name for p in (ROOT / "src/app").glob("*.js"))
    assert manifest["schema"] == 1
    assert len(files) == len(set(files)) == 102   # 2027-01-02 新增 36-tree-data.js / 36-trees.js（EZ-Tree 试验，trial/ez-tree）
    assert sorted(files) == disk
    assert files == sorted(files, key=lambda name: (int(name[:2]), name))
    for name in ["build.mjs", "tools/check_topology.mjs", "tools/check_dom_ids.mjs"]:
        source = (ROOT / name).read_text(encoding="utf-8")
        assert "app_manifest.mjs" in source and "loadAppManifest" in source
        assert "readdirSync(appDir).filter" not in source


def test_contract_entries_cover_exact_manifest():
    source = (ROOT / "docs/module-contracts.md").read_text(encoding="utf-8")
    block = source.split("```json-contracts\n", 1)[1].split("```", 1)[0]
    contracts = json.loads(block)
    manifest = json.loads((ROOT / "src/app/manifest.json").read_text(encoding="utf-8"))["files"]
    assert set(contracts) == set(manifest)
    assert contracts["90-campaign.js"]["depends"]["88-gradecore.js"]
    assert contracts["95-gamepad.js"]["depends"]["94-gamepad-core.js"]


def test_pure_cores_and_legacy_facades_match_golden_boundaries():
    run = subprocess.run(["node", "tools/tests_pure/director_architecture_drive.mjs"], cwd=ROOT,
                         capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert run.returncode == 0, run.stdout + run.stderr
    data = json.loads(run.stdout)
    assert data["directGrades"] == ["S", "A", "A", "A", "B", "B", "C"]
    assert data["facade"] == {"grade": "S", "base": "S", "kept": {"item": "combo", "by": "fuel"}, "details": 7}
    assert data["rookie"]["grade"] == "A"
    assert data["rookie"]["drops"] == [{"item": "rookieCap", "cap": "A"}]
    assert data["custom"] == "S"
    normal = data["normalizers"]
    assert normal["badButton"] == {"pressed": False, "value": 0}
    assert normal["numberButton"] == {"pressed": True, "value": 0.6}
    assert normal["boolButton"] == {"pressed": True, "value": 1}
    assert normal["axis"] == [0, 0, -1, 1]
    assert normal["trigger"] == [0, 0, 1]
    assert normal["inside"] == [0, 0]
    x, y = normal["diagonal"]
    assert abs(x - y) < 1e-12 and abs(x * x + y * y - 1) < 1e-12
    pad = data["gamepad"]
    assert pad["first"] == ["cannon"] and pad["held"] == [] and pad["heldCannon"] is True
    assert pad["blocked"] == [] and pad["blockedCannon"] is False and pad["rearmed"] == ["cannon"]
    assert pad["sensitivity"] == {"move": 2, "view": 0.5}


def test_active_mission_keeps_touch_access_to_arcade_and_screenshot():
    mission = (ROOT / "src/app/70-mission.js").read_text(encoding="utf-8")
    css = (ROOT / "src/styles/product.css").read_text(encoding="utf-8")
    assert 'id="mission-action-arcade"' in mission
    assert 'id="mission-action-shot"' in mission
    assert "UI('btn-arcade').click()" in mission
    assert "UI('btn-shot').click()" in mission
    assert ".mission-actions button{min-height:44px" in css


def test_acceptance_cleanup_runs_for_errors():
    source = (ROOT / "tools/director_cdp_capture.mjs").read_text(encoding="utf-8")
    assert "const openTargets = new Set()" in source
    assert "for (const targetId of openTargets)" in source
    assert "finally {" in source and "delete window.__directorSoakGuard" in source
    assert "await p.call('Emulation.setCPUThrottlingRate', { rate: 1 })" in source


def test_final_evidence_identifies_latest_build_and_retests():
    bundle = ROOT / "dist/app-check.mjs"
    assert bundle.exists(), "运行 node build.mjs 后再检查当前证据"
    digest = hashlib.sha256(bundle.read_bytes()).hexdigest()
    report = (ROOT / "artifacts/final-evidence.md").read_text(encoding="utf-8")
    handoff = (ROOT / "HANDOFF-2026-12-28-ai-review.md").read_text(encoding="utf-8")
    assert "本次复核结果" in report
    assert digest in report
    assert "776 项通过" in report
    assert "10/10 通过" in report
    assert "1/1 通过" in report
    assert "历史截图" in report
    assert "34 个文件，+396 / −296 行" in handoff


def test_intermediate_screenshot_rounds_are_not_accidentally_tracked():
    rounds = ["baseline", "hud", "hud-final", "graphics-v1", "graphics-final", "architecture", "acceptance"]
    for name in rounds:
        path = f"artifacts/director-release-2026-12-27/{name}/desktop-menu.png"
        ignored = subprocess.run(["git", "check-ignore", "-q", "--", path], cwd=ROOT).returncode == 0
        assert ignored, f"中间轮次未排除：{path}"
    # 2026-12-29 约定：artifacts/ 下验收截图一律只留本地、不入库。
    for suffix, sample in [
        ("png", "acceptance-final/desktop-menu.png"),
        ("jpg", "acceptance-final/mobile-landscape-active.jpg"),
    ]:
        path = f"artifacts/director-release-2026-12-27/{sample}"
        assert subprocess.run(["git", "check-ignore", "-q", "--", path], cwd=ROOT).returncode == 0, (
            f"artifacts 截图未被忽略（{suffix}）：{path}")
    evidence = "artifacts/final-evidence.md"
    assert subprocess.run(["git", "check-ignore", "-q", "--", evidence], cwd=ROOT).returncode != 0
    # 2026-12-29：历史入库截图（docs/evidence）也改为只留本地、不入库。
    for path in [
        "docs/evidence/career-fixes-2026-12-13/01-campaign-hangar.jpg",
        "docs/evidence/director-upgrade-20261211/test_director_upgrade/shot_water_and_rotor.png",
    ]:
        assert subprocess.run(["git", "check-ignore", "-q", "--", path], cwd=ROOT).returncode == 0, (
            f"历史截图未被忽略：{path}")


