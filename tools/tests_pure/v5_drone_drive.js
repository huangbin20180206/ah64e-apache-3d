// ============================================================
// v5_drone_drive.js — 87-enemyair.js KamikazeModule（沙赫德-136 自杀无人机）纯逻辑驱动
// ============================================================
// node 桩、无浏览器：拼接 84（_swMulberry32 源）+ 87 源码按 dist IIFE 语义求值，
// 逐用例驱动 update()/hitTest()，结果 JSON 打到 stdout 供 test_v5_drone_*.py 断言。
// 共享随机数守护：Math.random 被替换为计数器；全局 rnd 未定义（被调用会直接抛错）。
// 用法：node v5_drone_drive.js
// ============================================================
'use strict';
const fs = require('fs');
const path = require('path');
const APP = path.join(__dirname, '..', '..', 'src', 'app');
const src = (f) => fs.readFileSync(path.join(APP, f), 'utf8');

let mathRandomN = 0;
const _mr = Math.random;
Math.random = function () { mathRandomN++; return _mr(); };

const HOST = {};
new Function('HOST', src('84-samwar.js') + '\n' + src('87-enemyair.js') + '\n;void HOST;')(HOST);
new Function('HOST', src('91-levels.js'))(HOST);
new Function('HOST', 'U2M', src('97-threatfeedback.js') + '\n;void HOST;')(HOST, 2.27);
const C = (() => {
  // 读出 KAMIKAZECFG（同源求值，避免在测试里硬抄数值）
  const box = {};
  new Function('HOST', 'box', src('84-samwar.js') + '\n' + src('87-enemyair.js') + '\n;box.C = KAMIKAZECFG;')({}, box);
  return box.C;
})();

const DT = 1 / 60;
function mkEnv(over) {
  return Object.assign({ dt: DT, heli: { x: 0, y: 12, z: 0 }, safe: false, aaRate: 1, aaDmg: 1, occluded: null }, over || {});
}
// 1 架无人机，固定放在玩家前方 40u、高 25（巡航环中心同点，便于复现）
function mk(n) {
  const km = HOST.makeKamikaze();
  km.spawn(n || 1, { x: 0, z: 0 }, '3-1');
  for (let k = 0; k < km.n; k++) {
    const u = km.units[k];
    u.x = k * 6; u.y = 25; u.z = 40; u.cx = u.x; u.cy = 25; u.cz = 40;
  }
  return km;
}
function drain(km, name) { const out = []; while (km[name]) { out.push(km[name]); km[name] = null; } return out; }
// 驱动直到起爆/击落或步数上限；jink(h,t,u) 可移动玩家
function run(km, env, steps, jink) {
  const u = km.units[0];
  const seen = [];
  let blast = null, t = 0, warnAt = -1, diveAt = -1;
  for (let i = 0; i < steps; i++) {
    t += env.dt;
    if (jink) jink(env.heli, t, u);
    km.update(env);
    if (seen[seen.length - 1] !== u.phase) seen.push(u.phase);
    if (u.phase === 'warn' && warnAt < 0) warnAt = t;
    if (u.phase === 'dive' && diveAt < 0) diveAt = t;
    const b = drain(km, 'blastEvent');
    if (b.length) { blast = b[0]; break; }
  }
  return { seen, blast, warnAt, diveAt, phase: u.phase, on: u.on };
}

const out = {};

// ---------- 状态机全链：cruise → warn → dive → 近炸 ----------
{
  const km = mk();
  const env = mkEnv({ heli: { x: 0, y: 12, z: 200 } });   // 先在远处：保持巡航
  for (let i = 0; i < 60; i++) km.update(env);
  const cruiseFar = km.units[0].phase;
  env.heli = { x: 0, y: 12, z: 0 };
  const r = run(km, env, 60 * 10);
  const notes = drain(km, 'noticeEvent').map(n => n.kind);
  out.chain = { cruiseFar, seen: r.seen, blast: r.blast, phase: r.phase, on: r.on,
    lockN: km.lockN, diveN: km.diveN, blastN: km.blastN, notes, warnDur: +(r.diveAt - r.warnAt).toFixed(3) };
}

// ---------- 发现距离门槛：DETECT_R 外不锁 ----------
{
  const km = mk();
  const u = km.units[0];
  const env = mkEnv({ heli: { x: 0, y: 25, z: 40 + C.DETECT_R + 8 } });
  let locked = false;
  for (let i = 0; i < 30; i++) { km.update(env); if (u.phase !== 'cruise') locked = true; }
  out.range = { locked };
}

// ---------- 视线遮挡：被挡时永不锁定；预警中被挡立即断锁 ----------
{
  const km = mk();
  let calls = 0;
  const env = mkEnv({ occluded: () => { calls++; return true; } });
  const r = run(km, env, 60 * 6);
  out.occludedNever = { seen: r.seen, lockN: km.lockN, calls: calls > 0, blast: r.blast };

  const km2 = mk();
  let block = false;
  const env2 = mkEnv({ occluded: () => block });
  const u2 = km2.units[0];
  let warnSeen = false, back = null;
  for (let i = 0; i < 60 * 3; i++) {
    km2.update(env2);
    if (u2.phase === 'warn') { warnSeen = true; if (u2.pt > 0.5) block = true; }
    if (block && u2.phase !== 'warn') { back = u2.phase; break; }
  }
  out.occludedBreak = { warnSeen, back, diveN: km2.diveN };
}

// ---------- 预警时长随难度缩放并夹在 [WARN_MIN, WARN_MAX] ----------
{
  const res = {};
  for (const rate of [0.5, 1, 1.25, 3]) {
    const km = mk();
    const r = run(km, mkEnv({ aaRate: rate }), 60 * 8);
    res[rate] = +(r.diveAt - r.warnAt).toFixed(3);
  }
  out.warnT = res;
}

// ---------- 有限转向率：每帧转角 ≤ TURN·dt；急转可甩开，悬停/直线逃跑被命中 ----------
{
  const km = mk();
  const u = km.units[0];
  const env = mkEnv();
  let maxTurn = 0, px = null;
  for (let i = 0; i < 60 * 8; i++) {
    // 玩家做圆周机动，迫使无人机持续转向
    env.heli.x = Math.cos(i * DT * 2) * 10; env.heli.z = Math.sin(i * DT * 2) * 10;
    const prev = u.phase === 'dive' ? [u.hx, u.hy, u.hz] : null;
    km.update(env);
    if (prev && (u.phase === 'dive' || u.phase === 'miss')) {
      const c = Math.max(-1, Math.min(1, prev[0] * u.hx + prev[1] * u.hy + prev[2] * u.hz));
      maxTurn = Math.max(maxTurn, Math.acos(c) / DT);
    }
    if (drain(km, 'blastEvent').length) break;
  }
  out.turn = { maxTurnRate: +maxTurn.toFixed(4), cfg: C.TURN };

  const hover = run(mk(), mkEnv(), 60 * 12);
  // 直线逃跑：俯冲一开始就以 15u/s 横向直线飞（FPV 上限 16）——跑不过 26u/s 的无人机
  const straight = run(mk(), mkEnv(), 60 * 12, (h, t, uu) => { if (uu.phase === 'dive') h.x += 15 * DT; });
  // 末段急转：无人机进入 12u 内才 15u/s 横移——转向率跟不上，脱靶后撞地/自毁
  let go = false;
  const breakTurn = run(mk(), mkEnv(), 60 * 12, (h, t, uu) => {
    if (uu.phase === 'dive' && Math.hypot(uu.x - h.x, uu.y - h.y, uu.z - h.z) < 12) go = true;
    if (go) h.x += 15 * DT;
  });
  out.dodge = { hover: hover.blast, straight: straight.blast, breakTurn: breakTurn.blast, breakSeen: breakTurn.seen };
}

// ---------- 近炸伤害与距离衰减 ----------
{
  const km = HOST.makeKamikaze();
  const ds = [0, 1.0, C.BLAST_FULL, 2.4, 3.75, 5.0, C.BLAST_R, 8];
  out.falloff = { d: ds, dmg: ds.map(d => km.blastDamage(d, 1)), dmgX15: km.blastDamage(1, 1.5),
    full: C.DMG, fuze: C.FUZE_R, blastR: C.BLAST_R };
}

// ---------- 被击落：机炮 1 发未落、2 发击落；击落后不再起爆 ----------
{
  const km = mk();
  const u = km.units[0];
  const env = mkEnv();
  for (let i = 0; i < 60 * 2.5 && u.phase !== 'dive'; i++) km.update(env);
  const phaseBefore = u.phase;
  const p = { x: u.x + 0.5, y: u.y, z: u.z };
  const miss = km.hitTest({ x: u.x + 9, y: u.y, z: u.z }, 1, 0.5);
  const h1 = km.hitTest(p, 1, 0.5);
  const hp1 = u.hp, ph1 = u.phase;
  const h2 = km.hitTest(p, 1, 0.5);
  const kills = drain(km, 'killEvent');
  let blasts = 0;
  for (let i = 0; i < 60 * 10; i++) { km.update(env); blasts += drain(km, 'blastEvent').length; }
  const again = km.hitTest(p, 1, 0.5);
  out.shotDown = { phaseBefore, miss: miss === null, h1: !!h1, hp1, ph1, h2: !!h2, phase: u.phase, on: u.on,
    kills: kills.map(k => ({ type: k.type, label: k.label, finite: Number.isFinite(k.x + k.y + k.z) })),
    blasts, again: again === null, gap: km._gap };
  // 火箭（dmg 2）一发击落
  const km2 = mk();
  const u2 = km2.units[0];
  km2.update(mkEnv({ safe: false, heli: { x: 100, y: 100, z: 100 } }));
  km2.hitTest({ x: u2.x, y: u2.y, z: u2.z }, 2, 0.5);
  out.rocketOneShot = { phase: u2.phase, kills: drain(km2, 'killEvent').length };
}

// ---------- 结算后停火（safe）：不锁定、攻击中止、不计伤 ----------
{
  const km = mk();
  const env = mkEnv({ safe: true });
  const r = run(km, env, 60 * 6);
  out.safeNever = { seen: r.seen, lockN: km.lockN, blast: r.blast };

  const km2 = mk();
  const u2 = km2.units[0];
  const env2 = mkEnv();
  for (let i = 0; i < 60 * 1 && u2.phase !== 'warn'; i++) km2.update(env2);
  const pWarn = u2.phase;
  env2.safe = true; km2.update(env2);
  const afterWarn = u2.phase;

  const km3 = mk();
  const u3 = km3.units[0];
  const env3 = mkEnv();
  for (let i = 0; i < 60 * 3 && u3.phase !== 'dive'; i++) km3.update(env3);
  const pDive = u3.phase;
  env3.safe = true;
  let blasts = 0, relock = 0;
  for (let i = 0; i < 60 * 10; i++) { km3.update(env3); blasts += drain(km3, 'blastEvent').length; if (u3.phase !== 'cruise') relock++; }
  // 安全态直接调用起爆：伤害必须为 0
  const km4 = mk();
  const u4 = km4.units[0];
  u4.x = 0.5; u4.y = 12; u4.z = 0;
  km4._blast(u4, mkEnv({ safe: true }), 'fuze');
  const b4 = drain(km4, 'blastEvent')[0];
  // 脱靶阶段也必须遵守停火：转安全态后不得继续下压撞地/超时起爆。
  const km5 = mk();
  const u5 = km5.units[0];
  Object.assign(u5, { phase: 'miss', on: true, x: 0, y: 0.41, z: 0, hx: 0, hy: -1, hz: 0, spd: 26 });
  const pMiss = u5.phase;
  km5.update(mkEnv({ safe: true, heli: { x: 100, y: 100, z: 100 } }));
  // 简报/结算安全态不得被机炮命中；进入 active 安全态解除后应恢复可命中。
  const km6 = mk();
  const u6 = km6.units[0];
  km6.update(mkEnv({ safe: true }));
  const safeHit = km6.hitTest({ x: u6.x, y: u6.y, z: u6.z }, 2);
  const safeHp = u6.hp;
  km6.update(mkEnv({ safe: false, heli: { x: 100, y: 100, z: 100 } }));
  const activeHit = km6.hitTest({ x: u6.x, y: u6.y, z: u6.z }, 2);
  out.safeAbort = { pWarn, afterWarn, pDive, afterDive: u3.phase, blasts, relock, safeBlastDmg: b4.dmg, safeBlastD: b4.d,
    pMiss, afterMiss: u5.phase, missBlast: km5.blastEvent && km5.blastEvent.kind,
    safeHit: safeHit === null, safeHp, activeHit: !!activeHit, activePhase: u6.phase };
}

// ---------- 同一时刻至多 1 架攻击 + 攻击后间隔 ----------
{
  const km = mk(2);
  const env = mkEnv();
  let maxBusy = 0, gapSeen = false;
  for (let i = 0; i < 60 * 14; i++) {
    km.update(env);
    let busy = 0;
    for (let k = 0; k < km.n; k++) if (['warn', 'dive', 'miss'].includes(km.units[k].phase)) busy++;
    maxBusy = Math.max(maxBusy, busy);
    if (drain(km, 'blastEvent').length && km._gap > 0) gapSeen = true;
  }
  out.slots = { maxBusy, gapSeen, blastN: km.blastN };
}

// ---------- 重置清理 ----------
{
  const km = mk(2);
  const env = mkEnv();
  for (let i = 0; i < 60 * 3; i++) km.update(env);
  km.hitTest({ x: km.units[1].x, y: km.units[1].y, z: km.units[1].z }, 5, 0.5);
  const pend = { n: km._nq.length + km._kq.length + km._bq.length };
  km.reset();
  const st = km.state();
  // reset 后 update/hitTest 不产生任何东西
  for (let i = 0; i < 60; i++) km.update(env);
  const hit = km.hitTest({ x: 0, y: 25, z: 40 }, 5, 50);
  out.reset = { pendBefore: pend.n, active: st.active, n: st.n, live: st.live, gap: st.gap,
    blast: km.blastEvent, kill: km.killEvent, notice: km.noticeEvent, hit: hit === null,
    unitsOff: km.units.every(u => !u.on && u.phase === 'gone') };
  // 重新 spawn：干净的新局
  km.spawn(2, { x: 0, z: 0 }, '4-2');
  out.respawn = { n: km.n, live: km.state().live, phases: km.units.slice(0, 2).map(u => u.phase), hp: km.units[0].hp };
}

// ---------- 关卡出现范围 ----------
{
  const km = HOST.makeKamikaze();
  const map = {};
  for (const lv of HOST.levels.list) map[lv.id] = km.countFor(lv);
  out.levels = { map, none: km.countFor(null) };
}

// ---------- 确定性：同关同出生点、不同关不同；不消耗 Math.random ----------
{
  const before = mathRandomN;
  const a = HOST.makeKamikaze(); a.spawn(2, { x: 10, z: 50 }, '4-2');
  const b = HOST.makeKamikaze(); b.spawn(2, { x: 10, z: 50 }, '4-2');
  const c = HOST.makeKamikaze(); c.spawn(2, { x: 10, z: 50 }, '5-5');
  const pos = (m) => m.units.slice(0, 2).map(u => [u.x, u.y, u.z].map(v => +v.toFixed(4)));
  // 敌机编队 rng 计数器：无人机全程运行不得调用它
  let eaCalls = 0;
  const ea = HOST.makeEnemyAir({ rng: () => { eaCalls++; return 0.5; } });
  const km = mk(2);
  const env = mkEnv();
  for (let i = 0; i < 60 * 12; i++) { km.update(env); drain(km, 'blastEvent'); drain(km, 'noticeEvent'); }
  out.determinism = { same: JSON.stringify(pos(a)) === JSON.stringify(pos(b)), diff: JSON.stringify(pos(a)) !== JSON.stringify(pos(c)),
    mathRandom: mathRandomN - before, eaCalls, eaActive: ea.active,
    distOk: pos(a).every(p => { const d = Math.hypot(p[0] - 10, p[2] - 50); return d > C.SPAWN_R0 - C.CRUISE_R - 1 && d < C.SPAWN_R1 + C.CRUISE_R + 1; }) };
}

// ---------- 97 威胁反馈：锁定/俯冲条目与 cue ----------
{
  const tf = HOST.makeThreatFeedback({ cueCool: 3 });
  const s1 = tf.evaluate({ time: 1, drone: { warn: true, dive: false, nearest: -1 } });
  const c1 = tf.consumeCue();
  const s2 = tf.evaluate({ time: 2, drone: { warn: false, dive: true, nearest: 10 } });
  const c2 = tf.consumeCue();
  const s3 = tf.evaluate({ time: 3, drone: { warn: false, dive: false, nearest: -1 } });
  const s4 = tf.evaluate({ time: 4, drone: { warn: false, dive: true, nearest: 10 }, sam: { phase: 'idle', missiles: 1, activeMissiles: 1, nearest: 5, launchN: 1 } });
  const s5 = tf.evaluate({ time: 5, drone: { warn: true, dive: false }, frozen: true });
  out.threat = { t1: [s1.top.id, s1.top.tier, s1.top.label], c1: c1 && c1.cue, t2: [s2.top.id, s2.top.tier, s2.top.label, s2.top.ihadss],
    c2: c2 && c2.cue, t3: s3.top.id, t4: s4.top.id, t5: s5.top.id };
}

// ---------- 起爆种类：脱靶后撞地（地面高度 HOST.groundHeightAt） ----------
{
  HOST.groundHeightAt = () => 2;
  const km = mk();
  let go = false;
  const r = run(km, mkEnv(), 60 * 14, (h, t, uu) => {
    if (uu.phase === 'dive' && Math.hypot(uu.x - h.x, uu.y - h.y, uu.z - h.z) < 12) go = true;
    if (go) h.x += 15 * DT;
  });
  out.groundImpact = { kind: r.blast && r.blast.kind, y: r.blast && +r.blast.y.toFixed(2), dmg: r.blast && r.blast.dmg, seen: r.seen };
  delete HOST.groundHeightAt;
}

process.stdout.write(JSON.stringify(out));
