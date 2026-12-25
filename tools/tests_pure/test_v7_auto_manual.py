# -*- coding: utf-8 -*-
"""v7-auto：把 work/v7 人工验收单中可由纯计算证明的部分自动化（v7_auto_drive.mjs 真实求值 src/app 源码）。

只补 v6 纯测的缺口，已有覆盖不重复：
- P8 帧率无关：v6-g2 已测 30/60/120fps 的 1 秒 W+A；这里用 30 vs 144fps、同一 2 秒组合输入
  （前推/转向/爬升 → 侧飞/俯仰键），并覆盖 65-weapons 地狱火比例导引 + 加速、炮口火光、炮管后坐；
- V2 沙丘：v6-g1 已测解析 duneFarH 四契约；这里复刻 30-world 的真实网格（470u/220 段）与
  makeGroundHeightSampler，在浏览器门禁口径 (26.5,-35) 得到与复核方相同的地面 5.336…（>5），并扫外缘网格坡度；
- P1/P2 Betty：v6-g2 已测"能报"；这里测长时间持续条件下的冷却节流（ALTITUDE 8s、AMMO 14s、PULL UP 3s）、
  20% 阈值边界与结算后静默；
- P6 照明弹：v6-g3 已测单帧离地判定；这里跑 launchFlare→升空→点燃→伞降全程，台地上空按地面熄灭、
  任何场景都不在地面以下发光；
- U3 配乐：v6-g4 已测胜利标记不吞 battle；这里测胜利后 0.6s 重开的鼓点连续性、无重复叠加、调度器幂等。
P5（SAM 发射位被毁重选/回待机）与 U4（坏档备份）已由 test_v6_g4_polish 覆盖，不重复。
"""
import json
import math
import subprocess
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent


@pytest.fixture(scope="module")
def out():
    run = subprocess.run(["node", str(HERE / "v7_auto_drive.mjs")], capture_output=True,
                         text=True, encoding="utf-8", timeout=90)
    assert run.returncode == 0, run.stderr
    data = json.loads(run.stdout)
    assert data["errors"] == {}, data["errors"]
    return data


def _angle(a, b):
    dot = sum(x * y for x, y in zip(a, b)) / (math.hypot(*a) * math.hypot(*b))
    return math.degrees(math.acos(max(-1.0, min(1.0, dot))))


# ---------------- P8 帧率无关 ----------------
def test_p8_fpv_velocities_identical_30_vs_144(out):
    a, b = out["p8_fp"]["f30"], out["p8_fp"]["f144"]
    # 速度通道全部走 _dk 指数收敛 + 帧边界对齐的输入：两种帧率应逐位一致（浮点误差内）
    for k in ("spd", "vSide", "vy", "vYaw", "vPitch"):
        assert a[k] == pytest.approx(b[k], rel=1e-9, abs=1e-12), k
    assert a["spd"] > 4 and a["vSide"] > 7 and a["vYaw"] == pytest.approx(1.1, abs=1e-9)


def test_p8_fpv_attitude_and_position_close_30_vs_144(out):
    a, b = out["p8_fp"]["f30"], out["p8_fp"]["f144"]
    assert abs(a["yaw"] - b["yaw"]) < 1e-3          # 实测 ≈8e-6 rad
    assert abs(a["pitch"] - b["pitch"]) < 0.005     # 实测 ≈8e-4 rad（≈0.05°）
    assert abs(a["roll"] - b["roll"]) < 0.005       # 实测 ≈1.5e-3 rad
    assert abs(a["leanP"] - b["leanP"]) < 5e-4 and abs(a["leanR"] - b["leanR"]) < 5e-4
    travel = math.hypot(a["x"], a["z"])
    drift = math.hypot(a["x"] - b["x"], a["z"] - b["z"])
    assert travel > 10 and drift < 0.25 and drift / travel < 0.02   # 实测 0.11u / 14.6u（显式欧拉积分 O(dt) 差）
    assert abs(a["alt"] - b["alt"]) < 0.25
    assert a["maxPitchRate"] == pytest.approx(b["maxPitchRate"], rel=0.02)


def test_p8_hellfire_guidance_frame_rate_independent(out):
    w = out["p8_weapons"]
    a, b = w["hf30"], w["hf144"]
    assert a["alive"] == b["alive"] == 1 and a["t"] == pytest.approx(2) and b["t"] == pytest.approx(2)
    assert a["v"] == pytest.approx(b["v"], rel=1e-9)          # 加速曲线完全一致
    assert a["v"] > 140                                          # 2 秒内已接近 150u/s 巡航
    assert _angle(a["dir"], b["dir"]) < 1.5                      # 导引终态方向差（实测 ≈0.5°）
    dist = math.dist(a["pos"], b["pos"])
    assert dist < 3.0 and dist / math.dist([0, 20, 0], a["pos"]) < 0.012   # 实测 1.6u / 258u
    assert a["dir"][0] < -0.3                                    # 确实在追横穿目标（非直飞）


def test_p8_hellfire_guidance_law_converges_same(out):
    w = out["p8_weapons"]
    a, b, c = w["aim30"]["deg"], w["aim144"]["deg"], w["aim60"]["deg"]
    assert 0.1 < a < 1.0                                  # 0.5 秒内 5° 偏角收敛到约 0.5°
    assert abs(a - b) / c < 0.02 and abs(a - c) / c < 0.02, (a, b, c)   # 旧式 dt·4.5 相差约 15%


def test_p8_muzzle_light_and_barrel_kick_decay_identical(out):
    w = out["p8_weapons"]
    for k in ("mzl", "kick"):
        assert w["d30"][k] == pytest.approx(w["d144"][k], rel=1e-9) == pytest.approx(w["d60"][k], rel=1e-9), k
    assert 0 < w["d30"]["kick"] < 0.1 and w["d30"]["mzl"] < 5000


# ---------------- V2 沙丘真实网格 ----------------
def test_v2_browser_grid_sample_point_above_5(out):
    v = out["v2_dune_grid"]
    assert v["segments"] == 220 and v["size"] == 470               # 与 30-world 同一网格
    assert v["probe"] == {"x": 26.5, "z": -35}
    # 复核方真实浏览器 test_physics_gameplay：ground = 5.336281108118899（>5 契约）
    assert v["ground"] > 5
    assert v["ground"] == pytest.approx(5.336281108118899, abs=1e-9)
    assert v["analytic"] > v["ground"]                             # 网格线性插值低于解析峰值，正是旧回退的成因


def test_v2_grid_outer_edge_no_cliff(out):
    v = out["v2_dune_grid"]
    assert v["maxGridGrad"] < 3.0       # 网格采样（2.1u 格距）径向坡度同样 <3（实测 ≈2.43）
    assert v["maxBeyond"] < 0.01        # r>50.2（48 + 一个对角格）回到地坪（只剩 -0.004 下沉）
    assert v["maxEdge"] < 2.0           # r 47.5–48 网格高度已近 0（无竖直切面墙）


# ---------------- P1/P2 Betty 冷却 ----------------
def _gaps(ts):
    return [b - a for a, b in zip(ts, ts[1:])]


def test_p1_altitude_repeats_with_8s_cooldown(out):
    t = out["p12_betty"]["altitude"]["times"]
    assert 3 <= len(t) <= 4, t                         # 30 秒、每 2 秒一次下沉 → 只报 4 次（不是 15 次）
    assert t[0] < 0.1                                  # 首次下沉即报
    assert all(g >= 8 - 1e-6 for g in _gaps(t)), t


def test_p2_ammo_reports_every_14s_not_spam(out):
    a = out["p12_betty"]["ammo"]
    t = a["times"]
    assert len(t) == 3 and t[0] < 0.1, t               # 40 秒内 0 / 14 / 28
    assert all(14 - 1e-6 <= g < 14.2 for g in _gaps(t)), t
    assert a["aboveThreshold"] == 0                    # 刚好高于 20% 不报
    assert a["afterSettle"] == 0                       # 结算冻结后不再报


def test_p1_pull_up_3s_cooldown(out):
    t = out["p12_betty"]["pullUp"]["times"]
    assert len(t) == 4 and all(g >= 3 - 1e-6 for g in _gaps(t)), t


# ---------------- P6 照明弹全程 ----------------
def test_p6_flare_extinguishes_near_ground_over_mesa(out):
    m = out["p6_flare"]["mesa"]
    assert m["byGround"] and not m["on"], m             # 按地面熄灭（未拖到 25s 寿命）
    assert 0.4 <= m["endClear"] <= 0.5, m               # 离台地面 0.5u 内熄灭，不悬空长亮
    assert m["life"] < 25, m
    assert m["intensity"] == 0 and not m["spVisible"] and not m["chute"]


@pytest.mark.parametrize("case", ["mesa", "ridge", "ramp", "slopeUp", "hills", "flat"])
def test_p6_flare_never_lit_below_ground(out, case):
    f = out["p6_flare"][case]
    assert not f["on"] and f["intensity"] == 0, f
    assert f["litBelow"] == 0, f                        # 任何一帧都不在地面以下发光
    assert f["minClear"] > 0.4 and f["upMinClear"] > 0, f
    assert f["maxLit"] > 0 and f["burnStart"] is not None and f["flaresLeft"] == 3


# ---------------- U3 胜利后快速重开配乐 ----------------
def test_u3_quick_restart_keeps_battle_drums(out):
    u = out["u3_music"]
    assert u["intervals"] == 1                           # start() 幂等：只有一个前瞻调度器
    assert u["restartDelay"] < 1.0
    assert u["mode"] == "battle" and u["battleOn"] and u["victory"] == 0
    assert u["victoryNotes"] == 7                        # 胜利旋律照常播出
    assert u["firstKickDelay"] is not None and u["firstKickDelay"] < 0.2   # 重开后立即有底鼓（无静音空窗）
    assert u["afterKicks"] >= 3                          # 6 秒约 4 小节
    assert u["dupKicks"] == 0                            # 连续两次 setMode('battle') 不叠加
    spb4 = u["spb"] * 4
    assert all(abs(g - spb4) < 1e-3 for g in u["kickGaps"]), u["kickGaps"]   # 底鼓严格每 4 拍一次
    assert abs(u["hatMin"] - u["spb"]) < 1e-3 and abs(u["hatMax"] - u["spb"]) < 1e-3   # 踩镲每拍一次，不加倍
