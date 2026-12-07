// 战役空间的纯模型：布局、巡逻和航线使用同一份世界坐标。
HOST.operations = {
  make(level) {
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
    return { levelId: level.id, profile: sc.profile, terrain: sc.terrain || 'desert',
      seed: 12000 + level.chapter * 101 + Number(level.id.split('-')[1]) * 17,
      offset, center, home, rally,
      airAnchor: { x: air ? air.x + offset.x : center.x, z: air ? air.z + offset.z : center.z },
      bounds: { minX: -1400, maxX: 1400, minZ: -1400, maxZ: 1600 },
      route: [{ x: 0, z: 0, alt: 26 }, { x: rally.x, z: rally.z, alt: 26 }],
      returnRequired: !!so.returnRequired, cruiseSpeed, maneuverSpeed, ratingAllowance,
      training: /^train_/.test(level.variant),
    };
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
