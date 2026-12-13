// 战役空间的纯模型：布局、巡逻和航线使用同一份世界坐标。
const MISSION_PREPARATION_CONFIG_69 = {
  '2-1': { flank: { x: -180.141, z: 604.544 } },
  '3-1': { flank: { x: -35.613, z: 744.791 } },
  '4-2': { flank: { x: 240, z: 540 } },
  '5-2': { flank: { x: -290, z: 600 } },
  '5-4': { flank: { x: -380, z: 610 } },
};

function missionPreparationAmmo_69(level, loadoutId) {
  const tankCount = (level.layout && Array.isArray(level.layout.units)
    ? level.layout.units : []).filter(unit => unit && unit.type === 'tank').length;
  return { gun: 1200, rocket: loadoutId === 'unguided' ? 38 + tankCount * 2 : 38,
    hellfire: loadoutId === 'unguided' ? 0 : 8 };
}

function missionPreparationRoute_69(level, routeId, rally) {
  const route = [{ x: 0, z: 0, alt: 26 }];
  if (routeId === 'flank') {
    const point = MISSION_PREPARATION_CONFIG_69[level.id].flank;
    route.push({ x: point.x, z: point.z, alt: 26 });
  }
  route.push({ x: rally.x, z: rally.z, alt: 26 });
  return route;
}

function isMissionPreparationRoute_69(level, preparation, rally) {
  if (!preparation || !Array.isArray(preparation.route)) return false;
  const expected = missionPreparationRoute_69(level, preparation.routeId, rally);
  if (preparation.route.length !== expected.length) return false;
  return preparation.route.every((point, index) => point &&
    point.x === expected[index].x && point.z === expected[index].z &&
    point.alt === expected[index].alt);
}

HOST.operations = {
  supportsPreparation(level) {
    return !!(level && typeof level === 'object' &&
      level.sortie && level.sortie.offset &&
      Number.isFinite(level.sortie.offset.x) && Number.isFinite(level.sortie.offset.z) &&
      Object.prototype.hasOwnProperty.call(MISSION_PREPARATION_CONFIG_69, level.id));
  },
  validPreparation(level, selection) {
    return this.supportsPreparation(level) && !!selection &&
      typeof selection === 'object' && !Array.isArray(selection) &&
      (selection.routeId === 'direct' || selection.routeId === 'flank') &&
      (selection.loadoutId === 'hellfire' || selection.loadoutId === 'unguided');
  },
  preparation(level, selection = {}) {
    if (!this.supportsPreparation(level)) return null;
    const choice = selection && typeof selection === 'object' && !Array.isArray(selection)
      ? selection : {};
    const routeId = choice.routeId === 'flank' || choice.routeId === 'direct'
      ? choice.routeId : 'direct';
    const loadoutId = choice.loadoutId === 'unguided' || choice.loadoutId === 'hellfire'
      ? choice.loadoutId : 'hellfire';
    const deployment = this.make(level);
    return { routeId, loadoutId, ammo: missionPreparationAmmo_69(level, loadoutId),
      route: missionPreparationRoute_69(level, routeId, deployment.rally) };
  },
  make(level, preparation) {
    if (!level || !level.sortie) return null;
    const sc = level.scene || {}, so = level.sortie;
    const offset = { x: so.offset.x, z: so.offset.z };
    const center = { x: BASE_C.x + offset.x, z: BASE_C.z + offset.z };
    const yaw = Math.atan2(center.x, center.z);
    const rally = so.rally ? { x: so.rally.x, z: so.rally.z }
      : { x: center.x * .76, z: center.z * .76 };
    const home = { x: 0, z: 0, alt: 0, yaw };
    const cruiseSpeed = Math.min(36, Math.max(12, so.cruiseSpeed || 36));
    const maneuverSpeed = 7;
    // 固定航程额度取规划路线；悬停、绕路或补给不会继续增加评级优惠。
    const ratingAllowance = /^train_/.test(level.variant) ? 0 : Math.ceil(
      2 * Math.hypot(rally.x - home.x, rally.z - home.z) / cruiseSpeed
      + Math.hypot(center.x - rally.x, center.z - rally.z) * (1 / maneuverSpeed + 1 / cruiseSpeed) + 20);
    const air = level.layout && level.layout.airAnchor;
    const result = { levelId: level.id, profile: sc.profile, terrain: sc.terrain || 'desert',
      seed: 12000 + level.chapter * 101 + Number(level.id.split('-')[1]) * 17,
      offset, center, home, rally,
      airAnchor: { x: air ? air.x + offset.x : center.x, z: air ? air.z + offset.z : center.z },
      bounds: { minX: -1400, maxX: 1400, minZ: -1400, maxZ: 1600 },
      route: [{ x: 0, z: 0, alt: 26 }, { x: rally.x, z: rally.z, alt: 26 }],
      returnRequired: !!so.returnRequired, cruiseSpeed, maneuverSpeed, ratingAllowance,
      training: /^train_/.test(level.variant),
    };
    const validSnapshot = this.validPreparation(level, preparation) &&
      isMissionPreparationRoute_69(level, preparation, rally);
    if (validSnapshot) result.route = preparation.route.map(point =>
      ({ x: point.x, z: point.z, alt: point.alt }));
    return result;
  },
  units(units, offset) {
    return units.map(u => ({ ...u, x: u.x + offset.x, z: u.z + offset.z,
      mov: u.mov ? this.movement(u.mov, offset.x, offset.z) : null }));
  },
  movement(m, dx, dz) {
    if (!m) return null;
    const n = { ...m };
    for (const key of ['cx', 'hx', 'ox']) if (Number.isFinite(n[key])) n[key] += dx;
    for (const key of ['cz', 'hz', 'oz']) if (Number.isFinite(n[key])) n[key] += dz;
    if (m.entry) n.entry = [m.entry[0] + dx, m.entry[1] + dz];
    if (m.loop) n.loop = m.loop.map(p => [p[0] + dx, p[1] + dz]);
    return n;
  },
  shiftTarget(t, dx, dz) {
    t.group.position.x += dx; t.group.position.z += dz;
    t.pos.copy(t.group.position);
    if (t.home) {
      t.home.x += dx; t.home.z += dz;
      t.home.mov = this.movement(t.home.mov, dx, dz);
    }
    t.mov = this.movement(t.mov, dx, dz);
  },
  // 计算整段运动的最近距离，而不只核对当前帧的初始位置。
  clearance(unit, point) {
    const m = unit.mov, x = point.x, z = point.z;
    const segment = (ax, az, bx, bz) => {
      const dx = bx - ax, dz = bz - az, len = dx * dx + dz * dz;
      const f = len ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len)) : 0;
      return Math.hypot(ax + dx * f - x, az + dz * f - z);
    };
    if (!m) return Math.hypot(unit.x - x, unit.z - z);
    if (m.kind === 'circle') return Math.max(0, Math.hypot((m.cx ?? unit.x) - x, (m.cz ?? unit.z) - z) - m.r);
    if (m.kind === 'line') {
      const sx = Math.sin(m.a) * m.half, sz = Math.cos(m.a) * m.half;
      return segment(unit.x - sx, unit.z - sz, unit.x + sx, unit.z + sz);
    }
    if (m.kind === 'path' && m.loop && m.loop.length) {
      let d = Math.hypot(unit.x - x, unit.z - z);
      const points = [[unit.x, unit.z], ...m.loop, m.loop[0]];
      for (let i = 1; i < points.length; i++) d = Math.min(d, segment(...points[i - 1], ...points[i]));
      return d;
    }
    return Math.hypot(unit.x - x, unit.z - z);
  },
};
