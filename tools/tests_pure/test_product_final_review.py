# -*- coding: utf-8 -*-
"""最终产品审查：执行生产源码验证交互边界。"""
import json
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]


def node_json(script):
    result = subprocess.run(['node', '-e', script], cwd=ROOT, capture_output=True,
                            text=True, encoding='utf-8', timeout=30)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def test_explicit_preview_reveals_only_single_column():
    out = node_json(r'''
const fs = require('fs');
const source = fs.readFileSync('src/app/70-play.js', 'utf8');
const handler = source.match(/for \(const button of box.querySelectorAll\('\.lm-preview-btn'\)\) button.onclick = \(\) => \{([\s\S]*?)\n  \};/)[1];
const helpers = source.match(/function revealLevelPreview\([\s\S]*?\n\}/);
const css = fs.readFileSync('src/styles/product.css', 'utf8');
let narrow = true;
const calls = [], button = { dataset: { preview: '5-5' } }, playState = {};
const heading = { tabIndex: 0, focus(options) { calls.push(['focus', options]); }, scrollIntoView(options) { calls.push(['scroll', options]); } };
const box = { scrollTop: 73, querySelector(selector) { return selector === '.lm-cols' ? { scrollTop: 19 } : heading; } };
const matchMedia = query => { if (!css.includes('@media' + query)) throw Error('媒体条件未与CSS一致'); return { matches: narrow }; };
const compact = source.match(/const levelMapCompactQuery = ([^;]+);/)[0];
const fn = new Function('box','button','playState','renderLevelPreview','matchMedia', compact + (helpers ? helpers[0] : '') + '\n' + handler);
fn(box,button,playState,() => calls.push(['render']),matchMedia);
const mobile = calls.splice(0); narrow = false;
fn(box,button,playState,() => calls.push(['render']),matchMedia);
console.log(JSON.stringify({ mobile, desktop: calls, selected: playState.preview, tabIndex: heading.tabIndex }));
''')
    assert [item[0] for item in out['mobile']] == ['render', 'focus', 'scroll']
    assert out['mobile'][1][1] == {'preventScroll': True}
    assert out['desktop'] == [['render']]
    assert out['selected'] == '5-5'
    assert out['tabIndex'] == -1


def test_preview_return_restores_source_scroll_and_hidden_save_focus():
    out = node_json(r'''
const fs = require('fs'), source = fs.readFileSync('src/app/70-play.js', 'utf8');
const extract = name => source.match(new RegExp('function ' + name + '\\([\\s\\S]*?\n\\}'))[0];
let active, scrolls = [];
const node = id => ({ id, visible: true, dataset: { preview: id }, focus(options) { active = this; this.options = options; },
  scrollIntoView(options) { scrolls.push([id, options]); } });
const origin = node('1-1'), search = node('search'), manage = node('manage'), save = node('export'), cols = { scrollTop: 0 };
const box = { scrollTop: 999, contains: () => true, querySelectorAll: () => [origin],
  querySelector: key => ({ '#lm-search': search, '.lm-cols': cols, '.lm-sb-manage': manage, '.lm-sb-export': save })[key] };
const document = { get activeElement() { return active; } };
const state = { previewOrigin: { id: '1-1', mapScroll: 123.5, listScroll: 19 } }, media = { matches: true };
const api = new Function('UI','playState','levelMapVisible','document','levelMapMedia',
  extract('returnToLevelList') + extract('syncLevelMapMedia') + ';return {back:returnToLevelList,resize:syncLevelMapMedia};')(
  () => box, state, el => !!el?.visible, document, media);
api.back(); const restored = { focus: active.id, map: box.scrollTop, list: cols.scrollTop, options: active.options };
origin.visible = false; api.back(); const fallback = { focus: active.id, scrolls };
save.visible = false; active = save; api.resize(); const compact = active.id;
search.focus(); api.resize(); const valid = active.id;
manage.visible = false; save.visible = true; media.matches = false; active = manage; api.resize();
console.log(JSON.stringify({ restored, fallback, compact, valid, desktop: active.id }));
''')
    assert out['restored'] == {'focus': '1-1', 'map': 123.5, 'list': 19, 'options': {'preventScroll': True}}
    assert out['fallback'] == {'focus': 'search', 'scrolls': [['search', {'block': 'nearest', 'behavior': 'auto'}]]}
    assert (out['compact'], out['valid'], out['desktop']) == ('manage', 'search', 'export')


@pytest.mark.parametrize('api,fallback,success', [
    ('success', 'false', True), ('reject', 'true', True),
    ('reject', 'false', False), ('missing', 'throw', False),
    ('missing', 'false', False), ('missing', 'true', True),
])
def test_save_copy_reports_actual_result(api, fallback, success):
    out = node_json(r'''
const fs = require('fs');
const source = fs.readFileSync('src/app/70-play.js','utf8');
const fn = source.match(/function openSaveModal\([\s\S]*?\n\}/)[0];
const messages = []; let selected = false, focused = false, commands = 0;
const nodes = new Map();
const UI = id => { if (!nodes.has(id)) nodes.set(id, { style: {}, value: '', select() { selected = true; }, focus() { focused = true; } }); return nodes.get(id); };
const mode = MODE;
const navigator = mode.api === 'missing' ? {} : { clipboard: { writeText: () => mode.api === 'success' ? Promise.resolve() : Promise.reject(Error('拒绝')) } };
const document = { execCommand() { commands++; if (mode.fallback === 'throw') throw Error('复制异常'); return mode.fallback === 'true'; } };
const HOST = {};
new Function('UI','progress','navigator','document','HOST','toast', fn + '; openSaveModal("export");')(UI,{ exportCode: () => '存档' },navigator,document,HOST,message => messages.push(message));
(async () => { await UI('sm-btn-copy').onclick(); await new Promise(resolve => setImmediate(resolve)); console.log(JSON.stringify({ messages, selected, focused, commands })); })();
'''.replace('MODE', json.dumps({'api': api, 'fallback': fallback})))
    assert len(out['messages']) == 1
    assert ('手动复制' not in out['messages'][0]) is success
    assert ('已复制' in out['messages'][0]) is success
    if api != 'success':
        assert out['selected'] and out['focused']
        assert out['commands'] == 1


def test_knowledge_navigation_respects_pause_dialog_and_editing():
    out = node_json(r'''
const fs = require('fs'), source = fs.readFileSync('src/app/70-appmode.js','utf8');
const binding = source.slice(source.indexOf('if (!window._knowKeyBound)'), source.indexOf('function buildKnowList'));
const appState = { mode: 'show', tab: 'know', know: 0 }, calls = [];
let listener, paused = true, modal = null;
const HOST = { uiSession: { get paused() { return paused; } }, dialogs: { top: () => modal } };
new Function('window','appState','HOST','addEventListener','focusKnow','KNOW_CARDS',binding)({},appState,HOST,(_, fn) => listener = fn,i => calls.push(i),[1,2,3]);
function press(target = { tagName: 'DIV' }) { listener({ key: 'ArrowRight', target, preventDefault() { calls.push('prevent'); } }); }
press(); paused = false; modal = {}; press(); modal = null;
for (const tagName of ['INPUT','TEXTAREA','SELECT']) press({ tagName });
press({ tagName: 'DIV', isContentEditable: true });
const blocked = calls.splice(0); press();
console.log(JSON.stringify({ blocked, active: calls }));
''')
    assert out['blocked'] == []
    assert out['active'] == ['prevent', 1]


def test_menu_cancels_existing_camera_flight_before_assigning_view():
    out = node_json(r'''
const fs = require('fs'), source = fs.readFileSync('src/app/70-appmode.js','utf8');
const fn = source.match(/function setAppMode\([\s\S]*?\n\}/)[0];
let fly = { dist: 2 }; const assigned = [];
const orbit = { tTheta: 1, tPhi: 1, get fly() { return fly; }, set fly(v) { fly = v; assigned.push('cancel'); } };
let distance = 7; Object.defineProperty(orbit,'tDist',{ get() { return distance; }, set(v) { assigned.push(fly ? 'old-flight' : 'new-view'); distance = v; } });
const HOST = {}, S = { app: 'show', mode: 'show' }, appState = { mode: 'show' };
const document = { body: { classList: { toggle() {} } } };
new Function('APP_MODES','appState','syncShowTabPanel','S','orbit','HOST','UI','document','hideLevelMap','fp','labelInfo','updateLauncherProgress','setTimeout','location','history',fn + '; setAppMode("menu");')(['menu','show','play','all'],appState,() => {},S,orbit,HOST,() => null,document,() => {},null,null,() => {},() => {},{ hash: '', pathname: '/', search: '' },{});
console.log(JSON.stringify({ fly, distance, assigned, auto: orbit.auto }));
''')
    assert out == {'fly': None, 'distance': 40, 'assigned': ['cancel', 'new-view'], 'auto': True}
