"""峡谷雷达结构保持一次伤害、一次命中和独立击毁流程。"""
import json
import subprocess
from pathlib import Path
import pytest

DRIVER = Path(__file__).with_name('canyon_hits_drive.js')


def drive(case):
    out = subprocess.run(['node', str(DRIVER), case], capture_output=True,
                         text=True, encoding='utf-8', timeout=20)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_cannon_first_hit_applies_structure_damage_once():
    out = drive('first')
    assert out['error'] is None, out
    assert out['hp'] == pytest.approx(2.66), out
    assert out['hits'] == 1 and out['vehicleDestroy'] == 0, out
    assert out['alive'] and out['radarDown'] == 0, out


@pytest.mark.parametrize('case,shots,damage', [('gun', 9, 0.34),
                                           ('rocket', 2, 1.5),
                                           ('hellfire', 1, 4)])
def test_radar_uses_its_own_weapon_damage_and_destruction(case, shots, damage):
    out = drive(case)
    assert out['error'] is None, out
    assert len(out['rows']) == shots and out['hits'] == shots, out
    for i, row in enumerate(out['rows'], 1):
        assert row['hp'] == pytest.approx(3 - damage * i), out
        assert row['hits'] == i and row['type'] == 'radar_site', out
        assert row['alive'] == (i < shots), out
    assert out['vehicleDestroy'] == 0 and out['radarDown'] == 1, out
    assert not out['alive'] and out['radarsAlive'] == 0, out
    assert out['exposure'] == 0 and not out['locked'], out
    assert out['explosions'] == [[1, 11.2, 1, 3]], out
