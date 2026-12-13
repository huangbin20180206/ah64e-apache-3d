"""远距出动与返航帧逻辑回归；驱动加载真实70-missiontick源码。"""
import json
from pathlib import Path
import subprocess
import pytest


@pytest.fixture(scope='module')
def result():
    driver = Path(__file__).with_name('mission_deployment_drive.js')
    run = subprocess.run(['node', str(driver)], capture_output=True, text=True,
                         encoding='utf-8', timeout=30, check=True)
    return json.loads(run.stdout)


def test_real_takeoff_activates_distant_deployment_once(result):
    assert result['ground'] == {'begin': 0, 'phase': 'briefing'}
    assert result['takeoff'] == {'begin': 1, 'phase': 'active', 'baseFound': False}
    assert result['cutsceneHeld'] == 0 and result['cutsceneReleased'] == 1


def test_briefing_cannot_complete_by_clearing_targets(result):
    assert result['briefingClear'] == {'complete': 0, 'phase': 'briefing'}


def test_legacy_proximity_and_training_start_are_preserved(result):
    assert result['legacyFar'] == 0
    assert result['legacyNear'] == {'begin': 1, 'found': True}
    assert result['training'] == 1


@pytest.mark.parametrize('variant', ['standard', 'air_superiority', 'finale', 'timed_rescue', 'sead_strike'])
def test_return_gate_rechecked_without_reviving_enemy_or_restarting_phases(result, variant):
    assert result['returning'][variant] == {
        'complete': 3, 'spawn': 0, 'finale': 0, 'reset': 0, 'waiting': 'active', 'phase': 'done'}


@pytest.mark.parametrize('reason', ['timeout', 'damage', 'fuel'])
def test_returning_keeps_failure_conditions_before_home_success(result, reason):
    assert result['returnFailures'][reason] == {'failures': [reason], 'complete': 0}


def test_air_waves_and_endless_still_progress_during_combat(result):
    assert result['airWave'] == 1
    assert result['endless'] == {'wave': 2, 'spawn': 1, 'reset': 1, 'complete': 0}


def test_canyon_cannot_replace_friendly_deployment_spawn(result):
    assert result['canyon']['deployed'] == {'x': 0, 'z': 0, 'needSpawn': False}
    assert result['canyon']['legacy'] == {'x': 23, 'z': -44, 'needSpawn': False}
