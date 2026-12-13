"""真实山体、SAM发射源、世界坐标命中和FARP高度接线回归。"""
import json
import subprocess
from pathlib import Path


def test_theater_threat_wiring():
    result = subprocess.run(
        ['node', str(Path(__file__).with_name('theater_threat_drive.mjs'))],
        capture_output=True, text=True, encoding='utf-8', timeout=45,
    )
    assert result.returncode == 0, result.stderr
    assert json.loads(result.stdout) == {'passed': 5, 'failed': 0}
