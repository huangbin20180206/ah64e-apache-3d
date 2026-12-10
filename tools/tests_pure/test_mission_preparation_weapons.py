"""Production preparation loadout, visibility, firing and FARP integration."""
import json
from pathlib import Path
import subprocess
import pytest

@pytest.fixture(scope='module')
def evidence():
    run = subprocess.run(['node', str(Path(__file__).with_name('mission_preparation_weapons_drive.js'))],
                         capture_output=True, text=True, encoding='utf-8', timeout=30)
    assert run.returncode == 0, run.stderr
    return json.loads(run.stdout)

def test_compensated_loadout_fires_and_resupplies(evidence):
    for row in evidence['rows']:
        assert row['ammo'] == row['baseline'] == [1200, 42 if row['id'] == '2-1' else 44, 0]
        assert row['shots'] == {'1': 2, '2': 1, '3': 0}
        assert row['usage'] == {'gun': 2, 'rk': 1, 'hf': 0, 'total': 3}

def test_preferences_survive_pilot_switches_and_all_exits(evidence):
    assert evidence['exits'] == ['nonPilot-2-1', 'nonPilot-3-1', 'reset', 'show', 'train', 'free']

def test_effective_amounts_and_legacy(evidence):
    assert len(evidence['effective']) == 8
    assert evidence['legacy']

def test_farp_uses_current_loadout_limits(evidence):
    assert evidence['resupply'] == [{'shortage': s, 'on': s not in ('none', 'limited')}
                                    for s in ['none', 'gun', 'rocket', 'hellfire', 'fuel', 'damage', 'limited']]
