"""同帧多敌机击落事件必须在续波清场前全部消费。"""
import json
import subprocess
from pathlib import Path
import pytest

HERE = Path(__file__).resolve().parent

def drive(case):
    p = subprocess.run(['node', str(HERE / 'enemyair_queue_drive.js'), case], capture_output=True, text=True, encoding='utf-8', timeout=30)
    assert p.returncode == 0, p.stderr
    return json.loads(p.stdout)

@pytest.mark.parametrize('variant', ['air_superiority', 'endless'])
def test_both_kills_survive_immediate_wave_respawn(variant):
    out = drive(variant)
    assert out['before'] == {'queued': 2, 'down': 2}
    assert out['consumedOne']['queued'] == 0
    assert out['consumedOne']['kills'] == 2
    assert out['after']['airDowns'] == 2
    assert out['after']['kills'] == 2
    assert out['after']['live'] == 2
    if variant == 'air_superiority':
        assert out['after']['airKills'] == 2

def test_late_events_drain_without_reviving_finished_mission_stats():
    out = drive('done')
    assert out['consumedOne']['queued'] == 0
    assert out['consumedOne']['kills'] == 2
    assert out['after']['airKills'] == 0
    assert out['after']['airDowns'] == 0
