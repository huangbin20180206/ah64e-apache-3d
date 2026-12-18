# -*- coding: utf-8 -*-
# v5 第二轮收尾回归——纯 node 驱动，无浏览器。
# 解锁列表与高空钳制两组断言在基线 e6eaf8d 上复现失败（基线值写在注释里），修复后通过；
# threatView 一组是“不改行为”的等价性证明（逐帧对照 state()）。
import json
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
DRIVER = HERE / "v5_polish_drive.js"


def drive(case: str) -> dict:
    r = subprocess.run(["node", str(DRIVER), case], capture_output=True, text=True,
                       timeout=60, cwd=str(HERE), encoding="utf-8", errors="replace")
    assert r.returncode == 0, f"{case} 驱动失败: {r.stderr}"
    return json.loads(r.stdout)


def test_first_flight_lists_all_new_unlocks():
    """92/70-mission：1-1 首飞通过同时解锁 1-2 与 2-1，结算提示两关都列出（基线只写 1-2）。"""
    out = drive("unlock_multi")
    assert out["before"] == {"l12": False, "l21": False}
    assert out["unlocked"] == ["1-2", "2-1"], out
    # 旧字段保持兼容
    assert out["unlockedNext"] is True and out["next"] == "1-2"
    assert out["hint"].startswith('<div class="mhint">已解锁 1-2 '), out
    assert "2-1 " in out["hint"] and "、" in out["hint"], out


def test_unlock_hint_empty_on_replay_and_legacy_fallback():
    """重玩无新解锁时不出提示；旧结果对象（无 unlocked）回退 unlockedNext/next。"""
    out = drive("unlock_multi")
    assert out["replayUnlocked"] == [] and out["replayHint"] == ""
    assert out["legacy"].startswith('<div class="mhint">已解锁 1-2 ')
    assert out["none"] == ""


def test_keyboard_pageup_keeps_high_altitude():
    """70-loop：80u 时按 PageUp 不被钳回 40u（基线 40）；常规上限 40u、下限地面+2u 不变。"""
    out = drive("loop_pageup_alt")
    assert out["highUp"] == 80, out
    assert out["highUpUser"] == 70, out
    assert abs(out["highDown"] - 79.6) < 1e-9
    assert out["normalCap"] == 40
    assert out["floor"] == 2
    assert abs(out["groundCap"] - 65.4) < 1e-9


def test_gamepad_collective_keeps_high_altitude():
    """70-battlefield：80u 时轻推集体杆不被钳回 40u（基线 40）；上限/下限/死区不变。"""
    out = drive("pad_collective_alt")
    assert out["highUp"] == 80, out
    assert abs(out["highDown"] - 79.88) < 1e-9
    assert out["normalCap"] == 40
    assert out["floor"] == 2
    assert out["deadzone"] is None


def test_threat_view_matches_state_and_reuses_objects():
    """84/87 threatView 与 state() 逐帧同口径、复用同一对象；威胁反馈结果与告警逐帧一致；
    70-combat 每帧走 threatView。"""
    out = drive("threat_view")
    assert out["frames"] == 900
    assert out["sawMissile"] > 0 and "attack" in out["airPhases"], out
    assert out["samMismatch"] == 0 and out["airMismatch"] == 0, out
    assert out["tfMismatch"] == 0, out
    assert out["samSame"] is True and out["airSame"] is True
    assert out["combatUsesView"] is True
