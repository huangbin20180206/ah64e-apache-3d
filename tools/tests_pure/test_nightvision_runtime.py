# -*- coding: utf-8 -*-
"""夜视运行接线：材质生命周期与热表/锁定评分一致性。"""
import json
import subprocess
from pathlib import Path

import pytest


@pytest.fixture(scope="module")
def runtime():
    result = subprocess.run(["node", str(Path(__file__).with_name("nightvision_runtime_drive.js"))],
                            capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def test_hot_material_survives_frame_and_stable_frames_do_not_recompile(runtime):
    for case in runtime["materials"]:
        assert case["first"]["color"] == 0xffffff
        assert case["first"]["intensity"] > 0.5
        assert case["first"]["mapped"] is False
        assert case["first"]["updates"] == int(case["mapped"])
        assert case["stable"] == case["first"]


def test_removed_and_disabled_materials_restore_once(runtime):
    for case in runtime["materials"]:
        for key in ["removed", "off"]:
            assert case[key]["color"] == 0x112233
            assert case[key]["intensity"] == 0.15
            assert case[key]["mapped"] == case["mapped"]
            assert case[key] == case[key + "Stable"]
        assert case["removed"]["updates"] == 2 * int(case["mapped"])
        assert case["off"]["updates"] == 4 * int(case["mapped"])
        assert case["originalMapRestored"] is True


def test_hit_feedback_keeps_color_but_recovers_sensor_map(runtime):
    assert runtime["hitOwnership"] == {"color": 0x442200, "intensity": 1,
                                       "mapped": True, "updates": 2,
                                       "originalMapRestored": True}


def test_heat_and_lock_share_weather_altitude_and_occlusion(runtime):
    for case in runtime["scoring"]:
        assert case["score"] == pytest.approx(case["expected"]), case
        assert case["heat"] == pytest.approx(case["expected"]), case
        if case["terrain"] != "open":
            assert len(case["rays"]) == 2, case
            assert all(ray[4] == case["y"] for ray in case["rays"]), case


def test_mode_reads_do_not_copy_sensor_snapshots(runtime):
    assert runtime["modeSnapshots"] == 0
