// handling_fixes_drive.js — 手感与输入工作包纯逻辑驱动（node 桩，无浏览器）
// 覆盖：B2 手柄 A 退出 FPV、B3 手柄视角 dt/灵敏度、B5 退出复位 roll、
//       B1 触屏俯仰/侧飞动态按钮、B6 命中音限频与受击独立音色、B7 空中击落慢动作、
//       B8 威胁 cue 队列。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const APP = path.join(__dirname, '..', '..', 'src', 'app');
const rd = n => fs.readFileSync(path.join(APP, n), 'utf8');

const out = {};

// ---------- B2：_gamepadIntent('takeoff') 先退出 FPV 再点 btn-fly ----------
{
  const src = rd('70-battlefield.js');
  const m = src.match(/function _gamepadIntent\(name\) \{[\s\S]*?\n\}/);
  const calls = [];
  const fp = { active: true, exit() { calls.push('fp.exit'); this.active = false; } };
  const HOST = { dispenseChaff: null, cycleNightVision: null };
  const UI = id => id === 'btn-fly' ? { click() { calls.push('btn.click'); } } : null;
  const fn = new Function('fp', 'rig', 'HOST', 'UI', 'performance', m[0] + '\nreturn _gamepadIntent;')(fp, {}, HOST, UI, { now: () => 0 });
  fn('takeoff');
  out.b2 = { calls, fpActive: fp.active };
}

// ---------- B3：applyGamepad 视角轴按 dt 积分并乘 S.fpSens ----------
function loadApplyGamepad() {
  const src = rd('70-battlefield.js');
  const body = src.match(/function applyGamepad\(st\) \{[\s\S]*?\n\}/)[0];
  const fp = { active: true, vYaw: 0, vPitch: 0 };
  const HOST = {
    flightInput: { set() {}, clear() {} }, isGameplayInputBlocked: () => false, inputEpoch: 1,
    S: { fpSens: 1 },
  };
  const fn = new Function('HOST', 'fp', 'rig', 'FLY', 'clamp', 'performance', 'UI', body + '\nreturn applyGamepad;')(
    HOST, fp, null, { state: 'hover' }, (v, a, b) => Math.max(a, Math.min(b, v)), { now: () => 0 }, () => null);
  return { fn, fp, HOST };
}
function pushView(dt, totalSec, sens, axis, sign) {
  const h = loadApplyGamepad();
  h.HOST.S.fpSens = sens;
  const st = { connected: true, intents: [], held: {}, axes: { moveX: 0, moveY: 0, viewX: axis === 'x' ? sign : 0, viewY: axis === 'y' ? sign : 0, collective: 0 } };
  const n = Math.round(totalSec / dt);
  for (let i = 0; i < n; i++) h.fn(st, dt);
  return axis === 'x' ? h.fp.vYaw : h.fp.vPitch;
}
{
  const y60 = pushView(1 / 60, 1, 1, 'x', 1);
  const y144 = pushView(1 / 144, 1, 1, 'x', 1);
  const p60 = pushView(1 / 60, 0.25, 1, 'y', 0.1);
  const p144 = pushView(1 / 144, 0.25, 1, 'y', 0.1);
  const zeroDt = (() => { const h = loadApplyGamepad(); h.fn({ connected: true, intents: [], held: {}, axes: { moveX: 0, moveY: 0, viewX: 1, viewY: 1, collective: 0 } }, 0); return [h.fp.vYaw, h.fp.vPitch]; })();
  const sHalf = pushView(1 / 60, 1, 0.5, 'x', 1);
  const sDouble = pushView(1 / 60, 1, 2, 'x', 1);
  const diffYaw = Math.abs(y60 - y144) / Math.abs(y60);
  const diffPitch = Math.abs(p60 - p144) / Math.abs(p60);
  out.b3 = {
    y60, y144, p60, p144, diffYaw, diffPitch,
    sensRatio: sDouble / sHalf,
    half: sHalf, double: sDouble, zeroDt,
    oneArgDefault: (() => { const h = loadApplyGamepad(); h.fn({ connected: true, intents: [], held: {}, axes: { moveX: 0, moveY: 0, viewX: 1, viewY: 0, collective: 0 } }); return h.fp.vYaw; })(),
  };
}

// ---------- B5：FPView.exit() 复位 FLY.roll ----------
{
  const src = rd('46-fpview.js');
  const m = src.match(/  exit\(\) \{[\s\S]*?\n  \}\n/);
  out.b5 = { exitResetsRoll: !!m && /FLY\.roll\s*=\s*0/.test(m[0]) };
}

// ---------- B1：触屏俯仰/侧飞动态按钮 ----------
{
  const src = rd('46-fpview.js');
  const classSrc = src.slice(src.indexOf('class FPView'));
  function mkEl(id) {
    const ls = {};
    return {
      id, style: {}, textContent: '', attrs: {}, children: [],
      addEventListener(type, fn) { (ls[type] = ls[type] || []).push(fn); },
      setAttribute(k, v) { this.attrs[k] = v; },
      appendChild(c) { this.children.push(c); return c; },
      fire(type, e) { for (const fn of (ls[type] || [])) fn(e || { preventDefault() {} }); },
      _ls: ls,
    };
  }
  const els = {};
  for (const id of ['fp-touch', 'fp-touch-w', 'fp-touch-a', 'fp-touch-s', 'fp-touch-d', 'fp-touch-r', 'fp-touch-q']) els[id] = mkEl(id);
  const flightSets = [];
  const HOST = {
    flightInput: { set(src2, k, v) { flightSets.push([src2, k, v]); } },
    isGameplayInputBlocked: () => false,
  };
  const document = { createElement: () => mkEl('') };
  const UI = id => els[id] || (els['fp-touch'] && els['fp-touch'].children.find(c => c.id === id)) || null;
  const ctx = vm.createContext({ HOST, UI, document, toast() {}, addEventListener() {}, FLY: {}, Math, Number, String, Object, Array, Set, Map, WeakMap, PI: Math.PI, RAD2DEG: 180 / Math.PI, clamp: (v, a, b) => Math.max(a, Math.min(b, v)), rnd: () => 0.5, U2M: 2.27, FLY_BOUND: 200, THREE: undefined, performance: { now: () => 0 }, window: {} });
  vm.runInContext(classSrc + '\nthis.__FPView = FPView;', ctx);
  const fp = Object.create(ctx.__FPView.prototype);
  fp.active = true; fp.pitchKeys = 0;
  fp._bindTouch();
  const ids = els['fp-touch'].children.map(c => c.id);
  const labels = {}; for (const c of els['fp-touch'].children) labels[c.id] = c.attrs['aria-label'];
  const pu = UI('fp-touch-pu'), pd = UI('fp-touch-pd'), bz = UI('fp-touch-z'), be = UI('fp-touch-e');
  const seq = [];
  pu.fire('pointerdown'); seq.push(fp.pitchKeys);
  pu.fire('pointerup'); seq.push(fp.pitchKeys);
  pd.fire('pointerdown'); seq.push(fp.pitchKeys);
  pd.fire('pointercancel'); seq.push(fp.pitchKeys);
  bz.fire('pointerdown'); bz.fire('pointerup');
  be.fire('pointerdown'); be.fire('pointercancel');
  // 重复构造不再重复建按钮/绑监听
  fp._bindTouch();
  out.b1 = {
    ids, labels, seq, flightSets,
    countAfterRebind: els['fp-touch'].children.length,
    puListeners: (pu._ls.pointerdown || []).length,
  };
}

// ---------- B6：命中音 80ms 限频 + 受击独立音色 ----------
{
  const src = rd('70-start.js');
  const hm = src.match(/  rig\.onHitMark = \(isKill, kind\) => \{[\s\S]*?\n  \};\n/);
  const played = [];
  let now = 1000;
  const rig = {};
  const audio = { playSfx(t, p) { played.push([t, p, now]); } };
  const S = { time: 0 };
  const fn = new Function('rig', 'audio', 'S', 'hitMark', 'performance',
    hm[0] + '\nreturn rig.onHitMark;')(rig, audio, S, () => {}, { now: () => now });
  fn(false, 'impact'); fn(false, 'impact'); fn(false, 'impact');   // 同刻三连 → 只响一次
  const t0 = played.length;
  now += 50; fn(false, 'impact');                                  // 50ms 内 → 仍被限
  const t1 = played.length;
  now += 40; fn(false, 'impact');                                  // 距首次 90ms → 再响
  const t2 = played.length;
  fn(true, 'kill');                                                // 击杀确认不丢
  const t3 = played.length;
  // onHeliHit 音频分支不再用 'hit'
  const hh = src.match(/  targets\.onHeliHit = \(dmg, hitPos, deltaDmg\) => \{[\s\S]*?\n  \};\n/)[0];
  const audioBlock = hh.slice(hh.indexOf('if (audio) {'), hh.indexOf('// 受击闪光'));
  out.b6 = {
    t0, t1, t2, t3,
    played: played.map(x => x[0]),
    heliUsesHit: /playSfx\('hit'/.test(audioBlock),
    heliUsesFlak: /playSfx\('flak'/.test(audioBlock),
  };
}

// ---------- B7：空中击落慢动作 ----------
{
  const src = rd('70-start.js');
  const line = src.match(/  air\.onKill = \(label, type, t\) => \{.*\};\n/)[0];
  const runAirKill = (mission, label, type, t) => {
    const S = { _mission: mission, _slowmo: 0, _flash: 0, _shake: 0 };
    const env = {
      S, _kills: 0, replayRecord: null, killFeed() {}, updateTargetHUD(res) {}, radioSay() {}, arcade: null,
      AIRSUP_KILLS: 6,
    };
    const fn = new Function('S', '_kills', 'replayRecord', 'killFeed', 'updateTargetHUD', 'radioSay', 'arcade', 'AIRSUP_KILLS',
      line.replace(/^  air\.onKill = /, 'return ').replace(/;\s*$/, ''));
    fn(S, 0, null, () => {}, () => {}, () => {}, null, 6)(label, type, t);
    return S;
  };
  const r1 = runAirKill({ variant: 'air_superiority', phase: 'active', _airKills: 5 }, 'bandit', 'enemy', null);
  const r2 = runAirKill({ variant: 'air_superiority', phase: 'active', _airKills: 6 }, 'bandit', 'enemy', null);
  const r3 = runAirKill({ variant: 'standard', phase: 'active' }, 'drone', 'drone', null);
  const combat = rd('70-combat.js');
  const starts = combat.match(/S\._slowmo = [^;]+;/g) || [];
  out.b7 = { slowmo: [r1._slowmo, r2._slowmo, r3._slowmo], combatSlowmoAssigns: starts };
}

// ---------- B8：威胁 cue 队列（同帧 sam_incoming + sam_lock 两条都能消费）----------
{
  const HOST = {};
  const ctx = vm.createContext({ HOST, U2M: 2.27, Math, Number, Object, Array });
  vm.runInContext(rd('97-threatfeedback.js'), ctx);
  const tf = HOST.makeThreatFeedback({ cueCool: 3.0 });
  // 同一帧：导弹来袭（sam_incoming, tier4）+ 防空锁定（sam_lock, tier3）并发出现
  const tf1 = HOST.makeThreatFeedback({ cueCool: 3.0 });
  tf1.evaluate({ time: 5, sam: { phase: 'lock', missiles: 1, activeMissiles: 1, nearest: 15, launchN: 1 }, air: null });
  const q = []; let c; while ((c = tf1.consumeCue())) q.push(c.cue);
  // 持续在场不重复
  tf1.evaluate({ time: 5.2, sam: { phase: 'lock', missiles: 1, activeMissiles: 1, nearest: 14, launchN: 1 }, air: null });
  const q2 = []; while ((c = tf1.consumeCue())) q2.push(c.cue);
  // 后续单锁帧仍按旧语义提醒（sam_lock）
  const sf = HOST.makeThreatFeedback({ cueCool: 3.0 });
  sf.evaluate({ time: 5, sam: { phase: 'lock', missiles: 0, activeMissiles: 0, launchN: 0 }, air: null });
  const c0 = (sf.consumeCue() || {}).cue;
  // 新发射再次提醒（launchN 递增绕过冷却）
  tf1.evaluate({ time: 12, sam: { phase: 'lock', missiles: 2, activeMissiles: 2, nearest: 20, launchN: 2 }, air: null });
  const q3 = []; while ((c = tf1.consumeCue())) q3.push(c.cue);
  // 先 lock 消费 sam_lock，下一帧导弹发射：sam_incoming + sam_lock 并发须两条都在
  const sf2 = HOST.makeThreatFeedback({ cueCool: 3.0 });
  sf2.evaluate({ time: 5, sam: { phase: 'lock', missiles: 0, activeMissiles: 0, launchN: 0 }, air: null });
  sf2.consumeCue();
  sf2.evaluate({ time: 5.1, sam: { phase: 'lock', missiles: 1, activeMissiles: 1, nearest: 15, launchN: 1 }, air: null });
  const q4 = []; while ((c = sf2.consumeCue())) q4.push(c.cue);
  const combat = rd('70-combat.js');
  const tick = combat.slice(combat.indexOf('function _tickThreatFeedback()'), combat.indexOf('function _tickResources('));
  out.b8 = {
    c0, q, q2, q3, q4,
    loopConsume: /while \(\(cue = HOST\.threatFeedback\.consumeCue\(\)\)\)/.test(tick),
    hasSamLaunch: /cue\.cue === 'sam_launch'/.test(tick),
  };
}

// ---------- B4：武器软锁锥角收敛（拟真 8°/12°，街机快飞保留 24°/45°）----------
{
  const s = rd('65-weapons.js');
  out.b4 = {
    coneLock: /const coneLock = aimArc \? 24 : 8;/.test(s),
    aimArcGate: /const aimArc = .*HOST\.S\.arcadeFly/.test(s),
    rocketCone: /rkArc \? 45 : 12/.test(s),
    rkArcGate: /const rkArc = .*HOST\.S\.arcadeFly/.test(s),
    strayOldGunCone: /nearestAhead\(a\.root\.position, dir, fpOn \? 24 : 60/.test(s) || /Math\.cos\(24 \* Math\.PI \/ 180\)/.test(s),
  };
}

process.stdout.write(JSON.stringify(out));
