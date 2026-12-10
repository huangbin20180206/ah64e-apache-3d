'use strict';
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
let document, created = 0;
class Element {
  constructor(tag) {
    created++; this.tagName = tag.toUpperCase(); this.children = []; this.parentNode = null;
    this.className = ''; this.dataset = {}; this.attributes = {}; this.listeners = {}; this.scrollTop = 0;
    this.textContent = ''; this.checked = false; this.disabled = false; this.tabIndex = -1;
    this.classList = { contains: name => this.className.split(/\s+/).includes(name),
      add: name => { if (!this.classList.contains(name)) this.className += ' ' + name; },
      remove: name => { this.className = this.className.split(/\s+/).filter(x => x !== name).join(' '); },
      toggle: (name, value) => { if (value) this.classList.add(name); else this.classList.remove(name); } };
  }
  setAttribute(key, value) { this.attributes[key] = String(value); }
  appendChild(child) { child.remove(); child.parentNode = this; this.children.push(child); return child; }
  append(...children) { children.forEach(child => this.appendChild(child)); }
  prepend(child) { this.appendChild(child); this.children.unshift(this.children.pop()); }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(x => x !== this); this.parentNode = null; }
  contains(node) { return this === node || this.children.some(child => child.contains(node)); }
  set innerHTML(value) {
    if (this.contains(document.activeElement)) document.activeElement = document.body;
    this.children.forEach(child => { child.parentNode = null; }); this.children = []; this._html = value; this.scrollTop = 0;
  }
  get innerHTML() { return this._html || ''; }
  querySelectorAll(selector) {
    const matches = (el, part) => {
      const tag = part.match(/^[a-z]+/i);
      if (tag && el.tagName !== tag[0].toUpperCase()) return false;
      for (const match of part.matchAll(/\.([\w-]+)/g)) if (!el.classList.contains(match[1])) return false;
      for (const match of part.matchAll(/\[([\w-]+)(?:=["']?([^"'\]]+)["']?)?\]/g)) {
        const value = match[1].startsWith('data-') ? el.dataset[match[1].slice(5)] : el[match[1]] ?? el.attributes[match[1]];
        if (match[2] == null ? value == null : String(value) !== match[2]) return false;
      }
      return true;
    };
    return this.children.flatMap(child => [child, ...child.querySelectorAll('*')])
      .filter(el => selector.split(',').some(part => matches(el, part.trim())));
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); }
  dispatch(type, extra = {}) {
    const event = { type, target: this, stopped: false, defaultPrevented: false,
      stopPropagation() { this.stopped = true; }, preventDefault() { this.defaultPrevented = true; }, ...extra };
    for (let el = this; el; el = event.stopped ? null : el.parentNode) for (const handler of el.listeners[type] || []) handler(event);
    return event;
  }
  focus() { document.activeElement = this; }
}
document = { createElement: tag => new Element(tag), querySelector: () => null };
document.body = new Element('body'); document.activeElement = document.body;
const panel = new Element('div'), body = new Element('div'), title = new Element('div');
document.body.append(panel); panel.append(body); panel.classList.add('show'); panel.classList.add('briefing');
const HOST = {}, UI = id => ({ mission: panel, 'mission-body': body, 'mission-title': title }[id] || null);
const context = { document, UI, HOST };
vm.runInNewContext(fs.readFileSync(path.join(root, 'src/app/70-operationui.js'), 'utf8'), context);
const ui = HOST.operationUI, level = { id: '2-1', name: '测试', intro: '', layout: { units: [{ type: 'tank' }, { type: 'tank' }] } };
let preparation = { routeId: 'direct', loadoutId: 'unguided', ammo: { gun: 1200, rocket: 42, hellfire: 0 } };
let effective = { gun: 600, rocket: 21, hellfire: 0 }, calls = [];
const render = () => ui.briefing(level, {}, preparation, false, (routeId, loadoutId) => { calls.push([routeId, loadoutId]); return true; }, effective);
render();
let box = body.querySelector('.mission-preparation');
assert.ok(box, 'production briefing must render preparation controls');
const groups = box.querySelectorAll('fieldset'), radios = box.querySelectorAll('input');
assert.equal(groups.length, 2); assert.deepEqual(groups.map(group => group.querySelectorAll('input').length), [2, 2]);
assert.deepEqual(radios.map(input => [input.type, input.name, input.value, input.checked, input.disabled]), [
  ['radio', 'mission-prep-route', 'direct', true, false], ['radio', 'mission-prep-route', 'flank', false, false],
  ['radio', 'mission-prep-loadout', 'hellfire', false, false], ['radio', 'mission-prep-loadout', 'unguided', true, false] ]);
radios[1].checked = true; radios[1].dispatch('change');
radios[2].checked = true; radios[2].dispatch('change');
radios[2].checked = false; radios[2].dispatch('change');
assert.deepEqual(calls, [['flank', 'unguided'], ['direct', 'hellfire']]);
const text = el => el.textContent + el.children.map(text).join(' ');
const summary = text(box); assert.match(summary, /机炮\s*600/); assert.match(summary, /火箭\s*21/); assert.match(summary, /地狱火\s*0/);
assert.match(summary, /2\s*辆.*2.*\+4/); assert.match(summary, /更长/); assert.match(summary, /不保证.*防空/);
const semantics = { groups: groups.length, radios: radios.length, callbacks: calls, summary };
let leaked = 0; for (const name of ['pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchmove', 'touchend', 'touchcancel', 'keydown', 'keyup', 'keypress']) document.body.addEventListener(name, () => leaked++);
const events = Object.keys(document.body.listeners).map(name => ({ name, ...radios[1].dispatch(name, { key: 'ArrowRight' }) }));
assert.equal(leaked, 0); assert.ok(events.every(event => !event.defaultPrevented));
const beforeCreate = created; ui.syncPreparationLock(true); ui.syncPreparationLock(true);
assert.equal(created, beforeCreate); assert.equal(body.querySelector('.mission-preparation'), box);
assert.ok(radios.every(input => input.disabled)); radios[1].dispatch('change'); assert.equal(calls.length, 2);
ui.syncPreparationLock(false); assert.ok(radios.every(input => !input.disabled));
radios[1].focus(); body.scrollTop = 67; panel.scrollTop = 83; render();
assert.notEqual(body.querySelector('.mission-preparation'), box); box = body.querySelector('.mission-preparation');
assert.equal(body.querySelectorAll('.mission-preparation').length, 1);
assert.equal(document.activeElement.name, 'mission-prep-route'); assert.equal(document.activeElement.value, 'flank');
assert.equal(body.scrollTop, 67); assert.equal(panel.scrollTop, 83);
const saved = ui.capturePreparationState(); saved.focus.value = 'removed-option'; ui.restorePreparationState(saved);
assert.equal(document.activeElement, box);
ui.briefing({ ...level, id: '3-1' }, {}, preparation, false, () => false, { gun: 1200, rocket: 44, hellfire: 0 });
assert.match(text(body), /3\s*辆.*2.*\+6/); assert.match(text(body), /火箭\s*44/);
const rejected = body.querySelectorAll('input'); rejected[1].checked = true; rejected[1].dispatch('change');
assert.equal(rejected[0].checked, true); assert.equal(rejected[1].checked, false);
render(); box = body.querySelector('.mission-preparation');
const missionSource = fs.readFileSync(path.join(root, 'src/app/70-mission.js'), 'utf8');
function functionSource(name) {
  const start = missionSource.indexOf('function ' + name + '('), end = missionSource.indexOf('\n}', start);
  assert.ok(start >= 0 && end > start); return missionSource.slice(start, end + 2);
}
const m = { variant: 'standard', preparation, deployment: {}, phase: 'briefing' };
Object.assign(context, { S: { _mission: m }, targets: {}, missionVariant: () => ({ goal: '测试' }),
  missionDisplayName: () => '测试', _missionLevel: () => level, _levelListHtml: () => '', TRAIN_HINT: {},
  fmtMissionTime: String, missionTimeout: () => 360, GUN: { AMMO: 1200 }, ROCKET: { AMMO: 38 } });
let locked = false, ammoReads = 0; HOST.missionPreparation = { locked: () => locked, update: () => true, ammo: value => { assert.equal(value, m); ammoReads++; return effective; } };
vm.runInNewContext(functionSource('renderBriefing') + '\n' + functionSource('updateMissionPanel') + '\nthis.render = renderBriefing; this.tick = updateMissionPanel;', context);
box.querySelectorAll('input')[3].focus(); body.scrollTop = 91; panel.scrollTop = 103;
context.render(); assert.equal(ammoReads, 1);
assert.equal(document.activeElement.name, 'mission-prep-loadout'); assert.equal(document.activeElement.value, 'unguided');
assert.equal(body.scrollTop, 91); assert.equal(panel.scrollTop, 103);
const stableBox = body.querySelector('.mission-preparation'), count = created;
locked = true; context.tick(); assert.ok(stableBox.querySelectorAll('input').every(input => input.disabled));
locked = false; context.tick(); assert.ok(stableBox.querySelectorAll('input').every(input => !input.disabled));
m.frozen = true; locked = true; context.tick(); assert.ok(stableBox.querySelectorAll('input').every(input => input.disabled));
assert.equal(created, count);
m.frozen = false; m.variant = 'limited_ammo'; context.render();
assert.ok(!body.innerHTML.includes('（减半）'), 'pilot has one canonical ammo summary');
assert.match(text(body), /火箭\s*21/);
// 执行真正 toggleFly 的两个起飞入口，观察写状态后的同周期禁用。
const bindingSource = fs.readFileSync(path.join(root, 'src/app/72-uibind.js'), 'utf8');
const flyStart = bindingSource.indexOf('  const toggleFly = () => {');
const flyEnd = bindingSource.indexOf("  UI('btn-fly').onclick = toggleFly;", flyStart);
assert.ok(flyStart >= 0 && flyEnd > flyStart);
const FLY = { state: 'ground', MIN_SPIN: .92 }; Object.assign(context, { FLY, appState: { mode: 'play' },
  setRun: on => { context.S.running = on; }, toast() {}, syncFlyText() {} });
context.S.mode = 'mission';
HOST.missionPreparation.locked = () => FLY.state !== 'ground' || !!context.S._autoTO;
vm.runInNewContext(bindingSource.slice(flyStart, flyEnd) + '\nthis.launch = toggleFly;', context);
const launchEvidence = [];
for (const spin of [0, 1]) {
  context.S._autoTO = false; context.S.running = spin === 1; context.S.spin = spin; FLY.state = 'ground';
  ui.syncPreparationLock(false); const before = body.querySelector('.mission-preparation');
  context.launch(); assert.ok(body.querySelectorAll('input').every(input => input.disabled));
  assert.equal(body.querySelector('.mission-preparation'), before);
  launchEvidence.push({ autoTO: !!context.S._autoTO, state: FLY.state, disabled: true });
}
ui.briefing({ id: '2-2' }, {}); assert.equal(body.querySelector('.mission-preparation'), null); assert.equal(panel.classList.contains('has-preparation'), false);
ui.briefing(level, {}, preparation, true, undefined, effective); assert.ok(body.querySelectorAll('input').every(input => input.disabled));
ui.result(level, {}); assert.equal(body.querySelector('.mission-preparation'), null);
// 真实过场事务必须在返回前更新准备锁，不能等0.5秒面板刷新。
const cutSource = fs.readFileSync(path.join(root, 'src/app/82-cutscene.js'), 'utf8');
function cutFunction(name) {
  const start = cutSource.indexOf('function ' + name + '('), end = cutSource.indexOf('\n}', start);
  assert.ok(start >= 0 && end > start); return cutSource.slice(start, end + 2);
}
const cutscene = { on: false, t: 0, bars: null, sub: null, reason: '', step: 'idle' };
const cutStateStart = cutSource.indexOf('HOST.cutsceneState = {');
const cutStateEnd = cutSource.indexOf('\n};', cutStateStart) + 3;
Object.assign(context, { cutscene, performance: { now: () => 100 }, requestAnimationFrame: () => 1,
  cancelAnimationFrame() {}, cutTick() {}, buildMissionTour: () => ({ list: [] }), hideBriefingModal() {}, setView() {} });
document.getElementById = UI;
HOST.operations = { supportsPreparation: () => true };
HOST.camSeq = { owner: null, request(owner) { if (this.owner) return false; this.owner = owner; return true; },
  release(owner) { if (this.owner === owner) this.owner = null; } };
m.variant = 'standard'; m.deployment.home = { x: 0, z: 0, alt: 0, yaw: 0 }; m.levelId = '2-1';
context.S._autoTO = false; FLY.state = 'ground';
vm.runInNewContext(functionSource('missionPreparationLocked') + '\n' + functionSource('beginMission') + '\n'
  + ['computeMissionCoords', 'applyMissionSpawn', 'cutStart', 'cutEnd', 'cutCancel'].map(cutFunction).join('\n')
  + '\n' + cutSource.slice(cutStateStart, cutStateEnd)
  + '\nthis.cutEnd = cutEnd; this.preparationLocked = missionPreparationLocked;', context);
HOST.missionPreparation.locked = context.preparationLocked;
render(); const cutBox = body.querySelector('.mission-preparation'), cutInputs = cutBox.querySelectorAll('input');
cutInputs[3].focus(); body.scrollTop = 131; panel.scrollTop = 0;
const cutChecked = cutInputs.map(input => input.checked), cutFocus = document.activeElement;
const assertCutState = expected => {
  assert.equal(HOST.missionPreparation.locked(), expected);
  assert.equal(body.querySelector('.mission-preparation'), cutBox);
  assert.deepEqual(cutInputs.map(input => input.checked), cutChecked);
  assert.ok(cutInputs.every(input => input.disabled === expected), 'cutscene transaction must synchronously update native radio disabled');
  assert.equal(document.activeElement, cutFocus); assert.equal(body.scrollTop, 131); assert.equal(panel.scrollTop, 0);
  assert.match(text(cutBox.querySelector('.preparation-status')), expected ? /已锁定/ : /地面准备/);
};
const cutEvidence = [];
for (const [round, ending] of [[41, 'done'], [42, 'skip'], [43, 'cancel']]) {
  assert.equal(HOST.cutsceneState.maybe('mission', round), true);
  assert.equal(cutscene.on, true); assert.equal(HOST.camSeq.owner, 'cutscene'); assertCutState(true);
  if (ending === 'cancel') HOST.cutsceneState.cancel(); else context.cutEnd(ending === 'skip');
  assert.equal(cutscene.on, false); assert.equal(HOST.camSeq.owner, null); assertCutState(false);
  cutEvidence.push({ ending, synchronousStart: true, synchronousEnd: true, stableDOM: true });
}
// 首次被其它相机owner拒绝，后续真实maybe重试获锁时也必须立即禁用。
HOST.camSeq.owner = 'cinematic'; assert.equal(HOST.cutsceneState.maybe('mission', 44), false);
HOST.camSeq.release('cinematic'); assert.equal(HOST.cutsceneState.maybe('mission', 44), true); assertCutState(true);
HOST.cutsceneState.cancel(); assertCutState(false);
// 结束后仍因任务阶段/冻结锁定时，不可盲目解锁。
for (const state of ['active', 'frozen']) {
  HOST.cutsceneState.start('mission'); assertCutState(true);
  m.phase = state === 'active' ? 'active' : 'briefing'; m.frozen = state === 'frozen';
  context.cutEnd(false); assert.equal(cutscene.on, false); assert.equal(HOST.camSeq.owner, null); assertCutState(true);
  m.phase = 'briefing'; m.frozen = false; ui.syncPreparationLock(HOST.missionPreparation.locked()); assertCutState(false);
}
// 非试点没有准备DOM，以及旧宿主无UI/无同步方法时，过场仍正常启动结束。
ui.briefing({ id: '2-2' }, {}); m.preparation = null;
HOST.cutsceneState.start('mission'); context.cutEnd(false);
assert.equal(body.querySelector('.mission-preparation'), null); assert.equal(HOST.camSeq.owner, null);
m.preparation = preparation;
for (const legacyUI of [undefined, {}]) {
  HOST.operationUI = legacyUI; assert.equal(HOST.cutsceneState.start('mission'), true);
  HOST.cutsceneState.cancel(); assert.equal(cutscene.on, false); assert.equal(HOST.camSeq.owner, null);
  assert.equal(HOST.cutsceneState.start('mission'), true); context.cutEnd(false); assert.equal(cutscene.on, false);
}
HOST.operationUI = ui;
render(); ui.clear(); assert.equal(body.querySelector('.mission-preparation'), null);
process.stdout.write(JSON.stringify({ semantics, isolation: { leaked, preservesDefault: events.every(event => !event.defaultPrevented) },
  focus: { directRender: true, missionRender: true, scroll: [91, 103], fallback: true },
  lock: { stableDOM: true, frozen: true, transition: true }, launch: launchEvidence, cutscene: cutEvidence,
  cutsceneCompatibility: { nonpilot: true, missingUI: true, missingSync: true, finalStateLock: true },
  cleanup: true, effectiveAmmoReads: ammoReads }));
