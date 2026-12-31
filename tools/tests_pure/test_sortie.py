"""真实任务航线与战区几何纳入默认纯测试。"""
import json
import subprocess
from pathlib import Path
import pytest

HERE = Path(__file__).resolve().parent


@pytest.fixture(scope='module')
def sortie_evidence():
    run = subprocess.run(["node", str(HERE / "sortie_drive.js")], capture_output=True,
                         text=True, encoding="utf-8", errors="replace", timeout=40)
    assert run.returncode == 0, run.stdout + run.stderr
    data = json.loads(run.stdout)
    assert data["failed"] == 0
    assert data["passed"] >= 14
    return data


def test_real_sortie_navigation(sortie_evidence):
    assert sortie_evidence["failed"] == 0


def test_preparation_route_journeys(sortie_evidence):
    evidence = next(r["evidence"] for r in sortie_evidence["results"]
                    if r["name"] == "试点直达侧向逐帧出发返航")
    assert evidence["hz"] == 30 and evidence["speedLimit"] == 36
    journeys = evidence["journeys"]
    assert {(j["level"], j["routeId"], j["homeward"]) for j in journeys} == {
        (level, route, back) for level in ("2-1", "3-1")
        for route in ("direct", "flank") for back in (False, True)}
    assert len(journeys) == 8
    for journey in journeys:
        assert journey["maxStep"] <= 1.21
        assert [a["point"] for a in journey["arrivals"]] == journey["pointOrder"]
        assert all(a["distance"] < .6 and a["altitudeError"] < .8 for a in journey["arrivals"])
        assert journey["seconds"] < 180


def test_real_theater_geometry():
    run = subprocess.run(["node", str(HERE / "theater_geometry_drive.mjs")], capture_output=True,
                         text=True, encoding="utf-8", errors="replace", timeout=40)
    assert run.returncode == 0, run.stdout + run.stderr
    data = json.loads(run.stdout)
    assert data["levels"] == 18
    assert data["heightSamples"] > 1000
    assert data["mountainCollisionAndOcclusion"] is True
    assert 0.055 <= data["albedoVariation"] <= 0.11
    assert data["adjacentDelta"] <= 0.04
