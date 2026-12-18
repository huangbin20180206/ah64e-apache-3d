// ============================================================
// v5_polish_drive.js — v5 第二轮收尾修复的纯逻辑驱动器（node 桩，无浏览器）
// ============================================================
// 用法：node v5_polish_drive.js <case>，结果 JSON 打到 stdout 供 pytest 断言。
// 覆盖：92/70-mission 结算列出全部新解锁关；70-loop PageUp 与 70-battlefield
//       手柄集体杆高空不掉高；84/87 threatView 轻量视图与 state() 口径一致、
//       复用对象，70-combat 威胁反馈走 threatView。
// 生产代码一律从 src/app 直接读取执行，不复制实现。
// ============================================================
'use strict';
const fs = require('fs');
const path = require('path');

const APP = path.join(__dirname, '..', '..', 'src', 'app');
const src = f => fs.readFileSync(path.join(APP, f), 'utf8');
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);

function mem() {
  const m = {};
  return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } };
}

// 截取源码中从 startMarker 起、到与之配对的右花括号为止的语句块
function sliceBlock(s, startMarker) {
  const a = s.indexOf(startMarker);
  if (a < 0) throw new Error('找不到源码片段: ' + startMarker);
  const open = s.indexOf('{', a);
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}') { depth--; if (depth === 0) return s.slice(a, i + 1); }
  }
  throw new Error('花括号不配对: ' + startMarker);
}

const CASES = {
  // 1-1 首飞通过：同时解锁 1-2 与 2-1，结算提示须两关都列出
  unlock_multi() {
    const HOST = {};
    new Function('HOST', src('91-levels.js') + '\n' + src('92-progress.js'))(HOST);
    const P = HOST.makeProgress({ storage: mem(), levels: HOST.levels });
    const before = { l12: P.isUnlocked('1-2'), l21: P.isUnlocked('2-1') };
    const r = P.record('1-1', 'B', 0, { elapsed: 200 }, 'standard');
    const hintFn = new Function('HOST', sliceBlock(src('70-mission.js'), 'function missionUnlockHint(r)') +
      '\nreturn missionUnlockHint;')(HOST);
    const hint = hintFn(r);
    // 重玩同一关：不再有新解锁
    const r2 = P.record('1-1', 'A', 0, { elapsed: 100 }, 'standard');
    // 旧结果对象（无 unlocked 字段）回退到 unlockedNext/next
    const legacy = hintFn({ unlockedNext: true, next: '1-2' });
    return { before, unlocked: r.unlocked, unlockedNext: r.unlockedNext, next: r.next, hint,
      replayUnlocked: r2.unlocked, replayHint: hintFn(r2), legacy, none: hintFn(null) };
  },

  // 70-loop 键盘 PageUp/PageDown：高空只保持或下降，常规上限 40u、下限地面+2u 不变
  loop_pageup_alt() {
    const block = sliceBlock(src('70-loop.js'), "if (((targets && targets.canyon && targets.canyon.active)");
    const run = new Function('targets', 'S', 'FLY', 'keys', 'HOST', 'clamp', 'dt', block);
    const step = (alt, userAlt, k, ground = 0, dt = 0.1) => {
      const FLY = { state: 'hover', alt, userAlt, x: 0, z: 0 };
      const keys = { [k]: true };
      run(null, { _mission: { deployment: {} } }, FLY, keys, { groundHeightAt: () => ground }, clamp, dt);
      return FLY.userAlt;
    };
    return {
      highUp: step(80, null, 'pageup'),          // 基线 40
      highUpUser: step(70, 70, 'pageup'),        // 基线 40
      highDown: step(80, null, 'pagedown'),      // 79.6
      normalCap: step(39.9, null, 'pageup'),     // 40
      floor: step(2.1, 2.1, 'pagedown'),         // 2
      groundCap: step(65, null, 'pageup', 30),   // 地面 30：上限 70，正常上升 65.4
    };
  },

  // 70-battlefield 手柄集体杆：同上
  pad_collective_alt() {
    const block = sliceBlock(src('70-battlefield.js'), "if (FLY.state === 'hover' && Math.abs(A.collective) > 0.12)");
    const run = new Function('FLY', 'A', 'HOST', 'clamp', block);
    const step = (alt, userAlt, collective, ground = 0) => {
      const FLY = { state: 'hover', alt, userAlt, x: 0, z: 0 };
      run(FLY, { collective }, { groundHeightAt: () => ground, sortie: { stop() {} } }, clamp);
      return FLY.userAlt;
    };
    return {
      highUp: step(80, null, 0.5),        // 基线 40
      highDown: step(80, null, -1),       // 79.88
      normalCap: step(39.95, null, 1),    // 40
      floor: step(2.05, 2.05, -1),        // 2
      deadzone: step(80, null, 0.1),      // 死区内不写 userAlt
    };
  },

  // 84/87 threatView：与 state() 对应字段逐帧一致、复用同一对象；威胁反馈结果逐帧一致
  threat_view() {
    const H = {};
    new Function('HOST', src('84-samwar.js') + '\n' + src('87-enemyair.js') + '\n;void HOST;')(H);
    new Function('HOST', 'U2M', src('97-threatfeedback.js') + '\n;void HOST;')(H, 2.27);
    const sam = H.makeSamWar({ seed: 20260917, rng: () => 0.1 });
    const air = H.makeEnemyAir({ rng: () => 0.99, seed: 1 });
    air.spawn({ x: 0, z: 42 });
    const tfA = H.makeThreatFeedback({ cueCool: 3 });
    const tfB = H.makeThreatFeedback({ cueCool: 3 });
    const samEnv = { dt: 0.05, aaOn: true, heli: { x: 0, y: 14, z: 0, vx: 0, vy: 0, vz: 0 },
      sites: [{ id: 's1', x: 0, y: 0.8, z: 42 }], siteN: 1, aaRate: 1, aaDmg: 1, occluded: () => false };
    const airEnv = { dt: 0.05, heli: { x: 30, y: 14, z: 60 }, stability: 1, aim: null,
      aaRate: 1, aaDmg: 1, res: 1, occluded: () => false };
    const SAM_KEYS = ['phase', 'missiles', 'activeMissiles', 'nearest', 'decoyed', 'lost', 'launchN'];
    let samMismatch = 0, airMismatch = 0, tfMismatch = 0, frames = 0, sawMissile = 0, sawAirPhase = new Set();
    let samSame = true, airSame = true, lastSv = null, lastAv = null;
    for (let i = 0; i < 900; i++) {
      if (i === 500) { const m = sam.missiles.find(q => q.on); if (m) m.decoyed = true; }
      sam.update(samEnv); air.update(airEnv);
      const ss = sam.state(), sv = sam.threatView();
      const as = air.state(), av = air.threatView();
      if (lastSv && lastSv !== sv) samSame = false;
      if (lastAv && (lastAv !== av)) airSame = false;
      lastSv = sv; lastAv = av;
      for (const k of SAM_KEYS) if (ss[k] !== sv[k]) samMismatch++;
      if (ss.missiles > 0) sawMissile++;
      const onUnits = as.units.filter(u => u.on);
      if (onUnits.length !== av.units.length) airMismatch++;
      onUnits.forEach((u, j) => {
        const v = av.units[j];
        if (!v || v.on !== u.on || v.phase !== u.phase || v.memSearch !== u.memSearch || v.memOk !== u.memOk) airMismatch++;
        sawAirPhase.add(u.phase);
      });
      const t = i * 0.05;
      const a = tfA.evaluate({ time: t, sam: ss, air: as });
      const b = tfB.evaluate({ time: t, sam: sv, air: av });
      const ca = tfA.consumeCue(), cb = tfB.consumeCue();
      if (JSON.stringify(a) !== JSON.stringify(b) || JSON.stringify(ca) !== JSON.stringify(cb)) tfMismatch++;
      frames++;
    }
    const combat = src('70-combat.js');
    const tick = sliceBlock(combat, 'function _tickThreatFeedback()');
    return { frames, samMismatch, airMismatch, tfMismatch, sawMissile, airPhases: [...sawAirPhase].sort(),
      samSame, airSame,
      combatUsesView: /samwar\.threatView\(\)/.test(tick) && /enemyAir\.threatView\(\)/.test(tick) };
  },
};

const name = process.argv[2];
if (!name || !CASES[name]) { console.error('未知用例 ' + name); process.exit(2); }
process.stdout.write(JSON.stringify(CASES[name]()));
