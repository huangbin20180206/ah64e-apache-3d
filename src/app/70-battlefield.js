// ============================================================
// 70-battlefield.js — 动态战场/夜视/手柄/持续痕迹的运行期接线
// ============================================================
// 三个高编号模块只提供纯逻辑，本文件统一映射到既有状态源，避免另起任务/飞行状态机。
const _bfEnv = { phase: '', aliveIds: [], aliveCount: 0, totalCount: 0,
  radarAlive: true, wave: 1, playerPos: { x: 0, y: 0, z: 0 } };
const _nvEnv = { ambient: 1, rain: 0, fog: 0, targets: [] };
const _nvScore = {};
const _nvDescriptors = new WeakMap();
const _nvSeen = new Set();
const _gpState = { connected: false, intents: [], axes: null, held: null, blocked: false, simT: null };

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
    // Sprint 5：桥梁被毁时，增援也无法沿该通路收拢。
    if (typeof chainFx !== 'undefined' && chainFx && chainFx.convoyCut && chainFx.convoyCut()) {
      toast('桥梁已断——敌方增援无法通过'); return;
    }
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
    // Sprint 5：桥梁被毁 → 增援/补给车队通路切断（不执行车辆转移，仅提示）
    if (typeof chainFx !== 'undefined' && chainFx && chainFx.convoyCut && chainFx.convoyCut()) {
      toast('桥梁已断——敌方增援车队无法通过'); return;
    }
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

function _nightEnvironment() {
  const P = ENV_PRESETS[S.env] || ENV_PRESETS.day;
  _nvEnv.ambient = clamp(P.hemi / 1.4, 0, 1);
  _nvEnv.rain = S.weather === 'storm' ? 0.8 : 0;
  _nvEnv.fog = S.weather === 'sand' ? 0.9 : 0;
  return _nvEnv;
}

// 热表与锁定共用描述：地面热源高 0.8u，空中目标读取真实高度，遮挡射线同源。
function _nightTargetDesc(t, hp, out, E) {
  const p = t && t.pos ? t.pos : t;
  if (!p) return null;
  const isAir = t && (t.type === 'drone' || t.type === 'balloon' || t.type === 'plane' || t.type === 'enemy');
  out.ref = t;
  out.temp = t.alive !== false ? (isAir ? 64 : t.type === 'barrel' ? 38 : t.type === 'truck' ? 58 : 72) : 16;
  out.x = p.x || 0; out.y = isAir && Number.isFinite(p.y) ? p.y : 0.8; out.z = p.z || 0;
  out.dist = Math.hypot(out.x - hp.x, out.y - hp.y, out.z - hp.z);
  out.ambient = E.ambient; out.rain = E.rain; out.fog = E.fog;
  out.cover = 0; out.facing = 1;
  if (targets && targets.town && targets.town.active)
    out.cover = targets.town.occluded(hp.x, hp.y, hp.z, out.x, out.y, out.z) ? 1 : 0;
  else if (targets && targets.canyon && targets.canyon.active)
    out.cover = targets.canyon.occluded(hp.x, hp.y, hp.z, out.x, out.y, out.z) ? 1 : 0;
  if (!out.cover && HOST.theater)
    out.cover = HOST.theater.occluded(hp.x, hp.y, hp.z, out.x, out.y, out.z) ? 1 : 0;
  return out;
}

function _nightVisibility(t, hp) {
  const desc = _nightTargetDesc(t, hp, _nvScore, _nightEnvironment());
  return desc ? nightVision.visibility(desc) : 0;
}

function _tickNightVision(dt) {
  if (!nightVision) return;
  const mode = nightVision.getMode ? nightVision.getMode() : nightVision.state().mode;
  composer.thermal = mode === 'off' ? 0 : 1;
  composer.thermalPolarity = mode === 'blackhot' ? 1 : 0;
  composer.thermalMode = mode === 'flir' ? 2 : mode === 'blackhot' ? 1 : 0;
  if (mode === 'off') {
    _nvEnv.targets.length = 0;
    nightVision.updateFast(dt, _nvEnv);
    _flirRestore();
    return;
  }
  const E = _nightEnvironment(), hp = apache.root.position;
  E.targets.length = 0;
  if (targets) for (const t of targets.targets) {
    if (!t.group.visible) continue;
    let desc = _nvDescriptors.get(t);
    if (!desc) { desc = {}; _nvDescriptors.set(t, desc); }
    E.targets.push(_nightTargetDesc(t, hp, desc, E));
  }
  const hot = nightVision.updateFast(dt, E);
  const seen = _nvSeen; seen.clear();
  for (const h of hot) if (h.ref && h.ref.group) _flirHeat(h.ref.group, 0.5 + h.heat * 1.7, seen);
  // 2026-12-15 修复：94-nightvision 接管后补齐非靶标阵营真实热源（步兵/空中靶机/敌机/SEAD设施/燃烧残骸）
  const nvSrc = HOST.nvSources || null;
  if (nvSrc && nvSrc.infantry && nvSrc.infantry.meshes) {
    for (const k in nvSrc.infantry.meshes) {
      const im = nvSrc.infantry.meshes[k];
      if (im && im.visible) _flirHeat(im, k === 'dead' ? 0.9 : 2.1, seen);
    }
  }
  if (nvSrc && nvSrc.air && nvSrc.air.list) {
    for (const a of nvSrc.air.list) if (a.alive && a.g && a.g.visible) _flirHeat(a.g, 1.85, seen);
  }
  if (nvSrc && nvSrc.enemyVis && nvSrc.enemyVis.units) {
    for (const u of nvSrc.enemyVis.units) if (u.g && u.g.visible) _flirHeat(u.g, 2.05, seen);
  }
  if (nvSrc && nvSrc.enemyVis && nvSrc.enemyVis.kzUnits) {
    for (const u of nvSrc.enemyVis.kzUnits) if (u.g && u.g.visible) _flirHeat(u.g, 1.95, seen);
  }
  if (nvSrc && nvSrc.narrative && nvSrc.narrative.group && nvSrc.narrative.group.visible) {
    _flirHeat(nvSrc.narrative.group, 0.55, seen);
  }
  if (targets && targets.targets) {
    for (const t of targets.targets) {
      if (!t.alive && t.burn > 0.5 && t.wreck && t.wreck.visible) {
        const ratio = clamp(t.burn / Math.max(1, t.burn0 || 24), 0, 1);
        _flirHeat(t.wreck, 0.45 + 1.35 * ratio, seen);
      }
    }
    const retired = targets._retiredWrecks;
    if (retired) for (const w of retired) {
      const et = w && w.userData ? w.userData.emberT : 99;
      if (w && w.visible && et < 25) _flirHeat(w, 0.45 + 1.35 * Math.max(0, 1 - et / 25), seen);
    }
  }
  if (seen.size) _flirRestore(seen);
  else _flirRestore();
}

function _gamepadIntent(name) {
  // B2：FPV 中按 A（起降）先退出座舱再执行起降，与键盘 T / 触屏 mf-fly 同口径。
  if (name === 'takeoff') { if (typeof fp !== 'undefined' && fp && fp.active) fp.exit(); const b = UI('btn-fly'); if (b) b.click(); }
  else if (name === 'back') { if (fp && fp.active) fp.exit(); }
  else if (name === 'hellfire') { if (rig) rig.launchHf(); }
  else if (name === 'flare') { if (HOST.dispenseChaff) HOST.dispenseChaff(); } // 旧意图保留为热焰弹
  else if (name === 'radarChaff') { if (HOST.dispenseRadarChaff) HOST.dispenseRadarChaff(); }
  else if (name === 'sensor') { if (HOST.cycleNightVision) HOST.cycleNightVision(); }
  else if (name === 'cannon' && rig) rig._padPulseUntil.cannon = performance.now() + 90;
  else if (name === 'rocket' && rig) rig._padPulseUntil.rocket = performance.now() + 120;
}

function _tickGamepad() {
  if (!gamepad) return;
  const blocked = document.hidden || HOST.isKeyboardInputBlocked({ target: document.activeElement });
  if (blocked) {
    if (!_gpState.blocked) gamepad.reset();
    _gpState.blocked = true;
    _gpState.simT = S.time;   // 解禁首帧不补算阻塞期间的 dt
    applyGamepad(null);
    return;
  }
  _gpState.blocked = false;
  // B3：视角轴按真实帧步长积分（70-loop 每帧 S.time 已 += dt，含慢动作缩放）——
  // 旧实现每帧写死 0.045/0.04，帧率越高转得越快；这里取 S.time 差，与帧率无关。
  const tNow = S.time;
  let dt = _gpState.simT == null ? 1 / 60 : tNow - _gpState.simT;
  _gpState.simT = tNow;
  if (!(dt > 0)) dt = 0;
  else if (dt > 0.1) dt = 0.1;
  let pads = null;
  try { pads = navigator.getGamepads ? navigator.getGamepads() : null; } catch (e) { pads = null; }
  const st = gamepad.poll(pads, performance.now());
  _gpState.connected = st.connected; _gpState.intents = st.intents;
  _gpState.axes = st.axes; _gpState.held = st.held;
  applyGamepad(st, dt);
}

// 唯一手柄意图入口：测试可直接喂快照，运行期由 _tickGamepad(st, dt) 调用。
// 第二实参 dt 缺省 1/60（与旧版 60Hz 每帧 0.045/0.04 等价）；显式传 0 表示本帧不计视角。
// 形参保持单参数形态（既有纯测按单参签名截取函数体），dt 经 arguments[1] 读取。
function applyGamepad(st) {
  // 设备只写自己的来源；断连或菜单接管不会抹去键鼠/触屏的有效输入。
  const input = HOST.flightInput;
  if (!st || !st.connected || HOST.isGameplayInputBlocked()) {
    input.clear('gamepad');
    if (rig) {
      rig.setTrigger('gamepad', 'gun', false); rig.setTrigger('gamepad', 'rocket', false);
      if (rig._padPulseUntil) { rig._padPulseUntil.cannon = 0; rig._padPulseUntil.rocket = 0; }
    }
    return;
  }
  const A = st.axes || { moveX: 0, moveY: 0, viewX: 0, viewY: 0, collective: 0 };
  const fpOn = !!(fp && fp.active);
  input.set('gamepad', 'w', fpOn && A.moveY > 0.12);
  input.set('gamepad', 's', fpOn && A.moveY < -0.12);
  input.set('gamepad', 'e', fpOn && A.moveX > 0.12);
  input.set('gamepad', 'z', fpOn && A.moveX < -0.12);
  input.set('gamepad', 'r', fpOn && A.collective > 0.12);
  input.set('gamepad', 'q', fpOn && A.collective < -0.12);
  input.set('gamepad', 'arrowup', !fpOn && A.moveY > 0.12);
  input.set('gamepad', 'arrowdown', !fpOn && A.moveY < -0.12);
  input.set('gamepad', 'arrowright', !fpOn && A.moveX > 0.12);
  input.set('gamepad', 'arrowleft', !fpOn && A.moveX < -0.12);
  input.set('gamepad', 'a', !fpOn && A.viewX < -0.12);
  input.set('gamepad', 'd', !fpOn && A.viewX > 0.12);
  if (fpOn) {
    // B3：视角轴乘帧步长 dt（第二实参；缺省 1/60 与旧版 60Hz 每帧 0.045/0.04 等价），
    // 并乘面板灵敏度倍率 S.fpSens（与 46-fpview fp.sens = 0.004 * fpSens 同源）。
    // 2.7 rad/s = 0.045×60，2.4 rad/s = 0.04×60。
    const rawDt = arguments.length > 1 && arguments[1] !== undefined ? +arguments[1] : 1 / 60;
    const step = Number.isFinite(rawDt) ? Math.max(0, rawDt) : 0;
    const fs = HOST.S && Number.isFinite(+HOST.S.fpSens) && +HOST.S.fpSens > 0 ? +HOST.S.fpSens : 1;
    fp.vYaw -= A.viewX * 2.7 * fs * step;
    fp.vPitch = clamp(fp.vPitch + A.viewY * 2.4 * fs * step, -1.05, 1.82);
  } else {
    if (FLY.state === 'hover' && Math.abs(A.collective) > 0.12) {
      if (HOST.sortie) HOST.sortie.stop();
      const ground = HOST.groundHeightAt ? HOST.groundHeightAt(FLY.x, FLY.z) : 0;
      // 上限常规 40u；高于上限时取当前高度——高空只保持或下降，轻推集体杆不得瞬间掉到 40u（v5-polish）
      const base = FLY.userAlt != null ? FLY.userAlt : FLY.alt;
      FLY.userAlt = clamp(base + A.collective * 0.12, ground + 2, Math.max(40, ground + 40, Number.isFinite(base) ? base : 0));
    }
  }
  // 模拟量按住由 held 通道负责；边沿只产生最短脉冲，且可被断连清理。
  if (rig) {
    const P = rig._padPulseUntil || (rig._padPulseUntil = { cannon: 0, rocket: 0 });
    const epoch = HOST.inputEpoch;
    for (const name of (st.intents || [])) {
      // v5-g2：结算精彩回放中手柄 Start（sensor）/ B（back）= 跳过回放。
      // 95-gamepad 不会把 Start 合成为 Esc，旧实现手柄玩家无法跳过，
      // 且 Start 在回放里误切夜视模式。
      if ((name === 'sensor' || name === 'back') && HOST.replay && HOST.replay.on) {
        HOST.replay.stop();
        continue;
      }
      _gamepadIntent(name);
      // 退出驾驶或切换界面已经释放输入，不能再消费同一帧的旧按住态。
      if (HOST.inputEpoch !== epoch) return;
    }
    const now = performance.now();
    rig.setTrigger('gamepad', 'gun', !!(st.held && st.held.cannon) || now < P.cannon);
    rig.setTrigger('gamepad', 'rocket', !!(st.held && st.held.rocket) || now < P.rocket);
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
