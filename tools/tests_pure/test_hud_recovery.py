# -*- coding: utf-8 -*-
"""HUD 故障恢复与热路径回归：Node 桩运行真实模块，无浏览器。"""
import json
import subprocess
from pathlib import Path

import pytest


@pytest.fixture(scope="module")
def hud():
    driver = Path(__file__).with_name("hud_recovery_drive.js")
    result = subprocess.run(["node", str(driver)], capture_output=True, text=True,
                            encoding="utf-8", timeout=30)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def test_avionics_failure_recovers_unchanged_readings(hud):
    """失效/全黑解除时，即使威胁及 RWR 没变化也恢复正常值。"""
    assert hud["before"] == ["45", "中", "锁定", "OK"]
    for case in hud["recoveries"]:
        assert case["failed"] == ["---"] * 4, case["key"]
        assert case["recovered"] == hud["before"], case["key"]


def test_failure_steady_state_avoids_rewriting_readings(hud):
    for case in hud["recoveries"]:
        assert case["stableFailureWrites"] == [0, 0], case["key"]


def test_score_only_writes_when_value_changes(hud):
    assert hud["stableScoreWrites"] == 0
    assert hud["changedScore"] == {"text": "350", "writes": 1}


def test_sensor_badge_uses_scalar_mode_and_preserves_legacy(hud):
    assert [v["text"] for v in hud["nvModes"]] == ["OFF", "FLIR", "WHT", "BLK", "OFF"]
    assert [v["display"] for v in hud["nvModes"]] == ["none", "", "", "", "none"]
    assert hud["nvSnapshots"] == 0
    assert hud["legacyNv"] == "WHT"


def test_rebound_keys_refresh_buttons_and_all_hud_hints(hud):
    assert hud["reboundHover"] == ["降落 (B)", "第一人称 (H)", "H 第一人称驾驶 · B 降落 · 切场地与环境换玩法"]
    assert hud["reboundIntroRotor"] == "① 按 M 启动旋翼（点击画面跳过引导）"
    assert hud["reboundIntroTakeoff"] == "② 按 B 起飞至悬停"
    assert hud["reboundGround"] == "按 B 起飞 · H 第一人称驾驶 · 环境切夜间看灯光"
    assert hud["touchGuide"] == "点「起飞」 · 「第一人称」驾驶 · 环境切夜间看灯光"
