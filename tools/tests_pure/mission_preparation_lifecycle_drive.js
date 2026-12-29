'use strict';
// Production lifecycle with actual reload and nonempty scene/DOM/enemy boundaries.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const source = name => fs.readFileSync(path.join(root, 'src/app', name), 'utf8');
const calls = { reset: 0, space: 0, reload: 0, render: 0, weapons: 0 };
const elements = new Map();
const UI = id => {
  if (!elements.has(id)) elements.set(id, { checked: false, disabled: false, style: {}, textContent: '',
    classList: { add() {}, remove() {}, toggle() {} } });
  return elements.get(id);
};
const cutscene = { on: false, isOn() { return this.on; }, cancel() { this.on = false; }, maybe() {} };
const c = { HOST: { cutsceneState: cutscene }, S: { time: 123, _mission: null },
  FLY: { state: 'ground' }, UI, W: { terrainKey: 'desert', scene: { objects: [1] } },
  fp: null, washfx: null, audio: null, arcade: null, music: null, apache: { setWeapons() { calls.weapons++; } },
  battlefield: null, nightVision: null, targets: { targets: [{ alive: true }], aliveCount: 1, applyLayout() {} },
  enemyAir: { units: [{ on: true }], spawn() {} }, rescue: { state: 'waiting', resetRound() {} },
  resources: { fuel: 91, rtbT: .2 }, toast() {}, appState: { mode: 'play' }, bindingHint: text => text,
};
vm.createContext(c);
for (const file of ['05-config.js', '91-levels.js', '69-operations.js', '65-weapons.js', '70-mission.js']) vm.runInContext(source(file), c);
const reload = vm.runInContext('WeaponRig.prototype.reload', c);
const resetFireCycle = vm.runInContext('WeaponRig.prototype._resetFireCycle', c);
c.rig = { launched: new Set(), hfList: [{ visible: true }], gunAmmo: 0, rocketAmmo: 0, hfAmmo: 0,
  _resetFireCycle: resetFireCycle,
  reload(mount) { calls.reload++; reload.call(this, mount); } };
c.resetScenarioState = () => { calls.reset++; c.S._autoTO = false; };
c.applyOperationSpace = () => calls.space++;
c.showMissionBriefing = () => calls.render++;
c._placeRescue = () => {};
assert.ok(c.HOST.missionPreparation, 'production preparation lifecycle API must exist');
const clear = () => Object.keys(calls).forEach(k => { calls[k] = 0; });
const start = (id, choice) => c.startMission('standard', null, id, choice);
const values = () => { const m = c.S._mission, p = m.preparation; return [m.levelId, p.routeId, p.loadoutId, p.ammo.gun, p.ammo.rocket, p.ammo.hellfire]; };
const identities = () => [c.W, c.W.scene, c.targets, c.targets.targets, c.targets.targets[0], c.enemyAir, c.enemyAir.units,
  c.enemyAir.units[0], c.rescue, c.resources, c.HOST.cutsceneState, c.S._mission, c.S._mission.deployment,
  c.S._mission.shotsBy, c.S._mission._preparationWeaponPreference, c.rig, c.rig.hfList, c.rig.launched,
  ...['chk-hellfire', 'chk-rocket', 'chk-gun'].map(UI)];
const state = () => JSON.stringify({ mission: c.S._mission, ammo: [c.rig.gunAmmo, c.rig.rocketAmmo, c.rig.hfAmmo],
  nodes: c.rig.hfList, launched: [...c.rig.launched], controls: [...elements].map(([id, el]) => [id, el.checked, el.disabled]),
  resources: c.resources, enemies: [c.targets.targets, c.enemyAir.units], rescue: c.rescue, round: c.S._missionRound,
  time: c.S.time, fly: c.FLY, camera: c.HOST.camSeq, cutscene: c.HOST.cutsceneState });
const assertReferences = before => before.forEach((ref, index) => assert.equal(identities()[index], ref));
const out = {};
start('2-1'); out.initial = values();
start('3-1', { routeId: 'flank', loadoutId: 'unguided' }); out.explicit = values();
start('2-1');
const m = c.S._mission, d = m.deployment, refs = identities();
m.t0 = 17; m.hits = 3; m.shotsBy[1] = 2;
const round = c.S._missionRound, home = d.home, rally = d.rally, oldRoute = d.route;
const ammoBefore = [c.rig.gunAmmo, c.rig.rocketAmmo, c.rig.hfAmmo];
const worldBefore = JSON.stringify([c.W, c.resources, c.targets.targets, c.enemyAir.units, c.rescue, cutscene]);
clear(); assert.equal(c.HOST.missionPreparation.update('flank', 'hellfire'), true);
assertReferences(refs); assert.equal(m.t0, 17); assert.equal(m.hits, 3); assert.equal(m.shotsBy[1], 2);
assert.equal(c.S._missionRound, round); assert.equal(d.home, home); assert.equal(d.rally, rally);
assert.notEqual(d.route, oldRoute); assert.notEqual(d.route, m.preparation.route); assert.notEqual(d.route[0], m.preparation.route[0]);
assert.deepEqual([c.rig.gunAmmo, c.rig.rocketAmmo, c.rig.hfAmmo], ammoBefore);
assert.equal(JSON.stringify([c.W, c.resources, c.targets.targets, c.enemyAir.units, c.rescue, cutscene]), worldBefore);
assert.deepEqual(calls, { reset: 0, space: 0, reload: 0, render: 1, weapons: 1 }); out.routeIdentity = true;
const p = m.preparation, route = d.route; clear();
assert.equal(c.HOST.missionPreparation.update('flank', 'hellfire'), true); assert.equal(m.preparation, p); assert.equal(d.route, route);
assert.ok(Object.values(calls).every(n => n === 0)); out.noop = true;
assert.equal(c.HOST.missionPreparation.update('flank', 'unguided'), true);
assert.equal(calls.reload, 1); assert.equal(calls.weapons, 1); assert.deepEqual([c.rig.gunAmmo, c.rig.rocketAmmo, c.rig.hfAmmo], [1200, 42, 0]); out.loadoutApplied = true;
out.locked = [];
for (const name of ['up', 'hover', 'down', 'active', 'frozen', 'done', 'failed', 'returnLanded', 'camera', 'cutscene', 'badRoute', 'badLoadout']) {
  c.FLY.state = 'ground'; m.phase = 'briefing'; m.frozen = false; c.HOST.camSeq = null; cutscene.on = false;
  if (['up', 'hover', 'down'].includes(name)) c.FLY.state = name;
  if (['active', 'done', 'failed'].includes(name)) m.phase = name;
  if (name === 'frozen') m.frozen = true;
  if (name === 'returnLanded') { m.phase = 'active'; m.returning = true; }
  if (name === 'camera') c.HOST.camSeq = { owner: 'tour' };
  if (name === 'cutscene') cutscene.on = true;
  const before = state(), beforeRefs = identities(), preparation = m.preparation, routeBefore = d.route; clear();
  const accepted = c.HOST.missionPreparation.update(name === 'badRoute' ? 'invalid' : 'direct', name === 'badLoadout' ? 'invalid' : 'hellfire');
  assert.equal(accepted, false, name); assert.equal(state(), before, name); assertReferences(beforeRefs);
  assert.equal(m.preparation, preparation); assert.equal(d.route, routeBefore); assert.ok(Object.values(calls).every(n => n === 0), name); out.locked.push(name);
}
c.HOST.camSeq = null; cutscene.on = false; c.FLY.state = 'ground'; m.phase = 'briefing'; m.frozen = false;
// Invoke production direct-up and pending-auto-takeoff UI transactions, including setRun.
const binding = source('72-uibind.js'), runAt = binding.indexOf('  const setRun = on => {');
const launchEnd = binding.indexOf('  const ck = ', runAt);
c.btnStart = UI('btn-start'); c.syncFlyText = () => {};
vm.runInContext(binding.slice(runAt, launchEnd), c);
c.S.running = true; c.S.spin = 1; c.FLY.MIN_SPIN = .92;
UI('btn-fly').onclick(); assert.equal(c.FLY.state, 'up'); assert.equal(m.phase, 'briefing');
assert.equal(c.HOST.missionPreparation.locked(), true); assert.equal(c.HOST.missionPreparation.update('direct', 'hellfire'), false); out.launch = true;
c.FLY.state = 'ground'; c.S.mode = 'mission'; c.S.running = false; c.S.spin = 0;
UI('btn-fly').onclick(); assert.equal(c.S.running, true); assert.equal(c.S._autoTO, true); assert.equal(c.FLY.state, 'ground');
const beforePending = state(), pendingRefs = identities(); clear();
assert.equal(c.HOST.missionPreparation.locked(), true); assert.equal(c.HOST.missionPreparation.update('direct', 'hellfire'), false);
assert.equal(state(), beforePending); assertReferences(pendingRefs); assert.ok(Object.values(calls).every(n => n === 0)); out.pendingLaunch = true;
c.retryMission(); out.retry = values();
out.defaults = [];
for (const id of ['2-1', '3-1', '2-1']) { start(id); out.defaults.push(values()); c.HOST.missionPreparation.update('flank', 'unguided'); }
start('2-2'); assert.equal(c.S._mission.preparation, null); assert.equal(c.HOST.missionPreparation.update('direct', 'hellfire'), false);
c.S._mission = null; assert.equal(c.HOST.missionPreparation.locked(), true); out.nonPilot = true;
process.stdout.write(JSON.stringify(out));
