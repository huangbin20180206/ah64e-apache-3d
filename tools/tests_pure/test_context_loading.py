"""加载异步回调与显卡丢失恢复的真实源码回归。"""
import json
import subprocess
from pathlib import Path

import pytest


@pytest.fixture(scope='module')
def loading():
    result = subprocess.run(['node', str(Path(__file__).with_name('context_loading_drive.js'))],
                            capture_output=True, text=True, encoding='utf-8', timeout=20)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


@pytest.mark.parametrize('phase', ['before_start', 'between_frames', 'before_fade', 'progress_while_lost'])
def test_context_error_survives_startup_callbacks(loading, phase):
    state = loading[phase]
    assert '显卡上下文丢失' in state['text'], state
    assert not state['done'], state
    assert state['role'] == 'alert' and state['live'] == 'assertive', state


def test_restore_before_start_does_not_hide_loading(loading):
    assert not loading['restore_before_start']['done']
    state = loading['finish_after_early_restore']
    assert state['done'] and state['text'] == '就绪', state
    assert state['title'] == 'AH-64E APACHE' and not state['color'] and not state['reload'], state
    assert state['role'] is None and state['live'] == 'polite', state
    assert state['loops'] == 1


def test_restore_waits_for_frames_then_finishes(loading):
    assert not loading['restore_pending_frame']['done']
    state = loading['finish_after_restore']
    assert state['done'] and state['text'] == '就绪', state
    assert state['title'] == 'AH-64E APACHE' and not state['color'] and not state['reload'], state
    assert state['role'] is None and state['live'] == 'polite', state
    assert state['loops'] == 1


def test_rapid_restore_discards_old_startup_fade(loading):
    for phase in ['rapid_restore_before_frames', 'rapid_restore_after_one_frame']:
        state = loading[phase]
        assert not state['done'] and state['text'] == '恢复画面…', state
    state = loading['finish_after_rapid_restore']
    assert state['done'] and state['text'] == '就绪', state
    assert state['loops'] == 1


def test_restore_preserves_later_fatal_error(loading):
    state = loading['fatal_survives_restore']
    assert '独立资源错误' in state['text'] and not state['done'], state


@pytest.mark.parametrize('pending,finished', [
    ('startup_frame_survives_restore', 'finish_after_stale_startup_frame'),
    ('restore_frame_survives_new_loss', 'finish_after_stale_restore_frame'),
    ('started_while_lost', 'finish_after_start_while_lost'),
])
def test_stale_frames_wait_for_two_frames_of_latest_restore(loading, pending, finished):
    state = loading[pending]
    assert not state['done'] and state['text'] == '恢复画面…', state
    state = loading[finished]
    assert state['done'] and state['text'] == '就绪' and state['loops'] == 1, state


def test_restore_resumes_the_current_assembly_stage(loading):
    assert loading['assembly_waits_for_restore']
    assert loading['assembly_waits_for_paint']
    assert loading['assembly_resumes_after_restore']
    assert loading['assembly_preserves_fatal']
    assert loading['assembly_yields_without_frames']


def test_runtime_error_does_not_interrupt_context_recovery(loading):
    pending = loading['runtime_during_recovery']
    assert '显卡上下文丢失' in pending['text'] and pending['errors'] == 1, pending
    state = loading['finish_after_runtime_error']
    assert state['done'] and state['text'] == '就绪' and state['loops'] == 1, state
