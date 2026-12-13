# -*- coding: utf-8 -*-
"""ARIA radio 组的键盘导航与 roving tabindex 回归。"""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

def node_json(script):
    result = subprocess.run(["node", "-e", script], cwd=ROOT, capture_output=True,
                            text=True, encoding="utf-8", timeout=30)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)

def test_campaign_radio_uses_roving_tabindex_and_skips_locked_levels():
    out = node_json(r'''
const fs = require('fs');
const source = fs.readFileSync('src/app/70-mission.js', 'utf8');
const fn = source.slice(source.indexOf('function renderCampaignChips'), source.indexOf('// 变体 chip'));
class Node {
  constructor() {
    this.children = []; this.attrs = {}; this.dataset = {}; this.events = {}; this.className = ''; this.tabIndex = 0;
    this.classList = { toggle: (name, on) => {
      const classes = new Set(this.className.split(/\s+/).filter(Boolean));
      if (on) classes.add(name); else classes.delete(name);
      this.className = [...classes].join(' ');
    } };
  }
  set innerHTML(value) { this.children = []; }
  appendChild(node) { this.children.push(node); return node; }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  addEventListener(name, fn) { this.events[name] = fn; }
  click() { if (this.onclick) this.onclick(); }
  focus(options) { this.focused = options; document.activeElement = this; }
}
const row = new Node(), nodes = [];
const document = { createElement() { const node = new Node(); nodes.push(node); return node; } };
const S = { _mission: { levelIdx: 1 } }, calls = [];
const campaign = { levels: [{ name: '1-1 · 首飞' }, { name: '1-2 · 峡谷' }, { name: '1-3 · 返航' }], lockAll: false, canPlay(index) { return !this.lockAll && index !== 1; } };
const UI = id => id === 'mission-campaign' ? row : null;
let render;
const startCampaign = index => { calls.push(index); S._mission.levelIdx = index; render(); };
render = new Function('UI','campaign','S','document','startCampaign',fn + '; return renderCampaignChips;')(UI, campaign, S, document, startCampaign);
render();
const describe = () => row.children.map(node => ({ tabIndex: node.tabIndex, checked: node.attrs['aria-checked'], disabled: node.attrs['aria-disabled'] }));
const initial = describe();
const event = { key: 'ArrowRight', preventDefault() { this.prevented = true; }, stopPropagation() {} };
const oldFirst = row.children[0];
row.children[0].events.keydown?.(event);
const right = { prevented: !!event.prevented, state: describe(), focused: row.children[2].focused || null, focusRestored: document.activeElement === row.children[2] && document.activeElement !== oldFirst };
const homeEvent = { key: 'Home', preventDefault() { this.prevented = true; }, stopPropagation() {} };
const oldLast = row.children[2];
row.children[2].events.keydown?.(homeEvent);
const home = { prevented: !!homeEvent.prevented, state: describe(), focused: row.children[0].focused || null, focusRestored: document.activeElement === row.children[0] && document.activeElement !== oldLast };
const endEvent = { key: 'End', preventDefault() { this.prevented = true; }, stopPropagation() {} };
row.children[0].events.keydown?.(endEvent);
const end = { prevented: !!endEvent.prevented, state: describe(), focused: row.children[2].focused || null, focusRestored: document.activeElement === row.children[2] };
const downEvent = { key: 'ArrowDown', preventDefault() { this.prevented = true; }, stopPropagation() {} };
row.children[2].events.keydown?.(downEvent);
const down = { prevented: !!downEvent.prevented, state: describe(), focusRestored: document.activeElement === row.children[0] };
const leftEvent = { key: 'ArrowLeft', preventDefault() { this.prevented = true; }, stopPropagation() {} };
row.children[0].events.keydown?.(leftEvent);
const left = { prevented: !!leftEvent.prevented, state: describe(), focusRestored: document.activeElement === row.children[2] };
campaign.lockAll = true;
render();
console.log(JSON.stringify({ initial, right, home, end, down, left, calls, locked: describe() }));
''')
    assert out["initial"] == [
        {"tabIndex": 0, "checked": "true", "disabled": "false"},
        {"tabIndex": -1, "checked": "false", "disabled": "true"},
        {"tabIndex": -1, "checked": "false", "disabled": "false"},
    ]
    assert out["right"]["prevented"] and out["right"]["focused"] == {"preventScroll": True} and out["right"]["focusRestored"]
    assert [item["tabIndex"] for item in out["right"]["state"]] == [-1, -1, 0]
    assert [item["checked"] for item in out["right"]["state"]] == ["false", "false", "true"]
    assert out["home"]["prevented"] and out["home"]["focused"] == {"preventScroll": True} and out["home"]["focusRestored"]
    assert [item["tabIndex"] for item in out["home"]["state"]] == [0, -1, -1]
    assert [item["checked"] for item in out["home"]["state"]] == ["true", "false", "false"]
    assert out["end"]["prevented"] and out["end"]["focused"] == {"preventScroll": True} and out["end"]["focusRestored"]
    assert [item["tabIndex"] for item in out["end"]["state"]] == [-1, -1, 0]
    assert out["down"]["prevented"] and out["down"]["focusRestored"]
    assert [item["tabIndex"] for item in out["down"]["state"]] == [0, -1, -1]
    assert out["left"]["prevented"] and out["left"]["focusRestored"]
    assert [item["tabIndex"] for item in out["left"]["state"]] == [-1, -1, 0]
    assert out["calls"] == [2, 0, 2, 0, 2]
    assert out["end"]["focusRestored"]
    assert [item["tabIndex"] for item in out["locked"]] == [-1, -1, -1]
    assert [item["checked"] for item in out["locked"]] == ["false", "false", "false"]

def test_map_difficulty_radio_keeps_focus_and_wraps_with_arrow_keys():
    out = node_json(r'''
const fs = require('fs');
const source = fs.readFileSync('src/app/70-play.js', 'utf8');
const block = source.slice(source.indexOf('const difficultyChips ='), source.indexOf('  // compact按需展开存档动作'));
class Node {
  constructor(diff, selected) { this.dataset = { diff }; this.attrs = { 'aria-checked': String(selected) }; this.events = {}; this.tabIndex = 0; this.className = ''; this.classList = { toggle: (name, on) => { this.className = on ? name : ''; } }; }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  addEventListener(name, fn) { this.events[name] = fn; }
  focus(options) { this.focused = options; activeNode = this; }
}
let activeNode = null;
const keys = ['rookie', 'standard', 'veteran'];
let buttons = [];
const box = {
  querySelectorAll(selector) { return selector === '.lm-dchip' ? buttons : []; },
  querySelector(selector) {
    const match = /^\.lm-dchip\[data-diff="([^"]+)"\]$/.exec(selector);
    return match ? buttons.find(button => button.dataset.diff === match[1]) || null : null;
  }
};
const calls = [];
const arcade = { difficulty: 'standard', diffKeys: () => ['rookie', 'standard', 'veteran'], setDifficulty(key) { this.difficulty = key; calls.push(key); return true; } };
const bindDifficulty = new Function('box','arcade','renderLevelMap','curDiff',block);
const renderLevelMap = () => {
  calls.push('render');
  buttons = keys.map(key => new Node(key, key === arcade.difficulty));
  bindDifficulty(box, arcade, renderLevelMap, arcade.difficulty);
};
buttons = keys.map(key => new Node(key, key === arcade.difficulty));
bindDifficulty(box, arcade, renderLevelMap, arcade.difficulty);
const describe = () => buttons.map(button => ({ diff: button.dataset.diff, tabIndex: button.tabIndex, checked: button.attrs['aria-checked'], focused: button.focused || null }));
const initial = describe();
const first = { key: 'ArrowRight', preventDefault() { this.prevented = true; }, stopPropagation() {} };
const oldStandard = buttons[1];
activeNode = buttons[1];
buttons[1].events.keydown?.(first);
const afterFirst = describe();
const firstFocusRestored = activeNode === buttons[2] && activeNode !== oldStandard;
const second = { key: 'ArrowRight', preventDefault() { this.prevented = true; }, stopPropagation() {} };
const oldVeteran = buttons[2];
activeNode = buttons[2];
buttons[2].events.keydown?.(second);
const afterSecond = describe();
const secondFocusRestored = activeNode === buttons[0] && activeNode !== oldVeteran;
const home = { key: 'Home', preventDefault() { this.prevented = true; }, stopPropagation() {} };
const oldRookie = buttons[0]; activeNode = oldRookie; buttons[0].events.keydown?.(home);
const afterHome = describe();
const homeFocusRestored = activeNode === buttons[0] && activeNode !== oldRookie;
const end = { key: 'End', preventDefault() { this.prevented = true; }, stopPropagation() {} };
const homeRookie = buttons[0]; activeNode = homeRookie; buttons[0].events.keydown?.(end);
const afterEnd = describe();
const endFocusRestored = activeNode === buttons[2] && activeNode !== homeRookie;
console.log(JSON.stringify({ initial, afterFirst, afterSecond, afterHome, afterEnd, first: { prevented: !!first.prevented, calls: calls.slice(0, 2), focusRestored: firstFocusRestored }, second: { prevented: !!second.prevented, calls: calls.slice(2, 4), focusRestored: secondFocusRestored }, home: !!home.prevented, homeFocus: homeFocusRestored, end: !!end.prevented, endFocus: endFocusRestored }));
''')
    assert [(item["tabIndex"], item["checked"]) for item in out["initial"]] == [(-1, "false"), (0, "true"), (-1, "false")]
    assert [(item["tabIndex"], item["checked"], item["focused"]) for item in out["afterFirst"]] == [
        (-1, "false", None), (-1, "false", None), (0, "true", {"preventScroll": True})]
    assert [(item["tabIndex"], item["checked"], item["focused"]) for item in out["afterSecond"]] == [
        (0, "true", {"preventScroll": True}), (-1, "false", None), (-1, "false", None)]
    assert [(item["tabIndex"], item["checked"]) for item in out["afterHome"]] == [(0, "true"), (-1, "false"), (-1, "false")]
    assert [(item["tabIndex"], item["checked"]) for item in out["afterEnd"]] == [(-1, "false"), (-1, "false"), (0, "true")]
    assert out["first"] == {"prevented": True, "calls": ["veteran", "render"], "focusRestored": True}
    assert out["second"] == {"prevented": True, "calls": ["rookie", "render"], "focusRestored": True}
    assert out["home"] and out["homeFocus"] and out["end"] and out["endFocus"]
