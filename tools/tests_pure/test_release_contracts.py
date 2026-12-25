# -*- coding: utf-8 -*-
"""Release contracts for the post-v7 polish items.

These are source/workflow contracts, so they run without a browser or GPU and
catch accidental drift between the local gate, CI workflow, and accessibility
semantics.
"""
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
APP = ROOT / "src" / "app"


def read(path):
    return path.read_text(encoding="utf-8")


def test_replay_uses_host_dialog_stack_for_focus_lifecycle():
    replay = read(APP / "70-replay.js")
    assert "HOST.dialogs.open(ov" in replay
    assert "initialFocus: UI('btn-replay-skip')" in replay
    assert "onClose: replayStop" in replay
    assert "HOST.dialogs.close(ov)" in replay


def test_replay_overlay_is_hidden_before_javascript_runs():
    template = read(ROOT / "src" / "template.html")
    assert '<div id="replay-ov" role="dialog" aria-modal="true" aria-hidden="true"' in template


def test_startup_errors_have_assertive_announcement_and_button_type():
    template = read(ROOT / "src" / "template.html")
    app = read(APP / "70-app.js")
    assert "t.setAttribute('role', 'alert')" in template
    assert "t.setAttribute('aria-live', 'assertive')" in template
    assert "b.type = 'button'" in template
    assert "t.removeAttribute('role')" in app
    assert "t.setAttribute('aria-live', 'polite')" in app


def test_ci_and_local_gate_pin_the_same_playwright_version():
    workflow = read(ROOT / ".github" / "workflows" / "browser-regression.yml")
    local = read(ROOT / "tools" / "run_tests.ps1")
    assert "playwright==1.62.0" in local
    assert "uv run --with playwright==1.62.0 playwright install --with-deps chromium" in workflow
    assert "uv run --with playwright==1.62.0 python tools/tests/test_ci_smoke.py" in workflow
    assert "uv run --with playwright==1.62.0 --with pillow python tools/tests/run_all.py" in workflow


def test_release_gates_run_undefined_selftest_and_document_local_weekday():
    workflow = read(ROOT / ".github" / "workflows" / "browser-regression.yml")
    local = read(ROOT / "tools" / "run_tests.ps1")
    assert "node tools/check_undefined_selftest.mjs" in workflow
    assert "node tools/check_undefined_selftest.mjs" in local
    assert "cron: '23 20 * * 0'" in workflow
    assert "每周一 04:23 Asia/Shanghai" in workflow
