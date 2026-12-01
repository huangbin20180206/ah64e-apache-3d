// ============================================================
// hark_g4_drive.js — 70-* 审核修复（2026-11-30 g4 批）纯逻辑驱动器（node 桩，无浏览器）
// ============================================================
// 用法：node hark_g4_drive.js <case>   → stdout 输出一行 JSON
// 做法：从真实源文件按函数名截取函数体（括号配对），在桩环境里求值——测的是仓库里的
// 原代码，不是复刻；桩只提供被调用的外部对象，并记录 toast / failMission / completeMission。
// ============================================================
'use strict';
const fs = require('fs');
const path = require('path');

const APP = path.join(__dirname, '..', '..', 'src', 'app');
const read = f => fs.readFileSync(path.join(APP, f), 'utf8');

// 截取顶层 `function name(` 的完整源码（跳过字符串/模板/注释里的括号）
function extractFn(src, name) {
  const re = new RegExp('^function ' + name.replace(/\$/g, '\\$') + '\\s*\\(', 'm');
  const m = re.exec(src);
  if (!m) throw new Error('找不到函数 ' + name);
  let i = src.indexOf('{', m.index), depth = 0;
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
    if (c === "'" || c === '"' || c === '`') {
      const q = c; i++;
      while (i < src.length && src[i] !== q) { if (src[i] === '\\') i++; i++; }
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return src.slice(m.index, i + 1); }
  }
  throw new Error('函数未闭合 ' + name);
}

// 桩环境：所有外部符号都挂在 env 上，经 with 注入（sloppy 模式 new Function）
function build(fileFns, env) {
  const code = fileFns.map(([f, names]) => names.map(n => extractFn(read(f), n)).join('\n')).join('\n');
  const names = fileFns.flatMap(([, n]) => n);
  const fn = new Function('env', 'with (env) {\n' + code + '\nreturn {' + names.join(',') + '};\n}');
  return fn(env);
}

function baseEnv() {
  const log = { toast: [], fail: [], done: 0, betty: [] };
  const env = {
    log,
    AIRSUP_KILLS: 6, AIRSUP_WAVES: 3,
    MISSION_VARIANTS: {
      standard: { name: '标准' }, air_superiority: { name: '制空作战' },
      timed_rescue: { name: '限时救援' }, sead_strike: { name: 'SEAD' }, limited_ammo: { name: '受限弹药' },
      finale: { name: '终关' }, train_flight: { name: '首飞', train: true }, train_rescue: { name: '救援训练', train: true },
    },
    S: { time: 0, mode: 'mission', _mission: null },
    FLY: { state: 'hover', MIN_SPIN: 0.9 },
    HOST: {},
    targets: { aliveCount: 3, totalCount: 10, _heliDmg: 0, baseCenter: null },
    rig: { gunAmmo: 1200, rocketAmmo: 38, hfAmmo: 8 },
    resources: { ammoDry: (g, r, h) => g <= 0 && r <= 0 && h <= 0 },
    enemyAir: null, rescue: null, course: null, narrative: null, apache: null, fp: null,
    betty: { speak: w => log.betty.push(w), warn: () => {} },
    toast: t => log.toast.push(t),
    failMission: r => { const m = env.S._mission; if (!m || m.frozen) return; m.phase = 'failed'; m.frozen = true; m.failedReason = r; log.fail.push(r); },
    completeMission: () => { const m = env.S._mission; if (!m || m.frozen) return; if (!env.variantGoalMetStub(m)) return; m.phase = 'done'; m.frozen = true; log.done++; },
    variantGoalMetStub: () => true,
    updateMissionPanel: () => {}, _tickLevelThreat: () => {}, _tickFinale: () => {},
    _seadObjectiveDone: () => false,
    missionTimeout: () => 300,
    beginMission: () => {}, showMissionBriefing: () => {},
    _isTrainVariant: () => false,
    _airSupAnchor: () => ({ x: 0, z: 0 }),
    applyVariantAmmo: () => { env.rig.gunAmmo = 1200; env.rig.rocketAmmo = 38; env.rig.hfAmmo = 8; env.log.refill = (env.log.refill || 0) + 1; },
    renderVariantChips: () => {}, renderBriefing: () => {},
    UI: () => null, document: {},
  };
  return env;
}

const MISSION_FNS = ['70-mission.js', ['_airWaveCleared', '_airSupReachable', '_tickAirEgress', 'variantGoalMet', '_tickMission', 'setMissionVariant']];

function mkMission(env, over) {
  env.S._mission = Object.assign({ t0: 0, gun0: 1200, rk0: 38, hf0: 8, hits: 0, done: false,
    phase: 'active', failedReason: null, frozen: false, variant: 'standard', difficulty: 'standard' }, over || {});
  return env.S._mission;
}
// 推进一次 0.5s 节流块
function tick(api, env, t) { env.S.time = t; api._tickMission(0.5); }

function wireGoal(env, api) { env.variantGoalMetStub = m => api.variantGoalMet(m); }

const CASES = {
  // 审核 70#2：限时救援地面全歼、未送达 → 超时仍判负（旧结构里被 else-if 链跳过）
  rescue_timeout() {
    const env = baseEnv(); const api = build([MISSION_FNS], env); wireGoal(env, api);
    env.rescue = { state: 'idle' }; env.targets.aliveCount = 0;
    const m = mkMission(env, { variant: 'timed_rescue' });
    tick(api, env, 10);
    const mid = m.phase;
    tick(api, env, 400);
    return { mid, phase: m.phase, reason: m.failedReason, hint: env.log.toast.some(t => t.indexOf('还需完成救援') >= 0) };
  },
  // 审核 70#2：SEAD 地面全歼、雷达未毁 → 损伤 ≥12 仍判负
  sead_damage() {
    const env = baseEnv(); const api = build([MISSION_FNS], env); wireGoal(env, api);
    env.targets.aliveCount = 0;
    const m = mkMission(env, { variant: 'sead_strike' });
    tick(api, env, 10);
    env.targets._heliDmg = 12;
    tick(api, env, 11);
    return { phase: m.phase, reason: m.failedReason };
  },
  // 回归：标准局全歼当帧完成，不会同帧再判超时
  standard_complete_no_double() {
    const env = baseEnv(); const api = build([MISSION_FNS], env); wireGoal(env, api);
    env.targets.aliveCount = 0;
    const m = mkMission(env);
    tick(api, env, 400);   // 已超时，但同帧全歼 → 先完成
    return { phase: m.phase, done: env.log.done, fail: env.log.fail };
  },
  // 回归：标准局目标未清 + 超时 → timeout；弹药打光 → ammo
  standard_fail_paths() {
    const env = baseEnv(); const api = build([MISSION_FNS], env); wireGoal(env, api);
    const m1 = mkMission(env); tick(api, env, 400); const r1 = m1.failedReason;
    env.rig.gunAmmo = 0; env.rig.rocketAmmo = 0; env.rig.hfAmmo = 0;
    const m2 = mkMission(env); tick(api, env, 10); const r2 = m2.failedReason;
    return { r1, r2 };
  },
  // 83x92#10：一架弹尽撤离（在场）→ 提示一次；出界退场后上限不足 → 提前判负 'escaped'
  airsup_escape() {
    const env = baseEnv(); const api = build([MISSION_FNS], env); wireGoal(env, api);
    env.enemyAir = { units: [{ i: 0, on: true, phase: 'attack' }, { i: 1, on: true, phase: 'attack' }], spawn: () => { env.log.spawn = (env.log.spawn || 0) + 1; } };
    const m = mkMission(env, { variant: 'air_superiority', _airKills: 2 });
    tick(api, env, 10);
    const p0 = m.phase;
    env.enemyAir.units[0].phase = 'withdraw';
    tick(api, env, 11); tick(api, env, 12);
    const hints = env.log.toast.filter(t => t.indexOf('正在脱离战区') >= 0).length;
    const p1 = m.phase;
    env.enemyAir.units[0].on = false;          // 出界永久退场（phase 仍为 withdraw）
    tick(api, env, 13);
    return { p0, p1, hints, betty: env.log.betty, phase: m.phase, reason: m.failedReason, spawn: env.log.spawn || 0 };
  },
  // 83x92#10 边界：本波两架都被击落 → 正常续波（不误判）；击落一架 + 另一架逃走 → 判负
  airsup_wave_ok() {
    const env = baseEnv(); const api = build([MISSION_FNS], env); wireGoal(env, api);
    env.enemyAir = { units: [{ i: 0, on: false, phase: 'down' }, { i: 1, on: false, phase: 'down' }], spawn: () => { env.log.spawn = (env.log.spawn || 0) + 1; } };
    const m = mkMission(env, { variant: 'air_superiority', _airKills: 2 });
    tick(api, env, 10);
    return { phase: m.phase, spawn: env.log.spawn || 0, fail: env.log.fail };
  },
  // 83x92#10 边界：还有机会凑满时（逃 0 架）绝不提前判负
  airsup_reachable() {
    const env = baseEnv(); const api = build([MISSION_FNS], env);
    env.enemyAir = { units: [{ i: 0, on: false, phase: 'down' }, { i: 1, on: true, phase: 'withdraw' }] };
    const a = api._airSupReachable({ _airKills: 5 });
    env.enemyAir.units[1].on = false;
    const b = api._airSupReachable({ _airKills: 5 });
    return { a: { escaped: a.escaped, max: a.max === Infinity ? 'inf' : a.max }, b: { escaped: b.escaped, max: b.max } };
  },
  // 审核 70#4：非简报阶段改变体无效（不补弹、不改 variant）
  variant_gate() {
    const env = baseEnv(); const api = build([MISSION_FNS], env);
    const m = mkMission(env, { phase: 'active' });
    env.rig.gunAmmo = 100;
    api.setMissionVariant('limited_ammo');
    const active = { variant: m.variant, gun: env.rig.gunAmmo, refill: env.log.refill || 0 };
    m.phase = 'briefing';
    api.setMissionVariant('limited_ammo');
    return { active, briefing: { variant: m.variant, refill: env.log.refill || 0 } };
  },
  // 83x92#9：中途补给后 gun0/rk0/hf0 累加补给量 → 结算口径正确（shots=真实发射数）
  resupply_base() {
    const env = baseEnv();
    Object.assign(env, {
      _rsEnv: { dt: 0 }, apache: { root: { position: { x: 0, z: 0 } } }, keys: {},
      resources: { events: [], update() { this.events.push({ type: 'resupplied' }); } },
    });
    const api = build([['70-combat.js', ['_tickResources']]], env);
    const m = mkMission(env, { hits: 155 });
    env.rig.gunAmmo = 600; env.rig.rocketAmmo = 30; env.rig.hfAmmo = 2;   // 开局 1200/38/8，已打 600/8/6
    api._tickResources(0.05);
    env.rig.gunAmmo -= 10;                                                // 补给后再打 10 发
    const shots = (m.gun0 - env.rig.gunAmmo) + (m.rk0 - env.rig.rocketAmmo) + (m.hf0 - env.rig.hfAmmo);
    return { gun0: m.gun0, rk0: m.rk0, hf0: m.hf0, shots, gunUsed: m.gun0 - env.rig.gunAmmo,
      rkUsed: m.rk0 - env.rig.rocketAmmo, hfUsed: m.hf0 - env.rig.hfAmmo, acc: Math.round(m.hits / shots * 100) };
  },
  // 83x92#9：简报期（gun0 尚未快照）补给不改基数
  resupply_briefing() {
    const env = baseEnv();
    Object.assign(env, {
      _rsEnv: { dt: 0 }, apache: { root: { position: { x: 0, z: 0 } } }, keys: {},
      resources: { events: [], update() { this.events.push({ type: 'resupplied' }); } },
    });
    const api = build([['70-combat.js', ['_tickResources']]], env);
    const m = mkMission(env, { phase: 'briefing', gun0: null, rk0: null, hf0: null });
    env.rig.gunAmmo = 5;
    api._tickResources(0.05);
    return { gun0: m.gun0, gun: env.rig.gunAmmo, refill: env.log.refill || 0 };
  },
};

const c = process.argv[2];
if (!CASES[c]) { console.error('未知用例 ' + c); process.exit(2); }
process.stdout.write(JSON.stringify(CASES[c]()));
