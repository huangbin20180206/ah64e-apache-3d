// ============================================================
// v5_g3_drive.js — v5 第 3 组修复的纯逻辑驱动器（node 桩，无浏览器）
// ============================================================
// 用法：node v5_g3_drive.js <case>，结果 JSON 打到 stdout 供 pytest 断言。
// 覆盖：87 敌机视线按需求值 / 巡逻机中弹反应；84 发射瞬间遮断不切 launch；
//       76 触屏升降高于上限不掉高、封锁期不逐帧写 DOM；82 过场按键放行规则；
//       97 威胁快照每帧不深拷贝。
// ============================================================
'use strict';
const fs = require('fs');
const path = require('path');

const APP = path.join(__dirname, '..', '..', 'src', 'app');
const src = f => fs.readFileSync(path.join(APP, f), 'utf8');

function loadAir(host) {
  const H = host || {};
  new Function('HOST', src('84-samwar.js') + '\n' + src('87-enemyair.js') + '\n;void HOST;')(H);
  return H;
}

// 87 测试几何：锚点 (0,42)，玩家 (30,14,60) 恰在长机 spawn 巡逻机头正前方（同 enemyair_drive）
function mkEnv(over) {
  return Object.assign({ dt: 0.05, heli: { x: 30, y: 14, z: 60 }, stability: 1, aim: null,
    aaRate: 1, aaDmg: 1, res: 1 }, over || {});
}

const CASES = {
  // 视线射线按需：远超失联视距零射线；攻击帧每机只投射一次（旧版 update+_fire 各一次）
  air_los_calls() {
    const H = loadAir();
    const mod = H.makeEnemyAir({ rng: () => 0.99, seed: 1 });
    let calls = 0;
    const env = mkEnv({ occluded: () => { calls++; return false; } });
    mod.spawn({ x: 0, z: 42 });
    let attackStep = -1;
    for (let i = 0; i < 200; i++) { mod.update(env); if (mod.units[0].phase === 'attack') { attackStep = i; break; } }
    // 把僚机挪出视距，只数长机
    const w = mod.units[1]; w.on = false;
    calls = 0;
    mod.update(env);
    const attackCalls = calls;
    const attackPhase = mod.units[0].phase;
    // 远离：玩家 500u 外，全部单元 0 射线
    const far = makeFar(H);
    return { attackStep, attackCalls, attackPhase, farCalls: far };
  },

  // 巡逻机被视锥外火力命中：转记忆搜索，记忆点=中弹时玩家位置；遮挡下不开火
  air_patrol_hit() {
    const H = loadAir();
    const mod = H.makeEnemyAir({ rng: () => 0.01, seed: 1 });
    // 玩家放在长机身后（巡逻机头反向），视锥外
    mod.spawn({ x: 0, z: 42 });
    const u = mod.units[0];
    const heli = { x: u.x - u.hx * 20, y: u.y, z: u.z - u.hz * 20 };
    const env = mkEnv({ heli, occluded: () => true });
    mod.update(env);
    const before = u.phase;
    const hit = mod.hitTest({ x: u.x, y: u.y, z: u.z }, 1);
    const after = u.phase;
    const mem = { ok: u.memOk, x: u.memX, z: u.memZ, memSearch: u.memSearch };
    mod.fireEvent = null; mod.hitPending = null;
    for (let i = 0; i < 20; i++) mod.update(env);
    const noFireOccluded = mod.fireEvent === null && mod.hitPending === null && u.gunN === 40;
    // 安全期中弹不转搜索
    const m2 = H.makeEnemyAir({ rng: () => 0.01, seed: 1 });
    m2.spawn({ x: 0, z: 42 });
    m2.update(mkEnv({ heli, safe: true }));
    const u2 = m2.units[0];
    m2.hitTest({ x: u2.x, y: u2.y, z: u2.z }, 1);
    return { before, hitOk: !!hit, after, mem, heli, noFireOccluded, safePhase: u2.phase };
  },

  // SAM：锁定结束时视线被遮断 → 不出弹、不切 launch、回 track；失锁导弹不再投射遮挡射线
  sam_lock_occluded() {
    const H = loadAir();
    const sam = H.makeSamWar({ seed: 20260917, rng: () => 0.1 });
    let occl = true, calls = 0;
    const env = { dt: 0.05, aaOn: true, heli: { x: 0, y: 14, z: 0, vx: 0, vy: 0, vz: 0 },
      sites: [{ id: 's1', x: 0, y: 0.8, z: 42 }], siteN: 1, aaRate: 1, aaDmg: 1,
      occluded: () => { calls++; return occl; } };
    const phases = new Set();
    for (let i = 0; i < 400; i++) { sam.update(env); phases.add(sam.phase); }
    const blocked = { launchN: sam.launchN, sawLaunch: phases.has('launch'), sawLock: phases.has('lock'),
      lockBrokenN: sam.lockBrokenN };
    // 恢复视线：应正常发射
    occl = false;
    for (let i = 0; i < 400 && sam.launchN === 0; i++) sam.update(env);
    const fired = sam.launchN;
    // 发射后令导弹失锁：之后每帧只剩 0 次导弹遮挡射线
    const m = sam.missiles.find(q => q.on);
    if (m) m.lost = true;
    calls = 0;
    sam.update(env);
    const lostCalls = calls;
    return { blocked, fired, lostCalls, phaseAfterFire: sam.phase };
  },

  // 76 触屏摇杆：高于常规上限时轻推升降不掉高；封锁期空闲不逐帧写 DOM
  mobile_alt() {
    const env = mkMobileEnv();
    const ms = env.HOST.mobileSticks;
    const F = env.FLY;
    F.state = 'hover'; F.fp = false; F.alt = 80; F.userAlt = null; F.x = 0; F.z = 0;
    ms._altStep(0.4);
    const highUp = F.userAlt;
    ms._altStep(-1);
    const highDown = F.userAlt;
    F.alt = 39.9; F.userAlt = null;
    ms._altStep(0.4);
    const normalCap = F.userAlt;
    F.userAlt = 3; ms._altStep(-5);
    const floor = F.userAlt;
    // 封锁期：空闲时 update 不得写 style
    env.blocked.v = true;
    env.writes.n = 0;
    for (let i = 0; i < 30; i++) ms.update(1 / 60);
    const idleWrites = env.writes.n;
    // 封锁前有按住状态：只清零一次
    env.blocked.v = false;
    ms._pl = 7; ms._lOn.push('arrowup');
    env.blocked.v = true;
    for (let i = 0; i < 30; i++) ms.update(1 / 60);
    const released = { pl: ms._pl, on: ms._lOn.length, flightOff: env.flight.filter(x => x[1] === 'arrowup' && x[2] === false).length };
    return { highUp, highDown, normalCap, floor, idleWrites, released, ctxMenu: env.ctxBound };
  },

  // 82 过场按键：修饰键/F 键/浏览器组合/连发/准备弹窗 Tab 放行，其余照旧跳过
  cut_keys() {
    const s = src('82-cutscene.js');
    const a = s.indexOf('const _CUT_PASS_KEYS');
    const b = s.indexOf('addEventListener(\'keydown\'', a);
    const fn = new Function(s.slice(a, b) + '\nreturn cutKeyIgnored;')();
    const k = (code, o) => fn(Object.assign({ code, repeat: false, ctrlKey: false, metaKey: false }, o || {}), (o && o.step) || 'tour');
    return {
      shift: k('ShiftLeft'), alt: k('AltRight'), f5: k('F5'), f11: k('F11'), f12: k('F12'),
      ctrlR: k('KeyR', { ctrlKey: true }), metaW: k('KeyW', { metaKey: true }), repeat: k('Enter', { repeat: true }),
      tabPrompt: k('Tab', { step: 'prompt' }), tabTour: k('Tab', { step: 'tour' }),
      keyW: k('KeyW'), esc: k('Escape'), space: k('Space'), f13: k('F13'),
    };
  },

  // 97：evaluate 返回本帧快照本体（与 peek 同一对象），state() 仍返回独立副本
  tf_snapshot() {
    const HOST = {};
    new Function('HOST', 'U2M', src('97-threatfeedback.js') + '\n;void HOST;')(HOST, 2.27);
    const tf = HOST.makeThreatFeedback({ cueCool: 3 });
    const s = tf.evaluate({ time: 1, sam: { phase: 'lock', missiles: 0, activeMissiles: 0, launchN: 0 }, air: null });
    const st = tf.state();
    return { same: s === tf.peek(), top: s.top.id, copyIndependent: st !== tf.peek() && st.top !== s.top,
      cue: (tf.consumeCue() || {}).cue };
  },
};

function makeFar(H) {
  const mod = H.makeEnemyAir({ rng: () => 0.99, seed: 1 });
  let calls = 0;
  const env = mkEnv({ heli: { x: 500, y: 14, z: 500 }, occluded: () => { calls++; return false; } });
  mod.spawn({ x: 0, z: 42 });
  for (let i = 0; i < 20; i++) mod.update(env);
  return calls;
}

// 76-mobile 的最小 DOM/宿主桩
function mkMobileEnv() {
  const writes = { n: 0 };
  const style = () => new Proxy({}, { set(t, k, v) { writes.n++; t[k] = v; return true; } });
  const listeners = [];
  const el = id => ({ id, style: style(), classList: { add() {}, remove() {}, toggle() {} },
    addEventListener(type, fn) { listeners.push([id, type]); },
    getBoundingClientRect() { return { left: 0, top: 0, width: 112, height: 112 }; },
    hasPointerCapture() { return false }, setPointerCapture() {}, releasePointerCapture() {}, tabIndex: -1 });
  const els = {};
  const UI = id => (els[id] = els[id] || el(id));
  const blocked = { v: false };
  const flight = [];
  const FLY = { state: 'hover', fp: false, alt: 10, userAlt: null, x: 0, z: 0 };
  const HOST = {
    uiSession: null,
    isGameplayInputBlocked: () => blocked.v,
    flightInput: { set: (src, k, v) => flight.push([src, k, v]) },
    groundHeightAt: () => 0,
    sortie: { stop() {} },
  };
  const g = {
    HOST, UI, FLY, clamp: (v, a, b) => v < a ? a : (v > b ? b : v),
    addEventListener() {}, setInterval: () => 0, clearInterval() {},
    document: { addEventListener() {}, body: { classList: { toggle() {}, contains: () => false } }, hidden: false },
    MutationObserver: class { observe() {} }, window: {},
  };
  const names = Object.keys(g);
  new Function(...names, src('76-mobile.js') + '\n;void HOST;')(...names.map(n => g[n]));
  const ctxBound = listeners.filter(x => x[1] === 'contextmenu').map(x => x[0]).sort();
  return { HOST, FLY, writes, blocked, flight, ctxBound };
}

const name = process.argv[2];
if (!name || !CASES[name]) { console.error('未知用例 ' + name); process.exit(2); }
process.stdout.write(JSON.stringify(CASES[name]()));
