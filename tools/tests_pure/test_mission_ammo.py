"""任务装填约束和累计弹药/命中统计的真实源码回归。"""
import json
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent

def drive(case):
    p = subprocess.run(['node', str(HERE / 'mission_ammo_drive.js'), case], capture_output=True, text=True, encoding='utf-8', timeout=30)
    assert p.returncode == 0, p.stderr
    return json.loads(p.stdout)

def test_all_mission_phases_reject_manual_rearm():
    for row in drive('reload_routes'):
        assert row['ammo'] == [17, 2, 1], row
        assert '受限' in row['message'] if row['variant'] == 'limited_ammo' else 'FARP' in row['message']

def test_show_mode_keeps_manual_rearm():
    assert drive('show_reload')['ammo'] == [1200, 38, 8]

def test_reload_routes_share_service_action_and_original_rule():
    out = drive('all_routes_share_rule')
    assert out['directReload'] == 0
    assert out['sharedRoutes'] == 3

def test_multiple_resupplies_keep_all_three_weapon_totals():
    out = drive('cumulative')
    assert out['stats'] == {'1': 4, '2': 4, '3': 3}
    assert out['hits'] == 6
    assert out['gradeCtx']['acc'] == 0.55
    assert '机炮 4 · 火箭 4 · 地狱火 3' in out['html']
    assert '机炮 中 2 / 发 4' in out['html']
    assert out['progress']['ctx']['gunUsed'] == 4
    assert out['progress']['ctx']['rkUsed'] == 4
    assert out['progress']['ctx']['hfUsed'] == 3
    assert out['progress']['ctx']['acc'] == 0.55
    assert out['campaign']['ctx']['grade'] == 'S'

def test_air_only_hits_count_for_mission_rating():
    out = drive('air_accuracy')
    assert out['hits'] == 48
    assert out['gradeCtx']['acc'] == 1
    assert '命中率</span><b>100%' in out['html']
    assert '>S</b>' in out['html']

def test_sead_primary_advances_after_sead_facilities_are_destroyed():
    assert drive('sead_primary_follows_completed_objective')['primary'] == '清剿全部地面目标'

def test_briefing_and_frozen_results_ignore_late_events():
    out = drive('phase_gates')
    assert out['stats'] == {'1': 0, '2': 0, '3': 0}
    assert out['hits'] == 0

def test_real_weapons_emit_once_after_spend_and_hit_each_target_kind():
    out = drive('weapon_events')
    assert out['shots'] == {'1': 1, '2': 1, '3': 1}
    assert out['hits'] == 12
    assert out['hitsBy'] == {'1': 4, '2': 4, '3': 4}


def test_preparation_settlement_uses_actual_initial_total():
    rows = drive('preparation_settlement')
    assert rows == [
        {'id': '2-1', 'baseline': [1200, 42, 0], 'ammoLeft': 642, 'ammoLeftPct': 52},
        {'id': '3-1', 'baseline': [1200, 44, 0], 'ammoLeft': 644, 'ammoLeftPct': 52},
    ]
