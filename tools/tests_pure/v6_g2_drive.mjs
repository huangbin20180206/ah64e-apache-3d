// v6-g2 运行期回归驱动：真实执行 40/46/47/48/50/65 源码（node vm + 真实 three），
// 无 GPU、无 DOM；输出 JSON 供 test_v6_g2_runtime.py 断言。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const THREE = await import(pathToFileURL(path.join(root, 'src/three.module.min.js')).href);
const src = f => fs.readFileSync(path.join(root, 'src/app', f), 'utf8');
const out = {};

// ---------- 通用上下文 ----------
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

// ---------- 1. 47-betty：准备型弹药 AMMO / AGL 低空 / 静音同步 ----------
function makeBetty(HOST, FLY) {
  const spoken = []; const st = { cancels: 0, speaking: false };
  const speechSynthesis = { getVoices: () => [], speak(u) { spoken.push(u.text); },
    cancel() { st.cancels++; }, addEventListener() {},
    get speaking() { return st.speaking; }, get pending() { return false; } };
  function SpeechSynthesisUtterance(t) { this.text = t; }
  const window = { speechSynthesis };
  let now = 0;
  const performance = { now: () => now };
  const g = new Function('window', 'speechSynthesis', 'SpeechSynthesisUtterance', 'HOST', 'FLY', 'performance', 'document',
    'const _w = window;\n' + src('47-betty.js').replace("'speechSynthesis' in window", "'speechSynthesis' in _w") + '\nreturn betty;');
  const b = g(window, speechSynthesis, SpeechSynthesisUtterance, HOST, FLY, performance, { hidden: false });
  return { b, spoken, st, tick: ms => { now += ms; } };
}
{
  // 1a 准备型弹药：ammo() 返回 {gun, rocket, hellfire}
  let ammoCalls = 0;
  const m = { phase: 'active', frozen: false, preparation: { id: 1 }, variant: 'std' };
  const HOST = { S: { running: true, _mission: m }, rig: { gunAmmo: 100, rocketAmmo: 2, hfAmmo: 0 },
    missionPreparation: { ammo: () => { ammoCalls++; return { gun: 1200, rocket: 38, hellfire: 8 }; } } };
  const FLY = { alt: 14, vrs: false, state: 'hover', x: 0, z: 0 };
  const B = makeBetty(HOST, FLY);
  for (let i = 0; i < 10; i++) { B.tick(16); B.b.update(1 / 60); }
  const callsAfter10 = ammoCalls;
  m.preparation = { id: 2 };
  B.b.update(1 / 60);
  out.bettyAmmo = { spoken: B.spoken.slice(), callsAfter10, callsAfterSwap: ammoCalls, max: B.b._ammoMax() };
}
{
  // 1b 高地低空下降：地面 20，世界高度 23→ 每帧降 0.1（6u/s）
  const mk = ground => {
    const HOST = { S: { running: true, _mission: null }, groundHeightAt: () => ground };
    const FLY = { alt: 23, vrs: false, state: 'hover', x: 5, z: 5 };
    const B = makeBetty(HOST, FLY);
    for (let i = 0; i < 30; i++) { B.tick(16); FLY.alt -= 0.1; B.b.update(1 / 60); }
    return B.spoken.slice();
  };
  out.bettyAgl = { highGround: mk(20), flat: mk(0) };
}
{
  // 1c 静音期间下降，解除静音首帧不得误报；静音空闲不调用 cancel
  const HOST = { S: { running: true, _mission: null }, audio: { enabled: false }, groundHeightAt: () => 0 };
  const FLY = { alt: 10, vrs: false, state: 'hover', x: 0, z: 0 };
  const B = makeBetty(HOST, FLY);
  B.b.update(1 / 60);
  for (let i = 0; i < 60; i++) { B.tick(16); FLY.alt = Math.max(1, FLY.alt - 0.15); B.b.update(1 / 60); }
  const mutedCancels = B.st.cancels;
  B.st.speaking = true; B.b.update(1 / 60);
  const speakingCancels = B.st.cancels - mutedCancels;
  B.st.speaking = false;
  HOST.audio.enabled = true;
  B.tick(16); B.b.update(1 / 60);        // 解除静音首帧：高度未变
  out.bettyMute = { mutedCancels, speakingCancels, spokenAfterUnmute: B.spoken.slice() };
}

// ---------- 2. 46-fpview ----------
const FP_FILES = ['00-utils.js', '01-host.js', '05-config.js', '45-flight.js', '46-fpview.js'];
function makeFp(c) {
  const api = vm.runInContext('({HOST,FLY,FPView,fpBaseBearingText})', c);
  api.HOST.S = { _pen: { speedMul: 1, yawMul: 1 }, _reducedMotion: true };
  api.HOST.nightVisionScore = () => 1;
  const heli = { root: new THREE.Object3D() };
  const cam = new THREE.PerspectiveCamera(60, 1280 / 720, 0.1, 2000);
  const fp = Object.assign(Object.create(api.FPView.prototype), {
    active: true, apache: heli, W: { camera: cam },
    SPD_MAX: 16, SPD_REV: 6, vYaw: 0, vPitch: 0, spd: 0, vy: 0, vSide: 0,
    eye: new THREE.Vector3(), _eyeW: new THREE.Vector3(), _fwd: new THREE.Vector3(),
    _up: new THREE.Vector3(), _look: new THREE.Vector3(), _nose: new THREE.Vector3(),
    _lockTo: new THREE.Vector3(), _v: new THREE.Vector3(), aimDir: new THREE.Vector3(0, 0, 1),
    _hudT: -1e9, _hudValues: {}, _lk: { mode: '', x: -1e9, y: -1e9, d: -1, ang: 1e9, lt: '', lx: -1e9, ly: -1e9 },
    _ihadssW: 0, _ihadssH: 0, _ihadssCtx: null, _syncCapture() {}, rig: null,
    targets: null, airTargets: null, enemyAir: null, narrative: null,
  });
  return { ...api, fp, heli, cam };
}
{
  // 2a 方位文案
  const c = makeCtx(FP_FILES);
  const { fpBaseBearingText } = makeFp(c);
  out.bearing = [[0, 1], [1, 1], [1, -0.5], [-1, -0.5], [-0.1, -1], [-1, 0.2]].map(([r, f]) => fpBaseBearingText(r, f));
}
{
  // 2b IHADSS：提前量环弹速同源 + 布局读数节流
  let rectCalls = 0, styleCalls = 0;
  const arcs = [];
  const ctx2d = new Proxy({}, { get: (t, k) => {
    if (k === 'arc') return (x, y) => arcs.push([x, y]);
    if (k in t) return t[k];
    return () => {};
  }, set: (t, k, v) => { t[k] = v; return true; } });
  const c = makeCtx(FP_FILES, { getComputedStyle: () => { styleCalls++; return { visibility: 'hidden' }; } });
  c.els['fp-ihadss'] = makeEl({ getContext: () => ctx2d, width: 0, height: 0 });
  c.els['sortie-nav'] = makeEl({ getBoundingClientRect() { rectCalls++; return { left: 900, right: 1200, top: 10, bottom: 60, width: 300, height: 50 }; } });
  const F = makeFp(c);
  const fp = F.fp, cam = F.cam;
  cam.position.set(0, 14, 0); cam.lookAt(0, 14, 100); cam.updateMatrixWorld(true);
  fp.rig = { gunVel: 355 };
  const tgt = { pos: new THREE.Vector3(0, 14, 120), vel: { x: 20, y: 0, z: 0 }, alive: true };
  fp.lockedTarget = tgt; fp.lockD = 120;
  for (let i = 0; i < 60; i++) { c.now += 1 / 60; fp._drawIhadss(); }
  const expect = gunVel => {
    const tHit = 120 / gunVel;
    const v = new THREE.Vector3(0 + 20 * tHit, 14, 120).project(cam);
    return [(v.x * 0.5 + 0.5) * 1280, (-v.y * 0.5 + 0.5) * 720];
  };
  out.ihadss = { arc: arcs[arcs.length - 1], expect355: expect(355), expect260: expect(260),
    rectCalls, frames: 60 };
}
{
  // 2c 锁定候选零分配 + 选择正确
  const c = makeCtx(FP_FILES);
  const F = makeFp(c); const fp = F.fp;
  const mk = (x, z, type) => ({ alive: true, type, label: type, pos: new THREE.Vector3(x, 0, z), group: { visible: true, position: null } });
  const list = [mk(30, 60, 'truck'), mk(2, 50, 'tank'), mk(-40, 20, 'sam'), mk(0, -50, 'truck')];
  fp.targets = { enabled: true, targets: list };
  F.heli.root.position.set(0, 14, 0); F.heli.root.updateMatrixWorld(true);
  const a1 = fp._collectLockCandidates(F.heli.root.position, new THREE.Vector3(0, 0, 1));
  const ids1 = a1.map(o => o);
  const n1 = a1.length;
  const a2 = fp._collectLockCandidates(F.heli.root.position, new THREE.Vector3(0, 0, 1));
  const sameArray = a1 === a2, sameObjs = a2.every((o, i) => o === ids1[i]);
  list[1].alive = false;
  const a3 = fp._collectLockCandidates(F.heli.root.position, new THREE.Vector3(0, 0, 1));
  const n3 = a3.length;
  const tailCleared = fp._candPool.objs[n3].t === null;
  list[1].alive = true;
  F.cam.position.set(0, 14, 0); F.cam.lookAt(0, 14, 100); F.cam.updateMatrixWorld(true);
  fp.updateLockHud(1 / 60, true);
  out.lock = { n1, sameArray, sameObjs, n3, tailCleared, picked: fp.lockedTarget && fp.lockedTarget.type };
}
{
  // 2d 帧率无关收敛：W 推杆 1 秒，30fps 与 120fps 的前向速度
  const run = fps => {
    const c = makeCtx(FP_FILES);
    const F = makeFp(c);
    F.HOST.groundHeightAt = () => 0;
    F.FLY.state = 'hover'; F.FLY.fp = true; F.FLY.alt = 14;
    F.HOST.flightInput.set('keyboard', 'w', true);
    F.HOST.flightInput.set('keyboard', 'a', true);
    for (let i = 0; i < fps; i++) { c.now += 1 / fps; F.fp.updateFlight(1 / fps); }
    return { spd: F.fp.spd, yaw: F.FLY.yaw, dk60: F.fp._dk(7, 1 / 60) };
  };
  out.frameRate = { f30: run(30), f60: run(60), f120: run(120) };
}

// ---------- 3. 65-weapons ----------
const W_FILES = ['00-utils.js', '01-host.js', '05-config.js', '64-weapontex.js', '65-weapons.js'];
function makeRig(groundFn) {
  let calls = 0;
  const c = makeCtx(W_FILES);
  const api = vm.runInContext('({HOST,WeaponRig})', c);
  api.HOST.S = { running: true, time: 0 };
  api.HOST.groundHeightAt = (x, z) => { calls++; return groundFn(x, z); };
  const rig = Object.create(api.WeaponRig.prototype);
  const rootObj = new THREE.Object3D();
  Object.assign(rig, {
    _triggers: api.HOST.makeHeldInputs(['gun', 'rocket']), _fireBlocked: false,
    gunAmmo: 10, rocketAmmo: 10, hfAmmo: 0, _gt: 0, _rkT: 0, _rkSide: 0, _kick: 0,
    launched: new Set(), hfList: [], barrel: null, pod: null,
    muzzle: new THREE.Vector3(0.04, 0.46, 3.7),
    rkMuzzles: [new THREE.Vector3(-1.31, 0.79, 2.06), new THREE.Vector3(1.31, 0.79, 2.06)],
    rockets: [{ g: new THREE.Group(), life: 0, vel: 0, dir: new THREE.Vector3(), spin: 0, smoke: 0 }],
    tracers: [], flashes: [], puffs: [], frags: [], shocks: [], flying: [], ricochetTracers: [],
    _craters: [], _craterEmbers: [], _xl: { t: 1, life: 1, peak: 0 },
    _xLight: { intensity: 0, position: new THREE.Vector3() },
    apache: { root: rootObj }, scene: { add() {}, remove() {} },
    targets: null, airTargets: null, enemyAir: null, narrative: null, gunVel: 355,
  });
  rig.rockets[0].g.visible = false;
  return { c, api, rig, calls: () => calls, reset: () => { calls = 0; } };
}
{
  // 3a 高地火箭半瞄准：地面 10，离地 2u，目标在右前方
  const R = makeRig(() => 10);
  R.rig.apache.root.position.set(0, 12, 0); R.rig.apache.root.updateMatrixWorld(true);
  R.rig.targets = { enabled: true, nearestAhead: () => ({ pos: new THREE.Vector3(10, 10, 30) }) };
  const ok = R.rig.launchRocket();
  const d = R.rig.rockets[0].dir;
  out.rocketAim = { ok, dir: [d.x, d.y, d.z] };
}
{
  // 3b 爆炸飞溅尘贴当地地面
  const R = makeRig(() => 10);
  const puffs = [];
  Object.assign(R.rig, { _puff: (x, y, z, o) => { puffs.push({ y, color: o.color }); return null; },
    _crater() {}, _persistBlast() {}, spawnFrags() {}, _shock() {} });
  R.rig.explosion(0, 10.2, 0, 2);
  const splash = puffs.filter(p => p.color === 0x8a8175).map(p => p.y);
  out.splash = { n: splash.length, minY: Math.min(...splash), maxY: Math.max(...splash) };
}
{
  // 3c 曳光每切片只采样一次地面，轨迹不变
  const R = makeRig(() => 0);
  const m = new THREE.Group(); m.visible = true; m.position.set(0, 10, 0);
  const t = { m, life: 0.6, dir: new THREE.Vector3(0, 0, 1), vel: 355 };
  R.rig.tracers = [t];
  R.reset();
  R.rig.update(1 / 60, { quaternion: new THREE.Quaternion(), position: new THREE.Vector3() }, 0, 1);
  const seg = Math.min(12, Math.max(1, Math.ceil(355 / 60 / 0.8)));
  const flyCalls = R.calls();
  // 撞地：曳光从 0.5 高度斜向下
  const R2 = makeRig(() => 0);
  const puffs = [];
  R2.rig._puff = (x, y, z) => { puffs.push(y); return null; };
  const m2 = new THREE.Group(); m2.visible = true; m2.position.set(0, 0.5, 0);
  R2.rig.tracers = [{ m: m2, life: 0.6, dir: new THREE.Vector3(0, -0.5, 1).normalize(), vel: 355 }];
  R2.rig.update(1 / 60, { quaternion: new THREE.Quaternion(), position: new THREE.Vector3() }, 0, 1);
  out.tracer = { seg, flyCalls, z: m.position.z, expectZ: 355 / 60, hitVisible: m2.visible, puffYs: puffs };
}
{
  // 3d 炮口火光衰减帧率无关
  const run = (n, dt) => {
    const R = makeRig(() => 0);
    R.rig._mzlLight = { intensity: 5.2 };
    for (let i = 0; i < n; i++) R.rig._updateImpactFx(dt);
    return R.rig._mzlLight.intensity;
  };
  out.mzl = { a60: run(2, 1 / 60), a30: run(1, 1 / 30), one60: run(1, 1 / 60) };
}

// ---------- 4. 50-controls：环绕相机地形钳制 / 双指距离 ----------
{
  const mk = ground => {
    const c = makeCtx(['00-utils.js', '01-host.js', '05-config.js', '50-controls.js']);
    const api = vm.runInContext('({HOST,Orbit})', c);
    if (ground != null) api.HOST.groundHeightAt = () => ground;
    const cam = new THREE.PerspectiveCamera();
    const dom = { style: {}, addEventListener() {}, hasPointerCapture: () => false, releasePointerCapture() {}, setPointerCapture() {} };
    const o = new api.Orbit(cam, dom);
    o.target.set(0, 31, 0); o.tTarget.copy(o.target);
    o.phi = o.tPhi = 1.545; o.dist = o.tDist = 13;
    o.update(1 / 60);
    o._ptr.set(1, { x: 0, y: 0 }); o._ptr.set(2, { x: 3, y: 4 });
    return { y: cam.position.y, pinch: o._pinchDist() };
  };
  out.orbit = { high: mk(40), none: mk(null), low: mk(5) };
}

// ---------- 5. 48-rescue：挥手不再自拷贝 ----------
{
  const c = makeCtx(['00-utils.js', '01-host.js', '05-config.js', '48-rescue.js'], { vcKit: () => ({}) });
  const api = vm.runInContext('({Rescue})', c);
  const r = Object.create(api.Rescue.prototype);
  let copies = 0, skins = 0;
  r._sk = { bones: [{ quaternion: { copy() { copies++; } } }, { quaternion: { copy() { copies++; } } }], last: -1e9 };
  r._skin = () => { skins++; };
  r._setPose(null);
  const nullCopies = copies;
  r._setPose([{}, {}], true);
  out.rescue = { nullCopies, arrCopies: copies - nullCopies, skins };
}

// ---------- 6. 40-post：噪声时间回绕 ----------
{
  const c = makeCtx(['00-utils.js', '01-host.js', '05-config.js']);
  vm.runInContext('class FSQuad { constructor(mat) { this.mat = mat; this.scene = {}; this.cam = {}; } render() {} dispose() {} }', c);
  vm.runInContext(src('40-post.js') + '\nthis.Composer = Composer;', c, { filename: '40-post.js' });
  const renderer = { setRenderTarget() {}, clear() {}, render() {}, info: { render: { calls: 0 } }, autoClear: true };
  const comp = new c.Composer(renderer, {});
  comp.setSize(64, 32);
  const cam = new THREE.PerspectiveCamera();
  const u = comp.final.mat.uniforms;
  comp.render({}, cam, 3600.5); const t1 = u.uTime.value;
  comp.render({}, cam, 12.25); const t2 = u.uTime.value;
  comp.render({}, cam, NaN); const t3 = u.uTime.value;
  out.post = { t1, t2, t3 };
}

console.log(JSON.stringify(out));
