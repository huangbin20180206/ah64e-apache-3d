"""真实起降/第一人称源码的地形基准与战损约束回归，无 GPU。"""
import json
import subprocess
from pathlib import Path

import pytest


@pytest.fixture(scope="module")
def physics():
    run = subprocess.run(["node", str(Path(__file__).with_name("flight_physics_drive.mjs"))],
                         capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert run.returncode == 0, run.stderr
    return json.loads(run.stdout)


@pytest.mark.parametrize("name,x,z", [("flat", 7, 11), ("spawn", 36, -56), ("plateau", 55, -65)])
def test_landing_finishes_on_ground_and_preserves_position(physics, name, x, z):
    case = next(c for c in physics["landing"] if c["name"] == name)
    assert case["state"] == "ground", case
    assert case["alt"] == pytest.approx(case["ground"])
    assert (case["x"], case["z"]) == (x, z)
    assert case["yaw"] == pytest.approx(0.25)
    assert case["userAlt"] is None
    assert case["strikes"] == 0


def test_takeoff_and_hover_use_local_ground(physics):
    for case in physics["takeoff"]:
        assert case["state"] == "hover"
        assert abs(case["agl"] - case["target"]) <= 0.12 + 1e-9, case


def test_scripted_flight_keeps_existing_height_ownership(physics):
    for case in physics["owners"]:
        assert case["alt"] == pytest.approx(2 + 2.3 / 60), case
        assert case["reads"] == 0


def test_user_height_remains_a_world_height(physics):
    assert physics["userHeight"] == {"alt": 8, "userAlt": 8}


def test_clearance_uses_position_after_fpv_movement(physics):
    assert physics["movedGround"]["z"] > 0
    assert physics["movedGround"]["alt"] >= 11.2


def test_fpv_ascent_applies_rotor_engine_and_mitigation(physics):
    up = [c for c in physics["ascent"] if c["direction"] == "r"]
    for case in up:
        assert case["deltaAlt"] == pytest.approx(up[0]["deltaAlt"] * case["lift"]), case


def test_fpv_descent_is_not_artificially_slowed_by_damage(physics):
    down = [c for c in physics["ascent"] if c["direction"] == "q"]
    assert all(c["deltaAlt"] == pytest.approx(down[0]["deltaAlt"]) for c in down)


def test_fpv_has_ground_clearance_above_visible_dunes(physics):
    assert physics["sand"]["alt"] >= physics["sand"]["ground"] + 1.2 - 1e-9


def test_ground_effect_uses_agl_on_elevated_terrain(physics):
    assert physics["ige"][1] == pytest.approx(physics["ige"][0])


def test_hover_holds_world_height_when_crossing_dunes(physics):
    assert abs(physics['hoverHold']['alt'] - 14) <= .12 + 1e-9, physics['hoverHold']
