# -*- coding: utf-8 -*-
"""第二阶段任务准备：生产 operations 源码的八组合值级回归。"""
import json
import subprocess
from pathlib import Path


HERE = Path(__file__).resolve().parent


def _load():
    run = subprocess.run(
        ["node", str(HERE / "mission_preparation_drive.js")],
        capture_output=True, text=True, encoding="utf-8", timeout=30,
    )
    assert run.returncode == 0, run.stderr
    return json.loads(run.stdout)


def test_eight_preparation_combinations_are_real_and_detached():
    data = _load()
    assert len(data["combinations"]) == 2
    for row in data["combinations"]:
        assert row["supports"] is True
        assert len(row["cases"]) == 4
        for case in row["cases"]:
            selection = case["selection"]
            snapshot = case["snapshot"]
            expected_rocket = 38 if selection["loadoutId"] == "hellfire" else (
                42 if row["id"] == "2-1" else 44
            )
            assert snapshot["routeId"] == selection["routeId"]
            assert snapshot["loadoutId"] == selection["loadoutId"]
            assert snapshot["ammo"] == {
                "gun": 1200,
                "rocket": expected_rocket,
                "hellfire": 8 if selection["loadoutId"] == "hellfire" else 0,
            }
            assert len(snapshot["route"]) == (3 if selection["routeId"] == "flank" else 2)
            assert snapshot['route'][0] == {'x': 0, 'z': 0, 'alt': 26}
            assert snapshot['route'][-1] == dict(case['deployment']['rally'], alt=26)
            rally = {'x': -80.99, 'z': 617.547} if row['id'] == '2-1' else {'x': 64.011, 'z': 736.128}
            assert case['deployment']['rally'] == rally
            assert case['deployment']['home']['x'] == case['deployment']['home']['z'] == case['deployment']['home']['alt'] == 0
            assert case['legacyRoute'] == [{'x': 0, 'z': 0, 'alt': 26}, dict(rally, alt=26)]
            if selection['routeId'] == 'flank':
                assert snapshot['route'][1] == ({'x': -180.141, 'z': 604.544, 'alt': 26}
                                                 if row['id'] == '2-1' else {'x': -35.613, 'z': 744.791, 'alt': 26})
            assert case["deployment"]["ratingAllowance"] == (106 if row["id"] == "2-1" else 113)
            assert case["deployment"]["route"] == snapshot["route"]
            assert case["referencesAreFresh"] is True
            assert case["deploymentIsDetached"] is True
            assert case["deployMutationIsolated"] is True
            assert case["snapshotMutationIsolated"] is True
            assert case["invalidRouteFallsBackToDirect"] is True


def test_preparation_validation_and_defaults_are_strict():
    data = _load()["validation"]
    assert data['incompleteLevelsSafe'] and data['sourceLevelsUnchanged']
    assert data["valid"] is True
    assert all(data[key] is False for key in (
        "badRoute", "badLoadout", "missingId", "nullSelection",
        "arraySelection", "unsupportedLevel", "unsupportedIsNotPilot",
    ))
    assert data["missingSelectionDefaults"] == {
        "routeId": "direct", "loadoutId": "hellfire",
        "ammo": {"gun": 1200, "rocket": 38, "hellfire": 8},
        "route": [
            {"x": 0, "z": 0, "alt": 26},
            {"x": -80.99, "z": 617.547, "alt": 26},
        ],
    }
    assert data["invalidFieldsNormalize"]["routeId"] == "direct"
    assert data["invalidFieldsNormalize"]["loadoutId"] == "unguided"
    assert data["unsupportedReturnsNull"] is True
