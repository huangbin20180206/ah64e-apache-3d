'use strict';
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '../..');
const src = name => fs.readFileSync(path.join(root, 'src/app', name), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));
const binding = src('72-uibind.js');
async function main() {
  const THREE = await import(pathToFileURL(path.join(root, 'src/three.module.min.js')).href);
  function setup() {
    const elements = new Map(), calls = { reload: 0, render: 0 };
    const UI = id => {
      if (!elements.has(id)) elements.set(id, { checked: false, disabled: id === 'chk-rocket', style: {}, children: [],
        classList: { add() {}, remove() {}, toggle() {} }, insertAdjacentHTML() {}, appendChild() {} });
      return elements.get(id);
    };
    const c = { THREE, HOST: {}, UI, S: { mode: 'mission', time: 123, _stability: 1 }, FLY: { state: 'ground' },
      W: { terrainKey: 'desert' }, keys: {}, sortie: { motion: 0 }, fp: null, washfx: null, audio: null,
      rescue: null, arcade: null, music: null, battlefield: null, nightVision: null, enemyAir: null,
      damageSys: null, samvis: null, betty: null, infantry: null, campaign: null, progress: null,
      toast() {}, radioSay() {}, setView() {}, stopSortieCruise() {}, resetNightOps() {}, bindingHint: text => text,
      document: { getElementById: () => null }, G_U: 4.31, rnd: () => .5, PI: Math.PI, TAU: 2 * Math.PI };
    vm.createContext(c);
    for (const file of ['05-config.js', '91-levels.js', '69-operations.js', '60-model.js', '65-weapons.js', '89-resources.js', '70-mission.js', '70-combat.js']) vm.runInContext(src(file), c);
    vm.runInContext('globalThis.RigClass=WeaponRig;globalThis.ApacheClass=Apache;', c);
    const apache = c.apache = Object.assign(Object.create(c.ApacheClass.prototype), { root: new THREE.Group(),
      hellfire: Array.from({ length: 8 }, () => new THREE.Group()), rocketPods: [new THREE.Group()],
      gunParts: [new THREE.Group()], radar: new THREE.Group() });
    apache.root.add(...apache.hellfire, ...apache.rocketPods, ...apache.gunParts, apache.radar);
    const r = c.rig = Object.assign(Object.create(c.RigClass.prototype), { apache, scene: new THREE.Group(),
      gunAmmo: 0, rocketAmmo: 0, hfAmmo: 0, hfList: apache.hellfire, launched: new Set(),
      barrel: apache.gunParts[0], pod: apache.rocketPods[0], muzzle: new THREE.Vector3(),
      rkMuzzles: [new THREE.Vector3(), new THREE.Vector3()], _gt: 0, _rkT: 0, _rkSide: 0,
      _triggers: { state: { gun: false, rocket: false }, set(_s, key, on) { this.state[key] = on; }, clearKey(key) { this.state[key] = false; } },
      tracers: [], flashes: [], flying: [], frags: [], shocks: [], puffs: [],
      rockets: [{ g: new THREE.Group(), life: 0, vel: 0, dir: new THREE.Vector3(), spin: 0, smoke: 0 }],
      _groundH: () => 0, _tracer() {}, _flash() {}, _ejectShell() {}, _puff() {}, explosion() {},
      _updateRicochetTracers() {}, _updateImpactFx() {} });
    r.rockets[0].g.visible = false;
    r.reload = mount => { calls.reload++; c.RigClass.prototype.reload.call(r, mount); };
    for (const key of ['HF_FWD', '_W_MZL', '_W_DIR', '_W_AIM', '_W_TO', '_HF_TO']) c[key] = new THREE.Vector3(0, 0, 1);
    c.targets = { targets: [], totalCount: 1, aliveCount: 1, _heliDmg: 0, applyLayout() {} };
    c.resources = c.HOST.makeResources();
    c.resetScenarioState = () => { c.S._autoTO = false; };
    c.applyOperationSpace = () => {}; c._placeRescue = () => {};
    c.showMissionBriefing = () => calls.render++; c.updateMissionPanel = () => {};
    const startSource = src('70-start.js'), at = startSource.indexOf('  rig.onShot = '); assert.ok(at >= 0);
    vm.runInContext(startSource.slice(at, startSource.indexOf(String.fromCharCode(10), at)).trim(), c);
    c.ck = (id, fn) => { const el = UI(id); el.onchange = () => fn(el.checked); };
    vm.runInContext(binding.slice(binding.indexOf('  const wp = () => {'), binding.indexOf('  // 武备：机炮按住连发')), c);
    c.syncTargetsVis = () => {}; c.HOST.resetScenario = c.resetScenarioState;
    const resetAt = binding.indexOf('  const resetRange = () => {'), resetEnd = binding.indexOf('  // P4-B:', resetAt);
    const modeAt = binding.indexOf('  const setMode = key => {'), modeEnd = binding.indexOf(String.fromCharCode(10) + '  [...modeRow.children]', modeAt);
    c.modeRow = UI('mode-row');
    vm.runInContext(binding.slice(resetAt, resetEnd) + binding.slice(modeAt, modeEnd) + ';globalThis.productionSetMode=setMode;', c);
    const prefs = () => Object.fromEntries(['chk-hellfire', 'chk-rocket', 'chk-gun'].map(id => [id, { checked: UI(id).checked, disabled: UI(id).disabled }]));
    return { c, UI, r, apache, calls, prefs, start: (id, loadout = 'unguided', variant = 'standard') => c.startMission(variant, null, id, { routeId: 'direct', loadoutId: loadout }) };
  }
  const out = { rows: [], exits: [], resupply: [], effective: [] };
  for (const id of ['2-1', '3-1']) {
    const x = setup(), { c, r, UI, apache } = x, original = x.prefs();
    assert.equal(typeof c.HOST.missionPreparation.ammo, 'function', 'effective ammo API exists');
    x.start(id); const expected = [1200, id === '2-1' ? 42 : 44, 0], ammo = () => [r.gunAmmo, r.rocketAmmo, r.hfAmmo];
    assert.deepEqual(ammo(), expected); assert.ok(r.hfList.every(n => !n.visible)); assert.equal(r.launchHf(), false);
    assert.equal(r.barrel.visible, true); assert.equal(r.pod.visible, true);
    assert.deepEqual(plain(c.S._mission._preparationWeaponPreference), original);
    const backup = c.S._mission._preparationWeaponPreference;
    const detached = c.HOST.missionPreparation.ammo(c.S._mission); detached.rocket = 1;
    assert.equal(c.S._mission.preparation.ammo.rocket, expected[1]);
    const fired = r.hfList[0]; r.launched.add(fired);
    for (const trigger of ['chk-hellfire', 'chk-rocket', 'chk-gun', 'chk-radar']) {
      UI('chk-hellfire').checked = true; UI('chk-gun').checked = false; UI('chk-rocket').checked = false; UI(trigger).onchange();
      assert.equal(UI('chk-hellfire').checked, false); assert.equal(UI('chk-gun').checked, true); assert.equal(UI('chk-rocket').checked, true);
      assert.ok(r.hfList.every(n => !n.visible)); assert.equal(r.launchHf(), false); assert.equal(r.barrel.visible, true); assert.equal(r.pod.visible, true);
    }
    c.FLY.state = 'up'; c.beginMission(); const m = c.S._mission;
    assert.deepEqual([m.gun0, m.rk0, m.hf0], expected);
    apache.root.position.y = 10; r.gunOn = true; r.rocketOn = true;
    r.update(.1, { quaternion: new THREE.Quaternion() }, 0, 0); r.gunOn = false; r.rocketOn = false;
    assert.deepEqual(ammo(), [1198, expected[1] - 1, 0]); assert.deepEqual(plain(m.shotsBy), { 1: 2, 2: 1, 3: 0 });
    const shots = m.shotsBy, t0 = m.t0; m.hits = 1;
    c.FLY.state = 'ground'; apache.root.position.y = 0; c.resources.start();
    const reloads = x.calls.reload; c._tickResources(3);
    assert.equal(c.resources.state().resupplied, true); assert.deepEqual(ammo(), expected); assert.equal(x.calls.reload, reloads + 1);
    assert.equal(m.shotsBy, shots); assert.equal(m.t0, t0); assert.equal(m.hits, 1); assert.deepEqual([m.gun0, m.rk0, m.hf0], expected);
    assert.deepEqual(plain(c.missionAmmoUsed(m)), { gun: 2, rk: 1, hf: 0, total: 3 });
    out.rows.push({ id, ammo: ammo(), shots: plain(m.shotsBy), baseline: [m.gun0, m.rk0, m.hf0], usage: plain(c.missionAmmoUsed(m)) });
    c.retryMission(); assert.equal(c.S._mission._preparationWeaponPreference, backup); assert.deepEqual(ammo(), [1200, 38, 8]);
    r.launched.add(fired); fired.visible = false;
    for (const trigger of ['chk-hellfire', 'chk-rocket', 'chk-gun', 'chk-radar']) { UI(trigger).onchange(); assert.equal(fired.visible, false); }
    x.start(id === '2-1' ? '3-1' : '2-1'); assert.equal(c.S._mission._preparationWeaponPreference, backup);
    x.start('2-2'); assert.deepEqual(x.prefs(), original); assert.equal(c.S._mission.preparation, null); out.exits.push('nonPilot-' + id);
  }
  for (const exit of ['reset', 'show', 'train', 'free']) {
    const x = setup(), original = x.prefs(); x.start('2-1'); const old = x.c.S._mission;
    if (exit === 'reset') x.UI('btn-reset-targets').onclick(); else if (exit === 'free') x.c.startMission(); else x.c.productionSetMode(exit);
    assert.deepEqual(x.prefs(), original); assert.equal(old._preparationWeaponPreference, undefined); out.exits.push(exit);
  }
  for (const id of ['2-1', '3-1']) for (const loadout of ['hellfire', 'unguided']) for (const variant of ['standard', 'limited_ammo']) {
    const x = setup(); x.start(id, loadout, variant); const factor = variant === 'limited_ammo' ? .5 : 1;
    const a = [Math.floor(1200 * factor), Math.floor((loadout === 'hellfire' ? 38 : id === '2-1' ? 42 : 44) * factor), loadout === 'hellfire' ? 8 : 0];
    assert.deepEqual([x.r.gunAmmo, x.r.rocketAmmo, x.r.hfAmmo], a); out.effective.push({ id, loadout, variant, ammo: a });
  }
  for (const shortage of ['none', 'gun', 'rocket', 'hellfire', 'fuel', 'damage', 'limited']) {
    const x = setup(); x.start('2-1', shortage === 'hellfire' ? 'hellfire' : 'unguided', shortage === 'limited' ? 'limited_ammo' : 'standard');
    x.c.FLY.state = 'up'; x.c.beginMission(); x.c.FLY.state = 'ground'; x.c.apache.root.position.y = 0;
    if (shortage === 'gun') x.r.gunAmmo--; if (shortage === 'rocket') x.r.rocketAmmo--; if (shortage === 'hellfire') x.r.hfAmmo--;
    if (shortage === 'fuel') x.c.resources.fuel = 99; if (shortage === 'damage') x.c.targets._heliDmg = 1;
    if (shortage === 'limited') { x.r.gunAmmo--; x.c.resources.fuel = 99; }
    x.c._tickResources(.01); assert.equal(x.c.resources.rtbOn, !['none', 'limited'].includes(shortage), shortage);
    out.resupply.push({ shortage, on: x.c.resources.rtbOn });
  }
  const legacy = setup(); legacy.c.S._mission = { variant: 'limited_ammo' }; legacy.UI('chk-hellfire').checked = false;
  legacy.c.applyVariantAmmo(); assert.deepEqual([legacy.r.gunAmmo, legacy.r.rocketAmmo, legacy.r.hfAmmo], [600, 19, 8]);
  assert.ok(legacy.r.hfList.every(n => !n.visible)); out.legacy = true;
  process.stdout.write(JSON.stringify(out));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
