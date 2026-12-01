# -*- coding: utf-8 -*-
# 2026-11-30 第 3 组：4x/5x/6x 文件审核修复回归（纯 pytest，无浏览器）
# 行为类用 hark_g3_drive.js（真实 three r160 + 被测源文件）驱动；
# 着色器/事件处理类只能做源码结构断言（锁住修复形态，防止回退）。
import json
import re
import struct
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
APP = ROOT / "src" / "app"
DRIVER = HERE / "hark_g3_drive.js"


def drive(case: str):
    r = subprocess.run(["node", "--no-warnings", str(DRIVER), case],
                       capture_output=True, text=True, timeout=60, cwd=str(HERE))
    assert r.returncode == 0, f"{case} 驱动失败: {r.stderr}"
    return json.loads(r.stdout)


def src(name: str) -> str:
    return (APP / name).read_text(encoding="utf-8")


def strip_comments(js: str) -> str:
    js = re.sub(r"/\*.*?\*/", "", js, flags=re.S)
    return re.sub(r"(?m)//.*$", "", js)


# ---------- #2 破片池复位 ----------
def test_frags_reset_scale_on_reuse():
    out = drive("frags")
    assert out["spawned"] == [{"s": 1, "rx": 0}, {"s": 1, "rx": 0}]
    assert out["afterClear"] == [1, 1, 1]
    assert out["visible"] == [False, False, False]


# ---------- #4 烟尘池：爆炸优先 ----------
def test_puff_prio_recycles_shortest_nonprio():
    out = drive("puffPrio")
    assert out["plainNull"] is True            # 非 prio 满池行为不变
    assert out["prioIdx"] == 1                 # 回收 life=0.2 那团
    assert out["prioLife"] == 0.65 and out["prioPos"] == [1, 2, 3] and out["prioFlag"] is True
    assert out["more"] == [1, 1, 1, 0]         # prio 之间不互相挤占


def test_explosion_core_puffs_are_prio():
    js = src("65-weapons.js")
    body = js[js.index("  explosion(x, y, z, tier = 2) {"):js.index("    // 飞溅碎片烟")]
    assert body.count("prio: true") == 4       # 三层爆闪 + 黑烟柱


def test_hellfire_smoke_distance_based():
    js = strip_comments(src("65-weapons.js"))
    assert "f.smoke = 0.028" not in js
    assert "f.smoke -= f.v * dt" in js and "f.smoke += 2.5" in js
    assert "r.smoke += 2.2" in js and "r.smoke += 1.4" not in js


# ---------- #3 / #12 触地按地形高度 ----------
def test_hellfire_ground_hit_and_terrain_aware_impacts():
    js = strip_comments(src("65-weapons.js"))
    hf = js[js.index("const _hfLen"):js.index("if (_hfHit) continue;")]
    assert "this._groundH(hp.x, hp.z)" in hf and "hp.y <= gy + 0.05" in hf
    assert "this.explosion(hp.x, gy, hp.z, 3)" in hf
    assert "r.g.position.y <= 0.03" not in js and "r.g.position.y <= _rgy + 0.03" in js
    assert "t.m.position.y <= 0.05" not in js and "t.m.position.y <= _tgy + 0.05" in js


# ---------- #5 分解视图炮管后坐 ----------
def test_barrel_recoil_respects_explode_offset():
    out = drive("barrel")
    assert out["rest"] == 1.44
    assert out["kicked"] < 1.44
    assert out["settled"] == 1.44
    assert out["closed"] == 0 and out["kick"] == 0
    assert "this._explodeT = t;" in src("60-model.js")


# ---------- #19 地狱火可发射数 ----------
def test_hf_ready_counts_mounted_only():
    out = drive("hfReady")
    assert out["unmounted"] == {"hfAmmo": 8, "ready": 0}
    assert out["mounted"] == {"hfAmmo": 8, "ready": 8}
    assert out["after2"] == 6
    assert "this.rig.hfReady" in src("46-fpview.js")


# ---------- #11 Betty 静音 + AMMO 运行态 ----------
def test_betty_mute_and_running_gate():
    out = drive("betty")
    assert out["idle"] == 0
    assert out["running"] == ["AMMO"]
    assert out["mutedCount"] == 1              # 静音期间 AMMO/TEST 都没出声
    assert out["cancelled"] == 1               # 正在播报的被打断
    assert out["last"] == "TEST2"              # 未注册 HOST.audio 时行为同旧版


# ---------- #1 FPV 提示文案不再教"X 火箭" ----------
def test_fpv_lock_tip_no_x_rocket():
    js = strip_comments(src("46-fpview.js"))
    assert "X 火箭" not in js
    assert "'建议：G 机炮 · 右键 火箭'" in js
    # Z/X 侧飞保持（tools/tests/test_hover_translation.py 依赖 KeyX 侧飞）
    assert "const sT = (k['x'] ? 1 : 0) - (k['z'] ? 1 : 0);" in js


# ---------- #6 背后目标箭头 ----------
def test_offscreen_arrow_flips_behind_camera():
    js = strip_comments(src("46-fpview.js"))
    i = js.index("const ang = Math.atan2(v.y, v.x);")
    assert "if (v.z > 1) { v.x = -v.x; v.y = -v.y; }" in js[i - 200:i]


# ---------- #16 锁定确认音按对象身份 ----------
def test_lock_sfx_by_identity():
    js = strip_comments(src("46-fpview.js"))
    assert "_lastLockKey" not in js
    assert "if (lock !== this._lastLock)" in js
    assert js.count("this._lastLock = null;") >= 3   # 构造 / 无目标 / exit


# ---------- #7 桨盘径向渐变 ----------
def test_rotor_disc_radial_gradient():
    js = src("60-model.js")
    assert "smoothstep(0.10, 0.62, vUv.y)" not in js
    assert "float rn = length(vUv - 0.5) * 2.0;" in js
    assert "varying float vR" not in js


# ---------- #9 颗粒在 sRGB 编码之后 ----------
def test_grain_after_srgb_encode():
    js = src("40-post.js")
    assert "col += g * 0.022 * uGrain" not in js
    i_enc = js.index("vec3 srgb = mix(col * 12.92")
    i_gr = js.index("srgb += g * 0.018 * uGrain;")
    assert i_gr > i_enc
    assert "gl_FragColor = vec4(clamp(srgb, 0.0, 1.0), 1.0);" in js


# ---------- #10 炮口箍挂炮管：GLB 中核实宿主节点与包围盒 ----------
def _glb_json(p: Path) -> dict:
    b = p.read_bytes()
    n = struct.unpack("<I", b[12:16])[0]
    return json.loads(b[20:20 + n])


def _node_bbox(j: dict, name: str):
    for nd in j["nodes"]:
        if nd.get("name") == name:
            mn, mx = [9e9] * 3, [-9e9] * 3
            for pr in j["meshes"][nd["mesh"]]["primitives"]:
                a = j["accessors"][pr["attributes"]["POSITION"]]
                mn = [min(x, y) for x, y in zip(mn, a["min"])]
                mx = [max(x, y) for x, y in zip(mx, a["max"])]
            return nd, mn, mx
    return None, None, None


def test_detail_gun_host_verified_in_glb():
    js = src("62-detailparts.js")
    assert "host: 'Cylinder.014'" in js and "host.attach(scene)" in js
    main = _glb_json(ROOT / "assets" / "apache_v2.glb")
    nd, mn, mx = _node_bbox(main, "Cylinder.014")
    assert nd is not None
    assert not any(k in nd for k in ("translation", "rotation", "scale", "matrix"))
    gun = _glb_json(ROOT / "assets" / "details" / "gun.glb")
    g = gun["nodes"][0]
    _, gmn, gmx = _node_bbox(gun, g["name"])
    T, S = g["translation"], g["scale"]
    wmn = [T[i] + S[i] * gmn[i] for i in range(3)]
    wmx = [T[i] + S[i] * gmx[i] for i in range(3)]
    eps = 0.01
    for i in range(3):
        assert mn[i] - eps <= wmn[i] and wmx[i] <= mx[i] + eps, (i, wmn, wmx, mn, mx)


# ---------- #15 幸存者挥手无逐帧分配 ----------
def test_rescue_wave_no_per_frame_alloc():
    js = strip_comments(src("48-rescue.js"))
    assert "sk.bones.map(" not in js
    assert "_wave(t) {" in js and "this._wave(t)" in js


# ---------- #18 滚轮 deltaMode ----------
def test_wheel_delta_mode_normalized():
    js = strip_comments(src("50-controls.js"))
    assert "e.deltaMode === 1 ? e.deltaY * 33" in js
    assert "clamp(dy, -120, 120)" in js
