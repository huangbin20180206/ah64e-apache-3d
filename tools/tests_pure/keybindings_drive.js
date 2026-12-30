// ============================================================
// keybindings_drive.js — 键盘映射纯逻辑驱动器
// ============================================================
'use strict';
const fs = require('fs');
const path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'app', '96-keybindings.js'), 'utf8');
const HOST = new Function(fs.readFileSync(path.join(__dirname, '..', '..', 'src/app/01-host.js'), 'utf8') + '\nreturn HOST;')();
new Function('HOST', SRC)(HOST);
const store = { value: null, getItem() { return this.value; }, setItem(k, v) { this.value = v; } };
const m = HOST.makeKeyBindings({ storage: store });
const test = process.argv[2];
if (test === 'defaults') {
  console.log(JSON.stringify({ rotor: m.get('rotor'), takeoff: m.get('takeoff'), forward: m.get('forward'), gun: m.get('gun'), count: m.list().length, label: m.display('rotor') }));
} else if (test === 'rebind') {
  const a = m.bind('gun', 'KeyM');
  const out = { a, gun: m.get('gun'), oldIntercepted: m.isInterceptedCode('KeyG'), newIntercepted: m.isInterceptedCode('KeyM'), action: m.actionForCode('KeyM') };
  out.reloaded = HOST.makeKeyBindings({ storage: store }).get('gun');
  console.log(JSON.stringify(out));
} else if (test === 'conflict') {
  console.log(JSON.stringify({ result: m.bind('gun', 'KeyX'), gun: m.get('gun'), rocket: m.get('rocket') }));
} else if (test === 'reset') {
  m.bind('gun', 'KeyM'); m.reset();
  console.log(JSON.stringify({ gun: m.get('gun'), oldIntercepted: m.isInterceptedCode('KeyG'), newIntercepted: m.isInterceptedCode('KeyM') }));
} else if (test === 'capture') {
  const started = m.beginCapture('takeoff'); const before = m.isCapturing(); m.finishCapture();
  console.log(JSON.stringify({ started, before, after: m.isCapturing(), captured: m.captureAction() }));
} else if (test === 'released-flight') {
  const before = m.isReleasedFlightCode('KeyR');
  m.bind('climb', 'BracketLeft');
  console.log(JSON.stringify({ before, released: m.isReleasedFlightCode('KeyR'), custom: m.isReleasedFlightCode('BracketLeft'), forward: m.isReleasedFlightCode('KeyW') }));
} else if (test === 'storage-error') {
  const broken = HOST.makeKeyBindings({ storage: { getItem() { return null; }, setItem() { throw new Error('quota'); } } });
  const bound = broken.bind('gun', 'KeyM'); broken.beginCapture('gun'); broken.reset();
  console.log(JSON.stringify({ applied: bound.ok, persisted: bound.persisted, capture: broken.isCapturing(), gun: broken.get('gun') }));
} else if (test === 'format-hint') {
  m.bind('gun', 'KeyM'); m.bind('rocket', 'KeyG'); m.bind('gun', 'KeyX'); m.bind('rotor', 'Digit1');
  console.log(JSON.stringify({ text: m.formatHint('按空格启动，G/X 开火，W/S 前后；FPV FLIR M230 AH64 KeyG _G G2 保留'), empty: m.formatHint(null) }));
} else if (test === 'keycard-layout') {
  const source = fs.readFileSync(path.join(__dirname, '..', '..', 'src/app/73-keycard.js'), 'utf8');
  const kbHost = { keyBindings: m };
  const layout = new Function('HOST', 'addEventListener', source + '\nreturn _kcBindingLayout;')(kbHost, () => {});
  const defaults = layout();
  m.bind('gun', 'KeyM'); m.bind('rocket', 'KeyG'); m.bind('takeoff', 'BracketLeft'); m.bind('fpv', 'KeyH'); m.bind('forward', 'ArrowUp');
  console.log(JSON.stringify({ defaults, custom: layout() }));
} else if (!['input-focus', 'arrow-binding', 'capture-release', 'capture-modifiers', 'physical-key', 'capture-held', 'radar-chaff'].includes(test)) { console.error('unknown case'); process.exit(2); }

// 执行实际事件处理代码，验证焦点和输入路由，无需浏览器。
function inputHarness() {
  const handlers = {}, elements = new Map();
  let focused = null;
  const element = (id = '') => ({ id, tagName: 'DIV', dataset: {}, children: [],
    classList: { add() {}, remove() {}, contains() { return false; } },
    setAttribute() {}, append(...items) { this.children.push(...items); }, appendChild(item) { this.children.push(item); },
    focus() { focused = this.dataset.keybinding || this.id; },
    querySelector(selector) { const match = selector.match(/data-keybinding="([^"]+)"/); return match ? this.children.map(row => row.children[1]).find(button => button.dataset.keybinding === match[1]) : null; } });
  const UI = id => { if (!elements.has(id)) elements.set(id, element(id)); return elements.get(id); };
  Object.defineProperty(UI('keybind-list'), 'innerHTML', { set() { this.children = []; focused = null; } });
  const document = { hidden: false, pointerLockElement: null, querySelectorAll() { return []; }, addEventListener() {}, createElement(tag) { const el = element(); el.tagName = tag.toUpperCase(); return el; } };
  const addEventListener = (name, fn, capture) => { (handlers[name] ||= []).push({ fn, capture: !!capture }); };
  const fp = { active: true, pitchKeys: 0 }, actions = { heat: 0, radarChaff: 0 }, rig = { gunOn: false, rocketOn: false,
    setTrigger(source, weapon, on) { this[weapon + 'On'] = on; } };
  const orbit = { releases: 0, releaseInput() { this.releases++; } };
  const envHost = { keyBindings: HOST.makeKeyBindings({ storage: store }), makeHeldInputs: HOST.makeHeldInputs };
  const fpSource = fs.readFileSync(path.join(__dirname, '..', '..', 'src/app/46-fpview.js'), 'utf8');
  const keys = new Function('HOST', 'addEventListener', 'document', fpSource.slice(fpSource.indexOf('HOST.flightInput ='), fpSource.indexOf('// 最短角差')) + '\nreturn keys;')(envHost, addEventListener, document);
  const uiSource = fs.readFileSync(path.join(__dirname, '..', '..', 'src/app/72-uibind.js'), 'utf8');
  const start = uiSource.indexOf('  // PC 键位：'), end = uiSource.indexOf('  // 第一人称：指针锁定');
  new Function('HOST', 'UI', 'document', 'addEventListener', 'fp', 'rig', 'VIEWS', 'toast', 'gunBtn', 'rkBtn', 'gamepad', 'orbit', 'actChaff', 'actRadarChaff', uiSource.slice(start, end))(envHost, UI, document, addEventListener, fp, rig, [], () => {}, element(), element(), null, orbit, () => actions.heat++, () => actions.radarChaff++);
  const pitchStart = uiSource.indexOf('  const _pitchKey ='), pitchEnd = uiSource.indexOf("  addEventListener('mousedown'", pitchStart);
  new Function('HOST', 'fp', 'addEventListener', uiSource.slice(pitchStart, pitchEnd))(envHost, fp, addEventListener);
  const emit = (name, args = {}) => {
    const event = Object.assign({ code: 'KeyW', key: 'w', target: { tagName: 'CANVAS' }, preventDefault() {}, stopImmediatePropagation() { this.stopped = true; } }, args);
    for (const listener of [...(handlers[name] || [])].sort((a,b) => b.capture - a.capture)) { listener.fn(event); if (event.stopped) break; }
  };
  const capture = action => UI('keybind-list').querySelector('[data-keybinding="' + action + '"]').onclick();
  return { emit, capture, keys, rig, fp, orbit, model: envHost.keyBindings, focus: () => focused, UI, actions };
}
if (test === 'input-focus') {
  const h = inputHarness(); h.emit('keydown', { target: { tagName: 'INPUT' } }); const text = !!h.keys.w;
  h.emit('keydown', { ctrlKey: true }); const modifier = !!h.keys.w;
  h.emit('keydown'); h.rig.gunOn = true; h.fp.pitchKeys = -1;
  h.emit('focusin', { target: { tagName: 'INPUT' } });
  console.log(JSON.stringify({ text, modifier, focusedFlight: !!h.keys.w, focusedGun: h.rig.gunOn, focusedPitch: h.fp.pitchKeys }));
} else if (test === 'arrow-binding') {
  const h = inputHarness(); h.model.bind('gun', 'ArrowUp'); h.emit('keydown', { code: 'ArrowUp', key: 'ArrowUp' });
  console.log(JSON.stringify({ gun: h.rig.gunOn, pitch: h.fp.pitchKeys }));
} else if (test === 'capture-release') {
  const h = inputHarness(); h.rig.gunOn = true; h.rig.rocketOn = true; h.fp.pitchKeys = -1; h.capture('gun');
  const stopped = { gun: h.rig.gunOn, rocket: h.rig.rocketOn, pitch: h.fp.pitchKeys };
  h.emit('keydown', { code: 'KeyM', key: 'm' }); console.log(JSON.stringify({ stopped, focused: h.focus() }));
} else if (test === 'capture-modifiers') {
  const h = inputHarness(); h.capture('gun');
  h.emit('keydown', { code: 'ShiftLeft', key: 'Shift' });
  h.emit('keydown', { code: 'KeyM', key: 'm', repeat: true });
  console.log(JSON.stringify({ capture: h.model.isCapturing(), gun: h.model.get('gun') }));
} else if (test === 'physical-key') {
  const h = inputHarness(); h.emit('keydown', { code: 'KeyG', key: 'п' });
  const down = h.rig.gunOn; h.emit('keyup', { code: 'KeyG', key: 'п' });
  console.log(JSON.stringify({ down, up: h.rig.gunOn }));
} else if (test === 'capture-held') {
  const h = inputHarness();
  const press = (code, key, repeat = false) => h.emit('keydown', { code, key, repeat });
  const up = (code, key) => h.emit('keyup', { code, key });
  h.capture('gun'); press('KeyM', 'm'); press('KeyM', 'm', true);
  const capturedGun = h.rig.gunOn;
  up('KeyM', 'm'); press('KeyM', 'm'); const freshGun = h.rig.gunOn; up('KeyM', 'm');
  h.capture('forward'); press('KeyP', 'p'); press('KeyP', 'p', true); const capturedFlight = !!h.keys.w;
  up('KeyP', 'p'); press('KeyP', 'p'); const freshFlight = !!h.keys.w; up('KeyP', 'p');
  h.capture('gun'); press('KeyG', 'g'); h.UI('btn-keybind-reset').onclick();
  press('KeyG', 'g', true); const afterReset = h.rig.gunOn; up('KeyG', 'g');
  h.capture('gun'); press('KeyM', 'm'); const releasesBeforeBlur = h.orbit.releases;
  h.emit('blur');
  require('assert').strictEqual(h.orbit.releases, releasesBeforeBlur + 1, '公共失焦释放必须清理环绕手势');
  press('KeyM', 'm', true); const afterBlur = h.rig.gunOn;
  // 失焦时可能收不到 keyup；下一次非重复 keydown 代表新的物理按压。
  press('KeyM', 'm'); const freshAfterBlur = h.rig.gunOn; up('KeyM', 'm');
  h.capture('gun'); press('Escape', 'Escape'); press('KeyM', 'm'); const afterCancel = h.rig.gunOn; up('KeyM', 'm');
  h.capture('gun'); press('KeyX', 'x'); press('KeyX', 'x', true); const afterConflict = h.rig.rocketOn;
  up('KeyX', 'x'); press('KeyX', 'x'); const freshRocket = h.rig.rocketOn; up('KeyX', 'x');
  console.log(JSON.stringify({ capturedGun, freshGun, capturedFlight, freshFlight, afterReset, afterBlur, freshAfterBlur, afterCancel, afterConflict, freshRocket }));
} else if (test === 'radar-chaff') {
  const h = inputHarness();
  h.emit('keydown', { code: 'Semicolon', key: ';' });
  h.emit('keyup', { code: 'Semicolon', key: ';' });
  h.emit('keydown', { code: 'KeyJ', key: 'j' });
  console.log(JSON.stringify({ radarChaff: h.actions.radarChaff, heat: h.actions.heat }));
}
