"""弹尽不抢在最后一发/殉爆前结算；其他失败条件仍即时生效。"""
import json
import subprocess
from pathlib import Path
import pytest

DRIVER = Path(__file__).with_name('mission_resolution_drive.js')


def drive(case):
    result = subprocess.run(['node', str(DRIVER), case], capture_output=True, text=True, timeout=20)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


@pytest.mark.parametrize('case', ['tracer', 'rocket', 'hellfire'])
def test_final_round_waits_for_damage(case):
    assert drive(case)['phase'] == 'active'


def test_last_round_can_win():
    out = drive('hit')
    assert out['first'] == 'active'
    assert out['phase'] == 'done'


def test_last_round_miss_then_fails():
    out = drive('miss')
    assert out['first'] == 'active'
    assert out['phase'] == 'failed' and out['reason'] == 'ammo'


def test_delayed_chain_can_win():
    out = drive('chain')
    assert out['first'] == 'active'
    assert out['phase'] == 'done'


@pytest.mark.parametrize('case', ['empty', 'expired'])
def test_cosmetic_or_expired_effects_do_not_delay_failure(case):
    out = drive(case)
    assert out['phase'] == 'failed' and out['reason'] == 'ammo'


@pytest.mark.parametrize('case,reason', [('timeout', 'timeout'), ('damage', 'damage')])
def test_pending_round_does_not_defer_other_failures(case, reason):
    assert drive(case)['reason'] == reason


def test_endless_retains_resupply_recovery():
    assert drive('endless')['phase'] == 'active'


def test_endless_iron_hull_requires_unclaimed_drop_to_recover():
    assert drive('endless_iron')['reason'] == 'ammo'
    assert drive('endless_drop')['phase'] == 'active'


def test_endless_clear_does_not_advance_on_fuel_out_frame():
    out = drive('endless_fuel_clear')
    assert out['wave'] == 4
    assert out['recordedWave'] is None
