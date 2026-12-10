"""真实初始化和暂停开关共同驱动动态偏好；自处理机位键不重复click。"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def run_node(script):
    result = subprocess.run(['node', '-e', script], cwd=ROOT, capture_output=True,
                            text=True, encoding='utf-8', timeout=30)
    assert result.returncode == 0, result.stdout + result.stderr


def test_system_motion_initialization_and_manual_restore():
    run_node(r"""
const fs = require('node:fs'), assert = require('node:assert/strict');
const ui = fs.readFileSync('src/app/72-uibind.js', 'utf8');
const session = fs.readFileSync('src/app/70-sessionui.js', 'utf8');
const initial = ui.slice(ui.indexOf('  // Phase 2-A5：prefers-reduced-motion'), ui.lastIndexOf('\n}'));
const manual = session.slice(session.indexOf("    const motion = UI('session-motion');"), session.indexOf('    HOST.notifications.subscribe(renderMessages);'));
for (const systemReduce of [false, true]) {
  const classes = new Set(), events = [], nodes = {};
  const UI = id => nodes[id] ||= { checked: true, listeners: {},
    addEventListener(type, fn) { this.listeners[type] = fn; },
    dispatchEvent(event) { events.push([id, event.type, this.checked]); } };
  const document = { body: { classList: { add: name => classes.add(name),
    toggle(name, on) { on ? classes.add(name) : classes.delete(name); } } } };
  const S = { vib: true, _shake: 3, _flash: 2, _slowmo: 1 }, orbit = { auto: true }, composer = {};
  new Function('UI', 'S', 'orbit', 'composer', 'document', 'matchMedia', initial)
    (UI, S, orbit, composer, document, () => ({ matches: systemReduce }));
  assert.equal(!!S._reducedMotion, systemReduce); assert.equal(classes.has('reduced-motion'), systemReduce);
  if (systemReduce) {
    assert.equal(S.vib, false); assert.equal(orbit.auto, false);
    assert.equal(composer.grain, 0); assert.equal(composer.chroma, 0);
  }
  new Function('HOST', 'UI', 'document', 'Event', 'toast', manual)({ S }, UI, document, class { constructor(type) { this.type = type; } }, () => {});
  const motion = UI('session-motion');
  motion.checked = false; motion.listeners.change();
  assert.equal(S._reducedMotion, false); assert.equal(classes.has('reduced-motion'), false);
  assert.equal(UI('chk-vib').checked, true);
  motion.checked = true; motion.listeners.change();
  assert.equal(S._reducedMotion, true); assert.equal(classes.has('reduced-motion'), true);
  assert.equal(S._shake + S._flash + S._slowmo, 0); assert.equal(UI('chk-auto').checked, false);
  motion.checked = false; motion.listeners.change();
  assert.equal(S._reducedMotion, false); assert.equal(classes.has('reduced-motion'), false);
}
""")


def test_a11y_respects_owned_activation_without_leaking_space():
    run_node(r"""
const fs = require('node:fs'), assert = require('node:assert/strict');
const source = fs.readFileSync('src/app/72-uibind.js', 'utf8');
const fn = source.match(/function enhanceA11y\([^]*?\n\}/)[0];
let clicks = 0; const attrs = {}, listeners = {};
const chip = { dataset: {}, classList: { contains: () => false },
  getAttribute: k => attrs[k], setAttribute(k, v) { attrs[k] = v; }, hasAttribute: k => k in attrs,
  addEventListener(k, fn) { listeners[k] = fn; }, click() { clicks++; } };
new Function('document', 'MutationObserver', fn + ';enhanceA11y();')
  ({ querySelectorAll: () => [chip] }, class { observe() {} });
for (const key of ['Enter', ' ']) {
  let stops = 0, prevents = 0;
  const event = { key, defaultPrevented: true, stopPropagation() { stops++; }, preventDefault() { prevents++; } };
  listeners.keydown(event); assert.equal(clicks, 0); assert.equal(stops, 1); assert.equal(prevents, 0);
  event.defaultPrevented = false; listeners.keydown(event);
  assert.equal(clicks, 1); assert.equal(stops, 2); assert.equal(prevents, 1); clicks = 0;
}
""")
