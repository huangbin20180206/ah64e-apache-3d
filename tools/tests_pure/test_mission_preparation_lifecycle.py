"""Preparation lifecycle through production start/update/retry entries."""
import json
from pathlib import Path
import subprocess
import pytest


@pytest.fixture(scope='module')
def evidence():
    run = subprocess.run(['node', str(Path(__file__).with_name('mission_preparation_lifecycle_drive.js'))],
                         capture_output=True, text=True, encoding='utf-8', timeout=30, check=True)
    return json.loads(run.stdout)


def test_start_and_explicit_choice(evidence):
    assert evidence['initial'] == ['2-1', 'direct', 'hellfire', 1200, 38, 8]
    assert evidence['explicit'] == ['3-1', 'flank', 'unguided', 1200, 44, 0]


def test_in_place_update_and_hook(evidence):
    assert evidence['routeIdentity'] and evidence['noop'] and evidence['loadoutApplied']


def test_rejected_updates_have_no_side_effect(evidence):
    assert evidence['locked'] == ['up', 'hover', 'down', 'active', 'frozen', 'done', 'failed',
                                  'returnLanded', 'camera', 'cutscene', 'badRoute', 'badLoadout']
    assert evidence['nonPilot']
    assert evidence['launch']
    assert evidence['pendingLaunch']


def test_retry_and_level_switch_restore_default(evidence):
    assert evidence['retry'] == ['2-1', 'direct', 'hellfire', 1200, 38, 8]
    assert evidence['defaults'] == [[i, 'direct', 'hellfire', 1200, 38, 8] for i in ['2-1', '3-1', '2-1']]
