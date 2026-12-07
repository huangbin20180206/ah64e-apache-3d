"""真实THREE阴影范围、AGL接地贴片与太阳方向回归。"""
import json
import subprocess
from pathlib import Path


def test_remote_operation_lighting():
    run = subprocess.run(['node', str(Path(__file__).with_name('lighting_drive.mjs'))],
                         capture_output=True, text=True, encoding='utf-8', timeout=40)
    assert run.returncode == 0, run.stdout + run.stderr
    data = json.loads(run.stdout)
    assert data['failed'] == 0
    assert data['shadowChecks'] == 12
    assert data['projectedGroundChecks'] == 60
    assert data['transitions'] == ['day', 'dusk', 'night']
    assert data['restored'] is True
