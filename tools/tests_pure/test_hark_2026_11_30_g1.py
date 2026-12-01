# -*- coding: utf-8 -*-
"""
审核 g1 修复回归守护（2026-11-30，src/app/0x、1x 文件；审核清单 audit/0x1x.md）

两层守护：
  第一层：源码结构断言（正则），防止修复被改回；
  第二层：node 驱动 hark_g1_drive.js 跑数值仿真（沙丘外缘、townSegBox 等价性、AA 结算）。
条目编号对应审核清单的 #1~#18。
"""
import json
import re
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE.parents[1] / "src" / "app"


def _read(name):
    return (SRC / name).read_text(encoding="utf-8")


def _code(name):
    """去掉 // 行注释后的源码（注释里提到旧写法不应触发断言）"""
    return re.sub(r"//[^\n]*", "", _read(name))


def _drive(case):
    out = subprocess.run(["node", str(HERE / "hark_g1_drive.js"), case],
                         capture_output=True, text=True, timeout=60, encoding="utf-8")
    assert out.returncode == 0, out.stderr
    data = json.loads(out.stdout)
    assert "error" not in data, data
    return data


# ---------- #1 P0：AA 曳光命中预判不再反转 ----------
def test_g1_1_aa_prediction_fields_split():
    js = _read("16-targets.js")
    assert re.search(r"tr\.will\s*=\s*rnd\(\)\s*<", js), "开火时须把命中预判写入 tr.will"
    assert re.search(r"tr\.hit\s*=\s*false;\s*\n\s*tr\.will\s*=", js), "开火时须清 tr.hit（已结算标志）"
    assert not re.search(r"tr\.hit\s*=\s*rnd\(\)", js), "tr.hit 不得再承载预判"
    assert not re.search(r"if\s*\(\s*!tr\.hit\s*&&\s*tr\.m\.position\.distanceTo", js), \
        "飞行结算回退成旧的 `!tr.hit && 距离` 反转判定"


def test_g1_1_aa_settle_follows_prediction():
    d = _drive("aa")
    # 预判命中的曳光（弱制导）全部结算命中；预判不中的一发不结算
    assert d["willRate"] == 1.0, d
    assert d["wontRate"] == 0.0, d


# ---------- #2 flashHit 备份判断 + GLB 材质按目标克隆 ----------
def test_g1_2_flashhit_backup_undefined_check():
    js = _code("16-targets.js")
    assert "m.userData._bk === undefined" in js
    assert not re.search(r"if\s*\(\s*!m\.userData\._bk\s*\)", js), "0x000000 被当成未备份的旧判断回来了"
    seg = js[js.index("flashHit(t)"):js.index("flashHit(t)") + 900]
    assert "needsUpdate" not in seg, "恢复 emissive（uniform）不应再置 needsUpdate"


def test_g1_2_glb_material_cloned_per_target():
    js = _read("16-targetmodels.js")
    fn = js[js.index("function applyModelToTarget("):]
    fn = fn[:fn.index("\n}")]
    assert re.search(r"\.material\.clone\(\)|x\.clone\(\)", fn), "换壳须按目标克隆材质，防同型号串闪"


# ---------- #3 远景沙丘外缘断崖 ----------
def test_g1_3_dune_far_no_cliff():
    js = _read("15-terrain.js")
    assert re.search(r"if \(r < 31\.5 \|\| r > 49\.5\) return 0;", js)
    d = _drive("dune")
    assert d["outside"] == 0, d          # 包络终点外恒为 0
    assert d["jump"] < 0.5, d            # 旧实现 r=48 处阶跃可达 7.4u


# ---------- #4 AA 曳光朝向 ----------
def test_g1_4_tracer_oriented():
    js = _read("16-targets.js")
    assert len(re.findall(r"tr\.m\.quaternion\.setFromUnitVectors\(this\._aaZ,", js)) >= 2, \
        "开火与制导飞行都须让曳光沿飞行方向"


# ---------- #6 townSegBox 零分配且与旧实现等价 ----------
def test_g1_6_town_segbox_equivalent():
    d = _drive("segbox")
    assert d["mism"] == 0 and d["hits"] > 1000, d


# ---------- #7 标准画质倒影根变换每帧同步 ----------
def test_g1_7_reflect_root_sync_before_throttle():
    js = _read("19-reflect.js")
    up = js[js.index("update(apacheRoot, time)"):]
    i_copy = up.index("P.position.copy(apacheRoot.position)")
    i_skip = up.index("% 3 !== 0")
    assert i_copy < i_skip, "根变换同步必须在跳帧 return 之前"


# ---------- #10 受损烟贴图色彩空间 ----------
def test_g1_10_damage_smoke_srgb():
    js = _read("16-targets.js")
    assert re.search(r"smTex\.colorSpace\s*=\s*THREE\.SRGBColorSpace", js)


# ---------- #11 reset 复原巡逻相位 ----------
def test_g1_11_patrol_snapshot_restored():
    js = _read("16-targets.js")
    assert re.search(r"mov0:\s*mov\s*\?\s*\{\s*\.\.\.mov\s*\}\s*:\s*null", js)
    assert re.search(r"Object\.assign\(t\.home\.mov,\s*t\.home\.mov0\)", js)


# ---------- #12 换壳释放兜底模型 ----------
def test_g1_12_fallback_disposed():
    js = _read("16-targetmodels.js")
    fn = js[js.index("function applyModelToTarget("):]
    fn = fn[:fn.index("\n}")]
    assert "geometry.dispose()" in fn and "_glbShell" in fn


# ---------- #13 道具 GLB 失败不永久缓存 ----------
def test_g1_13_prop_failure_drops_cache():
    js = _read("16-targetprops.js")
    fn = js[js.index("function _propPromise("):]
    fn = fn[:fn.index("\n}")]
    assert re.search(r"if \(_propByUrl\[d\.url\] === self\) delete _propByUrl\[d\.url\]", fn)
    assert re.search(r"delete _propCache\[kk\]", fn)


# ---------- #14 音频不消耗全局 rnd ----------
def test_g1_14_audio_no_global_rnd():
    js = _code("18-audio.js")
    assert not re.search(r"(?<![\w.])rnd\(\)", js), "18-audio 不得调用全局视觉 PRNG rnd()"
    assert "this._jitRnd()" in js


# ---------- #16 沙漠下洗粒子配置不超过上限 ----------
def test_g1_16_sand_count_within_max():
    js = _read("17-washfx.js")
    mx = int(re.search(r"const MAX = (\d+);", js).group(1))
    counts = [int(c) for c in re.findall(r"^\s*count: (\d+),", js, re.M)]
    assert counts and all(c <= mx for c in counts), (counts, mx)


# ---------- #17 峡谷碰撞无每帧闭包 ----------
def test_g1_17_valley_no_per_frame_closure():
    js = _read("16-valley.js")
    assert "const ringMax" not in js
    assert "_ringMax(x, z) {" in js
