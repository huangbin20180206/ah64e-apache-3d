# -*- coding: utf-8 -*-
# WP1：导引头分型、干扰弹独立性、RWR 分类与旧键位兼容。
import json
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
DRIVER = HERE / 'wp1_seeker_drive.js'


def drive(case):
    result = subprocess.run(
        ['node', str(DRIVER), case], capture_output=True, text=True,
        encoding='utf-8', errors='replace', timeout=30, cwd=str(HERE),
    )
    assert result.returncode == 0, f'{case} 驱动失败: {result.stderr}'
    return json.loads(result.stdout)


def test_seeker_matches_decoy_and_mismatch_retains_low_probability():
    out = drive('seeker')
    assert out['irFlare'] == {'decoyed': True, 'decoyKind': 'flare'}
    assert out['irChaff'] == {'decoyed': False, 'decoyKind': ''}
    assert out['radarFlare'] == {'decoyed': False, 'decoyKind': ''}
    assert out['radarChaff'] == {'decoyed': True, 'decoyKind': 'chaff'}
    assert out['mismatchStillPossible'] == {'decoyed': True, 'decoyKind': 'flare'}
    assert out['legacyIgnoresSplit'] == {'decoyed': True, 'decoyKind': 'flare'}
    assert out['launchIr'] == {'seeker': 'ir', 'launchSeeker': 'ir'}
    assert out['missingSeekerDefaultsRadar'] == 'radar'


def test_split_disabled_matches_27c9974_frame_for_frame():
    out = drive('compatibilityTrace')
    assert out == {
        'hash': 'cfd632290ff80142169eb0400853abfd2dba3c7375b2e3aac9346d7578d03ec7',
        'frames': 400,
        'decoyed': True,
        'hit': False,
    }


def test_flare_and_chaff_have_independent_ammo_and_cooldowns():
    out = drive('ammo')
    assert out == {
        'flare1': True, 'flare2': False, 'chaff1': True, 'chaff2': False,
        'flares': 5, 'chaffs': 5,
    }


def test_old_binding_profile_gets_semicolon_without_changing_existing_keys():
    out = drive('bindings')
    assert out == {
        'rotor': 'Digit1', 'chaff': 'KeyJ', 'flare': 'KeyY',
        'radarChaff': 'Semicolon', 'count': 20,
        'radarChaffLabel': '箔条（雷达干扰）',
    }


def test_legacy_semicolon_binding_is_reserved_without_overwriting_old_action():
    out = drive('legacyBindingConflict')
    assert out == {
        'rotor': 'Digit1', 'chaff': 'KeyJ', 'flare': 'Semicolon',
        'radarChaff': 'Quote',
    }


def test_rwr_reports_seeker_type_and_clock_direction():
    out = drive('rwr')
    assert out['seeker'] == 'radar'
    assert out['nearestClock'] == 3
    assert out['kind'] == 'sam'
    assert out['eventSeeker'] == 'radar'
    assert out['eventClock'] == 3
    assert '雷达' in out['label'] and '3 点钟' in out['label']
    assert '箔条' in out['action']


def test_rwr_lock_uses_launcher_type_and_bearing_before_launch():
    out = drive('rwrLock')
    assert out['seeker'] == 'ir'
    assert out['siteSeeker'] == 'ir'
    assert out['nearestClock'] == 3
    assert out['eventSeeker'] == 'ir'
    assert out['eventClock'] == 3
    assert '红外' in out['label'] and '3 点钟' in out['label']
    assert '热焰弹' in out['action']


def test_gamepad_r3_maps_to_radar_chaff_only_once():
    assert drive('gamepad') == {'first': ['radarChaff'], 'held': []}
