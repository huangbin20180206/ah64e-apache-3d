"""多输入源持续状态与真实武器接口回归。"""
import subprocess
from pathlib import Path


def test_held_inputs():
    result = subprocess.run(
        ['node', str(Path(__file__).with_name('held_inputs_drive.js'))],
        capture_output=True, text=True, encoding='utf-8', timeout=30,
    )
    assert result.returncode == 0, result.stdout + result.stderr
