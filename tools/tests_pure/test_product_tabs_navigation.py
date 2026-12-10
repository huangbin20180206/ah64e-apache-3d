# -*- coding: utf-8 -*-
"""展示分页真实源码的初始语义、选中同步与键盘导航回归。"""
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

def test_show_tabs_have_one_tab_stop_and_sync_selection_with_sections():
    script = r'''
const fs = require('fs');
const template = fs.readFileSync('src/template.html', 'utf8');
const source = fs.readFileSync('src/app/70-appmode.js', 'utf8');
const tabs = [...template.matchAll(/<div class="ptab[^"]*" data-tab="([^"]+)" role="tab"([^>]*)>/g)]
  .map(match => ({ tab: match[1], attrs: match[2] }));
class Node {
  constructor(tab) { this.dataset = { tab }; this.className = tab === 'fly' ? 'ptab on' : 'ptab'; this.attrs = {}; this.handlers = {}; this.focusCount = 0; }
  classList = { toggle: (name, on) => {
    const values = new Set(this.className.split(/\s+/).filter(Boolean));
    if (on) values.add(name); else values.delete(name); this.className = [...values].join(' ');
  } };
  setAttribute(name, value) { this.attrs[name] = String(value); }
  removeAttribute(name) { delete this.attrs[name]; }
  addEventListener(name, fn) { this.handlers[name] = fn; }
  focus() { this.focusCount++; document.activeElement = this; }
}
const tabNodes = ['fly','body','env','arm','know'].map(tab => new Node(tab));
const sections = ['play','fly','body','env','arm','know'].map(tab => ({ dataset: { tab }, className: '', classList: { toggle(name, on) { this.owner.className = on ? name : ''; } } }));
for (const sec of sections) sec.classList.owner = sec;
const tabpanel = { attrs: {}, setAttribute(name, value) { this.attrs[name] = String(value); }, removeAttribute(name) { delete this.attrs[name]; } };
const document = { activeElement: null, querySelectorAll(selector) { return selector === '#ptabs .ptab' ? tabNodes : selector === '#panel .sec' ? sections : []; },
  querySelector(selector) { const match = /data-tab="([^"]+)"/.exec(selector); return tabNodes.find(node => node.dataset.tab === (match && match[1])) || null; } };
const appState = { tab: 'fly', mode: 'show' }, panel = { scrollTop: 99 };
const UI = id => id === 'panel' ? panel : id === 'show-tabpanel' ? tabpanel : null;
const panelStart = template.indexOf('<div id="show-tabpanel">');
const panelEnd = template.indexOf('\n  </div>\n</div>\n\n<div id="specs"', panelStart);
const allSections = [...template.matchAll(/<div class="sec"/g)].length;
const panelSections = panelStart >= 0 && panelEnd > panelStart ? [...template.slice(panelStart, panelEnd).matchAll(/<div class="sec"/g)].length : -1;
const syncStart = source.indexOf('function syncShowTabPanel(');
if (syncStart < 0) throw new Error('syncShowTabPanel is missing');
const syncSource = source.slice(syncStart, source.indexOf('function setShowTab(', syncStart));
const setStart = source.indexOf('function setShowTab(');
const setSource = source.slice(setStart, source.indexOf('function _kItem(', setStart));
const api = new Function('document','appState','SHOW_TABS','UI', syncSource + setSource + '; return { setShowTab, syncShowTabPanel };')(document, appState, ['fly','body','env','arm','know'], UI);
const { setShowTab, syncShowTabPanel } = api;
const bindStart = source.indexOf("  for (const t of document.querySelectorAll('#ptabs .ptab'))", source.indexOf('function appModeInit()'));
const bindEnd = source.indexOf("  for (const c of document.querySelectorAll('#launcher .ln-card'))", bindStart);
const bindCode = source.slice(bindStart, bindEnd);
new Function('document','setShowTab','SHOW_TABS','appState', bindCode)(document, setShowTab, ['fly','body','env','arm','know'], appState);
setShowTab('fly');
const state = () => tabNodes.map(node => ({ tab: node.dataset.tab, selected: node.attrs['aria-selected'] || null, tabIndex: node.tabIndex, on: node.className.split(' ').includes('on') }));
const tabStop = () => tabNodes.filter(node => node.tabIndex === 0).length;
const initial = state();
const initialTabStop = tabStop();
const initialPanel = { role: tabpanel.attrs.role || null, labelledby: tabpanel.attrs['aria-labelledby'] || null };
tabNodes[0].handlers.keydown({ key: 'ArrowLeft', preventDefault() {}, stopPropagation() {} });
const left = { active: document.activeElement && document.activeElement.dataset.tab, state: state(), labelledby: tabpanel.attrs['aria-labelledby'] || null };
tabNodes.find(node => node.dataset.tab === 'body').onclick();
const clicked = { state: state(), tabStop: tabStop(), visible: sections.map(section => ({ tab: section.dataset.tab, on: section.className === 'tab-on' })), scrollTop: panel.scrollTop, labelledby: tabpanel.attrs['aria-labelledby'] || null };
const nonShowPanels = {};
for (const mode of ['menu', 'play', 'all']) { appState.mode = mode; syncShowTabPanel(); nonShowPanels[mode] = { role: tabpanel.attrs.role || null, labelledby: tabpanel.attrs['aria-labelledby'] || null }; }
appState.mode = 'show'; syncShowTabPanel();
const returnedPanel = { role: tabpanel.attrs.role || null, labelledby: tabpanel.attrs['aria-labelledby'] || null };
const modeStart = source.indexOf('function setAppMode(');
const modeEnd = source.indexOf('function appModeInit(', modeStart);
const modeSource = source.slice(modeStart, modeEnd);
console.log(JSON.stringify({ tabs, allSections, panelSections, initial, initialTabStop, initialPanel, left, clicked, nonShowPanels, returnedPanel, modeUpdatesPanel: modeSource.includes('appState.mode = m;\n  syncShowTabPanel();') }));
'''
    result = subprocess.run(['node', '-e', script], cwd=ROOT, capture_output=True, text=True, encoding='utf-8', timeout=30)
    assert result.returncode == 0, result.stderr
    out = json.loads(result.stdout)
    assert [item['tab'] for item in out['tabs']] == ['fly', 'body', 'env', 'arm', 'know']
    assert all(re.search(r'id="ptab-' + item['tab'] + r'"', item['attrs']) for item in out['tabs'])
    assert all('aria-controls="show-tabpanel"' in item['attrs'] for item in out['tabs'])
    assert 'id="show-tabpanel"' in Path(ROOT / 'src/template.html').read_text(encoding='utf-8')
    assert out['panelSections'] == out['allSections'] and out['panelSections'] > 0
    assert all(('aria-selected="true"' if item['tab'] == 'fly' else 'aria-selected="false"') in item['attrs'] for item in out['tabs'])
    assert all(('tabindex="0"' if item['tab'] == 'fly' else 'tabindex="-1"') in item['attrs'] for item in out['tabs'])
    assert out['initialTabStop'] == 1
    assert out['initialPanel'] == {'role': 'tabpanel', 'labelledby': 'ptab-fly'}
    assert out['left']['active'] == 'know'
    assert out['left']['labelledby'] == 'ptab-know'
    assert [(item['selected'], item['tabIndex'], item['on']) for item in out['left']['state']] == [
        ('false', -1, False), ('false', -1, False), ('false', -1, False), ('false', -1, False), ('true', 0, True)]
    assert out['clicked']['tabStop'] == 1
    assert [(item['selected'], item['tabIndex'], item['on']) for item in out['clicked']['state']] == [
        ('false', -1, False), ('true', 0, True), ('false', -1, False), ('false', -1, False), ('false', -1, False)]
    assert [item['tab'] for item in out['clicked']['visible'] if item['on']] == ['body']
    assert out['clicked']['scrollTop'] == 0
    assert out['clicked']['labelledby'] == 'ptab-body'
    assert out['nonShowPanels'] == {mode: {'role': None, 'labelledby': None} for mode in ('menu', 'play', 'all')}
    assert out['returnedPanel'] == {'role': 'tabpanel', 'labelledby': 'ptab-body'}
    assert out['modeUpdatesPanel']
