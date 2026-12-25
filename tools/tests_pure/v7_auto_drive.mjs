// v7-auto 人工验收自动化驱动：真实执行 src/app 源码（node vm + 真实 three），无 GPU、无 DOM。
// 覆盖 TEST-manual.md 中 v6 纯测尚未覆盖的缺口：
//   P8 帧率无关（30fps vs 144fps，同一 2 秒输入）——46-fpview 驾驶收敛 + 65-weapons 地狱火导引/加速/炮口火光/后坐；
//   V2 沙丘——浏览器真实网格（30-world PlaneGeometry 470/220 + makeGroundHeightSampler）在 (26.5,-35) 的地面 >5，
//      并对整圈网格采样复核外缘无断崖；
//   P1/P2 Betty——ALTITUDE / AMMO / PULL UP 长时间持续条件下按冷却节流、不刷屏；
//   P6 照明弹——真实 launchFlare + _tickNightOps 全程（升空→点燃→伞降），坡地上空落地附近熄灭、全程不入地；
//   U3 配乐——胜利后 1 秒内重开：鼓点持续、无重复叠加、无静音空窗。
// 输出 JSON，供 test_v7_auto_*.py 断言；每项独立 try/catch，失败写入 errors。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const THREE = await import(pathToFileURL(path.join(root, 'src/three.module.min.js')).href);
const src = f => fs.readFileSync(path.join(root, 'src/app', f), 'utf8');
const out = { errors: {} };
function section(name, fn) {
  try { out[name] = fn(); } catch (e) { out.errors[name] = String(e && e.stack || e); }
}
// 从源码切出 [start, end) 片段（end 缺省到文件尾）
function cut(text, start, end) {
  const a = text.indexOf(start);
  if (a < 0) throw new Error('切片起点缺失：' + start);
  const b = end ? text.indexOf(end, a + start.length) : text.length;
  if (b < 0) throw new Error('切片终点缺失：' + end);
  return text.slice(a, b);
}

// ---------- 通用 vm 上下文（同 v6_g2_drive 口径） ----------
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

// ======================= P8：帧率无关 =======================
const FP_FILES = ['00-utils.js', '01-host.js', '05-config.js', '45-flight.js', '46-fpview.js'];
function makeFp(c) {
  const api = vm.runInContext('({HOST,FLY,FPView})', c);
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
// 同一 2 秒输入脚本：0–1s 按住 W+A+R（前推+左转+爬升），1–2s 松开前三键改按 E（右侧飞）+ ↓ 俯仰键。
// 切换点 1.0s 对 30/144fps 均落在帧边界，两种帧率看到的是完全相同的输入时间线。
function fpRun(fps) {
  const c = makeCtx(FP_FILES);
  const F = makeFp(c);
  F.HOST.groundHeightAt = () => 0;
  Object.assign(F.FLY, { state: 'hover', fp: true, alt: 14, x: 0, z: 0, yaw: 0, pitch: 0, roll: 0 });
  const set = (k, v) => F.HOST.flightInput.set('keyboard', k, v);
  const n = 2 * fps;
  let maxPitchStep = 0;
  for (let i = 0; i < n; i++) {
    if (i === 0) { set('w', true); set('a', true); set('r', true); }
    if (i === fps) { set('w', false); set('a', false); set('r', false); set('e', true); F.fp.pitchKeys = -1; }
    c.now += 1 / fps;
    const p0 = F.FLY.pitch;
    F.fp.updateFlight(1 / fps);
    maxPitchStep = Math.max(maxPitchStep, Math.abs(F.FLY.pitch - p0) * fps);   // 角速度上界（rad/s）
  }
  const S = F.HOST.S;
  return { spd: F.fp.spd, vSide: F.fp.vSide, vy: F.fp.vy, vYaw: F.fp.vYaw, vPitch: F.fp.vPitch,
    yaw: F.FLY.yaw, pitch: F.FLY.pitch, roll: F.FLY.roll, x: F.FLY.x, z: F.FLY.z, alt: F.FLY.alt,
    leanP: S._leanP || 0, leanR: S._leanR || 0, maxPitchRate: maxPitchStep };
}
section('p8_fp', () => ({ f30: fpRun(30), f144: fpRun(144), f60: fpRun(60) }));

const W_FILES = ['00-utils.js', '01-host.js', '05-config.js', '64-weapontex.js', '65-weapons.js'];
function makeRig() {
  const c = makeCtx(W_FILES);
  const api = vm.runInContext('({HOST,WeaponRig})', c);
  api.HOST.S = { running: true, time: 0 };
  api.HOST.groundHeightAt = () => 0;
  const rig = Object.create(api.WeaponRig.prototype);
  Object.assign(rig, {
    _triggers: api.HOST.makeHeldInputs(['gun', 'rocket']), _fireBlocked: false,
    gunAmmo: 10, rocketAmmo: 10, hfAmmo: 0, _gt: 0, _rkT: 0, _rkSide: 0, _kick: 0,
    launched: new Set(), hfList: [], barrel: null, pod: null,
    muzzle: new THREE.Vector3(0.04, 0.46, 3.7),
    rkMuzzles: [new THREE.Vector3(-1.31, 0.79, 2.06), new THREE.Vector3(1.31, 0.79, 2.06)],
    rockets: [], tracers: [], flashes: [], puffs: [], frags: [], shocks: [], flying: [], ricochetTracers: [],
    _craters: [], _craterEmbers: [], _xl: { t: 1, life: 1, peak: 0 },
    _xLight: { intensity: 0, position: new THREE.Vector3() },
    apache: { root: new THREE.Object3D() }, scene: { add() {}, remove() {} },
    targets: null, airTargets: null, enemyAir: null, narrative: null, gunVel: 355,
    _puff() { return null; },
  });
  return { c, api, rig };
}
// 地狱火对横穿空中目标的导引：同一 2 秒，目标按解析轨迹 p(t)=p0+v·t 移动（与帧率无关）
function hfRun(fps) {
  const R = makeRig();
  const tgt = { alive: true, pos: new THREE.Vector3(60, 30, 260) };
  const g = new THREE.Group(); g.position.set(0, 20, 0);
  const f = { g, dir: new THREE.Vector3(0, 0, 1), v: 40, v0: 40, t: 0, smoke: 0, tgt, air: true };
  R.rig.flying.push(f);
  const cam = { quaternion: new THREE.Quaternion(), position: new THREE.Vector3() };
  const n = 2 * fps;
  for (let i = 0; i < n; i++) {
    const t = (i + 1) / fps;
    tgt.pos.set(60 - 25 * t, 30, 260);
    R.rig.update(1 / fps, cam, t, 1);
  }
  return { alive: R.rig.flying.length, v: f.v, dir: [f.dir.x, f.dir.y, f.dir.z], pos: [g.position.x, g.position.y, g.position.z],
    t: f.t };
}
// 导引律本身：远处（1e5u）固定目标、初始偏角 5°，0.5 秒后剩余偏角。目标极远 → 视线角不随弹体位移变化，
// 剩余偏角只由每帧 lerp 系数决定；小角度下指数式帧率无关，旧式 dt·4.5 在 30/144fps 会差约 15%
function hfAimRun(fps) {
  const R = makeRig();
  const a0 = 5 * Math.PI / 180;
  const tgt = { alive: true, pos: new THREE.Vector3(Math.sin(a0) * 1e5, 20, Math.cos(a0) * 1e5) };
  const g = new THREE.Group(); g.position.set(0, 20, 0);
  const f = { g, dir: new THREE.Vector3(0, 0, 1), v: 40, v0: 40, t: 0, smoke: 0, tgt, air: true };
  R.rig.flying.push(f);
  const cam = { quaternion: new THREE.Quaternion(), position: new THREE.Vector3() };
  for (let i = 0; i < fps / 2; i++) R.rig.update(1 / fps, cam, (i + 1) / fps, 1);
  const to = tgt.pos.clone().sub(g.position).normalize();
  return { deg: f.dir.angleTo(to) * 180 / Math.PI };
}
// 炮口火光与后坐：1/6 秒（30/144fps 的公共帧边界）后的衰减终值。
// 火光初值取 5000（真实峰值 5.2 在 1/6 秒内已被 ≤0.05 截零，无法比较曲线），只为观察同一指数曲线
function decayRun(fps) {
  const R = makeRig();
  R.rig._mzlLight = { intensity: 5000 };
  R.rig._kick = 1;
  R.rig.barrel = new THREE.Object3D();
  const cam = { quaternion: new THREE.Quaternion(), position: new THREE.Vector3() };
  const n = Math.round(fps / 6);
  for (let i = 0; i < n; i++) R.rig.update(1 / fps, cam, (i + 1) / fps, 1);
  return { mzl: R.rig._mzlLight.intensity, kick: R.rig._kick };
}
section('p8_weapons', () => ({ aim30: hfAimRun(30), aim144: hfAimRun(144), aim60: hfAimRun(60), hf30: hfRun(30), hf144: hfRun(144), d30: decayRun(30), d144: decayRun(144), d60: decayRun(60) }));

// ======================= V2：沙丘真实网格 =======================
section('v2_dune_grid', () => {
  const c = makeCtx(['00-utils.js', '01-host.js', '05-config.js', '15-terrain.js']);
  const world = src('30-world.js');
  const sampler = cut(world, 'function makeGroundHeightSampler', '\n}\n') + '\n}\nthis.makeGroundHeightSampler = makeGroundHeightSampler;';
  vm.runInContext(sampler, c, { filename: '30-world.js#makeGroundHeightSampler' });
  // 与 30-world 同参构建远景沙丘网格（470×470，220 段，停机坪下沉剖面一致）
  const geoSrc = cut(world, 'const duneFarGeo = new THREE.PlaneGeometry', 'duneFarGeo.computeVertexNormals();');
  const build = new Function('THREE', 'PI', 'duneFarH', geoSrc + '\n}\nreturn duneFarGeo;');
  const geo = build(THREE, Math.PI, vm.runInContext('duneFarH', c));
  const duneFar = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
  duneFar.position.y = vm.runInContext('GROUND_Y', c);
  duneFar.visible = true;
  const pad = { visible: false, geometry: { parameters: {} } };
  const ground = c.makeGroundHeightSampler(pad, duneFar, () => 'desert');
  const H = vm.runInContext('duneFarH', c);
  const probe = { x: 26.5, z: -35 };
  const g = ground(probe.x, probe.z);
  // 整圈网格采样：外缘（r 44–50）径向梯度上限、r>48.5 归零（网格线性插值的半格容差）
  let maxGrad = 0, maxBeyond = 0, maxEdge = 0;
  for (let a = 0; a < Math.PI * 2; a += 0.01) {
    const sx = Math.sin(a), cz = Math.cos(a);
    let prev = ground(sx * 40, cz * 40);
    for (let r = 40.25; r <= 52; r += 0.25) {
      const h = ground(sx * r, cz * r);
      maxGrad = Math.max(maxGrad, Math.abs(h - prev) / 0.25); prev = h;
      if (r > 48 + 2.2) maxBeyond = Math.max(maxBeyond, Math.abs(h - duneFar.position.y + 0.004));
      if (r >= 47.5 && r <= 48) maxEdge = Math.max(maxEdge, h);
    }
  }
  return { probe, ground: g, analytic: H(probe.x, probe.z), maxGridGrad: maxGrad, maxBeyond, maxEdge,
    segments: geo.parameters.widthSegments, size: geo.parameters.width };
});

// ======================= P1/P2：Betty 冷却 =======================
function makeBetty(HOST, FLY) {
  const spoken = []; const st = { cancels: 0, speaking: false };
  const speechSynthesis = { getVoices: () => [], speak(u) { spoken.push([clock.now / 1000, u.text]); },
    cancel() { st.cancels++; }, addEventListener() {},
    get speaking() { return st.speaking; }, get pending() { return false; } };
  function SpeechSynthesisUtterance(t) { this.text = t; }
  const window = { speechSynthesis };
  const clock = { now: 0 };
  const performance = { now: () => clock.now };
  const g = new Function('window', 'speechSynthesis', 'SpeechSynthesisUtterance', 'HOST', 'FLY', 'performance', 'document',
    'const _w = window;\n' + src('47-betty.js').replace("'speechSynthesis' in window", "'speechSynthesis' in _w") + '\nreturn betty;');
  const b = g(window, speechSynthesis, SpeechSynthesisUtterance, HOST, FLY, performance, { hidden: false });
  return { b, spoken, clock };
}
section('p12_betty', () => {
  const res = {};
  // ALTITUDE：高地（地面 20）上 30 秒内反复"下沉→拉起"，每次下沉都满足离地 <4、下降率 >1u/s
  {
    const HOST = { S: { running: true, _mission: null }, groundHeightAt: () => 20 };
    const FLY = { alt: 23.5, vrs: false, state: 'hover', x: 3, z: 3 };
    const B = makeBetty(HOST, FLY);
    const dt = 1 / 60; let descendFrames = 0;
    for (let i = 0; i < 30 * 60; i++) {
      B.clock.now += dt * 1000;
      const ph = (i % 120) / 120;              // 2 秒周期：前 1 秒以 2u/s 下降，后 1 秒爬回
      FLY.alt += (ph < 0.5 ? -2 : 2) * dt;
      if (ph < 0.5) descendFrames++;
      B.b.update(dt);
    }
    res.altitude = { times: B.spoken.filter(s => s[1] === 'ALTITUDE').map(s => s[0]), descendFrames };
  }
  // AMMO：准备型关卡弹药 <20% 持续 40 秒
  {
    const m = { phase: 'active', frozen: false, preparation: { id: 1 }, variant: 'std' };
    const HOST = { S: { running: true, _mission: m }, rig: { gunAmmo: 150, rocketAmmo: 2, hfAmmo: 0 },
      missionPreparation: { ammo: () => ({ gun: 1200, rocket: 38, hellfire: 8 }) }, groundHeightAt: () => 0 };
    const FLY = { alt: 14, vrs: false, state: 'hover', x: 0, z: 0 };
    const B = makeBetty(HOST, FLY);
    for (let i = 0; i < 40 * 30; i++) { B.clock.now += 1000 / 30; B.b.update(1 / 30); }
    const t40 = B.spoken.filter(s => s[1] === 'AMMO').map(s => s[0]);
    // 阈值边界：恰好 20%（1246×0.2=249.2）以上不报
    HOST.rig.gunAmmo = 250; HOST.rig.rocketAmmo = 0;
    const before = B.spoken.length;
    for (let i = 0; i < 20 * 30; i++) { B.clock.now += 1000 / 30; B.b.update(1 / 30); }
    const aboveThreshold = B.spoken.length - before;
    // 结算冻结后不再报
    HOST.rig.gunAmmo = 10; m.frozen = true;
    const b2 = B.spoken.length;
    for (let i = 0; i < 30 * 30; i++) { B.clock.now += 1000 / 30; B.b.update(1 / 30); }
    res.ammo = { times: t40, aboveThreshold, afterSettle: B.spoken.length - b2 };
  }
  // PULL UP：涡环持续 10 秒
  {
    const HOST = { S: { running: true, _mission: null }, groundHeightAt: () => 0 };
    const FLY = { alt: 14, vrs: true, state: 'hover', x: 0, z: 0 };
    const B = makeBetty(HOST, FLY);
    for (let i = 0; i < 10 * 60; i++) { B.clock.now += 1000 / 60; B.b.update(1 / 60); }
    res.pullUp = { times: B.spoken.filter(s => s[1] === 'PULL UP').map(s => s[0]) };
  }
  return res;
});

// ======================= P6：照明弹全程 =======================
section('p6_flare', () => {
  const no = src('70-nightops.js');
  const code = cut(no, 'function launchFlare()', 'function resetNightOps()');
  const V3 = THREE.Vector3;
  const run = (groundFn, hx, hz, alt, yaw) => {
    const mk = () => ({ intensity: 0, position: new V3() });
    const F = { light: mk(), sp: { visible: false, material: { opacity: 0 }, scale: { setScalar() {} }, position: new V3() },
      chute: { visible: false, position: new V3() }, on: false, ph: 'up', p: new V3(), v: new V3(), t: 0, smk: 0 };
    const NIGHT = { flir: false, scan: 0, flares: 4, fl: F };
    const scope = { NIGHT, HOST: { groundHeightAt: groundFn }, rig: { _puff() {} }, rnd: () => 0.5, G_U: 4.32,
      _flirScan() {}, _flareInit() {}, toast() {}, audio: null, FLY: { yaw },
      apache: { root: { position: new V3(hx, alt, hz) } } };
    const api = new Function(...Object.keys(scope), code + '\nreturn { launchFlare, _tickNightOps };')(...Object.values(scope));
    api.launchFlare();
    const dt = 1 / 30;
    let t = 0, minClear = Infinity, maxLit = 0, apex = -Infinity, burnStart = null, litBelow = 0, upMinClear = Infinity;
    while (F.on && t < 40) {
      api._tickNightOps(dt); t += dt;
      apex = Math.max(apex, F.p.y);
      if (F.ph === 'burn' && burnStart === null) burnStart = t;
      const gy = groundFn(F.p.x, F.p.z);
      if (F.on && F.ph === 'up') upMinClear = Math.min(upMinClear, F.p.y - gy);
      if (F.on) {
        minClear = Math.min(minClear, F.p.y - gy);
        if (F.light.intensity > 0) maxLit = Math.max(maxLit, F.light.intensity);
        if (F.light.intensity > 0 && F.p.y < gy) litBelow++;
      }
    }
    const gyEnd = groundFn(F.p.x, F.p.z);
    return { on: F.on, life: t, burnStart, upMinClear, byGround: F.t <= 25, endClear: F.p.y - gyEnd, minClear, maxLit, litBelow, intensity: F.light.intensity,
      spVisible: F.sp.visible, chute: F.chute.visible, apexClear: apex - groundFn(hx, hz), flaresLeft: NIGHT.flares };
  };
  // 坡地：沿 +Z 每 1u 抬高 0.5u（坡度约 27°），从山坡上方 8u 处朝上坡方向发射
  const slope = (x, z) => Math.max(0, 10 + 0.5 * z);
  // 夜间山地丘陵：起伏地形
  const hills = (x, z) => 12 + 6 * Math.sin(x * 0.08) + 5 * Math.cos(z * 0.07);
  // 陡坡前方：z>12 后地面以 1.6 的坡率抬升（约 58°）——伞降期间地面迎上来，应在离地 0.5u 内熄灭
  const ridge = (x, z) => Math.max(0, 1.6 * (z - 12));
  // 斜坡缓升：燃烧末段地面抬升到伞降高度附近
  const ramp = (x, z) => Math.max(0, 1.05 * (z - 4));
  // 台地：发射点在台地下方平地（z<9 为 0），照明弹飞上 15u 高的台地上空后伞降——应在台地面上方 0.5u 内熄灭
  const mesa = (x, z) => (z > 9 ? 15 : 0);
  return {
    mesa: run(mesa, 0, 0, 6, 0),
    ridge: run(ridge, 0, 0, 6, 0),
    ramp: run(ramp, 0, 0, 5, 0),
    slopeUp: run(slope, 0, 0, 18, 0),
    hills: run(hills, 10, -20, hills(10, -20) + 10, 0.6),
    flat: run(() => 0, 0, 0, 14, 0),
  };
});

// ======================= U3：胜利后快速重开配乐 =======================
section('u3_music', () => {
  const HOST = {};
  const intervals = [];
  const g = new Function('HOST', 'setInterval', 'clearInterval', 'document', src('80-music.js'));
  g(HOST, (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; }, () => {}, { hidden: false });
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const kicks = [], snares = [], hats = [], victoryNotes = [];
  const node = () => ({ connect(x) { return x || node(); } });
  const ctx = { currentTime: 0, sampleRate: 8000,
    createGain: () => ({ gain: param(), connect(x) { return x || this; } }),
    createOscillator() {
      const o = { frequency: param(), type: 'sine', connect(x) { return x; }, stop() {},
        start(t) { if (o.type === 'triangle') victoryNotes.push(t); else if (o.type === 'sine') kicks.push(t); } };
      return o;
    },
    createBiquadFilter() {
      const f = { type: '', frequency: { value: 0 }, Q: { value: 0 }, connect(x) { f._next = x; return x; } };
      return f;
    },
    createBuffer: (ch, len) => ({ getChannelData: () => new Float32Array(len) }),
    createBufferSource() {
      const s = { buffer: null, _filter: null, connect(x) { s._filter = x; return x; }, stop() {},
        start(t) { (s._filter && s._filter.type === 'bandpass' ? snares : hats).push(t); } };
      return s;
    } };
  const audio = { ctx, musicBus: node(), enabled: true, setLoopGain() {}, playSample() {}, _sampGain: {} };
  const m = HOST.makeMusic(audio);
  m.start(); m.start();                         // 幂等：重复 start 不得建第二个调度器
  const tick = (dur) => {                       // 墙钟推进：每 16ms 一帧 update，每 100ms 一次调度器
    const end = ctx.currentTime + dur;
    let nextInt = Math.ceil(ctx.currentTime * 10 - 1e-9) / 10;
    while (ctx.currentTime < end - 1e-9) {
      ctx.currentTime = Math.min(end, ctx.currentTime + 0.016);
      m.update(0.016);
      while (nextInt <= ctx.currentTime + 1e-9) { for (const it of intervals) it.fn(); nextInt += 0.1; }
    }
  };
  // 正常一局：战斗 4 秒（基线节拍）
  m.setMode('battle'); tick(4);
  const baseKicks = kicks.length;
  // 通关→胜利，0.6 秒后重开（<1s），再连续触发两次 battle（模拟重开路径重复调用）
  m.setMode('victory'); const tVictory = ctx.currentTime; tick(0.6);
  const tRestart = ctx.currentTime;
  m.setMode('battle'); m.setMode('battle');
  tick(6);
  const after = kicks.filter(t => t >= tRestart);
  const gaps = after.slice(1).map((t, i) => +(t - after[i]).toFixed(4));
  const dup = after.length - new Set(after.map(t => t.toFixed(4))).size;
  const hatsAfter = hats.filter(t => t >= tRestart);
  const hatGaps = hatsAfter.slice(1).map((t, i) => t - hatsAfter[i]);
  return { intervals: intervals.length, baseKicks, mode: m.mode, battleOn: m.state().battleOn, victory: m.state().victory,
    restartDelay: tRestart - tVictory, firstKickDelay: after.length ? after[0] - tRestart : null,
    afterKicks: after.length, kickGaps: [...new Set(gaps)], dupKicks: dup,
    hatMin: hatGaps.length ? Math.min(...hatGaps) : null, hatMax: hatGaps.length ? Math.max(...hatGaps) : null,
    victoryNotes: victoryNotes.length, spb: 60 / 132 };
});

console.log(JSON.stringify(out));
