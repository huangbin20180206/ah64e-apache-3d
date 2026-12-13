# -*- coding: utf-8 -*-
"""控制面板入口的可访问关系与展开状态契约。"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_panel_toggle_declares_control_and_syncs_name_state():
    template = (ROOT / 'src/template.html').read_text(encoding='utf-8')
    source = (ROOT / 'src/app/72-uibind.js').read_text(encoding='utf-8')
    button = re.search(r'<button[^>]+id="btn-panel"[^>]*>', template)
    assert button, '面板按钮缺失'
    attrs = button.group(0)
    assert 'aria-controls="panel"' in attrs
    assert 'aria-expanded="true"' in attrs
    assert 'aria-label="隐藏控制面板"' in attrs
    assert "UI('btn-panel').setAttribute('aria-expanded', on ? 'true' : 'false')" in source
    assert "UI('btn-panel').setAttribute('aria-label', on ? '隐藏控制面板' : '显示控制面板')" in source
    assert "UI('btn-panel').setAttribute('title', on ? '隐藏控制面板' : '显示控制面板')" in source
