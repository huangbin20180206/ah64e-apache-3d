"""真实生产源码的出动计时、固定评级额度及燃油接线回归。"""
import json
from pathlib import Path
import subprocess
import pytest


@pytest.fixture(scope='module')
def result():
    run = subprocess.run(['node', str(Path(__file__).with_name('operation_budget_drive.js'))],
                         capture_output=True, text=True, encoding='utf-8', timeout=30, check=True)
    return json.loads(run.stdout)


def test_all_18_allowances_come_from_fixed_planned_route(result):
    import math
    assert len(result['allowances']) == 18
    for row in result['allowances']:
        expected = 0 if row['training'] else math.ceil(
            2*row['outbound']/row['cruiseSpeed'] + row['finalLeg']*(1/7+1/row['cruiseSpeed']) + 20)
        assert row['allowance'] == expected
        if not row['training']:
            assert 100 <= row['allowance'] <= 130


def test_waiting_detours_and_returning_never_increase_allowance(result):
    rows = result['fixed']
    assert len({r['allowance'] for r in rows}) == 1
    for row in rows:
        assert row['scored'] == max(0, row['elapsed']-row['allowance'])
    assert rows[-1]['scored']-rows[-2]['scored'] == 300
    assert result['scoredLegacy'] == [200]*4


@pytest.mark.parametrize('route', ['normal', 'skip', 'nocut'])
def test_real_cutscene_routes_wait_for_takeoff_and_start_once(result, route):
    assert result['starts'][route] == {
        'parked': {'phase': 'briefing', 't0': None, 'fuel': 100},
        'airborne': {'phase': 'active', 't0': 250}, 'repeatedT0': 250}
    assert result['legacyGroundStart'] == {'phase': 'active', 't0': 100}


@pytest.mark.parametrize('name', ['deployed', 'finale', 'legacy', 'legacy_finale', 'training'])
def test_settlement_sends_same_adjusted_time_to_grade_arcade_and_progress(result, name):
    row = result['settlements'][name]
    expected = 300-(row['allowance'] if name in ('deployed','finale') else 0)
    assert row['phase'] == 'done'
    assert row['grade']['elapsed'] == pytest.approx(expected/(2.6 if name.endswith('finale') else 1))
    for consumer in ['arcade', 'progress']:
        assert row[consumer]['elapsed'] == expected
        assert row[consumer]['totalElapsed'] == 300
    if name in ('deployed','finale'):
        assert '评级计时' in row['html'] and '5:00' in row['html']
    if name == 'deployed':
        assert row['progress']['bonus'][0]['ok'] is False  # 300秒扣固定额度仍超过180秒


def test_time_bonus_keeps_strict_boundary_after_fixed_allowance(result):
    before, boundary = result['bonusBoundary']
    assert before['total'] > 180 and boundary['total'] == before['total']+1
    assert before['scored'] == 179 and before['ok'] is True
    assert boundary['scored'] == 180 and boundary['ok'] is False


@pytest.mark.parametrize('speed', [0,7,18,36])
def test_equal_horizontal_speed_costs_same_fuel_in_all_camera_modes(result, speed):
    expected = 100-10*(.22+.78*.35*min(1,speed/36))
    for mode in ['orbit','fpv','cruise']:
        assert result['fuel'][f'{mode}_{speed}'] == pytest.approx(expected)


def test_legacy_fuel_cost_is_unchanged(result):
    assert result['legacyFuel'] == pytest.approx({'hover':97.8, 'orbit':90, 'fpv':93.9})


@pytest.mark.parametrize('phase', ['combat','returning'])
def test_failure_timeout_uses_total_elapsed_despite_rating_allowance(result, phase):
    row = result['timeout'][phase]
    assert row['before'] == 'active'
    assert row['phase'] == 'failed' and row['reason'] == 'timeout'
    assert row['limit'] == 540
    assert row['scored'] < row['limit']
