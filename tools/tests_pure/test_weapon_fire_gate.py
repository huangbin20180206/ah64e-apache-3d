# -*- coding: utf-8 -*-
"""WeaponRig 火控门控运行期回归（覆盖 briefing/frozen/残留 _fireBlocked 与无 HOST 保护）。"""
import subprocess
from pathlib import Path


def test_weapon_fire_gate_runtime():
    result = subprocess.run(
        ['node', str(Path(__file__).with_name('weapon_fire_gate_drive.js'))],
        capture_output=True, text=True, encoding='utf-8', timeout=30,
    )
    assert result.returncode == 0, result.stdout + result.stderr
