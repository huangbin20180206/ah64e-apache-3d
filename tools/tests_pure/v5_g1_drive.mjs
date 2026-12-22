// v5-g1 交付打磨（src/app 00..35）：真实源码 + 真实 three 的 node 回归。
// 每项 check 独立，输出 JSON { passed, failures }，由 test_v5_g1_polish.py 断言。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = n => fs.readFileSync(path.join(root, 'src/app', n), 'utf8');
const THREE = await import('data:text/javascript;base64,' + Buffer.from(fs.readFileSync(path.join(root, 'src/three.module.min.js'))).toString('base64'));
const failures = []; let passed = 0;
function check(name, f) { try { f(); passed++; } catch (e) { failures.push(name + ': ' + (e && e.stack || e)); } }

// 固定种子 PRNG（与 00-utils 同算法），保证步兵开火/命中可复现
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function mkRnd(seed) { const r = mulberry32(seed); return (a = 1, b) => b === undefined ? r() * a : a + r() * (b - a); }
const BASE_C = { x: 0, z: 75 }, TOWN_CENTER = { x: 0, z: 99 };
const PI = Math.PI, TAU = PI * 2;

// ---------- 00-utils：smoothstep 退化边界 ----------
check('smoothstep_degenerate_edges_not_nan', () => {
  const U = new Function('THREE', 'document', read('00-utils.js') + ';return { smoothstep, clamp };')(THREE, {});
  assert.equal(U.smoothstep(2, 2, 2), 1);
  assert.equal(U.smoothstep(2, 2, 1.9), 0);
  assert.equal(U.smoothstep(2, 2, 3), 1);
  assert.ok(Math.abs(U.smoothstep(0, 1, 0.5) - 0.5) < 1e-12);
  assert.equal(U.smoothstep(1, 0, 1), 0);   // 反向边界语义不变
});

// ---------- 16-targets：机体受损烟出射程不冻结 ----------
function loadRange(HOST) {
  return new Function('THREE', 'HOST', 'window', 'DEG', 'PI', 'TAU', 'BASE_C',
    read('16-targets.js') + ';return TargetRange;')(THREE, HOST, {}, PI / 180, PI, TAU, BASE_C);
}
function fakeRange(Range, extra) {
  const sm = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, opacity: 0 }));
  sm.visible = false;
  return Object.assign(Object.create(Range.prototype), {
    enabled: true, passive: false, targets: [], baseCenter: new THREE.Vector3(0, 0, 75), _layout: false,
    _aaCool: 99, _heliDmg: 6, _dmgSmoke: sm, _burstN: 0, _aaTracers: [], _rpgs: [], _threatHitFlash: 0,
    _alert: false, _alertT: null, _fuelBooms: [], scenery: null, _tgtSmokes: null, town: null, canyon: null,
    aaRateMul: 1, _rpgCool: 99,
  }, extra || {});
}
check('damage_smoke_follows_heli_outside_aa_range', () => {
  const Range = loadRange({});
  const r = fakeRange(Range);
  const near = new THREE.Vector3(0, 12, 40);       // 距基地 35u：交战距离内
  r.update(0.016, near, null);
  assert.equal(r._dmgSmoke.visible, true);
  const far = new THREE.Vector3(300, 20, -200);    // 远离基地：交战分支不执行
  r.update(0.016, far, null);
  assert.ok(Math.abs(r._dmgSmoke.position.x - 300) < 1e-9 && Math.abs(r._dmgSmoke.position.z + 200) < 1e-9,
    '飞出射程后受损烟必须跟随机体，实际 ' + JSON.stringify(r._dmgSmoke.position));
  r._heliDmg = 2;                                   // 抢修把损伤降到 4 以下
  r.update(0.016, far, null);
  assert.equal(r._dmgSmoke.visible, false, '损伤 <4 时受损烟必须熄灭（不论是否在射程内）');
});
check('range_update_tracer_rpg_loops_do_not_allocate', () => {
  const src = read('16-targets.js');
  const body = src.slice(src.indexOf('  update(dt, heliPos, m = null) {'), src.indexOf('  _raiseAlert() {'));
  const tracer = body.slice(body.indexOf('for (const tr of this._aaTracers)'), body.indexOf('// 步兵掩体 RPG'));
  const rpg = body.slice(body.indexOf('for (const rpg of this._rpgs)'), body.indexOf('if (this._threatHitFlash > 0) this._threatHitFlash -= dt;'));
  // 逐帧推进段只允许命中事件里的 clone（_lastHitFrom 快照）；位置/方向推进不得每帧分配
  for (const [name, seg] of [['tracer', tracer], ['rpg', rpg]]) {
    const lines = seg.split('\n').filter(l => /\.clone\(\)|new THREE\./.test(l) && !/_lastHitFrom/.test(l));
    assert.deepEqual(lines, [], name + ' 逐帧段仍有分配：' + lines.join(' | '));
  }
});
check('range_tracer_still_hits_after_scratch_refactor', () => {
  const HOST = {};
  const Range = loadRange(HOST);
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1)); m.visible = true;
  const heli = new THREE.Vector3(0, 10, 20);
  const tr = { m, dir: new THREE.Vector3(0, 0, 1), v: 60, t: 0, life: 5, willHit: true, hitDone: false, flyby: false };
  m.position.set(0, 10, 10);
  let hits = 0;
  const r = fakeRange(Range, { _aaTracers: [tr], _heliDmg: 0, onHeliHit: () => { hits++; } });
  for (let i = 0; i < 30 && m.visible; i++) r.update(1 / 60, heli, null);
  assert.equal(hits, 1);
  assert.equal(r._heliDmg, 1);
});

// ---------- 27-infantry：部署偏移 + 视线 ----------
function loadInfantry(HOST, seed) {
  return new Function('THREE', 'HOST', 'BASE_C', 'PI', 'TAU', 'rnd', 'mergeGeos',
    read('27-infantry.js') + ';return Infantry;')(THREE, HOST, BASE_C, PI, TAU, mkRnd(seed || 7), null);
}
function stubIM() { return { visible: false, count: 0, instanceMatrix: {}, setMatrixAt() {} }; }
function fakeInfantry(Inf, range) {
  const inf = Object.create(Inf.prototype);
  Object.assign(inf, { scene: null, range, fx: null, onKill: null, onToast: null, active: false, men: [],
    ready: true, allow: true, _rpgWarned: false, _tracers: [], _rpgs: [] });
  inf.meshes = {};
  for (const k of ['s', 'g', 'm', 'o']) for (const f of ['idle', 0, 1, 2, 3, 4, 5].flatMap(x => x === 'idle' ? ['idle'] : ['w' + x, 'r' + x])) inf.meshes[k + f] = stubIM();
  for (let i = 0; i < 10; i++) inf._tracers.push({ m: new THREE.Mesh(), v: new THREE.Vector3(), t: 0, life: 0 });
  for (let i = 0; i < 3; i++) { const g = new THREE.Group(); g.visible = false; inf._rpgs.push({ g, v: new THREE.Vector3(), t: 0, smk: 0 }); }
  for (const t of inf._tracers) t.m.visible = false;
  inf._layout();
  return inf;
}
function runInfantry(inf, heli, seconds) {
  const env = { dt: 0.05, heli, alt: heli.y, can: true, fire: true, rate: 1, dmg: 1 };
  for (let t = 0; t < seconds; t += env.dt) inf.update(env);
}
check('infantry_follows_operation_offset', () => {
  const range = { _operationOffset: { x: -120, z: 840 }, _heliDmg: 0, town: null, canyon: null };
  const inf = fakeInfantry(loadInfantry({}), range);
  // 直升机在原点基地上空（战役关出击途中会经过）：偏移后这里没有基地，不得挨打
  runInfantry(inf, new THREE.Vector3(0, 10, 70), 30);
  assert.equal(range._heliDmg, 0, '原点基地已平移，残留步兵仍在开火');
  const cx = inf.men.reduce((s, p) => s + p.home.x, 0) / inf.men.length;
  const cz = inf.men.reduce((s, p) => s + p.home.z, 0) / inf.men.length;
  assert.ok(Math.abs(cx - (BASE_C.x - 120)) < 20 && Math.abs(cz - (BASE_C.z + 840)) < 20, '步兵 home 未随偏移：' + cx + ',' + cz);
  // 在平移后的基地上空则正常交战
  runInfantry(inf, new THREE.Vector3(-120, 10, 910), 30);
  assert.ok(range._heliDmg > 0, '平移后的基地步兵应能交战');
  // 偏移复位（回展示/训练）→ 回到原点布局
  range._operationOffset.x = 0; range._operationOffset.z = 0;
  inf.update({ dt: 0.05, heli: new THREE.Vector3(0, 10, 0), alt: 10, can: false, fire: false });
  const cz2 = inf.men.reduce((s, p) => s + p.home.z, 0) / inf.men.length;
  assert.ok(Math.abs(cz2 - BASE_C.z) < 20);
});
check('infantry_no_fire_through_terrain', () => {
  const HOST = { theater: { occluded: () => true } };
  const range = { _operationOffset: { x: 0, z: 0 }, _heliDmg: 0, town: null, canyon: null };
  const inf = fakeInfantry(loadInfantry(HOST), range);
  runInfantry(inf, new THREE.Vector3(0, 10, 70), 30);
  assert.equal(range._heliDmg, 0, '山脊挡住视线时步兵不得命中');
  assert.ok(inf._tracers.every(t => !t.m.visible) && inf._rpgs.every(r => !r.g.visible), '被遮挡时不应发射曳光/火箭弹');
  HOST.theater.occluded = () => false;
  runInfantry(inf, new THREE.Vector3(0, 10, 70), 30);
  assert.ok(range._heliDmg > 0, '视线畅通时正常交战');
});
check('infantry_rpg_detonates_on_ridge', () => {
  let blocked = false;
  const HOST = { theater: { occluded: () => blocked } };
  const range = { _operationOffset: { x: 0, z: 0 }, _heliDmg: 0, town: null, canyon: null };
  const inf = fakeInfantry(loadInfantry(HOST), range);
  const booms = [];
  inf.fx = { _puff() {}, explosion: (x, y, z) => booms.push([x, y, z]) };
  const r = inf._rpgs[0];
  r.g.visible = true; r.g.position.set(0, 2, 60); r.v.set(0, 0, 24); r.t = 0; r.smk = 1; r.dmg = 1.6; r.from = { x: 0, y: 1, z: 60 };
  blocked = true;
  inf._updateProjectiles(0.05, new THREE.Vector3(0, 10, 100), {});
  assert.equal(r.g.visible, false);
  assert.equal(booms.length, 1);
  assert.equal(range._heliDmg, 0);
});

// ---------- 27-life：部署偏移（平民/牲口/摩托/民用车）----------
function loadLife(seed) {
  return new Function('THREE', 'HOST', 'BASE_C', 'TOWN_CENTER', 'PI', 'TAU', 'rnd', 'U2M_INV',
    'INF_FRAMES', 'INF_RUN_N', 'INF_WALK_N', 'bakeClipPoses',
    read('27-life.js') + ';return BattleLife;')(THREE, {}, BASE_C, TOWN_CENTER, PI, TAU, mkRnd(11), 2.27, [], 6, 6, null);
}
check('life_follows_base_and_town_offset', () => {
  const Life = loadLife();
  const life = Object.assign(Object.create(Life.prototype), { civs: [], motos: [], animals: [], cars: [], fx: null, allow: true });
  life._layout();
  const snap = () => JSON.stringify({
    civ: life.civs.map(p => [p.a, p.b, p.x, p.z]),
    moto: life.motos.map(m => [m.seg.map(s => [s.a, s.b]), m.zone]),
    car: life.cars.map(c => c.seg.map(s => [s.a, s.b])),
    ani: life.animals.map(a => [a.hx, a.hz, a.x, a.z, a.a, a.b]),
  });
  const before = JSON.parse(snap());
  const R6 = v => JSON.parse(JSON.stringify(v, (k, x) => typeof x === 'number' ? Math.round(x * 1e6) / 1e6 : x));
  const range = { _operationOffset: { x: -120, z: 840 }, town: { _operationOffset: { x: 200, z: 1000 } } };
  life.range = range;
  life._syncOffset();
  life._syncOffset();                               // 幂等：同偏移二次调用不再平移
  const after = R6(JSON.parse(snap()));
  // 平民散步线：整体 +城镇偏移
  life.civs.forEach((p, i) => {
    assert.deepEqual(after.civ[i][0], [before.civ[i][0][0] + 200, Math.round((before.civ[i][0][1] + 1000) * 1e6) / 1e6]);
    assert.deepEqual(after.civ[i][1], [before.civ[i][1][0] + 200, Math.round((before.civ[i][1][1] + 1000) * 1e6) / 1e6]);
  });
  // 摩托：基地路线 +基地偏移（两辆共享同一路线数组也只平移一次），城镇环路 +城镇偏移
  life.motos.forEach((m, i) => {
    const [dx, dz] = m.zone === 'base' ? [-120, 840] : [200, 1000];
    m.seg.forEach((s, k) => {
      assert.deepEqual(after.moto[i][0][k][0], [before.moto[i][0][k][0][0] + dx, Math.round((before.moto[i][0][k][0][1] + dz) * 1e6) / 1e6], 'moto ' + i);
    });
  });
  life.cars.forEach((c, i) => c.seg.forEach((s, k) => {
    assert.deepEqual(after.car[i][k][0], [before.car[i][k][0][0] + 200, Math.round((before.car[i][k][0][1] + 1000) * 1e6) / 1e6], 'car ' + i);
  }));
  life.animals.forEach((a, i) => {
    assert.equal(after.ani[i][0], Math.round((before.ani[i][0] + 200) * 1e6) / 1e6);
    assert.equal(after.ani[i][1], Math.round((before.ani[i][1] + 1000) * 1e6) / 1e6);
    if (before.ani[i][4]) assert.deepEqual(after.ani[i][4], [before.ani[i][4][0] + 200, Math.round((before.ani[i][4][1] + 1000) * 1e6) / 1e6]);
  });
  // reset 后（训练/重开）牲口仍落在平移后的家附近
  life.reset();
  for (const a of life.animals) assert.ok(Math.hypot(a.x - (a.hx), a.z - a.hz) < 5);
  // 偏移归零 → 原样复原
  range._operationOffset.x = 0; range._operationOffset.z = 0; range.town._operationOffset.x = 0; range.town._operationOffset.z = 0;
  life._syncOffset();
  const back = R6(JSON.parse(snap())), b6 = R6(before);
  assert.deepEqual(back.civ.map(c => [c[0], c[1]]), b6.civ.map(c => [c[0], c[1]]));
  assert.deepEqual(back.moto, b6.moto);
  assert.deepEqual(back.car, b6.car);
});

// ---------- 16-town / 16-targetprops：GLB 皮肤半毁压暗保留本色 ----------
check('town_skin_damage_tint_keeps_base_color', () => {
  const tint = new Function('THREE', read('16-targetprops.js').match(/function townSkinDamageTint[\s\S]*?\n}\n/)[0] + ';return townSkinDamageTint;')(THREE);
  const m = new THREE.MeshStandardMaterial({ color: 0x404040 });
  m.userData.c0 = m.color.clone();
  tint(m);
  assert.ok(m.color.r < m.userData.c0.r, '半毁必须比原色更暗：' + m.color.r + ' vs ' + m.userData.c0.r);
  assert.ok(Math.abs(m.color.r - m.userData.c0.r * 0.62) < 1e-6);
  const town = read('16-town.js');
  assert.ok(!/skinMats\) for \(const m of b\.skinMats\) m\.color\.setScalar\(0\.62\)/.test(town), '16-town 仍直接 setScalar(0.62)');
});

// ---------- 26-airtargets：热气球燃烧不再逐帧 new Color ----------
check('balloon_burn_no_per_frame_color', () => {
  const src = read('26-airtargets.js');
  assert.ok(!/color\.lerp\(new THREE\.Color/.test(src));
});

process.stdout.write(JSON.stringify({ passed, failures }));
