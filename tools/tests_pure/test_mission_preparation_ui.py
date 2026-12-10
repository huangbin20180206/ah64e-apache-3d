import json
from pathlib import Path
import subprocess

import pytest


@pytest.fixture(scope='module')
def evidence():
    run = subprocess.run(['node', str(Path(__file__).with_name('mission_preparation_ui_drive.js'))],
                         capture_output=True, text=True, encoding='utf-8', timeout=30, check=True)
    return json.loads(run.stdout)


def test_independent_native_radio_groups(evidence):
    contract = evidence['semantics']
    assert (contract['groups'], contract['radios']) == (2, 4)
    assert contract['callbacks'] == [['flank', 'unguided'], ['direct', 'hellfire']]


def test_effective_ammo_and_tradeoffs(evidence):
    assert evidence['effectiveAmmoReads'] == 2
    assert '600' in evidence['semantics']['summary']
    assert '+4' in evidence['semantics']['summary']


def test_events_preserve_native_defaults(evidence):
    assert evidence['isolation'] == {'leaked': 0, 'preservesDefault': True}


def test_focus_and_scroll_survive_real_briefing_replacement(evidence):
    assert evidence['focus'] == {'directRender': True, 'missionRender': True, 'scroll': [91, 103], 'fallback': True}


def test_lock_transitions_preserve_dom_and_cover_frozen(evidence):
    assert evidence['lock'] == {'stableDOM': True, 'frozen': True, 'transition': True}


def test_nonpilot_result_and_clear_remove_controls(evidence):
    assert evidence['cleanup'] is True


def test_both_real_launch_branches_disable_in_same_cycle(evidence):
    assert evidence['launch'] == [
        {'autoTO': True, 'state': 'ground', 'disabled': True},
        {'autoTO': False, 'state': 'up', 'disabled': True},
    ]


def test_real_cutscene_transactions_sync_lock_without_tick(evidence):
    assert evidence['cutscene'] == [
        {'ending': ending, 'synchronousStart': True, 'synchronousEnd': True, 'stableDOM': True}
        for ending in ['done', 'skip', 'cancel']
    ]


def test_cutscene_sync_respects_final_state_and_legacy_hosts(evidence):
    assert evidence['cutsceneCompatibility'] == {
        'nonpilot': True, 'missingUI': True, 'missingSync': True, 'finalStateLock': True,
    }
