# -*- coding: utf-8 -*-
"""v5-drone：沙赫德-136 自杀无人机（87-enemyair.js KamikazeModule）纯逻辑回归。
覆盖状态机各转移、视线遮挡不锁定、预警时长、有限转向率可被甩开、近炸伤害与距离衰减、
被击落、结算后停火、重置清理、关卡出现范围、确定性随机（不消耗共享随机数）。
node 仿真见 v5_drone_drive.js（参数与 KAMIKAZECFG 同源读取）。"""
import json
import subprocess
from functools import lru_cache
from pathlib import Path

HERE = Path(__file__).resolve().parent


@lru_cache(maxsize=1)
def _out():
    r = subprocess.run(["node", str(HERE / "v5_drone_drive.js")], capture_output=True, text=True,
                       timeout=60, encoding="utf-8")
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


# ---------- 状态机 ----------
def test_chain_cruise_warn_dive_fuze():
    c = _out()["chain"]
    assert c["cruiseFar"] == "cruise"                       # 远处不发现：保持巡航
    assert c["seen"] == ["warn", "dive", "gone"]            # 依序：锁定预警 → 俯冲 → 起爆退场
    assert c["blast"]["kind"] == "fuze" and c["blast"]["d"] <= 2.4
    assert c["blast"]["dmg"] > 0 and not c["on"]
    assert (c["lockN"], c["diveN"], c["blastN"]) == (1, 1, 1)
    assert c["notes"] == ["lock", "dive"]                   # 音效挂点各一次


def test_detect_range_gate():
    assert _out()["range"]["locked"] is False


def test_occluded_never_locks():
    o = _out()["occludedNever"]
    assert o["calls"] and o["seen"] == ["cruise"] and o["lockN"] == 0 and o["blast"] is None


def test_occlusion_during_warn_breaks_lock():
    o = _out()["occludedBreak"]
    assert o["warnSeen"] and o["back"] == "cruise" and o["diveN"] == 0


def test_warn_duration_window():
    w = _out()["warnT"]
    assert abs(w["1"] - 2.0) < 0.05                         # 缺省 2.0s
    for v in w.values():
        assert 1.5 - 0.02 <= v <= 2.5 + 0.02                # 难度缩放后仍在 1.5~2.5s 反应窗口
    assert w["0.5"] > w["1"] > w["1.25"] > w["3"]           # 老兵更短、新兵更长


# ---------- 机动与甩开 ----------
def test_turn_rate_is_limited():
    t = _out()["turn"]
    assert t["maxTurnRate"] <= t["cfg"] + 1e-3


def test_hover_and_straight_run_get_hit():
    d = _out()["dodge"]
    assert d["hover"]["kind"] == "fuze" and d["hover"]["dmg"] > 0
    assert d["straight"]["kind"] == "fuze"                  # 直线逃跑跑不过俯冲极速


def test_late_break_turn_shakes_it_off():
    d = _out()["dodge"]
    b = d["breakTurn"]
    assert b["kind"] in ("ground", "timeout") and b["dmg"] == 0 and b["d"] > 6
    assert "miss" in d["breakSeen"]                         # 越过最近点后转入脱靶下压


def test_miss_ends_in_ground_impact_on_terrain():
    g = _out()["groundImpact"]
    assert g["kind"] == "ground" and g["dmg"] == 0 and 2.0 <= g["y"] <= 2.5
    assert g["seen"][-2:] == ["miss", "gone"]


# ---------- 伤害 ----------
def test_blast_damage_falloff():
    f = _out()["falloff"]
    dm = dict(zip(f["d"], f["dmg"]))
    assert dm[0] == f["full"] and dm[1.5] == f["full"]
    assert dm[6] == 0 and dm[8] == 0
    assert abs(dm[3.75] - f["full"] / 2) < 1e-6             # 满伤半径到杀伤半径线性
    vals = f["dmg"]
    assert all(a >= b for a, b in zip(vals, vals[1:]))      # 单调不增
    assert f["dmgX15"] == 6                                 # 难度 aaDmg 乘入


# ---------- 击落 ----------
def test_shot_down_by_gun_and_rocket():
    s = _out()["shotDown"]
    assert s["phaseBefore"] == "dive" and s["miss"]
    assert s["h1"] and s["hp1"] == 1 and s["ph1"] == "dive"
    assert s["h2"] and s["phase"] == "down" and not s["on"]
    assert s["kills"] == [{"type": "drone", "label": "沙赫德-136 自杀无人机", "finite": True}]
    assert s["blasts"] == 0 and s["again"]                  # 击落后不再起爆、不再可命中
    r = _out()["rocketOneShot"]
    assert r["phase"] == "down" and r["kills"] == 1


# ---------- 停火 ----------
def test_safe_never_locks():
    s = _out()["safeNever"]
    assert s["seen"] == ["cruise"] and s["lockN"] == 0 and s["blast"] is None


def test_safe_aborts_warn_and_dive_without_damage():
    s = _out()["safeAbort"]
    assert s["pWarn"] == "warn" and s["afterWarn"] == "cruise"
    assert s["pDive"] == "dive" and s["afterDive"] == "cruise"
    assert s["pMiss"] == "miss" and s["afterMiss"] == "cruise" and s["missBlast"] is None
    assert s["safeHit"] and s["safeHp"] == 2 and s["activeHit"] and s["activePhase"] == "down"
    assert s["blasts"] == 0 and s["relock"] == 0
    assert s["safeBlastD"] < 1 and s["safeBlastDmg"] == 0


def test_one_attacker_at_a_time():
    s = _out()["slots"]
    assert s["maxBusy"] == 1 and s["gapSeen"] and s["blastN"] == 2


# ---------- 重置 ----------
def test_reset_clears_everything():
    r = _out()["reset"]
    assert r["pendBefore"] > 0
    assert r["active"] is False and r["n"] == 0 and r["live"] == 0 and r["gap"] == 0
    assert r["blast"] is None and r["kill"] is None and r["notice"] is None
    assert r["hit"] and r["unitsOff"]
    s = _out()["respawn"]
    assert s["n"] == 2 and s["live"] == 2 and s["phases"] == ["cruise", "cruise"] and s["hp"] == 2


# ---------- 关卡范围 ----------
def test_level_scope():
    m = _out()["levels"]["map"]
    assert m["1-1"] == 0                                    # 新手关不变
    assert all(v == 0 for k, v in m.items() if k[0] in "12")
    on = {k: v for k, v in m.items() if v}
    assert on == {"3-1": 1, "3-2": 1, "3-3": 1, "4-3": 2, "5-3": 2, "5-4": 2, "5-5": 2}
    assert m["4-1"] == 0 and m["5-1"] == 0 and m["5-2"] == 0   # 峡谷突防 / noAir / 限时救援
    assert m["4-2"] == 0   # P2 起 4-2 改为雷暴低空突防（layout.noAir），不出自杀无人机
    assert _out()["levels"]["none"] == 0


# ---------- 确定性 ----------
def test_deterministic_and_no_shared_rng():
    d = _out()["determinism"]
    assert d["same"] and d["diff"] and d["distOk"]
    assert d["mathRandom"] == 0 and d["eaCalls"] == 0
