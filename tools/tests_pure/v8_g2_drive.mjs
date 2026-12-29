// v8-g2 运行期回归驱动：node vm + 真实 three 执行 40/46/47/50/62/65 源码，无 GPU、无 DOM。
// 输出 JSON 供 test_v8_g2_runtime.py 断言。可用环境变量 V8G2_ROOT 指向另一棵源码树
//（例如 v7-merge 基线）做“基线应失败”反向验证。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.env.V8G2_ROOT ? path.resolve(process.env.V8G2_ROOT) : path.resolve(here, '../..');
const THREE = await import(pathToFileURL(path.join(path.resolve(here, '../..'), 'src/three.module.min.js')).href);
const src = f => fs.readFileSync(path.join(root, 'src/app', f), 'utf8');
const out = {};

function makeEl(extra = {}) {
  return Object.assign({ style: {}, dataset: {}, hidden: false, textContent: '',
    classList: { toggle() {}, remove() {}, add() {}, contains() { return false; } },
    addEventListener() {}, getBoundingClientRect() { return { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }; } }, extra);
}
function makeCtx(files, extra = {}) {
  const els = {};
  const c = Object.assign({ THREE, console, Math, now: 0, innerWidth: 1280, innerHeight: 720,
    window: { devicePixelRatio: 1 }, navigator: {}, setTimeout() { return 0; }, clearTimeout() {},
    addEventListener() {}, getComputedStyle: () => ({ visibility: 'visible' }),
    document: { pointerLockElement: {}, hidden: false, addEventListener() {},
      body: { classList: { contains: () => true } },
      getElementById: id => els[id] || (els[id] = makeEl()),
      createElement: () => ({ getContext: () => null }) },
  }, extra);
  c.performance = { now: () => c.now * 1000 };
  c.els = els;
  vm.createContext(c);
  for (const f of files) vm.runInContext(src(f), c, { filename: f });
  return c;
}
const safe = (name, fn) => { try { out[name] = fn(); } catch (e) { out[name] = { error: String(e && e.stack || e) }; } };

// ---------- 65-weapons ----------
const W_FILES = ['00-utils.js', '01-host.js', '05-config.js', '64-weapontex.js', '65-weapons.js'];
function makeRig(groundFn) {
  const c = makeCtx(W_FILES);
  const api = vm.runInContext('({HOST,WeaponRig})', c);
  api.HOST.S = { running: true, time: 0 };
  api.HOST.groundHeightAt = (x, z) => groundFn(x, z);
  const rig = Object.create(api.WeaponRig.prototype);
  const rootObj = new THREE.Object3D();
  Object.assign(rig, {
    _triggers: api.HOST.makeHeldInputs(['gun', 'rocket']), _fireBlocked: false,
    gunAmmo: 10, rocketAmmo: 10, hfAmmo: 0, _gt: 0, _rkT: 0, _rkSide: 0, _kick: 0,
    launched: new Set(), hfList: [], barrel: null, pod: null,
    muzzle: new THREE.Vector3(0.04, 0.46, 3.7),
    rkMuzzles: [new THREE.Vector3(-1.31, 0.79, 2.06), new THREE.Vector3(1.31, 0.79, 2.06)],
    rockets: [], tracers: [], flashes: [], puffs: [], frags: [], shocks: [], flying: [], ricochetTracers: [],
    _craters: [], _craterEmbers: [], _xl: { t: 1, life: 1, peak: 0 },
    _xLight: { intensity: 0, position: new THREE.Vector3() },
    apache: { root: rootObj }, scene: { add() {}, remove() {} },
    targets: null, airTargets: null, enemyAir: null, narrative: null, gunVel: 355,
  });
  return { c, api, rig };
}
const CAM = { quaternion: new THREE.Quaternion(), position: new THREE.Vector3() };

// 1. 贴地冲击波环以当地地面为基准
safe('shock', () => {
  const run = (ground, y, tier) => {
    const R = makeRig(() => ground);
    const mk = () => ({ m: { visible: false, position: new THREE.Vector3(), scale: { setScalar() {} }, material: { opacity: 0 } }, t: 0 });
    R.rig.shocks = [mk(), mk()];
    Object.assign(R.rig, { _puff() { return null; }, _crater() {}, _persistBlast() {}, spawnFrags() {} });
    R.rig.explosion(0, y, 0, tier);
    return R.rig.shocks.map(s => (s.m.visible ? s.m.position.y : null));
  };
  return { high3: run(20, 20.2, 3), high2: run(20, 20.1, 2), flat3: run(0, 0.2, 3), flatAir: run(0, 8, 2) };
});

// 2. 每帧烟团选项对象复用 + 地狱火导引视线零分配
safe('puffAlloc', () => {
  const R = makeRig(() => 0);
  const rig = R.rig;
  const opts = []; let calls = 0;
  rig._puff = (x, y, z, o) => { calls++; opts.push(o); return null; };
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group(); g.visible = true; g.position.set(i * 3, 30, 0);
    rig.rockets.push({ g, life: 3, vel: 200, dir: new THREE.Vector3(0, 0, 1), spin: 0, smoke: 0 });
  }
  const sights = new Set(); let sightCalls = 0;
  const origSight = rig._clearTerrainSight;
  rig._clearTerrainSight = function (from, to) { sightCalls++; sights.add(to); return origSight.call(this, from, to); };
  for (let i = 0; i < 2; i++) {
    const g = new THREE.Group(); g.position.set(i * 5, 40, 0);
    rig.flying.push({ g, t: 0.1, v: 120, dir: new THREE.Vector3(0, 0, 1), smoke: 0,
      tgt: { alive: true, pos: new THREE.Vector3(i * 5, 40, 400) }, air: true });
  }
  for (let f = 0; f < 30; f++) rig.update(1 / 60, CAM, f / 60, 1);
  const distinct = new Set(opts).size;
  const frozen = opts.every(o => Object.isFrozen(o));
  return { calls, distinct, frozen, sightCalls, sightDistinct: sights.size };
});

// 3. 装填复位挂位轮转 / 左右巢 / 射速计时
safe('reload', () => {
  const R = makeRig(() => 0);
  const rig = R.rig;
  rig.hfList = Array.from({ length: 8 }, (_, i) => ({ visible: false, i }));
  Object.assign(rig, { _hfIdx: 11, _rkSide: 1, _gt: 0.07, _rkT: 0.12 });
  rig.reload(true);
  const after = { hfIdx: rig._hfIdx, rkSide: rig._rkSide, gt: rig._gt, rkT: rig._rkT,
    gunAmmo: rig.gunAmmo, hfVisible: rig.hfList.filter(o => o.visible).length };
  // 负计时（已欠发）保持，不额外补发也不推迟
  Object.assign(rig, { _gt: -0.02, _rkT: -0.03 });
  rig.reload(true);
  return { after, keepNeg: { gt: rig._gt, rkT: rig._rkT } };
});

// ---------- 47-betty ----------
function makeBetty(HOST, FLY) {
  const spoken = [];
  const speechSynthesis = { getVoices: () => [], speak(u) { spoken.push(u.text); }, cancel() {},
    addEventListener() {}, speaking: false, pending: false };
  function SpeechSynthesisUtterance(t) { this.text = t; }
  let now = 0;
  const g = new Function('window', 'speechSynthesis', 'SpeechSynthesisUtterance', 'HOST', 'FLY', 'performance', 'document',
    'const _w = window;\n' + src('47-betty.js').replace("'speechSynthesis' in window", "'speechSynthesis' in _w") + '\nreturn betty;');
  const b = g({ speechSynthesis }, speechSynthesis, SpeechSynthesisUtterance, HOST, FLY, { now: () => now }, { hidden: false });
  return { b, spoken, tick: ms => { now += ms; } };
}
safe('bettyAmmo', () => {
  const run = (mission, rig) => {
    const HOST = { S: { running: true, _mission: mission }, rig,
      missionPreparation: { ammo: m => (m && m.preparation ? { gun: 1200, rocket: 38, hellfire: 8 } : null) } };
    const B = makeBetty(HOST, { alt: 14, vrs: false, state: 'hover', x: 0, z: 0 });
    B.tick(16); B.b.update(1 / 60);
    return { spoken: B.spoken.slice(), max: B.b._ammoMax() };
  };
  // 受限弹药（非准备型）：出动 600/19/8，余 200/10/8 = 218（34.8%）
  const lim = run({ phase: 'active', variant: 'limited_ammo', preparation: null, gun0: 600, rk0: 19, hf0: 8 },
    { gunAmmo: 200, rocketAmmo: 10, hfAmmo: 8 });
  // 同一局真到 <20%
  const limLow = run({ phase: 'active', variant: 'limited_ammo', preparation: null, gun0: 600, rk0: 19, hf0: 8 },
    { gunAmmo: 100, rocketAmmo: 2, hfAmmo: 0 });
  // 尚未激活（gun0 null）：回落满载
  const pre = run({ phase: 'briefing', variant: 'standard', preparation: null, gun0: null, rk0: null, hf0: null },
    { gunAmmo: 1200, rocketAmmo: 38, hfAmmo: 8 });
  // 准备型：仍以准备快照为准（v6-g2 语义）
  const prep = run({ phase: 'active', variant: 'standard', preparation: { id: 1 }, gun0: 1, rk0: 1, hf0: 1 },
    { gunAmmo: 1200, rocketAmmo: 38, hfAmmo: 8 });
  return { lim, limLow, pre, prep };
});
safe('bettyTeleport', () => {
  const run = steps => {
    const HOST = { S: { running: true, _mission: null }, groundHeightAt: () => 0 };
    const FLY = { alt: 14, vrs: false, state: 'hover', x: 0, z: 0 };
    const B = makeBetty(HOST, FLY);
    B.b.update(1 / 60);
    for (const a of steps) { B.tick(16); FLY.alt = a; B.b.update(1 / 60); }
    return B.spoken.slice();
  };
  // 单帧 14 → 2（复位/落位瞬移），之后静止
  const jump = run([2, 2, 2]);
  // 真实下降：每帧 0.1u（6u/s）从 5 降到 2
  const fall = run(Array.from({ length: 30 }, (_, i) => 5 - i * 0.1));
  return { jump, fall };
});

// ---------- 46-fpview：弹药面板低弹基数 ----------
safe('fpAmmo', () => {
  const FP_FILES = ['00-utils.js', '01-host.js', '05-config.js', '45-flight.js', '46-fpview.js'];
  const c = makeCtx(FP_FILES);
  const api = vm.runInContext('({HOST,FLY,FPView})', c);
  api.HOST.S = { _pen: { speedMul: 1, yawMul: 1 }, _reducedMotion: true, _mission: null };
  const heli = { root: new THREE.Object3D() };
  const cam = new THREE.PerspectiveCamera(60, 1280 / 720, 0.1, 2000);
  const fp = Object.assign(Object.create(api.FPView.prototype), {
    active: true, apache: heli, W: { camera: cam }, spd: 0, vy: 0, vSide: 0,
    eye: new THREE.Vector3(), _eyeW: new THREE.Vector3(), _fwd: new THREE.Vector3(), _up: new THREE.Vector3(),
    _look: new THREE.Vector3(), aimDir: new THREE.Vector3(0, 0, 1), _hudT: 1, _hudValues: {},
    targets: null, updateLockHud() {}, _drawIhadss() {},
  });
  const frame = (mission, rig) => {
    api.HOST.S._mission = mission; fp.rig = rig; fp._hudT = 1; fp._hudValues = {};
    for (const id of ['fp-am', 'fp-ar', 'fp-ah']) c.els[id] = makeEl();
    fp.updateCamera(1 / 60);
    return ['fp-am', 'fp-ar', 'fp-ah'].map(id => [c.els[id].textContent, c.els[id].style.color || '']);
  };
  return {
    // 受限弹药：出动 600/19/8，机炮余 200（33%）、火箭 5（26%）、地狱火 1（12.5%）
    limited: frame({ gun0: 600, rk0: 19, hf0: 8 }, { gunAmmo: 200, rocketAmmo: 5, hfAmmo: 1 }),
    // 无制导挂载：地狱火出动 0，显示 0 但不标红；火箭出动 46
    unguided: frame({ gun0: 1200, rk0: 46, hf0: 0 }, { gunAmmo: 1200, rocketAmmo: 8, hfAmmo: 0 }),
    // 无任务：回落满载 1200/38/8
    show: frame(null, { gunAmmo: 199, rocketAmmo: 38, hfAmmo: 8 }),
  };
});

// ---------- 50-controls：滚轮增量单位 ----------
safe('wheel', () => {
  const c = makeCtx(['00-utils.js', '01-host.js', '05-config.js', '50-controls.js']);
  const Orbit = vm.runInContext('Orbit', c);
  const run = ev => {
    const handlers = {};
    const dom = { style: {}, addEventListener: (k, fn) => { handlers[k] = fn; }, hasPointerCapture: () => false };
    const o = new Orbit(new THREE.PerspectiveCamera(), dom);
    const d0 = o.tDist;
    handlers.wheel(Object.assign({ preventDefault() {} }, ev));
    return { ratio: o.tDist / d0, finite: Number.isFinite(o.tDist) };
  };
  return { px100: run({ deltaY: 100, deltaMode: 0 }), line3: run({ deltaY: 3, deltaMode: 1 }),
    page1: run({ deltaY: -1, deltaMode: 2 }), nan: run({ deltaY: NaN, deltaMode: 0 }) };
});

// ---------- 40-post：切档重建场景 RT 立即按画布尺寸分配 ----------
safe('postQuality', () => {
  const c = makeCtx(['00-utils.js', '01-host.js', '05-config.js']);
  vm.runInContext('class FSQuad { constructor(mat) { this.mat = mat; this.scene = {}; this.cam = {}; } render() {} dispose() {} }', c);
  vm.runInContext(src('40-post.js') + '\nthis.Composer = Composer;', c, { filename: '40-post.js' });
  const renderer = { setRenderTarget() {}, clear() {}, render() {}, info: { render: { calls: 0 } }, autoClear: true };
  const comp = new c.Composer(renderer, {});
  comp.setQuality(1); comp.setSize(640, 360);
  const seq = [];
  for (const q of [0.75, 1, 1.5, 0.75, 2, 1]) {
    comp.setQuality(q);
    seq.push({ q, w: comp.sceneRT.width, h: comp.sceneRT.height, depth: !!comp.sceneRT.depthTexture,
      depthW: comp.sceneRT.depthTexture ? comp.sceneRT.depthTexture.image.width : null, dof: !!comp.dofRT, ao: !!comp.aoRT });
  }
  return seq;
});

// ---------- 62-detailparts：加载途中切低档 ----------
safe('detail', () => {
  const pending = [];
  class FakeLoader { load(url, res) { pending.push(() => res({ scene: new THREE.Group() })); } }
  const T = Object.assign({}, THREE, { GLTFLoader: FakeLoader });
  const c = makeCtx(['00-utils.js', '01-host.js', '05-config.js'], { THREE: T });
  vm.runInContext(src('62-detailparts.js') + '\nthis.DetailParts = DetailParts;', c, { filename: '62-detailparts.js' });
  const apache = { mats: new Map(), src: new THREE.Group() };
  const dp = new c.DetailParts(apache);
  return (async () => {
    dp.setQuality(1);
    await new Promise(r => setImmediate(r));
    dp.setQuality(0.75);                 // 第一件仍在加载时切到低档
    pending.shift()();                   // 第一件到达
    await new Promise(r => setImmediate(r));
    const midVisible = apache.src.children.map(s => s.visible);
    pending.shift()();
    await dp._loaders;
    return { midVisible, endVisible: apache.src.children.map(s => s.visible), loaded: dp.state.loaded };
  })();
});

if (out.detail && typeof out.detail.then === 'function') {
  try { out.detail = await out.detail; } catch (e) { out.detail = { error: String(e && e.stack || e) }; }
}
console.log(JSON.stringify(out));
