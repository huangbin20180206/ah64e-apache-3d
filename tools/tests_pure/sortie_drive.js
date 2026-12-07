// 执行实际航线、飞行与完整结算源码；UI与声音仅作为无副作用输出端。
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const read = n => fs.readFileSync(path.join(root, 'src/app', n), 'utf8');
const source = read('70-sortie.js'), mission = read('70-mission.js');
const failures = [], results = []; let passed = 0;
function check(name, fn) { try { const evidence = fn(); passed++; results.push({ name, evidence }); } catch (e) { failures.push({ name, error: e.message }); } }
const cut = (text, begin, end) => text.slice(text.indexOf(begin), text.indexOf(end, text.indexOf(begin)));
function harness(opts = {}) {
  const nodes = {}, cls = { add() {}, remove() {}, toggle() {} };
  const UI = id => nodes[id] || (nodes[id] = { hidden: false, style: {}, classList: cls, setAttribute() {}, insertAdjacentHTML() {} });
  const HOST = { groundHeightAt: opts.ground || (() => 0), isGameplayInputBlocked: () => !!HOST.blocked };
  const S = { time: 0, spin: 1, app: 'play', _mission: { phase: 'briefing', variant: 'standard', hits: 0,
    deployment: { training: false, returnRequired: true, cruiseSpeed: 36, home: { x: 0, z: 0 }, rally: { x: 0, z: 720 }, center: { x: 0, z: 1030 } } } };
  if (opts.deployment) S._mission.deployment = opts.deployment;
  const keys = {}, rig = { gunAmmo: 100, rocketAmmo: 10, hfAmmo: 8, gunOn: false, rocketOn: false };
  const document = { hidden: false, body: { classList: cls } }, rescue = { state: 'idle' }, counters = { complete: 0 };
  const fp = { active: false, exitNormalized() { this.active = false; } };
  const scope = { HOST, S, keys, rig, document, rescue, fp, UI, playState: { mapOpen: false },
    targets: { _heliDmg: 0, targets: [], totalCount: 0, aliveCount: 0 }, narrative: null, scenery: null, W: {},
    toast() {}, radioSay() {}, setView() {}, updateMissionPanel() {},
    U2M: 2.27, GROUND_PITCH: -.08, GROUND_PITCH_COMP: -.2444, clamp: (x, a, b) => Math.max(a, Math.min(b, x)),
    campaign: null, resources: null, arcade: null, betty: null, music: null, progress: null,
    MISSION_VARIANTS: { standard: {}, timed_rescue: {} }, AIRSUP_KILLS: 6,
    missionAmmoUsed: () => ({ gun: 0, rk: 0, hf: 0, total: 0 }), missionRating: () => 'S',
    missionVariant: () => ({ name: '测试任务' }), fmtMissionTime: String, _missionLevel: () => null,
    _appendDebrief() { counters.complete++; }, _seadObjectiveDone: () => true, course: null };
  const core = [read('45-flight.js'), source,
    cut(mission, 'function missionScoredTime(', '// 注：原'),
    cut(mission, 'function variantGoalMet(', '// ---- P5-G4 战报'),
    cut(mission, 'function beginMission()', '// P6：重试'),
    ';return {FLY,sortie,toggleSortieCruise,updateSortieCruise,updateSortieNav,sortieAwaitReturn,completeMission,flyUpdate};'].join(String.fromCharCode(10));
  const api = new Function(...Object.keys(scope), core)(...Object.values(scope));
  Object.assign(api.FLY, { state: 'hover', x: 0, z: 0, alt: 14, yaw: 0, userAlt: null });
  const tick = (dt = 1 / 30) => { S.time += dt; api.updateSortieCruise(dt); api.flyUpdate(dt); api.updateSortieNav(dt); };
  return { ...scope, ...api, counters, tick };
}
check('实际巡航连续到达集结点', () => {
  const h = harness(); h.toggleSortieCruise(); let last = 0, maxStep = 0;
  for (let i = 0; i < 90 * 30 && h.sortie.on; i++) { h.tick(); maxStep = Math.max(maxStep, h.FLY.z - last); last = h.FLY.z; }
  assert.equal(h.sortie.on, false); assert.equal(h.S._mission.rallyReached, true); assert.equal(h.FLY.z, 720);
  assert.ok(maxStep <= 1.21, '逐帧位移不可瞬移'); return { seconds: h.S.time, maxStep };
});
check('机炮火箭及键盘操纵即时接管', () => {
  for (const type of ['gunOn', 'rocketOn', 'arrowup', 'a', 'pageup']) {
    const h = harness(); h.toggleSortieCruise(); h.tick();
    if (type.endsWith('On')) h.rig[type] = true; else h.keys[type] = true;
    const z = h.FLY.z; h.tick(); assert.equal(h.sortie.on, false, type); assert.equal(h.FLY.z, z); assert.equal(h.FLY.auto, false);
  }
});
check('后台菜单与第一人称中止航线', () => {
  for (const mode of ['hidden', 'blocked', 'fp']) {
    const h = harness(); h.toggleSortieCruise();
    if (mode === 'hidden') h.document.hidden = true; if (mode === 'blocked') h.HOST.blocked = true; if (mode === 'fp') h.fp.active = true;
    h.tick(); assert.equal(h.sortie.on, false, mode);
  }
});
check('返航连续稳定1.5秒且唯一结算', () => {
  const h = harness(); h.S._mission.phase = 'active'; h.S._mission.t0 = 0;
  h.completeMission(); assert.equal(h.S._mission.returning, true); assert.equal(h.counters.complete, 0); h.FLY.alt = 3;
  for (let i = 0; i < 44; i++) { h.tick(); h.completeMission(); } assert.equal(h.counters.complete, 0);
  h.FLY.x = 10; h.tick(); h.completeMission(); assert.equal(h.sortie.homeStable, 0); h.FLY.x = 0; h.tick();
  for (let i = 0; i < 47; i++) { h.tick(); h.completeMission(); }
  assert.equal(h.counters.complete, 1); assert.equal(h.S._mission.frozen, true);
  for (let i = 0; i < 10; i++) h.completeMission(); assert.equal(h.counters.complete, 1);
});
check('无部署旧任务兼容', () => {
  const h = harness(); delete h.S._mission.deployment; h.toggleSortieCruise(); assert.equal(h.sortie.on, false);
  h.completeMission(); h.completeMission(); assert.equal(h.counters.complete, 1);
});
check('携带幸存者可提前返航医疗点', () => {
  const h = harness(); h.FLY.z = 1000; h.rescue.state = 'aboard'; h.toggleSortieCruise(); assert.equal(h.sortie.returning, true);
  for (let i = 0; i < 150 * 30 && h.sortie.on; i++) h.tick();
  assert.equal(h.sortie.on, false); assert.equal(h.FLY.z, 0); assert.ok(h.FLY.alt < 4);
  assert.equal(h.rescue.state, 'aboard', '巡航不得伪造送达'); return { seconds: h.S.time, alt: h.FLY.alt };
});
check('途中返航接管后导航仍指向友军坪', () => {
  const h = harness(); h.FLY.z = 100; h.HOST.sortie.returnHome(); h.tick();
  h.keys.arrowleft = true; h.tick(); h.keys.arrowleft = false;
  h.updateSortieNav(.2);
  assert.equal(h.sortie.on, false);
  assert.equal(h.S._mission._homeRequested, true);
  assert.match(h.UI('sortie-status').textContent, /^返航 · 友军起降区/);
  assert.equal(h.UI('sortie-cruise').textContent, '返航补给');
});
check('地形前视先爬升再跨越宽高台', () => {
  const ground = (x, z) => z > 250 && z < 400 ? 42 : 0, h = harness({ ground }); h.toggleSortieCruise(); let clearance = Infinity;
  for (let i = 0; i < 100 * 30 && h.sortie.on; i++) { h.tick(); if (h.FLY.z > 250 && h.FLY.z < 400) clearance = Math.min(clearance, h.FLY.alt - 42); }
  assert.ok(clearance >= 3); assert.equal(h.S._mission.rallyReached, true); return { minClearance: clearance };
});
check('真实战斗部署航程与返航覆盖', () => {
  const registry = {};
  new Function('HOST', 'BASE_C', read('69-operations.js'))(registry, { x: 0, z: 75 });
  new Function('HOST', read('91-levels.js'))(registry);
  const journeys = [];
  for (const level of registry.levels.list) {
    const d = registry.operations.make(level); if (d.training) continue;
    const outbound = harness({ deployment: d }); outbound.toggleSortieCruise();
    for (let i = 0; i < 180 * 30 && outbound.sortie.on; i++) outbound.tick();
    assert.equal(outbound.sortie.on, false, level.id + '出航未完成');
    assert.ok(Math.hypot(outbound.FLY.x - d.rally.x, outbound.FLY.z - d.rally.z) < .001);
    const inbound = harness({ deployment: d });
    Object.assign(inbound.FLY, { x: d.center.x, z: d.center.z, alt: 26 });
    inbound.S._mission.returning = true; inbound.toggleSortieCruise();
    for (let i = 0; i < 180 * 30 && inbound.sortie.on; i++) inbound.tick();
    assert.equal(inbound.sortie.on, false, level.id + '返航未完成');
    assert.ok(Math.hypot(inbound.FLY.x - d.home.x, inbound.FLY.z - d.home.z) < .001);
    const approachU = Math.hypot(d.center.x - d.rally.x, d.center.z - d.rally.z);
    journeys.push({ level: level.id, approachU: +approachU.toFixed(2),
      outboundSeconds: +outbound.S.time.toFixed(2), manualApproachSeconds: +(approachU / 7).toFixed(2),
      inboundSeconds: +inbound.S.time.toFixed(2),
      noncombatSeconds: +(outbound.S.time + approachU / 7 + inbound.S.time + 1.5).toFixed(2) });
  }
  assert.equal(journeys.length, 14);
  return { terrain: 'flat', manualSpeed: 7, route: 'home→rally→center→rally→home', journeys };
});
console.log(JSON.stringify({ passed, failed: failures.length, failures, results })); if (failures.length) process.exitCode = 1;
