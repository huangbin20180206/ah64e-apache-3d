// v6-g3 纯逻辑驱动：从 src/app/70-*.js 切出真实函数体，在 node 里用最小桩真实求值。
// 用法：node v6_g3_drive.js <用例名>；输出 JSON，失败时 exit 1。
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const read = n => fs.readFileSync(path.join(root, 'src/app', n), 'utf8');
const cut = (text, begin, end) => {
  const i = text.indexOf(begin);
  assert.ok(i >= 0, '找不到起点 ' + begin);
  const j = text.indexOf(end, i + begin.length);
  assert.ok(j > i, '找不到终点 ' + end);
  return text.slice(i, j);
};
const run = (scope, code, ret) => new Function(...Object.keys(scope), code + '\n;return {' + ret + '};')(...Object.values(scope));

// 计数样式写入的假元素
function fakeEl(counter) {
  const style = new Proxy({}, { set(o, k, v) { counter.n++; o[k] = v; return true; } });
  const el = { style, children: [], parentNode: null, hidden: false, dataset: {} };
  return el;
}
class V3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
}

const CASES = {
  // F1：复位清跨局瞬态，且 resetScenarioState 函数体保持在 1400 字符窗口内
  reset_transients() {
    const ms = read('70-mission.js');
    const body = /function resetScenarioState\(\)\s*\{([\s\S]*?)\n\}/.exec(ms)[1];
    assert.ok(body.length <= 1400, 'resetScenarioState 体长 ' + body.length);
    const order = [];
    const mk = name => ({ reset() { order.push(name); }, resetTrees() { order.push(name); }, start() { order.push(name); },
      resetStrikes() { order.push(name); }, clearVisual() { order.push(name); }, retainImpacts: true, clearImpacts() {},
      clearTransient() {}, retainWrecks: true });
    let kcEnded = 0;
    const KC = { on: true, end() { kcEnded++; this.on = false; } };
    const S = { _crack: 0.68, _redStrobe: 1.2, _emi: 0.7, _backupRadarUntil: 999, _battlefieldEvent: '备用雷达开机', _hitstop: 0.04, _mission: null };
    const narrative = mk('narrative'); narrative.backupRadar = true;
    const scope = { S, HOST: { killcam: KC, replay: {} }, FLY: {}, fp: null, rescue: null,
      resetSortie() {}, applyOperationSpace() {}, resetNightOps() { order.push('night'); },
      rig: mk('rig'), targets: mk('targets'), scenery: mk('scenery'), air: mk('air'), infantry: mk('infantry'), life: mk('life'),
      samwar: mk('samwar'), damageSys: mk('damage'), enemyAir: mk('enemyAir'), kamikaze: mk('kamikaze'), narrative,
      enemyVis: mk('enemyVis'), resources: mk('resources'), chainFx: null,
      _kills: 3, updateTargetHUD() {}, replayClear() { order.push('replay'); } };
    const code = cut(ms, '// v6-g3：resetScenarioState 体长', 'HOST.resetScenario = resetScenarioState;');
    const api = run(scope, code, 'resetScenarioState');
    api.resetScenarioState();
    assert.equal(S._crack, 0); assert.equal(S._redStrobe, 0); assert.equal(S._emi, 0);
    assert.equal(S._backupRadarUntil, 0); assert.equal(S._battlefieldEvent, ''); assert.equal(S._hitstop, 0);
    assert.equal(narrative.backupRadar, false);
    assert.equal(kcEnded, 1);
    // 原内联顺序：步兵/平民/照明弹 → SAM/机务/敌机/叙事/视觉/资源 → 自杀无人机 → 回放
    const want = ['night', 'samwar', 'damage', 'enemyAir', 'narrative', 'enemyVis', 'resources', 'kamikaze', 'replay'];
    const got = order.filter(n => want.includes(n));
    assert.deepEqual(got, want);
    api.resetScenarioState();   // 特写已结束时不重复调用
    assert.equal(kcEnded, 1);
    return { bodyLen: body.length, order: got };
  },

  // F2：NaN 兜底能恢复相机目标与派生缓存
  nan_recover() {
    const lp = read('70-loop.js');
    const code = cut(lp, 'function _recoverFlightNaN()', 'function _frame(');
    const FLY = { alt: NaN, x: 3, z: 4, yaw: 0, pitch: 0, roll: 0, userAlt: null, state: 'hover', fp: false };
    const S = { _alt: NaN, _fx: 3, _fz: 4, _leanP: 0.1, _leanR: 0, _bankR: NaN, _sink: 0 };
    const orbit = { tTarget: new V3(0, NaN, 0), target: new V3(1, 2, 3) };
    let errors = 0;
    const scope = { FLY, S, orbit, fp: { active: false }, console: { error() { errors++; } } };
    const api = run(scope, code, '_recoverFlightNaN');
    assert.equal(api._recoverFlightNaN(), true);
    for (const k of ['alt', 'x', 'z', 'yaw', 'pitch', 'roll']) assert.ok(Number.isFinite(FLY[k]), k);
    for (const k of ['_alt', '_fx', '_fz', '_leanP', '_leanR', '_bankR', '_sink']) assert.ok(Number.isFinite(S[k]), k);
    assert.deepEqual([orbit.tTarget.x, orbit.tTarget.y, orbit.tTarget.z], [0, 1.1, 0]);
    assert.deepEqual([orbit.target.x, orbit.target.y, orbit.target.z], [1, 2, 3], '有限的 target 不动');
    // 复位后模拟旧帧逻辑：「跟随高度」不再写出 NaN
    if (FLY.alt !== S._alt) { orbit.tTarget.y += (FLY.alt - S._alt) * 0.92; S._alt = FLY.alt; }
    assert.ok(Number.isFinite(orbit.tTarget.y));
    assert.equal(api._recoverFlightNaN(), false);
    // pitch 为 NaN 也触发；正常状态零副作用
    FLY.pitch = NaN; assert.equal(api._recoverFlightNaN(), true); assert.equal(FLY.pitch, 0);
    FLY.userAlt = 12; FLY.alt = 12; S._alt = 12;
    assert.equal(api._recoverFlightNaN(), false); assert.equal(FLY.userAlt, 12);
    return { errors };
  },

  // F3+F4：作战子系统帧入参零分配（同一对象跨帧复用、值正确）
  combat_scratch() {
    const src = read('70-combat.js');
    const top = cut(src, 'const _swEnv', '// Phase 19：命中方位');
    const sam = cut(src, 'function _tickSamwar', 'function _tickEnemyAir');
    const tf = cut(src, 'function _tickThreatFeedback', 'function _tickResources');
    const res = src.slice(src.indexOf('function _tickResources'));
    const seen = { sam: [], dmg: [], tf: [], ammo: [] };
    const hp = new V3(0, 14, 0);
    const targets = { enabled: true, passive: false, _heliDmg: 0,
      targets: [{ alive: true, samCapable: true, pos: { x: 20, y: 0, z: 0 } }] };
    const S = { time: 5, _mission: { phase: 'active', frozen: false, variant: 'standard',
      preparation: { ammo: { gun: 600, rocket: 19, hellfire: 4 } } }, _pen: { speedMul: 1, yawMul: 1 }, _stability: 1 };
    const scope = {
      THREE: { Vector3: V3 }, S, HOST: {
        groundHeightAt: () => 0, theater: { occluded: () => false },
        threatFeedback: { evaluate(i) { seen.tf.push([i, i.time, i.frozen]); return {}; }, consumeCue: () => null },
        missionPreparation: { ammo() { throw new Error('帧内不应走分配版'); },
          ammoInto(m, out) { seen.ammo.push(out); out.gun = m.preparation.ammo.gun; out.rocket = 19; out.hellfire = 4; return out; } },
      },
      apache: { root: { position: hp } }, targets, narrative: null, arcade: null, chainFx: undefined, betty: null,
      samwar: { _flare: null, launchN: 0, hitPending: null, threatView: () => ({ phase: 'idle' }), update(E) { seen.sam.push(E.occluded); }, penaltyFor: () => ({ speedMul: 1, yawMul: 1 }) },
      damageSys: { update(c) { seen.dmg.push([c, c.dt, c.firing]); }, fx: () => ({ jammed: false, hfOnline: true, trimDrift: 0, respMul: 1 }), events: [] },
      enemyAir: null, kamikaze: null, rig: { gunOn: true, rocketOn: false, flying: [], gunAmmo: 600, rocketAmmo: 19, hfAmmo: 4 },
      resources: { fuel: 100, events: [], update() {}, willFuelOut: () => false },
      FLY: { state: 'hover', alt: 14, x: 0, z: 0 }, fp: null, keys: {}, sortie: { motion: 0 },
      toast() {}, failMission() {}, applyVariantAmmo() {}, clamp: (x, a, b) => Math.max(a, Math.min(b, x)),
    };
    const tickDamage = cut(src, 'function _tickDamage', 'function _tickEnemyAir');
    const api = run(scope, top + sam.replace(/function _tickDamage[\s\S]*$/, '') + tickDamage + tf + res,
      '_tickSamwar,_tickDamage,_tickThreatFeedback,_tickResources,_swEnv');
    for (let i = 0; i < 3; i++) {
      S.time += 0.1;
      api._tickSamwar(0.1); api._tickDamage(0.1); api._tickThreatFeedback(); api._tickResources(0.1);
    }
    assert.equal(api._swEnv.siteN, 1, '射程内 SAM 阵位仍被收集');
    assert.ok(seen.sam.every(f => f === seen.sam[0]) && typeof seen.sam[0] === 'function', '遮挡函数跨帧同一引用');
    assert.ok(seen.dmg.every(d => d[0] === seen.dmg[0][0]), '机务入参跨帧同一对象');
    assert.deepEqual(seen.dmg.map(d => [d[1], d[2]]), [[0.1, true], [0.1, true], [0.1, true]]);
    assert.ok(seen.tf.every(d => d[0] === seen.tf[0][0]), '威胁评估入参跨帧同一对象');
    assert.deepEqual(seen.tf.map(d => +d[1].toFixed(1)), [5.1, 5.2, 5.3]);
    assert.ok(seen.ammo.length === 3 && seen.ammo.every(o => o === seen.ammo[0]), '补给判定弹药基准走 scratch');
    return { frames: 3 };
  },

  // F4：ammoInto 与 ammo 语义一致
  prep_ammo() {
    const ms = read('70-mission.js');
    const api = run({}, cut(ms, 'function missionPreparationAmmo(m)', 'function syncMissionPreparationWeapons'),
      'missionPreparationAmmo,missionPreparationAmmoInto');
    const prep = { ammo: { gun: 1200, rocket: 38, hellfire: 8 } };
    const std = { preparation: prep, variant: 'standard' }, lim = { preparation: prep, variant: 'limited_ammo' };
    assert.deepEqual(api.missionPreparationAmmo(std), { gun: 1200, rocket: 38, hellfire: 8 });
    assert.deepEqual(api.missionPreparationAmmo(lim), { gun: 600, rocket: 19, hellfire: 8 });
    const out = {};
    assert.equal(api.missionPreparationAmmoInto(lim, out), out);
    assert.deepEqual(out, { gun: 600, rocket: 19, hellfire: 8 });
    api.missionPreparationAmmoInto(std, out);
    assert.deepEqual(out, { gun: 1200, rocket: 38, hellfire: 8 });
    assert.deepEqual(prep.ammo, { gun: 1200, rocket: 38, hellfire: 8 }, '不改写部署原值');
    assert.equal(api.missionPreparationAmmo(null), null);
    assert.equal(api.missionPreparationAmmoInto({ variant: 'standard' }, out), null);
    return {};
  },

  // F5+F6：座舱特效稳态零样式写；瞬移不产生假过载
  cockpit_fx() {
    const hud = read('70-hud.js');
    const code = cut(hud, 'const _CK_CRACK', 'function _tickPostFx(');
    const cnt = { n: 0 };
    const reticle = fakeEl(cnt);
    reticle.parentNode = { appendChild(el) { this.el = el; } };
    const document = { createElement() {
      const el = fakeEl(cnt);
      Object.defineProperty(el, 'innerHTML', { set() { el.children = [fakeEl(cnt), fakeEl(cnt), fakeEl(cnt), fakeEl(cnt)]; } });
      return el;
    } };
    const hp = new V3(0, 20, 0);
    const S = { _crack: 0.5, _redStrobe: 0, _emi: 0, _recoil: 0 };
    const scope = { S, document, UI: id => (id === 'fp-reticle' ? reticle : null), apache: { root: { position: hp } },
      fp: null, audio: null, samwar: null, clamp: (x, a, b) => Math.max(a, Math.min(b, x)), Math };
    const api = run(scope, code, '_tickCockpitFx');
    api._tickCockpitFx(1 / 60);
    api._tickCockpitFx(1 / 60);
    const base = cnt.n;
    for (let i = 0; i < 120; i++) api._tickCockpitFx(1 / 60);
    assert.equal(cnt.n, base, '裂纹常驻、无后坐时不得逐帧写样式');
    // 后坐力：写入随值变化，回落到 0 后停止
    S._recoil = 10; api._tickCockpitFx(1 / 60);
    assert.ok(cnt.n > base);
    for (let i = 0; i < 60; i++) api._tickCockpitFx(1 / 60);
    const settled = cnt.n;
    for (let i = 0; i < 30; i++) api._tickCockpitFx(1 / 60);
    assert.equal(cnt.n, settled);
    assert.equal(reticle.style.translate, '');
    // 复位瞬移 20u → 0u：不得产生过载尖峰
    hp.y = 0; api._tickCockpitFx(1 / 60); api._tickCockpitFx(1 / 60);
    assert.ok(Math.abs(S._ckAy) < 1e-9, '瞬移后过载应为 0，实际 ' + S._ckAy);
    assert.ok(S._slap === 0);
    // 真实小幅爬升仍有过载响应
    for (let i = 0; i < 10; i++) { hp.y += 0.02 * i; api._tickCockpitFx(1 / 60); }
    assert.ok(S._ckAy > 0);
    return { writes: cnt.n };
  },

  // F7：FARP rtb class 只在态变化时切换
  farp_class() {
    const hud = read('70-hud.js');
    const code = cut(hud, 'const _farpCache', '// ---------- 实时连击');
    const fpHelpers = cut(read('46-fpview.js'), 'function fpAmmoBase(', '\nfunction fpHeadingTapeLayout');
    let calls = 0;
    const cls = new Set();
    const fEl = { style: { display: '' }, classList: {
      add(c) { calls++; cls.add(c); }, remove(c) { calls++; cls.delete(c); } } };
    const rs = { fuel: 80, rtbOn: false, rtbP: 0 };
    const scope = { UI: id => (id === 'farp-hud' ? fEl : { style: {}, textContent: '' }), S: { mode: 'mission', _mission: { frozen: false, deployment: { home: { x: 0, z: 0 } } } },
      HOST: {}, resources: { fast: () => rs }, targets: { _heliDmg: 0 }, rig: { gunAmmo: 1200, rocketAmmo: 38, hfAmmo: 8 },
      FLY: { x: 60, z: 0, yaw: 0, state: 'hover' }, U2M: 2.27 };
    const api = run(scope, fpHelpers + '\n' + code, 'updateFarpHud');
    for (let i = 0; i < 50; i++) api.updateFarpHud();
    assert.ok(calls <= 1, '稳态不得逐帧 classList 写，实际 ' + calls);
    rs.rtbOn = true; rs.rtbP = 0.4;
    for (let i = 0; i < 50; i++) api.updateFarpHud();
    assert.ok(cls.has('rtb-active'));
    const after = calls;
    rs.rtbOn = false;
    for (let i = 0; i < 50; i++) api.updateFarpHud();
    assert.ok(!cls.has('rtb-active'));
    assert.equal(calls, after + 1);
    return { calls };
  },

  // F8：航线导航面板稳态零写；接通/断开后缓存作废、文案正确
  sortie_nav() {
    const source = read('70-sortie.js');
    const writes = { n: 0 };
    const nodes = {};
    const mkNode = () => {
      const o = { classList: { add() {}, remove() {}, toggle() {} } };
      for (const k of ['hidden', 'textContent', 'disabled']) {
        let v = k === 'hidden' ? true : k === 'disabled' ? false : '';
        Object.defineProperty(o, k, { get: () => v, set: x => { writes.n++; v = x; } });
      }
      o.attrs = {}; o.setAttribute = (k, v) => { writes.n++; o.attrs[k] = v; };
      return o;
    };
    const UI = id => nodes[id] || (nodes[id] = mkNode());
    const FLY = { state: 'hover', x: 0, z: 0, alt: 26, yaw: 0, userAlt: null, MIN_SPIN: 0.92 };
    const S = { time: 0, spin: 1, app: 'play', _mission: { phase: 'active', frozen: false, deployment: {
      training: false, returnRequired: true, cruiseSpeed: 36, home: { x: 0, z: 0 }, rally: { x: 0, z: 720 }, center: { x: 0, z: 1030 } } } };
    const scope = { HOST: { groundHeightAt: () => 0, isGameplayInputBlocked: () => false }, S, FLY, keys: {}, rig: null,
      document: { hidden: false, body: { classList: { toggle() {}, remove() {} } } }, rescue: null, fp: null, UI,
      playState: { mapOpen: false }, targets: null, narrative: null, scenery: null, W: {}, toast() {}, radioSay() {},
      beginMission() {}, U2M: 2.27, clamp: (x, a, b) => Math.max(a, Math.min(b, x)) };
    const api = run(scope, source, 'sortie,updateSortieNav,toggleSortieCruise,stopSortieCruise,checkSortieHome');
    api.updateSortieNav(0.2);
    const base = writes.n;
    for (let i = 0; i < 60; i++) api.updateSortieNav(0.2);
    assert.equal(writes.n, base, '稳态导航刷新不得写 DOM');
    assert.equal(UI('sortie-cruise').textContent, '航线巡航');
    api.toggleSortieCruise();
    assert.equal(api.sortie.on, true);
    api.stopSortieCruise();   // 同一刷新窗口内接通又断开
    api.updateSortieNav(0.2);
    assert.equal(UI('sortie-cruise').textContent, '航线巡航', '断开后文案须回到航线巡航');
    assert.equal(UI('sortie-cruise').attrs['aria-pressed'], 'false');
    const out = {};
    assert.equal(api.checkSortieHome(S._mission, out), out);
    assert.notEqual(api.checkSortieHome(S._mission), api.checkSortieHome(S._mission), '对外调用仍返回新对象');
    assert.equal(out.reason, 'altitude');
    return { base, writes: writes.n };
  },

  // F9：照明弹按地面高度熄灭
  flare_ground() {
    const no = read('70-nightops.js');
    const code = cut(no, 'function _tickNightOps(dt)', 'function resetNightOps()');
    const mkF = y => ({ on: true, ph: 'burn', t: 1, smk: 1, p: new V3(5, y, 5), v: new V3(),
      light: { intensity: 0, position: new V3() }, sp: { visible: true, material: { opacity: 1 }, scale: { setScalar() {} }, position: new V3() },
      chute: { visible: true, position: new V3() } });
    const NIGHT = { flir: false, fl: mkF(10.6) };
    const HOST = { groundHeightAt: () => 10 };
    const scope = { NIGHT, HOST, rig: null, rnd: () => 0.5, G_U: 4.3, _flirScan() {} };
    const api = run(scope, code, '_tickNightOps');
    api._tickNightOps(0.5);   // 10.6 - 0.275 = 10.325 < 10.5
    assert.equal(NIGHT.fl.on, false, '山地上应在离地 0.5u 内熄灭');
    assert.equal(NIGHT.fl.light.intensity, 0);
    NIGHT.fl = mkF(10.6); HOST.groundHeightAt = () => 0;
    api._tickNightOps(0.5);
    assert.equal(NIGHT.fl.on, true, '平地高空仍燃烧');
    NIGHT.fl = mkF(0.6); HOST.groundHeightAt = () => NaN;
    api._tickNightOps(0.5);
    assert.equal(NIGHT.fl.on, false, '地形查询异常时退回 0 基准');
    return {};
  },

  // F12：屏外锚点隐藏且不再逐帧写坐标
  labels_offscreen() {
    const lb = read('70-labels.js');
    const code = cut(lb, 'const _v = new THREE.Vector3();', '\n}\n') + '\n}';
    const proj = { x: 0, y: 0, z: 0.5 };
    class PV extends V3 { applyMatrix4() { return this; } project() { this.x = proj.x; this.y = proj.y; this.z = proj.z; return this; } }
    const cnt = { n: 0 };
    const el = fakeEl(cnt), line = fakeEl(cnt);
    const labelNodes = [{ el, line, ox: 26, node: { matrixWorld: null }, p: new V3() }];
    const scope = { THREE: { Vector3: PV }, S: { labels: true }, labelNodes, innerWidth: 1000, innerHeight: 800, W: { camera: {} } };
    const api = run(scope, code, 'updateLabels');
    api.updateLabels();
    assert.equal(el.style.display, 'block');
    proj.x = 3;   // 转到屏外
    api.updateLabels();
    assert.equal(el.style.display, 'none');
    const base = cnt.n;
    for (let i = 0; i < 30; i++) { proj.x = 3 + i * 0.1; api.updateLabels(); }
    assert.equal(cnt.n, base, '屏外移动不写坐标');
    proj.x = 0.2; api.updateLabels();
    assert.equal(el.style.display, 'block');
    return {};
  },
};

const name = process.argv[2];
if (!name || !CASES[name]) { console.error('未知用例 ' + name); process.exit(2); }
try {
  process.stdout.write(JSON.stringify(CASES[name]() || {}));
} catch (e) {
  console.error(name + ': ' + (e && e.stack || e));
  process.exit(1);
}
