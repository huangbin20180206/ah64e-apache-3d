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
    ';return {FLY,sortie,toggleSortieCruise,updateSortieCruise,updateSortieNav,sortieAwaitReturn,completeMission,flyUpdate,sortieDesiredAltitude,sortiePointReached,sortieRemainingRoute};'].join(String.fromCharCode(10));
  const api = new Function(...Object.keys(scope), core)(...Object.values(scope));
  Object.assign(api.FLY, { state: 'hover', x: 0, z: 0, alt: 14, yaw: 0, userAlt: null });
  const tick = (dt = 1 / 30) => { S.time += dt; api.updateSortieCruise(dt); api.flyUpdate(dt); api.updateSortieNav(dt); };
  return { ...scope, ...api, counters, tick };
}
check('有向侧向路线严格保留未到端点', () => {
  const h = harness(), d = { home: { x: 0, z: 0 }, rally: { x: 100, z: 100 }, route: [
    { x: 0, z: 0, alt: 26 }, { x: 0, z: 100, alt: 26 }, { x: 100, z: 100, alt: 26 }] };
  const before = JSON.stringify(d), coords = (p, back) => h.sortieRemainingRoute(d, back, p).map(q => [q.x, q.z, q.alt]);
  assert.deepEqual(coords({ x: 150, z: 100, alt: 26 }, true), [[100, 100, 26], [0, 100, 26], [0, 0, 3]]);
  assert.deepEqual(coords({ x: 100, z: 150, alt: 26 }, false), [[100, 100, 26]]);
  assert.deepEqual(coords({ x: 0, z: 130, alt: 26 }, false), [[0, 100, 26], [100, 100, 26]]);
  assert.deepEqual(coords({ x: 0, z: 100, alt: 20 }, false), [[0, 100, 26], [100, 100, 26]]);
  assert.deepEqual(coords({ x: 0, z: 100, alt: 26 }, false), [[100, 100, 26]]);
  assert.deepEqual(coords({ x: 0, z: 50, alt: 26 }, true), [[0, 0, 3]]);
  for (const dz of [.6 + 1e-6, .6 - 1e-6])
    assert.deepEqual(coords({ x: 0, z: 100 - dz, alt: 26 }, false), dz > .6 ? [[0, 100, 26], [100, 100, 26]] : [[100, 100, 26]]);
  for (const dh of [.8 + 1e-6, .8 - 1e-6])
    assert.deepEqual(coords({ x: 0, z: 100, alt: 26 - dh }, false), dh > .8 ? [[0, 100, 26], [100, 100, 26]] : [[100, 100, 26]]);
  assert.deepEqual(coords({ x: 100, z: 100, alt: 20 }, true), [[100, 100, 26], [0, 100, 26], [0, 0, 3]]);
  assert.deepEqual(coords({ x: 100, z: 100, alt: 26 }, true), [[0, 100, 26], [0, 0, 3]]);
  assert.deepEqual(coords({ x: 0, z: 0, alt: 0 }, false), [[0, 100, 26], [100, 100, 26]]);
  assert.equal(JSON.stringify(d), before);
  const zero = { ...d, route: [{ x: 0, z: 0, alt: 26 }, { x: 0, z: 0, alt: 26 }, { x: 100, z: 0, alt: 26 }] };
  for (const alt of [0, 26]) assert.deepEqual(h.sortieRemainingRoute(zero, false, { x: 0, z: 0, alt }).map(q => [q.x, q.z, q.alt]), [[100, 0, 26]]);
  const duplicateHome = { ...d, route: [d.route[0], { ...d.route[0] }, ...d.route.slice(1)] };
  for (const alt of [0, 26]) assert.deepEqual(h.sortieRemainingRoute(duplicateHome, false, { x: 0, z: 0, alt }), d.route.slice(1));
  const zeroAtTurn = { ...d, route: [d.route[0], d.route[1], { ...d.route[1] }, d.route[2]] };
  assert.deepEqual(h.sortieRemainingRoute(zeroAtTurn, false, { x: 0, z: 100, alt: 20 }), zeroAtTurn.route.slice(1));
  const allZero = { ...d, route: Array.from({ length: 3 }, () => ({ x: 0, z: 0, alt: 26 })) };
  assert.deepEqual(h.sortieRemainingRoute(allZero, false, { x: 0, z: 0, alt: 26 }).map(q => [q.x, q.z, q.alt]), [[0, 0, 26]]);
  return { cases: 19, immutable: true };
});
check('直达旧路线径向阈值与自交等距', () => {
  const h = harness(), d = { home: { x: 0, z: 0 }, rally: { x: 0, z: 100 } };
  for (const route of [undefined, [{ x: 0, z: 0, alt: 26 }, { x: 0, z: 100, alt: 26 }]]) {
    for (const z of [90 - 1e-6, 90, 90 + 1e-6]) {
      const points = h.sortieRemainingRoute({ ...d, route }, true, { x: 0, z, alt: 26 });
      assert.deepEqual(points, z < 90 ? [{ x: 0, z: 0, alt: 3 }] : [{ x: 0, z: 100, alt: 26 }, { x: 0, z: 0, alt: 3 }]);
    }
    assert.deepEqual(h.sortieRemainingRoute({ ...d, route }, false, { x: 0, z: 100, alt: 26 }), [{ x: 0, z: 100, alt: 26 }]);
  }
  const cross = { home: { x: -10, z: -10 }, rally: { x: 10, z: -10 }, route: [
    { x: -10, z: -10, alt: 26 }, { x: 10, z: 10, alt: 26 }, { x: -10, z: 10, alt: 26 }, { x: 10, z: -10, alt: 26 }] };
  assert.deepEqual(h.sortieRemainingRoute(cross, false, { x: 0, z: 0, alt: 26 }), cross.route.slice(1));
  assert.deepEqual(h.sortieRemainingRoute(cross, true, { x: 0, z: 0, alt: 26 }), [cross.route[2], cross.route[1], { ...cross.route[0], alt: 3 }]);
  return { directCases: 8, crossingCases: 2 };
});
check('共享地形需求高度与严格到点阈值', () => {
  const h = harness(), ground = (x, z) => z === 36 ? 42 : 5;
  assert.equal(h.sortieDesiredAltitude({ x: 0, z: 100, alt: 26 }, { x: 0, z: 0, alt: 26 }, ground), 68);
  assert.equal(h.sortieDesiredAltitude({ x: 0, z: 10, alt: 3 }, { x: 0, z: 0, alt: 26 }, ground), 8);
  assert.equal(h.sortieDesiredAltitude({ x: 0, z: 16, alt: 3 }, { x: 0, z: 0, alt: 26 }, ground), 31);
  assert.equal(h.sortiePointReached({ x: 0, z: 0, alt: 26 }, { x: .6, z: 0, alt: 26 }, () => 0), false);
  assert.equal(h.sortiePointReached({ x: 0, z: 0, alt: 26 }, { x: 0, z: 0, alt: .8 }, () => -26), false);
  assert.equal(h.sortiePointReached({ x: 0, z: 0, alt: 26 }, { x: 0, z: 0, alt: 26 }, () => 0), true);
  return { cases: 6 };
});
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
  for (const mode of ['hidden', 'blocked', 'fp', 'camera']) {
    const h = harness(); h.toggleSortieCruise();
    if (mode === 'hidden') h.document.hidden = true; if (mode === 'blocked') h.HOST.blocked = true; if (mode === 'fp') h.fp.active = true;
    if (mode === 'camera') h.HOST.camSeq = { owner: 'test' };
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
check('归队距离高度速度严格边界', () => {
  const h = harness(); h.S._mission.returning = true; h.FLY.alt = 3;
  const state = () => h.HOST.sortie.state().homeCheck;
  h.FLY.x = 8; assert.equal(state().reason, 'outside');
  h.FLY.x = 8 - 1e-6; assert.equal(state().ready, true);
  h.FLY.x = 0; h.FLY.alt = 4; assert.equal(state().reason, 'altitude');
  h.FLY.alt = 4 - 1e-6; assert.equal(state().ready, true);
  h.sortie.motion = 3; assert.equal(state().reason, 'speed');
  h.sortie.motion = 3 - 1e-6; assert.equal(state().ready, true);
  h.FLY.state = 'up'; assert.equal(state().reason, 'takeoff');
  return { distanceExclusive: 8, aglExclusive: 4, speedExclusive: 3, stableSeconds: 1.5 };
});
check('试点直达侧向逐帧出发返航', () => {
  const registry = {};
  new Function('HOST', 'BASE_C', read('69-operations.js'))(registry, { x: 0, z: 75 });
  new Function('HOST', read('91-levels.js'))(registry);
  const journeys = [];
  for (const id of ['2-1', '3-1']) for (const routeId of ['direct', 'flank']) {
    const level = registry.levels.byId(id), preparation = registry.operations.preparation(level, { routeId, loadoutId: 'hellfire' });
    const d = registry.operations.make(level, preparation), before = JSON.stringify(d);
    for (const homeward of [false, true]) {
      const h = harness({ deployment: d });
      if (homeward) { Object.assign(h.FLY, { x: d.rally.x, z: d.rally.z, alt: 26 }); h.S._mission.returning = true; }
      h.toggleSortieCruise();
      const expected = homeward
        ? (routeId === 'flank' ? [{ ...d.route[1] }, { x: d.home.x, z: d.home.z, alt: 3 }] : [{ x: d.rally.x, z: d.rally.z, alt: 26 }, { x: d.home.x, z: d.home.z, alt: 3 }])
        : d.route.slice(1);
      assert.deepEqual(h.sortie.points, expected);
      const arrivals = []; let maxStep = 0;
      for (let i = 0; i < 180 * 30 && h.sortie.on; i++) {
        const index = h.sortie.index, p = h.sortie.points[index], previous = { x: h.FLY.x, z: h.FLY.z };
        h.tick();
        maxStep = Math.max(maxStep, Math.hypot(h.FLY.x - previous.x, h.FLY.z - previous.z));
        if (h.sortie.index !== index) {
          const distance = Math.hypot(h.FLY.x - p.x, h.FLY.z - p.z);
          const altitudeError = Math.abs(h.FLY.alt - h.sortieDesiredAltitude(p, h.FLY, () => 0));
          assert.ok(distance < .6 && altitudeError < .8);
          arrivals.push({ point: { ...p }, seconds: h.S.time, distance, altitudeError });
        }
      }
      assert.equal(h.sortie.on, false, id + '/' + routeId + '/' + homeward);
      assert.equal(arrivals.length, expected.length);
      assert.ok(maxStep <= 1.21, '30Hz 每帧位移不得超过1.21u');
      if (homeward) assert.equal(h.S._mission._homeRequested, false); else assert.equal(h.S._mission.rallyReached, true);
      journeys.push({ level: id, routeId, homeward, pointOrder: expected, arrivals, seconds: h.S.time, maxStep });
    }
    assert.equal(JSON.stringify(d), before, '巡航不得修改部署路线');
  }
  return { hz: 30, speedLimit: 36, terrain: 'flat simulation', journeys };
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
