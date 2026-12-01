// ============================================================
// hark_g3_drive.js — 2026-11-30 第 3 组（4x/5x/6x 审核修复）纯逻辑驱动器（node 桩，无浏览器）
// 用法：node hark_g3_drive.js <case>   输出 JSON 供 pytest 断言。
// 加载真实 src/three.module.min.js（r160）与被测源文件，只桩出被测方法用不到/
// 依赖更高编号文件的全局（rnd/TAU/duneFarH/HOST/window 等）。被测对象不 mock：
// WeaponRig 用 Object.create(prototype) 后只装被测方法读取的字段，避免构造函数里
// 的 canvas/GLB 依赖。
// ============================================================
'use strict';
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const APP = path.join(__dirname, '..', '..', 'src', 'app');
const read = f => fs.readFileSync(path.join(APP, f), 'utf8');

const R = o => JSON.parse(JSON.stringify(o, (k, v) => typeof v === 'number' ? +v.toFixed(6) : v));

async function loadThree() {
  return import(pathToFileURL(path.join(__dirname, '..', '..', 'src', 'three.module.min.js')).href);
}

function loadWeapons(THREE, HOST) {
  const src = read('65-weapons.js');
  const stubs = {
    rnd: (a, b) => (b === undefined ? (a === undefined ? 0.5 : a * 0.5) : (a + b) / 2),
    TAU: Math.PI * 2, PI: Math.PI, duneFarH: () => 0, clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    GUN: { AMMO: 1200, RPM: 625 }, ROCKET: { AMMO: 38 },
  };
  const names = Object.keys(stubs);
  const fn = new Function('THREE', 'HOST', ...names, src + '\n;return { WeaponRig };');
  return fn(THREE, HOST, ...names.map(n => stubs[n])).WeaponRig;
}

function bareRig(THREE, WeaponRig) {
  const rig = Object.create(WeaponRig.prototype);
  rig.scene = new THREE.Scene();
  return rig;
}

function mkPuffs(THREE, n) {
  const arr = [];
  for (let i = 0; i < n; i++) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial());
    m.visible = false;
    arr.push({ m, life: 0, life0: 0 });
  }
  return arr;
}

const CASES = {
  // 审核 #2：破片池复用时 scale/rotation 复位
  async frags() {
    const THREE = await loadThree();
    const W = loadWeapons(THREE, { S: { env: 'day' } });
    const rig = bareRig(THREE, W);
    rig.frags = [];
    const geo = new THREE.BoxGeometry(0.1, 0.1, 0.1), mat = new THREE.MeshBasicMaterial();
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(geo, mat); m.visible = false;
      rig.frags.push({ m, v: new THREE.Vector3(), w: new THREE.Vector3(), t: 0, life: 0 });
    }
    // 模拟上一轮寿命尾段：缩到 0.01、带翻滚，然后回池
    for (const f of rig.frags) { f.m.scale.setScalar(0.01); f.m.rotation.set(1, 2, 3); }
    rig.spawnFrags(0, 1, 0, 2);
    const spawned = rig.frags.filter(f => f.m.visible).map(f => ({ s: f.m.scale.x, rx: f.m.rotation.x }));
    // clearTransient 隐藏时也复位
    rig.tracers = []; rig.flashes = []; rig.puffs = []; rig.rockets = []; rig.shocks = []; rig.flying = [];
    rig.frags[2].m.visible = true; rig.frags[2].m.scale.setScalar(0.02);
    rig.clearTransient();
    return R({ spawned, afterClear: rig.frags.map(f => f.m.scale.x), visible: rig.frags.map(f => f.m.visible) });
  },

  // 审核 #4③：池满时 prio 烟团回收剩余寿命最短的非 prio 烟团；非 prio 仍返回 null
  async puffPrio() {
    const THREE = await loadThree();
    const W = loadWeapons(THREE, { S: { env: 'day' } });
    const rig = bareRig(THREE, W);
    rig.puffs = mkPuffs(THREE, 4);
    rig.glow = null; rig.smokeTex = null;
    const lifes = [0.5, 0.2, 0.9, 0.4];
    for (const L of lifes) { const p = rig._puff(0, 0, 0, { life: L }); p.life = L; }
    const plain = rig._puff(0, 0, 0, { life: 1 });            // 满池、非 prio → null
    const pr = rig._puff(1, 2, 3, { life: 0.65, prio: true }); // 满池、prio → 回收 life=0.2 那个
    const idx = rig.puffs.indexOf(pr);
    // 再来 4 次 prio：只能回收剩下 3 个非 prio，第 4 次返回 null（prio 之间不互相挤占）
    const more = [];
    for (let i = 0; i < 4; i++) more.push(rig._puff(0, 0, 0, { life: 1, prio: true }) ? 1 : 0);
    return R({ plainNull: plain === null, prioIdx: idx, prioLife: pr && pr.life, prioPos: pr && pr.m.position.toArray(),
      prioFlag: pr && pr.prio, more });
  },

  // 审核 #19：hfReady = 可见且未离架节点数（与 hfAmmo 取小）
  async hfReady() {
    const THREE = await loadThree();
    const W = loadWeapons(THREE, { S: { env: 'day' } });
    const rig = bareRig(THREE, W);
    rig.hfList = [];
    for (let i = 0; i < 8; i++) rig.hfList.push(new THREE.Object3D());
    rig.launched = new Set();
    rig.gunAmmo = 1200; rig.rocketAmmo = 38;
    rig.reload(false);
    const unmounted = { hfAmmo: rig.hfAmmo, ready: rig.hfReady() };
    rig.reload(true);
    const mounted = { hfAmmo: rig.hfAmmo, ready: rig.hfReady() };
    rig.launched.add(rig.hfList[0]); rig.launched.add(rig.hfList[1]); rig.hfAmmo = 6;
    const after2 = rig.hfReady();
    return R({ unmounted, mounted, after2 });
  },

  // 审核 #11：Betty 静音门控 + AMMO 只在运行中告警
  async betty() {
    const spoken = [];
    let cancelled = 0;
    const synth = {
      speaking: false, pending: false,
      getVoices: () => [], addEventListener() {},
      speak(u) { spoken.push(u.text); }, cancel() { cancelled++; },
    };
    const win = { speechSynthesis: synth };
    function Utter(t) { this.text = t; }
    const HOST = { S: { running: false }, rig: { gunAmmo: 10, hfAmmo: 0, hfReady: () => 0 } };
    const FLY = { alt: 20, state: 'hover' };
    const fn = new Function('window', 'speechSynthesis', 'SpeechSynthesisUtterance', 'HOST', 'FLY', 'performance',
      read('47-betty.js') + '\n;return { Betty };');
    let now = 0;
    const perf = { now: () => now };
    const { Betty } = fn(win, synth, Utter, HOST, FLY, perf);
    const b = new Betty();
    // ① 非运行态：弹药低也不报
    b.update(0.016); now += 20000;
    const idle = spoken.length;
    // ② 运行态：报 AMMO
    HOST.S.running = true; b.update(0.016);
    const running = spoken.slice();
    // ③ 静音：不报，且正在播报的被 cancel
    HOST.audio = { enabled: false }; now += 20000; synth.speaking = true;
    b.update(0.016); b.speak('TEST');
    const mutedCount = spoken.length;
    // ④ 未注册 HOST.audio（旧行为）：照常播报
    delete HOST.audio; synth.speaking = false; b.speak('TEST2');
    return { idle, running, mutedCount, cancelled, last: spoken[spoken.length - 1] };
  },

  // 审核 #5：分解视图下后坐以基准 z 为零点（直接驱动 update 中"炮管后坐恢复"段的同款公式）
  async barrel() {
    const THREE = await loadThree();
    const W = loadWeapons(THREE, { S: { env: 'day' } });
    const src = read('65-weapons.js');
    const i0 = src.indexOf('// 审核 #5'), i1 = src.indexOf('// ---- 曳光运动/衰减', i0);
    const body = src.slice(src.indexOf('if (this.barrel)', i0), i1);
    const step = new Function('a', 'dt', body.replace(/this\./g, 'rig.').replace(/^/, 'const rig = this;\n'));
    const barrel = new THREE.Object3D();
    const a = { origin: new Map([[barrel, new THREE.Vector3(0, 0, 0)]]),
                explodeDir: new Map([[barrel, new THREE.Vector3(0.1, 0, 1.2)]]), _explodeT: 0.5 };
    const rig = { barrel, _kick: 0 };
    step.call(rig, a, 0.016);
    const rest = barrel.position.z;          // 期望 1.2*0.5*2.4 = 1.44
    rig._kick = 0.1; step.call(rig, a, 0.016);
    const kicked = barrel.position.z;        // 期望 < 1.44（向后后坐）
    for (let i = 0; i < 200; i++) step.call(rig, a, 0.016);
    const settled = barrel.position.z;       // 期望回到 1.44
    a._explodeT = 0; for (let i = 0; i < 2; i++) step.call(rig, a, 0.016);
    return R({ rest, kicked, settled, closed: barrel.position.z, kick: rig._kick });
  },
};

(async () => {
  const c = process.argv[2];
  if (!CASES[c]) { console.error('未知 case: ' + c); process.exit(2); }
  const out = await CASES[c]();
  process.stdout.write(JSON.stringify(out));
})().catch(e => { console.error(e && e.stack || e); process.exit(1); });
