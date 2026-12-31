# -*- coding: utf-8 -*-
"""2026-12-31 手感与输入工作包纯测（B2/B3/B5/B1/B6/B4/B7/B8）。"""
import json
import subprocess
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
DRIVE = HERE / "handling_fixes_drive.js"


@pytest.fixture(scope="module")
def out():
    r = subprocess.run(["node", str(DRIVE)], capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_b2_gamepad_takeoff_exits_fpv_first(out):
    b = out["b2"]
    assert b["calls"] == ["fp.exit", "btn.click"], b
    assert b["fpActive"] is False


def test_b3_gamepad_view_time_and_sensitivity(out):
    b = out["b3"]
    assert abs(b["y60"] + 2.7) < 1e-6 and abs(b["y144"] + 2.7) < 1e-6, b
    assert b["diffYaw"] < 0.02 and b["diffPitch"] < 0.02, b
    assert abs(b["p60"] - b["p144"]) < 1e-9, b
    assert abs(b["sensRatio"] - 4.0) < 1e-9, b
    assert b["zeroDt"] == [0, 0], b
    assert abs(b["oneArgDefault"] + 0.045) < 1e-9, b


def test_b5_exit_resets_roll(out):
    assert out["b5"]["exitResetsRoll"] is True
    s = (ROOT / "src" / "app" / "46-fpview.js").read_text(encoding="utf-8")
    exit_block = s[s.index("  exit() {"): s.index("  exitNormalized() {")]
    assert "FLY.roll = 0" in exit_block


def test_b1_touch_pitch_and_strafe_buttons(out):
    b = out["b1"]
    assert b["ids"] == ["fp-touch-pu", "fp-touch-pd", "fp-touch-z", "fp-touch-e"], b
    for key in b["ids"]:
        assert b["labels"][key], b
    assert b["seq"] == [-1, 0, 1, 0], b
    assert b["flightSets"] == [["fp-touch", "z", True], ["fp-touch", "z", False],
                               ["fp-touch", "e", True], ["fp-touch", "e", False]], b
    # 重复构造不得重复建按钮/叠监听
    assert b["countAfterRebind"] == 4 and b["puListeners"] == 1, b


def test_b6_hit_mark_throttle_and_distinct_heli_sfx(out):
    b = out["b6"]
    assert [b["t0"], b["t1"], b["t2"], b["t3"]] == [1, 1, 2, 3], b
    assert b["played"] == ["hit", "hit", "hit"], b
    assert b["heliUsesHit"] is False, "受击仍复用命中确认音 'hit'"
    assert b["heliUsesFlak"] is True, "受击应改用既有独立音色 'flak'"


def test_b7_air_kill_slowmo_bounded(out):
    b = out["b7"]
    assert b["slowmo"][0] == 0.15, "普通空中击落不应 0.55s 慢动作"
    assert b["slowmo"][2] == 0.15, "普通任务击落不应 0.55s 慢动作"
    assert b["slowmo"][1] == 0.55, "制空作战最后一击保留 0.55s"
    assert all("0.15" in x for x in b["combatSlowmoAssigns"]), b


def test_b8_threat_cue_queue_both_consumed(out):
    b = out["b8"]
    assert b["c0"] == "sam_lock", b
    assert b["q"] == ["sam_launch", "sam_lock"], "同帧并发时 sam_lock 语音被吞"
    assert b["q2"] == [], "持续在场不重复播报"
    assert b["q3"] == ["sam_launch"], "新发射应再次提醒"
    assert b["q4"] == ["sam_launch"], "先锁后发射：sam_lock 上一帧已播过，本帧只补新出现的 sam_launch"
    assert b["loopConsume"] is True and b["hasSamLaunch"] is True


def test_b4_soft_lock_cones_narrowed_and_arcade_kept(out):
    b = out["b4"]
    assert b["coneLock"] and b["aimArcGate"], b
    assert b["rocketCone"] and b["rkArcGate"], b
    assert b["strayOldGunCone"] is False, "仍有旧的 24°/fpOn 强吸附残留"
