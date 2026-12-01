# -*- coding: utf-8 -*-
# 2026-11-30 g2 修复批：src/app/2x–3x 审核（audit/2x3x.md）回归守护（无浏览器）
# 行为部分由 hark_g2_drive.js 抽类在 node 里跑；其余为源码正则断言。
import json
import math
import re
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
APP = HERE.parent.parent / "src" / "app"


def _src(name):
    return (APP / name).read_text(encoding="utf-8")


_CACHE = {}


def _drive():
    if "d" not in _CACHE:
        r = subprocess.run(["node", str(HERE / "hark_g2_drive.js")], capture_output=True, text=True,
                           timeout=60, encoding="utf-8", errors="replace")
        assert r.returncode == 0, r.stderr
        _CACHE["d"] = json.loads(r.stdout)
    return _CACHE["d"]


# ---- 审核 1：GrassImprint 按时间低频淡出，淡完停传 ----
def test_grass_imprint_fade_time_based_and_stops():
    g = _drive()["grass"]
    # 离地 12 s：4 s 后才开始，每 0.5 s 一次 → 约 16 次上传（旧版每帧一次 ≈ 480 次）
    assert 10 <= g["up60"] <= 20, g
    # 与帧率无关：60fps 与 144fps 的剩余 alpha（对数域）相差 <10%
    assert abs(math.log(g["remain60"]) / math.log(g["remain144"]) - 1) < 0.10, g
    # 离地 40 s 后整幅清空，之后零上传
    assert g["cleanAfter60"] is True and g["tailUploads"] == 0, g


def test_grass_imprint_no_per_frame_fullscreen_fade():
    s = _src("21-washground.js")
    assert "rgba(0,0,0,0.014)" not in s
    assert "this._clean = false" in s and "this._clean = true" in s


# ---- 审核 2：水花/二次泡沫/涟漪以 WATER_Y 为基准 ----
def test_spray_and_ripples_use_water_level():
    s = _src("23-washmedia.js")
    assert "slot.y = WATER_Y + 0.08" in s
    assert "d.y <= WATER_Y + 0.02" in s
    assert "slot.m.position.set(ix, WATER_Y + 0.025, iz)" in s
    assert re.search(r"r\.m\.position\.set\([^;]*WATER_Y \+ 0\.07", s)
    assert "rr = 6.9 + rnd(1.2)" in s
    # 旧写死高度不得残留
    assert "slot.y = 0.08;" not in s and "d.y <= 0.02" not in s and "(ix, 0.035, iz)" not in s


# ---- 审核 3：空中目标 reset 清零姿态 ----
def test_airtargets_reset_clears_rotation():
    assert _drive()["airReset"] == [0, 0, 0]


# ---- 审核 4：湖面击落落到水面、水上不留焦痕 ----
def test_airtargets_crash_height_on_lake():
    s = _src("26-airtargets.js")
    assert "onLake ? WATER_Y : 0" in s
    assert "if (!onLake) this._spawnWreck(" in s


# ---- 审核 5：接地阴影贴片离开停机位淡出（函数在 30-world，需 70-loop 调用）----
def test_contact_shadow_fades_away_from_pad():
    c = _drive()["contact"]
    assert c["atPad"] == 0.75 and c["away"] == 0 and c["high"] == 0, c


# ---- 审核 6（准备部分）：太阳方向单独保存，水面/草叶不再 normalize(sun.position) ----
def test_sun_dir_decoupled_from_sun_position():
    w = _src("30-world.js")
    assert "waterUniforms.uSunDir.value.copy(sunDir)" in w
    assert "followShadow(x, z)" in w
    assert "W.sunDir.copy(dir)" in _src("32-envpreset.js")
    assert "u.uSun.value.copy(W.sunDir)" in _src("23-washmedia.js")


# ---- 审核 7：空 InstancedMesh 不可见、不上传 ----
def test_instanced_visibility_by_count():
    d = _drive()["infantry"]["draw"]
    assert d["sidle"] == [1, True]
    assert d["sa"] == [0, False] and d["sw0"] == [0, False]
    life = _src("27-life.js")
    assert life.count("im.visible = c > 0;") == 2
    assert "this.animMeshes[k].visible = town" not in life
    assert "this.civMeshes[k].visible = town" not in life


# ---- 审核 8：沙漠痕迹累积量随淡出衰减 ----
def test_wash_tracks_acc_decays():
    acc = _drive()["tracksAcc"]
    assert abs(acc - 2.0 * 0.98 ** 16) < 1e-6, acc


# ---- 审核 9：草地介质 grass.update 每帧只调用一次 ----
def test_grass_update_not_doubled():
    s = _src("28-washfx.js")
    assert "if (this.grass.mesh.visible && this.medium !== 'grass') this.grass.update(" in s


# ---- 审核 10：树火焰高度不再误用本地 rnd(a,b) ----
def test_tree_fire_height_range():
    s = _src("31-scenery.js")
    assert "rnd(0.3, 1)" not in s
    assert "top * (0.3 + 0.7 * rnd())" in s


# ---- 审核 11：切换时段不复原树木 ----
def test_scenery_reset_ignores_env():
    s = _src("31-scenery.js")
    assert "const rk = terrain + '|' + (mission ? 1 : 0);" in s
    assert "if (rk !== S._resetKey) { S._resetKey = rk; S.resetTrees(); }" in s
    m = re.search(r"S\._key = key;\n([\s\S]{0,400}?)const P = ENV_PRESETS", s)
    assert m and "\n    S.resetTrees();" not in m.group(1)


# ---- 审核 12：湖岸内缘贴水面 ----
def test_shore_inner_edge_at_water():
    s = _src("31-scenery.js")
    assert "lerp(WATER_Y + 0.03, 0.30, k * 2)" in s


# ---- 审核 13：车身 1.0~1.4u 可命中，人不受影响 ----
def test_life_bullet_hit_car_upper_body():
    d = _drive()["life"]
    assert d["hitCar"] is True and d["carKill"] == 1
    assert d["hitHighCiv"] is False and d["civKill"] == 0
    assert d["hitAbove"] is False


# ---- 审核 15：热路径零散分配 ----
def test_hot_path_allocations_removed():
    life = _src("27-life.js")
    assert "this.cars.concat(this.motos)" not in life
    assert "this._atP" in life
    wm = _src("23-washmedia.js")
    assert "this._impactQ.push(" not in wm and "this._impactQ.shift()" not in wm
    assert "this.dropP.find(" not in wm
    inf = _src("27-infantry.js")
    assert "this.men.filter(p => p.alive)" not in inf
    assert _drive()["infantry"]["alive"] == 2


# ---- 审核 16：沙漠刷痕盘悬停不动时跳过重算 ----
def test_decal_dune_skip_when_still():
    d = _drive()["decal"]
    assert d["first"] > 0 and d["still"] == 0 and d["moved"] > 0 and d["afterSetDune"] > 0, d


# ---- 审核 17：步兵 reset 清 RPG 提前量速度缓存 ----
def test_infantry_reset_clears_heli_velocity():
    d = _drive()["infantry"]
    assert d["hpCleared"] is True and d["hvLen"] == 0
    assert "if (hv.lengthSq() > 900) hv.set(0, 0, 0);" in _src("27-infantry.js")


# ---- 批量改动防重复插入 ----
def test_no_duplicate_insertions():
    checks = {
        "21-washground.js": ["this._acc *= 0.98;", "this._clean = false;"],
        "23-washmedia.js": ["this._impN = 0;\n\n", "WATER_Y + 0.07"],
        "26-airtargets.js": ["t.g.rotation.set(0, 0, 0);"],
        "27-infantry.js": ["this._hp = null;"],
        "22-washdecal.js": ["this._lx = hx;"],
        "30-world.js": ["updateContact(alt, hx, hz)", "followShadow(x, z)"],
    }
    for f, needles in checks.items():
        s = _src(f)
        for n in needles:
            assert s.count(n) == 1, (f, n, s.count(n))
