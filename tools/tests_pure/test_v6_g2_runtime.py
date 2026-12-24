"""v6-g2 物理逻辑 / 效率 / 后处理回归：经 v6_g2_drive.mjs 真实执行源码（node vm + three），无 GPU。"""
import json
import subprocess
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
SRC = HERE.parents[1] / "src" / "app"


@pytest.fixture(scope="module")
def out():
    run = subprocess.run(["node", str(HERE / "v6_g2_drive.mjs")], capture_output=True,
                         text=True, encoding="utf-8", timeout=60)
    assert run.returncode == 0, run.stderr
    return json.loads(run.stdout)


def rd(name):
    return (SRC / name).read_text(encoding="utf-8")


# ---------- 47-betty ----------
def test_betty_ammo_warns_with_preparation_hellfire_key(out):
    b = out["bettyAmmo"]
    # 准备快照键为 hellfire：旧实现读 cap.hf → NaN，AMMO 永不告警
    assert b["spoken"] == ["AMMO"]
    assert b["max"] == 1200 + 38 + 8


def test_betty_ammo_cap_cached_per_preparation(out):
    b = out["bettyAmmo"]
    assert b["callsAfter10"] == 1          # 10 帧只取一次上限（不再每帧展开对象）
    assert b["callsAfterSwap"] == 2        # 准备快照更换后重算


def test_betty_altitude_uses_ground_relative_height(out):
    a = out["bettyAgl"]
    assert a["highGround"] == ["ALTITUDE"]  # 地面 20、离地 <4u 下降 → 告警
    assert a["flat"] == []                  # 平地世界高度 20 以上不报（旧语义不变）


def test_betty_mute_syncs_altitude_and_skips_idle_cancel(out):
    m = out["bettyMute"]
    assert m["mutedCancels"] == 0           # 静音空闲不再每帧调用 speechSynthesis.cancel
    assert m["speakingCancels"] == 1        # 有语音在播时仍立即掐断
    assert m["spokenAfterUnmute"] == []     # 解除静音首帧不因陈旧高度误报


# ---------- 46-fpview ----------
def test_base_bearing_text_distinguishes_rear(out):
    assert out["bearing"] == ["正前方", "右前方 45°", "右后方 117°", "左后方 117°",
                              "正后方（掉头）", "左前方 79°"]


def test_ihadss_lead_pip_uses_gun_velocity(out):
    i = out["ihadss"]
    assert i["arc"] == pytest.approx(i["expect355"], abs=1e-6)
    assert abs(i["arc"][0] - i["expect260"][0]) > 5     # 与旧 260u/s 的错误提前量可区分


def test_ihadss_layout_reads_are_throttled(out):
    i = out["ihadss"]
    # 60 帧（1 秒）内 getBoundingClientRect 最多约 4 次（0.25s 节流），旧实现每帧 1 次
    assert 1 <= i["rectCalls"] <= 5 < i["frames"]


def test_lock_candidates_reuse_pool_and_pick_same_target(out):
    k = out["lock"]
    assert k["n1"] == 4 and k["sameArray"] and k["sameObjs"]
    assert k["tailCleared"]                 # 池尾不再钉住已失效目标
    assert k["picked"] == "tank"            # 机头正前方最近夹角目标


def test_lock_candidates_count_drops_when_target_dies(out):
    k = out["lock"]
    assert k["n3"] == k["n1"] - 1


def test_fpv_damping_frame_rate_independent(out):
    f = out["frameRate"]
    assert f["f30"]["dk60"] == pytest.approx(7 / 60, abs=1e-12)   # 60fps 与旧 dt*7 等价
    s30, s60, s120 = f["f30"]["spd"], f["f60"]["spd"], f["f120"]["spd"]
    assert s30 == pytest.approx(s60, rel=1e-9) and s120 == pytest.approx(s60, rel=1e-9)
    assert f["f30"]["yaw"] == pytest.approx(f["f60"]["yaw"], rel=0.02)


# ---------- 65-weapons ----------
def test_rocket_half_aim_is_ground_relative(out):
    r = out["rocketAim"]
    assert r["ok"]
    x, y, _ = r["dir"]
    assert x > 0.15                          # 离地 2u（世界 12）仍触发对地半瞄准
    assert y > -0.12                         # 瞄点在地面 10 之上 0.9，而不是世界 y=0.9


def test_explosion_splash_dust_sits_on_local_ground(out):
    s = out["splash"]
    assert s["n"] == 8
    assert s["minY"] == pytest.approx(10.15) and s["maxY"] == pytest.approx(10.15)


def test_tracer_samples_ground_once_per_slice(out):
    t = out["tracer"]
    assert t["flyCalls"] == t["seg"]         # 旧实现每切片 2 次
    assert t["z"] == pytest.approx(t["expectZ"])
    assert t["hitVisible"] is False          # 斜向下撞地仍正确终止


def test_muzzle_light_decay_frame_rate_independent(out):
    m = out["mzl"]
    assert m["a60"] == pytest.approx(m["a30"], rel=1e-9)
    assert m["one60"] == pytest.approx(5.2 * (1 - 26 / 60), rel=1e-9)   # 60fps 与旧式等价


def test_air_lock_types_hoisted():
    w = rd("65-weapons.js")
    assert "const _W_AIR_TYPES = new Set(" in w
    assert "['drone', 'balloon', 'plane', 'enemy'].includes" not in w


def test_gun_velocity_single_source():
    w, f = rd("65-weapons.js"), rd("46-fpview.js")
    assert "this.gunVel = 355;" in w and "t.vel = this.gunVel || 355;" in w
    assert "this.lockD / 260" not in f and "this.rig.gunVel" in f


# ---------- 50-controls ----------
def test_orbit_camera_clamped_above_local_ground(out):
    o = out["orbit"]
    assert o["high"]["y"] == pytest.approx(40.35)
    assert o["none"]["y"] == pytest.approx(o["low"]["y"])   # 地面低于相机：不干预
    assert o["high"]["pinch"] == 5


# ---------- 48-rescue ----------
def test_rescue_wave_pose_no_self_copy(out):
    r = out["rescue"]
    assert r["nullCopies"] == 0 and r["arrCopies"] == 2
    assert "sk.bones.map(" not in rd("48-rescue.js")


# ---------- 40-post ----------
def test_post_noise_time_wraps(out):
    p = out["post"]
    assert p["t1"] == pytest.approx(600.5)
    assert p["t2"] == pytest.approx(12.25)
    assert p["t3"] == 0
