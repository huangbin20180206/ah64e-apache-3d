# 96-keybindings.js 纯逻辑回归（纯 pytest，无浏览器）
import json
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
DRIVER = HERE / 'keybindings_drive.js'

def drive(case):
    result = subprocess.run(['node', str(DRIVER), case], capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=30, cwd=str(HERE))
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)

def test_defaults_match_existing_controls():
    out = drive('defaults')
    assert (out['rotor'], out['takeoff'], out['forward'], out['gun'], out['count'], out['label']) == ('Space', 'KeyT', 'KeyW', 'KeyG', 20, '\u7a7a\u683c')

def test_rebind_persists_and_intercepts_old_key():
    out = drive('rebind')
    assert out['a']['ok'] is True and out['gun'] == 'KeyM'
    assert out['oldIntercepted'] is True and out['newIntercepted'] is True
    assert out['action'] == 'gun' and out['reloaded'] == 'KeyM'

def test_duplicate_binding_is_rejected_without_mutation():
    out = drive('conflict')
    assert out['result']['ok'] is False and '\u706b\u7bad' in out['result']['reason']
    assert out['gun'] == 'KeyG' and out['rocket'] == 'KeyX'

def test_reset_restores_defaults_and_clears_custom_interception():
    out = drive('reset')
    assert out == {'gun': 'KeyG', 'oldIntercepted': False, 'newIntercepted': False}

def test_capture_state_can_be_cancelled():
    out = drive('capture')
    assert out == {'started': True, 'before': True, 'after': False, 'captured': None}

def test_released_fpv_axis_keys_keep_their_existing_non_fpv_shortcuts():
    out = drive('released-flight')
    assert out == {'before': False, 'released': True, 'custom': False, 'forward': False}


def test_text_fields_and_modifier_shortcuts_do_not_drive():
    assert drive('input-focus') == {'text': False, 'modifier': False, 'focusedFlight': False, 'focusedGun': False, 'focusedPitch': 0}


def test_rebound_arrow_does_not_also_pitch():
    assert drive('arrow-binding') == {'gun': True, 'pitch': 0}


def test_capture_releases_all_held_controls_and_restores_focus():
    assert drive('capture-release') == {'stopped': {'gun': False, 'rocket': False, 'pitch': 0}, 'focused': 'gun'}


def test_storage_failure_is_visible_and_reset_finishes_capture():
    assert drive('storage-error') == {'applied': True, 'persisted': False, 'capture': False, 'gun': 'KeyG'}


def test_modifier_and_repeated_keys_do_not_finish_capture():
    assert drive('capture-modifiers') == {'capture': True, 'gun': 'KeyG'}


def test_default_actions_use_physical_codes_on_other_keyboard_layouts():
    assert drive('physical-key') == {'down': True, 'up': False}


def test_hint_formatting_matches_independent_keys_without_cascading():
    assert drive('format-hint') == {'text': '按1启动，X/G 开火，W/S 前后；FPV FLIR M230 AH64 KeyG _G G2 保留', 'empty': ''}


def test_keycard_projects_current_actions_and_lists_unpictured_keys():
    out = drive('keycard-layout')
    assert out['defaults']['map']['↑'] == ['fly', '前进']
    assert out['defaults']['map']['h'] == ['cam', '帮助']
    assert out['defaults']['map']['b'] == ['cam', '重来']
    assert out['defaults']['extra'] == ['箔条：;']
    custom = out['custom']
    assert custom['map']['m'] == ['wpn', '机炮']
    assert custom['map']['g'] == ['wpn', '火箭']
    assert custom['map']['h'] == ['cam', '第一人称']
    assert custom['map']['↑'] == ['fly', '座舱前进']
    assert not any(key in custom['map'] for key in ('x', 't', 'c', 'w'))
    assert custom['extra'] == ['起飞/降落：[', '箔条：;']


def test_capture_consumes_held_press_until_release_and_recovers_after_blur():
    assert drive('capture-held') == {
        'capturedGun': False, 'freshGun': True, 'capturedFlight': False, 'freshFlight': True,
        'afterReset': False, 'afterBlur': False, 'freshAfterBlur': True, 'afterCancel': True,
        'afterConflict': False, 'freshRocket': True,
    }


def test_radar_chaff_semicolon_and_legacy_j_route_to_separate_actions():
    assert drive('radar-chaff') == {'radarChaff': 1, 'heat': 1}

