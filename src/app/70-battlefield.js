// ============================================================
// 70-battlefield.js — 动态战场/夜视/手柄/持续痕迹的运行期接线
// ============================================================
// 三个高编号模块只提供纯逻辑，本文件统一映射到既有状态源，避免另起任务/飞行状态机。
const _bfEnv = { phase: '', aliveIds: [], aliveCount: 0, totalCount: 0,
  radarAlive: true, wave: 1, playerPos: { x: 0, y: 0, z: 0 } };
const _nvEnv = { ambient: 1, rain: 0, fog: 0, targets: [] };
const _gpState = { connected: false, intents: [], axes: null, held: null };

function _battlefieldTargets() {
  const out = _bfEnv.aliveIds;
  out.length = 0;
  if (!targets) return out;
  let n = 0;
  for (let i = 0; i < targets.targets.length; i++) {
    const t = targets.targets[i];
    if (t.alive && !t.benched && !t.hidden) { out.push(t._id || (t._id = i + 1)); n++; }
  }
  _bfEnv.aliveCount = n;
  _bfEnv.totalCount = targets.totalCount;
  return out;
}

function _battlefieldConsume() {
  let ev;
  while ((ev = battlefield.consumeEvent())) {
    if (ev.kind === 'warn') toast('战场预警：' + ({ reinforce: '敌方增援正在机动', patrol_shift: '巡逻路线即将改变',
      convoy: '补给车队即将转移', backup_radar: '备用雷达即将开机', retreat: '残敌可能撤离' }[ev.type] || '战术变化'), 3200);
    else if (ev.kind === 'trigger' && ev.actions) for (const a of ev.actions) _applyBattlefieldAction(a);
    else if (ev.kind === 'expired') S._battlefieldEvent = '事件窗口已结束';
  }
}

function _applyBattlefieldAction(a) {
  if (!a) return;
  if (a.op === 'toast') { toast(a.text, 3600); return; }
  const list = (targets && targets.targets) || [];
  const ids = Array.isArray(a.ids) ? a.ids : [];
  const picked = ids.map(id => list.find(t => t._id === id)).filter(t => t && t.alive);
  if (a.op === 'targets.converge') {
    for (const t of picked) {
      const dx = apache.root.position.x - t.pos.x, dz = apache.root.position.z - t.pos.z;
      const d = Math.max(4, Math.hypot(dx, dz));
      t.mov = { kind: 'line', cx: t.pos.x, cz: t.pos.z,
        a: Math.atan2(dx, dz), half: Math.min(14, d * 0.45), v: 2.2, s: 0 };
    }
  } else if (a.op === 'targets.reroute') {
    const ang = (Number(a.heading) || 0) * Math.PI / 4;
    for (const t of picked) t.mov = { kind: 'circle', cx: t.pos.x, cz: t.pos.z, r: 8 + (t._id % 3) * 2, w: 0.34, ph: ang };
  } else if (a.op === 'targets.convoy') {
    const lane = clamp(+a.lane || 1, 1, 3);
    const origin = targets.baseCenter || { x: 0, z: 0 };
    const loop = [[origin.x + 16 * lane, origin.z + 14], [origin.x + 18 * lane, origin.z - 14],
      [origin.x - 3, origin.z - 14], [origin.x - 3, origin.z + 14]];
    picked.forEach((t, i) => { t.mov = { kind: 'path', entry: [t.pos.x, t.pos.z], loop,
      i: -1, v: 0, vmax: 2.5 + i * 0.2, dust: i * 0.22, wait: i * 0.8 }; });
  } else if (a.op === 'targets.retreat') {
    const origin = targets.baseCenter || { x: 0, z: 0 };
    const exit = [origin.x + 22, origin.z + 26];
    for (const t of picked) t.mov = { kind: 'path', entry: [t.pos.x, t.pos.z], loop: [exit, exit],
      i: -1, v: 0, vmax: 3.0, dust: 0.1, wait: 0 };
  } else if (a.op === 'narrative.radarBackup') {
    S._backupRadarUntil = S.time + 30;
    S._battlefieldEvent = '备用雷达开机';
  }
}

function _tickBattlefield(dt) {
  if (!battlefield || !targets) return;
  const m = S._mission;
  const E = _bfEnv;
  E.phase = m ? m.phase : '';
  _battlefieldTargets();
  E.radarAlive = narrative ? narrative.radarAlive() : true;
  E.wave = m && m.wave || 1;
  E.playerPos.x = FLY.x; E.playerPos.y = FLY.alt; E.playerPos.z = FLY.z;
  battlefield.update(dt, E);
  _battlefieldConsume();
}

function _nightVisibility(t, hp) {
  const p = t && t.pos ? t.pos : t;
  if (!p) return 0;
  const d = Math.hypot((p.x || 0) - hp.x, (p.y || 0) - hp.y, (p.z || 0) - hp.z);
  const isAir = t && (t.type === 'drone' || t.type === 'balloon' || t.type === 'plane' || t.type === 'enemy');
  return nightVision.visibility({ temp: t && t.alive !== false ? (isAir ? 64 : t.type === 'barrel' ? 38 : t.type === 'truck' ? 58 : 72) : 16,
    dist: d, cover: 0, facing: 1 });
}

function _tickNightVision(dt) {
  if (!nightVision) return;
  const mode = nightVision.state().mode;
  composer.thermal = mode === 'off' ? 0 : 1;
  composer.thermalPolarity = mode === 'blackhot' ? 1 : 0;
  if (mode === 'off') {
    nightVision.update(dt, { targets: [] });
    _flirRestore();
    return;
  }
  const P = ENV_PRESETS[S.env] || ENV_PRESETS.day;
  const E = _nvEnv, hp = apache.root.position;
  E.ambient = clamp(P.hemi / 1.4, 0, 1);
  E.rain = S.weather === 'storm' ? 0.8 : 0;
  E.fog = S.weather === 'sand' ? 0.9 : 0;
  E.targets.length = 0;
  if (targets) for (const t of targets.targets) {
    if (!t.group.visible) continue;
    let cover = 0;
    if (targets.town && targets.town.active) cover = targets.town.occluded(hp.x, hp.y, hp.z, t.pos.x, 0.8, t.pos.z) ? 1 : 0;
    else if (targets.canyon && targets.canyon.active) cover = targets.canyon.occluded(hp.x, hp.y, hp.z, t.pos.x, 0.8, t.pos.z) ? 1 : 0;
    E.targets.push({ ref: t, temp: t.alive ? (t.type === 'barrel' ? 38 : t.type === 'truck' ? 58 : 72) : 16,
      x: t.pos.x, y: 0.8, z: t.pos.z,
      dist: Math.hypot(t.pos.x - hp.x, hp.y - 0.8, t.pos.z - hp.z), cover, facing: 1 });
  }
  nightVision.update(dt, E);
  const hot = nightVision.state().hot;
  if (hot.length) {
    const seen = new Set();
    for (const h of hot) if (h.ref && h.ref.group) _flirHeat(h.ref.group, 0.5 + h.heat * 1.7, seen);
    _flirRestore(seen);
  } else {
    _flirRestore();
  }
}

function _gamepadIntent(name) {
  if (name === 'takeoff') { const b = UI('btn-fly'); if (b) b.click(); }
  else if (name === 'back') { if (fp && fp.active) fp.exit(); }
  else if (name === 'hellfire') { if (rig) rig.launchHf(); }
  else if (name === 'flare') { if (HOST.dispenseChaff) HOST.dispenseChaff(); }
  else if (name === 'sensor') { if (HOST.cycleNightVision) HOST.cycleNightVision(); }
  else if (name === 'cannon' && rig) { rig.gunOn = true; rig._padPulseUntil.cannon = performance.now() + 90; }
  else if (name === 'rocket' && rig) { rig.rocketOn = true; rig._padPulseUntil.rocket = performance.now() + 120; }
}

function _tickGamepad() {
  if (!gamepad) return;
  let pads = null;
  try { pads = navigator.getGamepads ? navigator.getGamepads() : null; } catch (e) { pads = null; }
  const st = gamepad.poll(pads, performance.now());
  if (_gpState.connected && !st.connected && rig) { rig.gunOn = false; rig.rocketOn = false; }
  _gpState.connected = st.connected; _gpState.intents = st.intents;
  _gpState.axes = st.axes; _gpState.held = st.held;
  applyGamepad(st);
}

// 唯一手柄意图入口：测试可直接喂快照，运行期由 _tickGamepad 调用。
function applyGamepad(st) {
  // 无手柄时不能覆盖键鼠/触屏的持续输入；仅真实连接态才写入。
  if (!st || !st.connected) return;
  const A = st.axes || { moveX: 0, moveY: 0, viewX: 0, viewY: 0, collective: 0 };
  const move = v => { keys.arrowup = v > 0.12; keys.arrowdown = v < -0.12;
    keys.arrowright = A.moveX > 0.12; keys.arrowleft = A.moveX < -0.12; };
  if (fp && fp.active) {
    keys.w = A.moveY > 0.12; keys.s = A.moveY < -0.12;
    keys.e = A.moveX > 0.12; keys.z = A.moveX < -0.12;
    keys.r = A.collective > 0.12; keys.q = A.collective < -0.12;
    fp.vYaw -= A.viewX * 0.045;
    fp.vPitch = clamp(fp.vPitch + A.viewY * 0.04, -1.05, 1.82);
  } else {
    move(A.moveY);
    keys.a = A.viewX < -0.12; keys.d = A.viewX > 0.12;
    if (FLY.state === 'hover' && Math.abs(A.collective) > 0.12)
      FLY.userAlt = clamp((FLY.userAlt != null ? FLY.userAlt : FLY.alt) + A.collective * 0.12, 2, 40);
  }
  if (rig) {
    if (st.held && st.held.cannon) rig.gunOn = true;
    else if (!st.intents || !st.intents.includes('cannon')) rig.gunOn = false;
    if (st.held && st.held.rocket) rig.rocketOn = true;
    else if (!st.intents || !st.intents.includes('rocket')) rig.rocketOn = false;
  }
  const pulses = [];
  for (const name of (st.intents || [])) {
    if (name === 'cannon' || name === 'rocket') pulses.push(name);
    else _gamepadIntent(name);
  }
  // 模拟量按住由 held 通道负责；边沿只产生最短脉冲，且可被断连清理。
  if (rig) {
    const P = rig._padPulseUntil || (rig._padPulseUntil = { cannon: 0, rocket: 0 });
    for (const name of pulses) _gamepadIntent(name);
    if (pulses.length) {
      const pulseNow = performance.now();
      if (pulses.includes('cannon')) P.cannon = pulseNow + 90;
      if (pulses.includes('rocket')) P.rocket = pulseNow + 120;
    }
    const now = performance.now();
    if (!(st.held && st.held.cannon) && now >= P.cannon) rig.gunOn = false;
    if (!(st.held && st.held.rocket) && now >= P.rocket) rig.rocketOn = false;
  }
}

function _tickPersistentBattlefield(dt) {
  if (!targets || !rig) return;
  const fx = window.__rigFx;
  if (!fx) return;
  // 跨波残骸只更新烟/火，不重新参与命中或任务计数。
  const retired = targets._retiredWrecks;
  if (retired && retired.length) {
    for (const w of retired) {
      wreckPop(w, dt);
      w.userData.emberT = (w.userData.emberT || 0) + dt;
      const burning = w.userData.emberT < 25;
      wreckEmber(w, burning ? Math.max(0, 1 - w.userData.emberT / 25) : 0, 0.85 + rnd() * 0.3);
      if (!burning) { w.userData.smk = 0; continue; }
      w.userData.smk = (w.userData.smk || 0) - dt;
      if (w.userData.smk <= 0) {
        w.userData.smk = 0.45;
        fx._puff(w.position.x, 0.6, w.position.z, { color: 0x29241f, s0: 0.7, s1: 3.2, life: 2.4, base: 0.4, rise: 1.1, lin: true });
      }
    }
  }
  // 备用雷达只恢复 30 秒警戒叙事，不复活被摧毁的雷达或提高基础伤害。
  if (S._backupRadarUntil > S.time && narrative) narrative.backupRadar = true;
  else if (narrative) narrative.backupRadar = false;
}

// 夜视目标热度也用于发现排序：不可见目标不抢走可读目标。
function nightVisionTargetScore(t) {
  return nightVision ? _nightVisibility(t, apache.root.position) : 1;
}
HOST.nightVisionScore = nightVisionTargetScore;

addEventListener('blur', () => {
  if (gamepad) gamepad.reset();
  if (rig) { rig.gunOn = false; rig.rocketOn = false; }
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  if (gamepad) gamepad.reset();
  if (rig) { rig.gunOn = false; rig.rocketOn = false; }
});
