// 任务导航与可接管航线。部署是事实源，UI只显示状态；巡航逐帧积分而不瞬移。
const sortie = { on: false, returning: false, index: 0, points: [], speed: 0, _uiT: 0, _stamp: '' };

function applyOperationSpace(d) {
  const offset = d ? d.offset : { x: 0, z: 0 };
  if (targets) {
    if (targets.town) { targets.town.setActive(false); targets.town.setOffset(offset); }
    if (targets.canyon) { targets.canyon.setActive(false); targets.canyon.setOffset(offset); }
    targets.setOffset(offset);
  }
  if (narrative) narrative.setOffset(offset);
  if (HOST.theater) HOST.theater.apply(d);
  // 旧展示页远景围绕原点；战役使用地图自己的地平线，避免飞出旧山环。
  if (scenery) {
    scenery._key = '';
    scenery.sync(W.terrainKey, S.env, !!d);
    if (d) for (const key of ['hills', 'trees', 'shore', 'meadow', 'apron', 'lamps', 'padGrass']) if (scenery[key]) scenery[key].visible = false;
  }
}

function stopSortieCruise(reason) {
  if (!sortie.on) return;
  sortie.on = false; sortie.speed = 0; FLY.auto = false;
  FLY.userAlt = FLY.alt; FLY.pitch = 0; FLY.roll = 0;
  if (reason) toast(reason);
}
function resetSortie() {
  stopSortieCruise();
  sortie.returning = false; sortie.points.length = 0; sortie.index = 0; sortie._stamp = '';
  const el = UI('sortie-nav'); if (el) el.hidden = true;
}
function toggleSortieCruise() {
  if (sortie.on) { stopSortieCruise('已接管驾驶'); return; }
  const m = S._mission, d = m && m.deployment;
  if (!d || d.training || m.frozen) return;
  if (FLY.state !== 'hover' || S.spin < FLY.MIN_SPIN) { toast('先启动旋翼，按 T 起飞至悬停，再接通航线'); return; }
  if (HOST.camSeq && HOST.camSeq.active) return;
  if (fp && fp.active) fp.exitNormalized();
  if (m.phase === 'briefing') beginMission();
  const homeward = !!m.returning;
  const goal = homeward ? d.home : d.rally;
  sortie.points = homeward
    ? [{ x: d.rally.x, z: d.rally.z, alt: 26 }, { x: d.home.x, z: d.home.z, alt: 3 }]
    : [{ x: goal.x, z: goal.z, alt: 26 }];
  // 已经处于集结点内返航时不绕飞；非战斗区内直接前往后方。
  if (homeward && Math.hypot(FLY.x, FLY.z) < Math.hypot(d.rally.x, d.rally.z) - 10) sortie.points.shift();
  sortie.index = 0; sortie.speed = 0; sortie.returning = homeward; sortie.on = true;
  FLY.auto = true; FLY.userAlt = null;
  toast(homeward ? '返航航线接通——操纵或开火立即接管' : '前往集结点——接敌前自动脱离，操纵或开火可接管');
}
function updateSortieCruise(dt) {
  if (!sortie.on) return;
  const m = S._mission, d = m && m.deployment;
  const manual = keys['arrowup'] || keys['arrowdown'] || keys['arrowleft'] || keys['arrowright']
    || keys['a'] || keys['d'] || keys['w'] || keys['s'] || keys['z'] || keys['e']
    || keys['r'] || keys['q'] || keys['pageup'] || keys['pagedown']
    || (rig && (rig.gunOn || rig.rkOn));
  if (!d || m.frozen || FLY.state !== 'hover' || (fp && fp.active) || manual
    || (HOST.camSeq && HOST.camSeq.active) || playState.mapOpen || S.armoryOpen) { stopSortieCruise(manual ? '航线已断开，手动驾驶' : ''); return; }
  const p = sortie.points[sortie.index];
  if (!p) { stopSortieCruise(); return; }
  const dx = p.x - FLY.x, dz = p.z - FLY.z, dist = Math.hypot(dx, dz);
  // 最后4u降速，返航点同时完成低空稳定减速，避免掠过基地误结算。
  const limit = Math.min(d.cruiseSpeed * (S._pen ? S._pen.speedMul : 1), Math.max(2, dist * 1.8));
  sortie.speed += (limit - sortie.speed) * Math.min(1, dt * .85);
  const step = Math.min(dist, sortie.speed * dt);
  if (dist > .05) { FLY.x += dx / dist * step; FLY.z += dz / dist * step; FLY.yaw = Math.atan2(dx, dz); }
  const ground = HOST.groundHeightAt ? HOST.groundHeightAt(FLY.x, FLY.z) : 0;
  const look = HOST.groundHeightAt ? HOST.groundHeightAt(FLY.x + dx / Math.max(1, dist) * 16, FLY.z + dz / Math.max(1, dist) * 16) : 0;
  const desired = Math.max(ground, look) + (p.alt < 4 && dist < 16 ? 3 : p.alt < 4 ? 26 : p.alt);
  FLY.alt += clamp(desired - FLY.alt, -4 * dt, 7 * dt);
  FLY.alt = Math.max(ground + 2.5, FLY.alt); FLY.pitch = -.05 * Math.min(1, sortie.speed / 36);
  if (dist < .6 && Math.abs(FLY.alt - desired) < .8) {
    if (++sortie.index >= sortie.points.length) {
      FLY.x = p.x; FLY.z = p.z;
      stopSortieCruise(sortie.returning ? '已回到友军坪上空，按 T 降落' : '到达集结点，请观察地形后手动进入战区');
      if (!sortie.returning) m.rallyReached = true;
    }
  }
}
function sortieAwaitReturn(m) {
  const d = m.deployment;
  if (!d || !d.returnRequired) return false;
  const ground = HOST.groundHeightAt ? HOST.groundHeightAt(FLY.x, FLY.z) : 0;
  if (Math.hypot(FLY.x - d.home.x, FLY.z - d.home.z) < 8 && FLY.alt - ground < 4
    && FLY.state !== 'up' && (!sortie.on || sortie.speed < 3)) return false;
  if (!m.returning) {
    m.returning = true;
    stopSortieCruise();
    toast('作战目标完成——返回友军起降区后记录战果');
    radioSay('done');
  }
  return true;
}
function updateSortieNav(dt) {
  sortie._uiT += dt; if (sortie._uiT < .15) return; sortie._uiT = 0;
  const box = UI('sortie-nav'), m = S._mission, d = m && m.deployment;
  if (!box) return;
  const show = !!(d && !d.training && !m.frozen && S.app === 'play' && !playState.mapOpen);
  box.hidden = !show; if (!show) return;
  const point = m.returning ? d.home : m.rallyReached ? d.center : d.rally;
  const dist = Math.hypot(FLY.x - point.x, FLY.z - point.z) * 2.27;
  const name = m.returning ? '返航 · 友军起降区' : m.rallyReached ? '接敌 · 目标区域' : '出发 · 前进集结点';
  const text = name + '  ' + (dist >= 1000 ? (dist / 1000).toFixed(2) + ' km' : Math.round(dist) + ' m');
  const value = UI('sortie-status'); if (value && value.textContent !== text) value.textContent = text;
  const button = UI('sortie-cruise');
  if (button) {
    button.disabled = FLY.state !== 'hover' || S.spin < FLY.MIN_SPIN || (!m.returning && m.rallyReached && !sortie.on);
    button.textContent = sortie.on ? '接管驾驶' : m.returning ? '沿航线返航' : m.rallyReached ? '手动进入战区' : '航线巡航';
  }
}
HOST.sortie = { toggle: toggleSortieCruise, stop: stopSortieCruise, reset: resetSortie, state: () => ({ on: sortie.on, index: sortie.index, speed: sortie.speed }) };
