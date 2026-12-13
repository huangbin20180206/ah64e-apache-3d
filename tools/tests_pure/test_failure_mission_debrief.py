"""Failure-result review uses the current run's telemetry and explains actionable next steps."""
import json
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
DRIVER = Path(__file__).with_name('failure_mission_debrief_drive.js')


def drive(**values):
    defaults = {
        'reason': 'timeout', 'shotsBy': {'1': 4, '2': 2, '3': 0},
        'hitsBy': {'1': 1, '2': 1, '3': 0}, 'hitsTaken': 2,
        'targets': {'total': 10, 'alive': 3}, 'damage': 2, 'fuel': 18,
        'killsBy': {'tank': 3, 'truck': 4},
        'damageLog': [{'src': 'aa', 'dmg': 2, 't': 10, 'clock': 3}],
    }
    defaults.update(values)
    result = subprocess.run(['node', str(DRIVER), json.dumps(defaults)], cwd=ROOT,
                            capture_output=True, text=True, encoding='utf-8', timeout=30)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


@pytest.mark.parametrize(('reason', 'expected'), [
    ('fuel', '返航油量'), ('ammo', '返场补给'), ('timeout', '剩余目标'), ('damage', '受击来源'),
])
def test_failure_cause_gets_a_matching_next_run_advice(reason, expected):
    result = drive(reason=reason)
    assert expected in result['advice']


def test_limited_ammo_advice_never_recommends_disabled_resupply():
    fuel = drive(reason='fuel', variant='limited_ammo')
    ammo = drive(reason='ammo', variant='limited_ammo')
    assert '禁止返场补给' in fuel['advice'] and '返场补给后继续' not in fuel['advice']
    assert '禁止返场补给' in ammo['advice'] and '补给窗口' not in ammo['advice']


@pytest.mark.parametrize('reason', ['fuel', 'ammo'])
def test_limited_ammo_failure_reason_never_promises_resupply(reason):
    result = drive(failPath=True, reason=reason, variant='limited_ammo')
    assert '禁止返场补给' in result['reasonText']
    assert '唯一补弹途径' not in result['html']
    assert '下次规划返场补给' not in result['html']
    assert result['counts'] == {'failed': 1, 'review': 1, 'present': 1}


def test_air_superiority_uses_air_targets_for_review_and_timeout_advice():
    result = drive(reason='timeout', variant='air_superiority', airKills=5,
                   targets={'total': 10, 'alive': 10})
    assert '剩余敌机：1 / 6' in result['reviewText']
    assert result['advice']
    complete = drive(reason='timeout', variant='air_superiority', airKills=6,
                     targets={'total': 10, 'alive': 10})
    assert '剩余敌机：0 / 6' in complete['reviewText']
    assert complete['advice'] == ''


@pytest.mark.parametrize('damage_log', [None, [], [{'src': 'aa', 'dmg': None}]])
def test_damage_without_usable_record_gets_only_general_route_advice(damage_log):
    result = drive(reason='damage', damageLog=damage_log)
    assert '改变接敌路线' in result['advice']
    assert '战报' not in result['advice'] and '来源' not in result['advice'] and '方向' not in result['advice']


def test_damage_record_without_direction_never_invents_direction():
    result = drive(reason='damage', damageLog=[{'src': 'aa', 'dmg': 2, 't': 10, 'clock': 0}])
    assert '已记录的受击来源' in result['advice']
    assert '方向' not in result['advice']


def test_low_accuracy_advice_requires_five_shots_and_under_thirty_percent():
    low = drive(reason='other', shotsBy={'1': 5, '2': 0, '3': 0}, hitsBy={'1': 1, '2': 0, '3': 0})
    threshold = drive(reason='other', shotsBy={'1': 4, '2': 0, '3': 0}, hitsBy={'1': 0, '2': 0, '3': 0})
    boundary = drive(reason='other', shotsBy={'1': 5, '2': 0, '3': 0}, hitsBy={'1': 2, '2': 0, '3': 0})
    assert '命中率' in low['advice']
    assert threshold['advice'] == ''
    assert boundary['advice'] == ''


def test_failure_review_uses_actual_weapon_target_fuel_damage_and_hit_data():
    result = drive(reason='timeout')
    assert result['reviewVisible']
    assert '机炮：4发 · 1中 · 25%' in result['reviewText']
    assert '火箭：2发 · 1中 · 50%' in result['reviewText']
    assert '剩余目标：3 / 10' in result['reviewText']
    assert '击毁类别：坦克 ×3 · 卡车 ×4' in result['reviewText']
    assert '剩余燃油：18%' in result['reviewText']
    assert '机体损伤：2' in result['reviewText']
    assert '受击次数：2' in result['reviewText']


def test_zero_and_missing_telemetry_are_not_fabricated_and_existing_result_nodes_remain():
    result = drive(reason='unknown', shotsBy=None, hitsBy=None, hitsTaken=None, targets=None,
                   damage=None, fuel=None, killsBy=None)
    assert result['reviewVisible']
    assert '剩余目标：—' in result['reviewText']
    assert '剩余燃油：—' in result['reviewText']
    assert '击毁类别：—' in result['reviewText']
    assert '机炮：—' in result['reviewText']
    assert '受击次数：—' in result['reviewText']
    assert result['advice'] == ''
    assert result['reportPreservesDeath'] and result['reportPreservesRetry']


def test_zero_shots_with_known_counts_is_reported_without_inventing_accuracy():
    result = drive(shotsBy={'1': 0, '2': 0, '3': 0}, hitsBy={'1': 0, '2': 0, '3': 0},
                   killsBy={}, targets={'total': 8, 'alive': 8}, fuel=100, damage=0, hitsTaken=0)
    assert '机炮：未使用' in result['reviewText']
    assert '击毁类别：无' in result['reviewText']
    assert '剩余目标：8 / 8' in result['reviewText']


def test_failure_path_appends_review_before_result_reorganization():
    source = (ROOT / 'src/app/70-mission.js').read_text(encoding='utf-8')
    failure = source.split('function failMission(reason) {', 1)[1].split('\n}', 1)[0]
    assert '_appendFailureDebrief(m, reason);' in failure
    assert failure.index('_appendFailureDebrief(m, reason);') < failure.index('_presentMissionResult(m,')
