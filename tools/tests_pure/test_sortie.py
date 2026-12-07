"""真实任务航线与战区几何纳入默认纯测试。"""
import json
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent


def test_real_sortie_navigation():
    run = subprocess.run(["node", str(HERE / "sortie_drive.js")], capture_output=True,
                         text=True, encoding="utf-8", errors="replace", timeout=40)
    assert run.returncode == 0, run.stdout + run.stderr
    data = json.loads(run.stdout)
    assert data["failed"] == 0
    assert data["passed"] >= 8


def test_real_theater_geometry():
    run = subprocess.run(["node", str(HERE / "theater_geometry_drive.mjs")], capture_output=True,
                         text=True, encoding="utf-8", errors="replace", timeout=40)
    assert run.returncode == 0, run.stdout + run.stderr
    data = json.loads(run.stdout)
    assert data["levels"] == 18
    assert data["heightSamples"] > 1000
    assert data["mountainCollisionAndOcclusion"] is True
