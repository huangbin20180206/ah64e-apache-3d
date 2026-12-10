# -*- coding: utf-8 -*-
"""执行相机源码，覆盖披露、焦点、事件重入和稳定态写入。"""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_camera_disclosure_markup_has_native_toggle_and_controls():
    template = (ROOT / 'src/template.html').read_text(encoding='utf-8')
    assert '<button id="btn-views" type="button"' in template
    assert 'aria-controls="views"' in template
    assert '<div id="views" hidden></div>' in template


HARNESS = r'''
const fs = require('fs'), vm = require('vm'), assert = require('assert/strict');
function setup({ legacy = false, unavailable = false } = {}) {
  const writes = [], events = {}, observers = [];
  let document, mediaCalls = 0, dialog = null;
  class Node {
    constructor(id = '') {
      this.id = id; this.children = []; this.attrs = {}; this.events = {}; this.dataset = {};
      this.className = ''; this._hidden = false; this.tabIndex = -1; this.parentElement = null;
      this.classList = { contains: name => this.className.split(/\s+/).includes(name),
        toggle: (name, on) => { const c = new Set(this.className.split(/\s+/).filter(Boolean));
          if (on) c.add(name); else c.delete(name); this.className = [...c].join(' '); } };
    }
    get hidden() { return this._hidden; }
    set hidden(value) { writes.push([this.id, 'hidden', value]); this._hidden = value; }
    set innerHTML(value) { this.children.forEach(child => { child.parentElement = null; }); this.children = []; }
    appendChild(node) { this.children.push(node); node.parentElement = this; return node; }
    setAttribute(name, value) { writes.push([this.id, name, String(value)]); this.attrs[name] = String(value); }
    getAttribute(name) { return this.attrs[name] ?? null; }
    addEventListener(name, fn) { (this.events[name] ||= []).push(fn); }
    querySelector() { return this.children.find(node => node.attrs['aria-checked'] === 'true') || null; }
    contains(node) { return !!node && (node === this || this.children.some(child => child.contains(node))); }
    closest() { for (let node = this; node; node = node.parentElement) if (node.hidden || node.inert) return node; return null; }
    focus(options) { this.focused = options; document.activeElement = this; }
    scrollIntoView(options) { this.scrolled = options; }
  }
  const body = new Node('body'); body.className = 'app-play sortie-visible';
  const nodes = Object.fromEntries(['views', 'btn-views', 'btn-pause', 'ln-continue', 'pause-dialog', 'session-resume'].map(id => [id, new Node(id)]));
  const bar = nodes.views, toggle = nodes['btn-views'];
  bar._hidden = toggle._hidden = nodes['pause-dialog']._hidden = true;
  for (const node of Object.values(nodes)) body.appendChild(node);
  nodes['pause-dialog'].appendChild(nodes['session-resume']);
  document = { body, activeElement: body, createElement: () => new Node() };
  const media = { matches: true, handlers: [] };
  if (legacy) media.addListener = fn => media.handlers.push(fn);
  else media.addEventListener = (name, fn) => { assert.equal(name, 'change'); media.handlers.push(fn); };
  const calls = [], HOST = { appMode: { mode: 'show' }, uiSession: { paused: false }, dialogs: { top: () => dialog } };
  const PI = Math.PI;
  const controlSource = fs.readFileSync('src/app/50-controls.js', 'utf8');
  const VIEWS = new Function('PI', controlSource.slice(controlSource.indexOf('const VIEWS = ['), controlSource.indexOf('HOST.VIEWS =')) + '; return VIEWS;')(PI);
  const context = { document, HOST, S: { view: 0 }, PI, VIEWS, UI: id => nodes[id] || null,
    orbit: { flyTo(view) { calls.push(view); } }, apache: { root: { rotation: { y: 0 } } }, FLY: { x: 0, z: 0, alt: 10 },
    addEventListener: (name, fn, capture) => { (events[name] ||= []).push({ fn, capture }); },
    getComputedStyle: node => ({ display: node.closest() || (node === bar && body.classList.contains('app-menu')) ? 'none' : 'block', visibility: 'visible' }),
    MutationObserver: class { constructor(fn) { this.fn = fn; observers.push(this); } observe(node, options) { this.node = node; this.options = options; } } };
  if (!unavailable) context.matchMedia = query => { assert.equal(query, '(pointer: coarse)'); mediaCalls++; return media; };
  vm.createContext(context); vm.runInContext(fs.readFileSync('src/app/70-camera.js', 'utf8'), context);
  const run = code => vm.runInContext(code, context);
  run('buildViewBar()');
  const event = key => ({ key, defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, stopImmediatePropagation() { this.stopped = true; } });
  const click = () => toggle.events.click.forEach(fn => fn());
  const sync = () => run('syncViewDisclosure()');
  const changed = () => observers.forEach(observer => observer.fn());
  const pointer = coarse => { media.matches = coarse; media.handlers.forEach(fn => fn({ matches: coarse })); };
  const key = (index, value) => { const e = event(value); bar.children[index].events.keydown.forEach(fn => fn(e)); return e; };
  const escape = () => { const e = event('Escape'); events.keydown.forEach(entry => entry.fn(e)); return e; };
  const state = () => ({ toggle: toggle.hidden, bar: bar.hidden, expanded: toggle.getAttribute('aria-expanded') });
  return { run, nodes, bar, toggle, body, document, media, events, observers, calls, HOST, writes, click, sync, changed, pointer, key, escape, state,
    mediaCalls: () => mediaCalls, setDialog: value => { dialog = value; } };
}
'''


def node_behavior(script):
    result = subprocess.run(['node', '-e', HARNESS + script], cwd=ROOT, capture_output=True,
                            text=True, encoding='utf-8', timeout=30)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def test_disclosure_radio_navigation_uses_all_real_presets_once_and_scrolls():
    out = node_behavior(r'''
const h = setup();
assert.equal(h.bar.children.length, 12);
assert.deepEqual(h.state(), { toggle: false, bar: true, expanded: 'false' });
h.click();
assert.deepEqual(h.state(), { toggle: false, bar: false, expanded: 'true' });
assert.equal(h.document.activeElement, h.bar.children[0]);
for (const [from, key, to] of [[0, 'ArrowLeft', 11], [11, 'Home', 0], [0, 'End', 11], [11, 'ArrowRight', 0], [0, 'ArrowUp', 11], [11, 'ArrowDown', 0]]) {
  const before = h.calls.length, e = h.key(from, key);
  assert.equal(e.defaultPrevented, true); assert.equal(h.calls.length, before + 1);
  assert.equal(h.document.activeElement, h.bar.children[to]);
  assert.deepEqual({ ...h.bar.children[to].scrolled }, { block: 'nearest', inline: 'nearest', behavior: 'instant' });
  assert.equal(h.bar.children.filter(node => node.tabIndex === 0 && node.getAttribute('aria-checked') === 'true').length, 1);
  assert.equal(h.run('S.view'), to);
}
for (const key of ['Enter', ' ']) {
  const before = h.calls.length, e = h.key(0, key);
  assert.equal(e.defaultPrevented, true); assert.equal(h.calls.length, before + 1);
}
assert.equal(h.calls[0].name, '起落架'); assert.equal(h.calls[0].target[1], 10.35);
const sessionSource = fs.readFileSync('src/app/70-sessionui.js', 'utf8');
const pauseStart = sessionSource.indexOf("addEventListener('keydown', e => {", sessionSource.indexOf('// Escape'));
const pauseListener = sessionSource.slice(pauseStart, sessionSource.indexOf('}, true);', pauseStart) + 9);
let pauseOpened = 0; h.HOST.S = { app: 'play' }; h.HOST.camSeq = { active: false };
new Function('addEventListener', 'HOST', 'document', 'open', pauseListener)(
  (name, fn, capture) => h.events[name].push({ fn, capture }), h.HOST, h.document, () => { pauseOpened++; });
const e = h.escape();
assert.equal(e.defaultPrevented, true); assert.equal(e.stopped, true);
assert.equal(h.events.keydown[0].capture, true);
assert.equal(h.document.activeElement, h.toggle); assert.equal(h.bar.hidden, true);
assert.equal(pauseOpened, 0);
assert.equal(h.escape().defaultPrevented, true); assert.equal(pauseOpened, 1);
h.click(); h.click();
assert.equal(h.document.activeElement, h.toggle); assert.equal(h.bar.hidden, true);
console.log(JSON.stringify({ count: h.bar.children.length, calls: h.calls.length }));
''')
    assert out == {'count': 12, 'calls': 8}


def test_media_resize_pause_exit_and_dialog_focus_transitions():
    out = node_behavior(r'''
const h = setup(); h.click();
h.events.resize.forEach(entry => entry.fn()); assert.equal(h.state().expanded, 'true');
h.pointer(false); assert.deepEqual(h.state(), { toggle: true, bar: false, expanded: 'false' });
h.toggle.focus(); h.sync(); assert.equal(h.document.activeElement, h.bar.children[0]);
h.pointer(true); assert.deepEqual(h.state(), { toggle: false, bar: true, expanded: 'false' });
assert.equal(h.document.activeElement, h.toggle);
h.click(); h.body.classList.toggle('session-paused', true); h.HOST.uiSession.paused = true;
h.nodes['pause-dialog'].hidden = false; h.changed();
assert.deepEqual(h.state(), { toggle: true, bar: true, expanded: 'false' });
assert.equal(h.document.activeElement, h.nodes['session-resume']);
h.body.classList.toggle('session-paused', false); h.HOST.uiSession.paused = false;
h.nodes['pause-dialog'].hidden = true; h.changed();
assert.deepEqual(h.state(), { toggle: false, bar: true, expanded: 'false' });
assert.equal(h.document.activeElement, h.toggle);
h.click(); h.setDialog(h.nodes['pause-dialog']);
h.body.classList.toggle('session-paused', true); h.changed();
assert.equal(h.document.activeElement, h.bar.children[0]);
h.nodes['session-resume'].focus(); h.sync(); assert.equal(h.document.activeElement, h.nodes['session-resume']);
h.body.classList.toggle('session-paused', false); h.setDialog(null); h.changed();
h.nodes['session-resume'].focus(); h.setDialog(h.nodes['ln-continue']); h.sync();
assert.equal(h.document.activeElement, h.nodes['session-resume']);
h.setDialog(null); h.sync(); assert.equal(h.document.activeElement, h.toggle);
h.click(); h.toggle.focus(); h.body.classList.toggle('sortie-visible', false); h.changed();
assert.equal(h.document.activeElement, h.bar.children[0]); assert.equal(h.bar.hidden, false);
h.body.classList.toggle('sortie-visible', true); h.changed(); assert.equal(h.state().expanded, 'false');
h.click(); h.body.classList.toggle('app-play', false); h.body.classList.toggle('app-menu', true); h.changed();
assert.equal(h.document.activeElement, h.nodes['ln-continue']); assert.equal(h.bar.hidden, false);
h.body.classList.toggle('app-menu', false); h.body.classList.toggle('app-show', true); h.changed();
assert.deepEqual(h.state(), { toggle: true, bar: false, expanded: 'false' });
assert.equal(h.mediaCalls(), 1);
console.log(JSON.stringify({ mediaCalls: h.mediaCalls() }));
''')
    assert out['mediaCalls'] == 1


def test_reentrant_binding_and_legacy_or_missing_media_support():
    out = node_behavior(r'''
for (const legacy of [false, true]) {
  const h = setup({ legacy });
  h.run('bindViewDisclosure(); buildViewBar(); bindViewDisclosure()');
  assert.equal(h.toggle.events.click.length, 1); assert.equal(h.events.resize.length, 1);
  assert.equal(h.events.keydown.length, 1); assert.equal(h.observers.length, 1);
  assert.equal(h.media.handlers.length, 1); assert.equal(h.mediaCalls(), 1);
  h.click(); h.key(0, 'End'); assert.equal(h.calls.length, 1);
  h.pointer(false); assert.equal(h.toggle.hidden, true);
}
const missing = setup({ unavailable: true });
assert.deepEqual(missing.state(), { toggle: true, bar: false, expanded: 'false' });
assert.equal(missing.escape().defaultPrevented, false);
console.log(JSON.stringify({ compatible: true }));
''')
    assert out['compatible']


def test_stable_sync_has_no_writes_and_repairs_actual_dom_drift():
    out = node_behavior(r'''
const h = setup(), counts = {};
const check = name => { h.writes.length = 0; for (let i = 0; i < 100; i++) h.sync(); counts[name] = h.writes.length; assert.equal(counts[name], 0); };
check('collapsed'); h.click(); check('expanded');
h.toggle.setAttribute('aria-label', '过期'); h.toggle.setAttribute('title', '过期'); h.bar.hidden = true; h.toggle.hidden = true; h.sync();
assert.equal(h.toggle.getAttribute('aria-label'), '收起机位选择'); assert.equal(h.toggle.getAttribute('title'), '收起机位选择');
assert.equal(h.bar.hidden, false); assert.equal(h.toggle.hidden, false); check('repaired');
h.pointer(false); check('desktop');
h.toggle.setAttribute('aria-expanded', 'true'); h.bar.hidden = true; h.sync();
assert.equal(h.toggle.getAttribute('aria-expanded'), 'false'); assert.equal(h.bar.hidden, false);
h.pointer(true); h.body.classList.toggle('session-paused', true); h.changed(); check('paused');
console.log(JSON.stringify(counts));
''')
    assert out == dict.fromkeys(['collapsed', 'expanded', 'repaired', 'desktop', 'paused'], 0)
