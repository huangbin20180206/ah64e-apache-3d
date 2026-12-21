// ============================================================
// 10-tactical.js — Sprint 6 三大新任务玩法纯逻辑（零 THREE / 零 DOM）
// ============================================================
// 三个新变体，统一状态对象由 TacticalMission 管理（70-mission 实例化 S._mission._tact）：
//   1) convoy_escort 车队护航：友军车队沿路线从 A 驶向 B；沿途伏兵存活时持续消耗车队完好度；
//      车队抵达 B 且完好度 > 0 即成功；完好度归零 = 失败。
//   2) multi_rescue  多人质协同撤离：3 名人质分散待救；每送抵 1 人恢复 1 人，全部送抵 = 成功。
//   3) low_radar_run 低空雷达盲区突防：敌方雷达覆盖圈内保持 altitude AGL ≤ SAFE_AGL；
//      超过阈值持续累积暴露值，暴露 ≥1 = 被雷达发现失败；抵达终点圈 = 成功。
// 纯逻辑：不读取全局随机源、不碰 DOM；时间由调用方喂 dt；所有状态可 reset() 清零。
// 拓扑：本文件（10）位于 70-* 之前，70-mission / 70-missiontick 可正向引用。
// ============================================================
const TACTICAL_CFG = {
  CONVOY_HP: 100,
  CONVOY_SPEED: 2.2,        // u/s 沿路线推进
  CONVOY_ROUTE: 110,        // 路线长度（u，A→B）
  CONVOY_THREAT_RADIUS: 30, // 只有车队附近的存活伏兵能持续开火
  CONVOY_ENEMY_DPS: 4.0,    // 每个存活伏兵每秒对车队的消耗（完好度/秒）
  CONVOY_START: { x: -10, z: 40 },
  CONVOY_END: { x: -10, z: 150 },
  CONVOY_STARS: { two: 70, three: 90 },   // 完好度百分比门槛（2★ / 3★）
  RESCUE_COUNT: 3,
  RESCUE_RADIUS: 4.2,
  RESCUE_POINTS: [ { x: 26, z: -14 }, { x: -28, z: -8 }, { x: 10, z: 30 } ],
  LOWRADAR_RADIUS: 55,      // 雷达覆盖圈半径（u，圆心为起点前方 40u）
  LOWRADAR_CENTER: { x: 0, z: 82 },
  LOWRADAR_SAFE_AGL: 8,     // 盲区安全离地高度（u）
  LOWRADAR_GOAL_R: 6,       // 终点圈半径（u）
  LOWRADAR_GOAL: { x: 0, z: 124 },
  LOWRADAR_RATE: 0.42,      // 高于盲区内每秒暴露增量
  LOWRADAR_DECAY: 0.28,     // 低于盲区时每秒衰减
};

class TacticalMission {
  constructor(variant, opts = {}) {
    const ox = (opts.offset && opts.offset.x) || 0, oz = (opts.offset && opts.offset.z) || 0;
    this.variant = variant;
    this._ox = ox; this._oz = oz;
    const data = opts.tactical || {};
    // 战役可以配置场景点位；自由任务仍保留原始默认值，坐标只平移一次。
    const points = (list, fallback) => (Array.isArray(list) && list.length && list.every(p =>
      p && Number.isFinite(p.x) && Number.isFinite(p.z)) ? list : fallback).map(p => ({ x: p.x, z: p.z }));
    this._data = { waitForEscort: data.waitForEscort === true,
      rescuePoints: points(data.rescuePoints, TACTICAL_CFG.RESCUE_POINTS),
      routeStart: data.routeStart && Number.isFinite(data.routeStart.x) && Number.isFinite(data.routeStart.z)
        ? { x: data.routeStart.x, z: data.routeStart.z } : null,
      routeStartRadius: Number.isFinite(data.routeStartRadius) ? Math.max(1, Math.min(40, data.routeStartRadius)) : 12,
      checkpoints: points(data.checkpoints, []) };
    this.reset();
  }

  reset() {
    const C = TACTICAL_CFG, ox = this._ox, oz = this._oz;
    this.t = 0;
    this.done = false; this.failed = false; this.failReason = '';
    this.maxExposure = 0;
    this.convoy = {
      hp: C.CONVOY_HP, hp0: C.CONVOY_HP,
      start: { x: C.CONVOY_START.x + ox, z: C.CONVOY_START.z + oz },
      end: { x: C.CONVOY_END.x + ox, z: C.CONVOY_END.z + oz },
      len: C.CONVOY_ROUTE, dist: 0, progress: 0, arrived: false,
      x: C.CONVOY_START.x + ox, z: C.CONVOY_START.z + oz,
      started: !this._data.waitForEscort, underFire: false, attackers: 0, star3: false,
    };
    this.hostages = this._data.rescuePoints.slice(0, C.RESCUE_COUNT).map((p, i) => ({
      i, x: p.x + ox, z: p.z + oz, state: 'waiting', // waiting | delivered
    }));
    this.rescueIndex = 0;
    this.delivered = 0;
    this.lowRadar = {
      center: { x: C.LOWRADAR_CENTER.x + ox, z: C.LOWRADAR_CENTER.z + oz },
      goal: { x: C.LOWRADAR_GOAL.x + ox, z: C.LOWRADAR_GOAL.z + oz },
      exposure: 0, inZone: false, reached: false, detected: false, star3: false,
      routeStart: this._data.routeStart ? { x: this._data.routeStart.x + ox, z: this._data.routeStart.z + oz } : null,
      routeStartRadius: this._data.routeStartRadius,
      routeStarted: !this._data.routeStart || this._data.checkpoints.length === 0,
      lastX: null, lastZ: null,
      checkpoints: this._data.checkpoints.map(p => ({ x: p.x + ox, z: p.z + oz })), checkpoint: 0,
    };
  }

  // —— 每帧推进（调用方传 env：{heli:{x,y,z}, aliveEnemies, agl}） ——
  update(dt, env = {}) {
    const d = +dt || 0;
    if (!(d > 0)) return this.state();
    this.t += d;
    if (this.variant === 'convoy_escort') this._tickConvoy(d, env);
    else if (this.variant === 'multi_rescue') this._tickRescue(d, env);
    else if (this.variant === 'low_radar_run') this._tickLowRadar(d, env);
    return this.state();
  }

  _tickConvoy(dt, env) {
    const C = TACTICAL_CFG, c = this.convoy;
    if (this.done || this.failed) return;
    if (!c.started) {
      const h = env.heli;
      if (!h || Math.hypot(h.x - c.start.x, h.z - c.start.z) > 110) return;
      c.started = true;
    }
    let alive = 0;
    if (Array.isArray(env.enemyTargets)) {
      const r2 = C.CONVOY_THREAT_RADIUS * C.CONVOY_THREAT_RADIUS;
      for (const t of env.enemyTargets) {
        if (!t || !t.alive || t.type === 'barrel' || t.hidden || t.benched || (t.group && !t.group.visible) || !t.pos) continue;
        const dx = t.pos.x - c.x, dz = t.pos.z - c.z;
        if (dx * dx + dz * dz <= r2) alive++;
      }
    } else {
      // 纯逻辑旧调用兼容；正式任务传目标位置，按车队周边威胁计数。
      alive = Math.max(0, Math.floor(+env.aliveEnemies || 0));
    }
    c.attackers = alive; c.underFire = alive > 0;
    if (c.underFire) c.hp = Math.max(0, c.hp - C.CONVOY_ENEMY_DPS * alive * dt);
    if (c.hp <= 0) { this.failed = true; this.failReason = 'convoy'; return; }
    if (!c.arrived) {
      c.dist = Math.min(c.len, c.dist + C.CONVOY_SPEED * dt);
      c.progress = c.dist / c.len;
      const k = c.progress;
      c.x = c.start.x + (c.end.x - c.start.x) * k;
      c.z = c.start.z + (c.end.z - c.start.z) * k;
      if (c.dist >= c.len) { c.arrived = true; c.underFire = false; this.done = true; }
    }
  }

  _tickRescue(dt, env) {
    if (this.done || this.failed) return;
    void env;
  }

  _tickLowRadar(dt, env) {
    const C = TACTICAL_CFG, L = this.lowRadar;
    if (this.done || this.failed) return;
    const h = env.heli || { x: 0, y: 0, z: 0 };
    const dx = h.x - L.center.x, dz = h.z - L.center.z;
    L.inZone = Math.hypot(dx, dz) <= C.LOWRADAR_RADIUS;
    const agl = Number.isFinite(env.agl) ? env.agl
      : (Number.isFinite(h.y) && typeof HOST !== 'undefined' && HOST.groundHeightAt ? Math.max(0, h.y - HOST.groundHeightAt(h.x, h.z)) : Number(h.y) || 0);
    if (L.inZone && agl > C.LOWRADAR_SAFE_AGL) {
      L.exposure = Math.min(1, L.exposure + C.LOWRADAR_RATE * dt);
      if (L.exposure > this.maxExposure) this.maxExposure = L.exposure;
      if (L.exposure >= 1) { L.detected = true; this.failed = true; this.failReason = 'detected'; return; }
    } else if (L.exposure > 0) {
      L.exposure = Math.max(0, L.exposure - C.LOWRADAR_DECAY * dt);
    }
    // 战役航线由显式入口开启。任务区部署偏移与友军坪相距很远，不能用
    // “上一帧猜测坐标”把基地至战区的转场线段误算成已通过第一个航点。
    if (!L.routeStarted) {
      if (!L.routeStart || Math.hypot(h.x - L.routeStart.x, h.z - L.routeStart.z) > L.routeStartRadius) return;
      L.routeStarted = true; L.lastX = h.x; L.lastZ = h.z;
    }
    const checkpoint = L.checkpoints[L.checkpoint];
    if (checkpoint && agl <= C.LOWRADAR_SAFE_AGL) {
      const ax = Number.isFinite(L.lastX) ? L.lastX : h.x, az = Number.isFinite(L.lastZ) ? L.lastZ : h.z, bx = h.x, bz = h.z;
      const dx = bx - ax, dz = bz - az;
      const f = Math.max(0, Math.min(1, ((checkpoint.x - ax) * dx + (checkpoint.z - az) * dz)
        / (dx * dx + dz * dz || 1)));
      if (Math.hypot(checkpoint.x - ax - dx * f, checkpoint.z - az - dz * f) <= 12) L.checkpoint++;
    }
    L.lastX = h.x; L.lastZ = h.z;
    if (L.checkpoint === L.checkpoints.length && agl <= C.LOWRADAR_SAFE_AGL
      && Math.hypot(h.x - L.goal.x, h.z - L.goal.z) <= C.LOWRADAR_GOAL_R) { L.reached = true; this.done = true; }
  }

  // 多人质：绞车送抵回调（由 70-missiontick 在 rescue.state==='delivered' 时调用）
  rescueDelivered() {
    if (this.variant !== 'multi_rescue' || this.done || this.failed) return -1;
    const h = this.hostages[this.rescueIndex];
    if (h && h.state === 'waiting') { h.state = 'delivered'; this.delivered++; this.rescueIndex++; }
    if (this.rescueIndex >= this.hostages.length) this.done = true;
    return this.rescueIndex < this.hostages.length ? this.rescueIndex : -1;
  }

  // 当前待救人质（都送抵返回 null）
  currentHostage() { return this.hostages[this.rescueIndex] || null; }

  // 目标达成（供 variantGoalMet 判定）
  goalMet() {
    if (this.failed) return false;
    if (this.variant === 'convoy_escort') return this.convoy.arrived && this.convoy.hp > 0;
    if (this.variant === 'multi_rescue') return this.delivered >= this.hostages.length;
    if (this.variant === 'low_radar_run') return this.lowRadar.reached && !this.lowRadar.detected;
    return false;
  }

  // 三星条件（1★通关；2★附加；3★完美）——返回 { stars, criteria:[{label,ok}] }
  stars() {
    const C = TACTICAL_CFG;
    let crit = [];
    if (this.variant === 'convoy_escort') {
      const pct = Math.round(this.convoy.hp / this.convoy.hp0 * 100);
      crit = [
        { label: '车队抵达终点', ok: this.goalMet() },
        { label: '车队完好度 ≥ ' + C.CONVOY_STARS.two + '%', ok: pct >= C.CONVOY_STARS.two },
        { label: '车队完好度 ≥ ' + C.CONVOY_STARS.three + '%', ok: pct >= C.CONVOY_STARS.three },
      ];
    } else if (this.variant === 'multi_rescue') {
      crit = [
        { label: '全部人质送抵停机坪', ok: this.goalMet() },
        { label: '用时 ≤ 180 秒', ok: this.goalMet() && this.t <= 180 },
        { label: '用时 ≤ 120 秒', ok: this.goalMet() && this.t <= 120 },
      ];
    } else if (this.variant === 'low_radar_run') {
      crit = [
        { label: '抵达终点且未被雷达发现', ok: this.goalMet() },
        { label: '最大暴露值 ≤ 0.5', ok: this.goalMet() && this.maxExposure <= 0.5 },
        { label: '最大暴露值 ≤ 0.2', ok: this.goalMet() && this.maxExposure <= 0.2 },
      ];
    }
    const stars = !this.goalMet() ? 0 : (crit[2] && crit[2].ok ? 3 : (crit[1] && crit[1].ok ? 2 : 1));
    return { stars, criteria: crit };
  }

  state() {
    const c = this.convoy, L = this.lowRadar;
    return {
      variant: this.variant, t: +this.t.toFixed(2), done: this.done, failed: this.failed, failReason: this.failReason,
      convoy: { hp: Math.round(c.hp), hp0: c.hp0, pct: Math.round(c.hp / c.hp0 * 100),
        progress: +c.progress.toFixed(3), arrived: c.arrived, started: c.started, attackers: c.attackers,
        underFire: c.underFire, x: +c.x.toFixed(1), z: +c.z.toFixed(1) },
      hostages: this.hostages.map(h => ({ i: h.i, x: +h.x.toFixed(1), z: +h.z.toFixed(1), state: h.state })),
      rescueIndex: this.rescueIndex, delivered: this.delivered,
      lowRadar: { exposure: +L.exposure.toFixed(3), maxExposure: +this.maxExposure.toFixed(3), inZone: L.inZone,
        routeStarted: L.routeStarted, checkpoint: L.checkpoint, checkpointTotal: L.checkpoints.length,
        reached: L.reached, detected: L.detected },
    };
  }
}

function makeTactical(variant, opts) { return new TacticalMission(variant, opts || {}); }
if (typeof HOST !== 'undefined' && HOST) HOST.makeTactical = makeTactical;
