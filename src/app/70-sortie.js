// 任务导航与可接管航线。部署是事实源，UI只显示状态；巡航逐帧积分而不瞬移。
const sortie = { on: false, returning: false, index: 0, points: [], speed: 0,
  motion: 0, homeStable: 0, last: null, _uiT: 0 };
const SORTIE_HOME_REQUIRED = 1.5;
// v6-g3（F8）：航线前视采样距离（旧实现每次调用新建数组，巡航中逐帧调用）
const SORTIE_LOOKAHEAD = [12, 36, 72];
// 导航面板写入缓存：值变化才写 DOM。直接改按钮的入口（接通/断开/复位）先作废缓存，
// 保证缓存只会多写、不会漏写。
const _sortieUi = { hidden: null, status: null, disabled: null, pressed: null, text: null, back: null };
function _sortieUiInvalidate() { for (const k in _sortieUi) _sortieUi[k] = null; }
const _sortieHomeScratch = { reason: '', distance: 0, agl: 0, speed: 0, stable: 0, required: SORTIE_HOME_REQUIRED, ready: false };
function _sortieGround(x, z) { return HOST.groundHeightAt ? HOST.groundHeightAt(x, z) : 0; }

function applyOperationSpace(d) {
  const offset = d ? d.offset : { x: 0, z: 0 };
  if (targets) {
    if (targets.town) { targets.town.setActive(false); targets.town.setOffset(offset); }
    if (targets.canyon) { targets.canyon.setActive(false); targets.canyon.setOffset(offset); }
    if (treeForest && treeForest.setOffsets) treeForest.setOffsets(offset);
    targets.setOffset(offset);
  }
  if (narrative) narrative.setOffset(offset);
  if (HOST.theater) HOST.theater.apply(d);
  if (d && HOST.warmupScene && typeof W !== 'undefined' && W && W.scene) HOST.warmupScene(W.scene);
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
  _sortieUiInvalidate();
  // v7-final：断开当帧即刷新航线面板（同帧 70-loop 随后调用 updateSortieNav），
  // 旧实现按钮文案要等 0.15s 节流才从「接管驾驶」回到「航线巡航」，与已复位的 aria-pressed 不一致
  sortie._uiT = 0.15;
  const button = UI('sortie-cruise'); if (button) button.setAttribute('aria-pressed', 'false');
  FLY.userAlt = FLY.alt; FLY.pitch = 0; FLY.roll = 0;
  if (reason) toast(reason);
}
function resetSortie() {
  if (HOST.hideEndlessDrop) HOST.hideEndlessDrop();
  stopSortieCruise();
  sortie.returning = false; sortie.points.length = 0; sortie.index = 0;
  sortie.motion = 0; sortie.homeStable = 0; sortie.last = null; sortie._uiT = 0;
  _sortieUiInvalidate();
  const el = UI('sortie-nav'); if (el) el.hidden = true;
  document.body.classList.remove('sortie-visible');
  if (HOST.operationUI) HOST.operationUI.clear();
}
function sortieHomeward(m) {
  const d = m.deployment;
  return !!(m.returning || (Math.hypot(FLY.x - d.home.x, FLY.z - d.home.z) > 16
    && (m._homeRequested || m.rallyReached || (rescue && rescue.state === 'aboard'))));
}
function requestSortieReturn() {
  const m = S._mission;
  if (!m || !m.deployment || m.frozen || FLY.state !== 'hover') return;
  stopSortieCruise();
  m._homeRequested = true;
  toggleSortieCruise();
}
function sortieDesiredAltitude(p, position, groundAt) {
  const dx = p.x - position.x, dz = p.z - position.z, dist = Math.hypot(dx, dz);
  let ahead = groundAt(position.x, position.z);
  for (const n of SORTIE_LOOKAHEAD) {
    const f = Math.min(n, dist) / Math.max(.001, dist);
    ahead = Math.max(ahead, groundAt(position.x + dx * f, position.z + dz * f));
  }
  return ahead + (p.alt < 4 && dist < 16 ? 3 : 26);
}
function sortiePointReached(p, position, groundAt) {
  return Math.hypot(position.x - p.x, position.z - p.z) < .6
    && Math.abs(position.alt - sortieDesiredAltitude(p, position, groundAt)) < .8;
}
function sortieRemainingRoute(d, homeward, position) {
  const original = (d.route || []).map(p => ({ ...p }));
  if (original.length < 3) {
    const points = homeward
      ? [{ x: d.rally.x, z: d.rally.z, alt: 26 }, { x: d.home.x, z: d.home.z, alt: 3 }]
      : [{ x: d.rally.x, z: d.rally.z, alt: 26 }];
    // 直达与旧部署继续保留原径向阈值及严格小于判定。
    if (homeward && Math.hypot(position.x, position.z) < Math.hypot(d.rally.x, d.rally.z) - 10) points.shift();
    return points;
  }
  const points = homeward ? original.reverse() : original;
  if (homeward) points[points.length - 1].alt = 3;
  const groundAt = HOST.groundHeightAt || (() => 0);
  let best = null;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1], dx = b.x - a.x, dz = b.z - a.z, len = dx * dx + dz * dz;
    if (len <= 1e-12) continue;
    const t = Math.max(0, Math.min(1, ((position.x - a.x) * dx + (position.z - a.z) * dz) / len));
    const distance2 = (position.x - a.x - t * dx) ** 2 + (position.z - a.z - t * dz) ** 2;
    // 等距保留沿当前有向折线先出现的入段。
    if (!best || distance2 < best.distance2 - 1e-9) best = { i, t, distance2 };
  }
  if (!best) return [points[points.length - 1]];
  let startIndex = best.i + 1;
  if (best.t <= 1e-9 && !sortiePointReached(points[best.i], position, groundAt)) startIndex = best.i;
  const remaining = points.slice(startIndex), next = remaining[0];
  if (next && sortiePointReached(next, position, groundAt)) remaining.shift();
  // 出发 home 仅作锚点；停放高度为零也不回访连续 home 前缀。
  while (!homeward && remaining.length > 1 && remaining[0].x === d.home.x && remaining[0].z === d.home.z) remaining.shift();
  return remaining.length ? remaining : [points[points.length - 1]];
}
function toggleSortieCruise() {
  if (sortie.on) { stopSortieCruise('已接管驾驶'); return; }
  const m = S._mission, d = m && m.deployment;
  if (!d || d.training || m.frozen) return;
  if (FLY.state !== 'hover' || S.spin < FLY.MIN_SPIN) { toast('先启动旋翼，按 T 起飞至悬停，再接通航线'); return; }
  if (HOST.isGameplayInputBlocked() || (HOST.camSeq && HOST.camSeq.owner)) return;
  if (fp && fp.active) { fp.exit(); FLY.userAlt = null; }
  if (m.phase === 'briefing') beginMission();
  const homeward = sortieHomeward(m);
  sortie.points = sortieRemainingRoute(d, homeward, FLY);
  if (!homeward) m.rallyReached = false;
  sortie.index = 0; sortie.speed = 0; sortie.returning = homeward; sortie.on = true;
  _sortieUiInvalidate();
  const button = UI('sortie-cruise');
  if (button) { button.setAttribute('aria-pressed', 'true'); button.textContent = '接管驾驶'; }
  FLY.auto = true; FLY.userAlt = null;
  toast(homeward ? '返航航线接通——操纵或开火立即接管' : '前往集结点——接敌前自动脱离，操纵或开火可接管');
}
function updateSortieCruise(dt) {
  if (!sortie.on) return;
  const m = S._mission, d = m && m.deployment;
  const manual = keys['arrowup'] || keys['arrowdown'] || keys['arrowleft'] || keys['arrowright']
    || keys['a'] || keys['d'] || keys['w'] || keys['s'] || keys['z'] || keys['e']
    || keys['r'] || keys['q'] || keys['pageup'] || keys['pagedown']
    || (rig && (rig.gunOn || rig.rocketOn)) || FLY.userAlt != null;
  if (!d || m.frozen || FLY.state !== 'hover' || (fp && fp.active) || manual
    || (HOST.camSeq && HOST.camSeq.owner) || document.hidden || HOST.isGameplayInputBlocked()) { stopSortieCruise(manual ? '航线已断开，手动驾驶' : ''); return; }
  const p = sortie.points[sortie.index];
  if (!p) { stopSortieCruise(); return; }
  const dx = p.x - FLY.x, dz = p.z - FLY.z, dist = Math.hypot(dx, dz);
  // 最后4u降速，返航点同时完成低空稳定减速，避免掠过基地误结算。
  const bearing = Math.atan2(dx, dz);
  const turn = Math.atan2(Math.sin(bearing - FLY.yaw), Math.cos(bearing - FLY.yaw));
  FLY.yaw += clamp(turn, -.9 * dt, .9 * dt);
  const groundAt = _sortieGround;   // v6-g3：模块函数（旧实现每帧新建闭包）
  // 先爬升再跨越高地，避免用瞬间抬高机体掩盖穿山；接近终点时缓慢降到医疗点。
  const desired = sortieDesiredAltitude(p, FLY, groundAt);
  const ahead = desired - (p.alt < 4 && dist < 16 ? 3 : 26);
  const climb = clamp((FLY.alt - ahead - 3) / 12, 0, 1);
  const limit = Math.min(d.cruiseSpeed * (S._pen ? S._pen.speedMul : 1), Math.max(.4, dist * 1.4))
    * Math.max(0, Math.cos(turn)) * (p.alt < 4 && dist < 16 ? 1 : climb);
  sortie.speed += (limit - sortie.speed) * Math.min(1, dt * .85);
  const step = Math.min(dist, sortie.speed * dt);
  if (dist > .05) { FLY.x += dx / dist * step; FLY.z += dz / dist * step; }
  FLY.alt += clamp(desired - FLY.alt, -4 * dt, 7 * dt);
  FLY.pitch = -.05 * Math.min(1, sortie.speed / 36);
  if (dist < .6 && Math.abs(FLY.alt - desired) < .8) {
    if (++sortie.index >= sortie.points.length) {
      FLY.x = p.x; FLY.z = p.z;
      if (sortie.returning) m._homeRequested = false;
      stopSortieCruise(sortie.returning ? '已回到友军坪上空，按 T 降落' : '到达集结点，请观察地形后手动进入战区');
      if (!sortie.returning) m.rallyReached = true;
    }
  }
}
function sortieAwaitReturn(m) {
  const d = m.deployment;
  if (!d || !d.returnRequired) return false;
  if (!m.returning) {
    m.returning = true; m.objectivesAt = S.time; sortie.homeStable = 0;
    stopSortieCruise();
    toast('作战目标完成——返回友军起降区后记录战果');
    radioSay('done');
  }
  return sortie.homeStable < SORTIE_HOME_REQUIRED;
}
// 导航提示与完成门禁共同读取，边界继续严格使用 <8u / <4u / <3u。
// out（可选）：逐帧调用方传 scratch 复用；对外 state()/引导仍返回新对象。
function checkSortieHome(m, out) {
  const d = m && m.deployment;
  if (!d || d.training) return null;
  const ground = HOST.groundHeightAt ? HOST.groundHeightAt(FLY.x, FLY.z) : 0;
  const distance = Math.hypot(FLY.x - d.home.x, FLY.z - d.home.z);
  const agl = FLY.alt - ground;
  const speed = Math.max(sortie.motion, sortie.on ? sortie.speed : 0);
  const reason = !(distance < 8) ? 'outside' : !(agl < 4) ? 'altitude'
    : FLY.state === 'up' ? 'takeoff' : FLY.state === 'down' ? 'landing'
    : !(speed < 3) ? 'speed' : 'stable';
  const o = out || {};
  o.reason = reason; o.distance = distance; o.agl = agl; o.speed = speed;
  o.stable = sortie.homeStable; o.required = SORTIE_HOME_REQUIRED;
  o.ready = !!m.returning && reason === 'stable';
  return o;
}
function sortieHomeGuidance(home) {
  if (!home) return '';
  if (home.reason === 'outside') return '飞入友军起降区（距坪心小于 ' + (8 * U2M).toFixed(1) + ' m）';
  if (home.reason === 'altitude') return '降至离地 ' + (4 * U2M).toFixed(1) + ' m 以下（当前 ' + (home.agl * U2M).toFixed(1) + ' m）';
  if (home.reason === 'speed') return '减速至 ' + (3 * U2M).toFixed(1) + ' m/s 以下（当前 ' + (home.speed * U2M).toFixed(1) + ' m/s）';
  if (home.reason === 'takeoff') return '等待起飞动作结束，保持低空稳定';
  if (home.reason === 'landing') return '等待实际触地后再确认归队';
  const shown = Math.floor(Math.min(home.required, home.stable) * 10) / 10;
  return '保持稳定 ' + shown.toFixed(1) + '/' + home.required.toFixed(1) + ' 秒';
}
function updateSortieNav(dt) {
  const m = S._mission, d = m && m.deployment;
  sortie.motion = sortie.last && dt > 0 ? Math.hypot(FLY.x - sortie.last.x, FLY.z - sortie.last.z) / dt : 0;
  if (!sortie.last) sortie.last = { x: FLY.x, z: FLY.z };
  sortie.last.x = FLY.x; sortie.last.z = FLY.z;
  if (d && !d.training) {
    if (Math.hypot(FLY.x - d.rally.x, FLY.z - d.rally.z) < 12
      || Math.hypot(FLY.x - d.center.x, FLY.z - d.center.z) < 260) m.rallyReached = true;
    const home = checkSortieHome(m, _sortieHomeScratch);
    sortie.homeStable = home.ready ? sortie.homeStable + dt : 0;
  }
  sortie._uiT += dt; if (sortie._uiT < .15) return; sortie._uiT = 0;
  const box = UI('sortie-nav');
  if (!box) return;
  const show = !!(d && !d.training && !m.frozen && S.app === 'play' && !playState.mapOpen);
  document.body.classList.toggle('sortie-visible', show);
  if (_sortieUi.hidden !== !show) { _sortieUi.hidden = !show; box.hidden = !show; }
  if (!show) return;
  const homeward = sortie.on ? sortie.returning : sortieHomeward(m);
  const passenger = rescue && rescue.state === 'aboard';
  const point = homeward && (m.returning || m._homeRequested || passenger || sortie.on) ? d.home : m.rallyReached ? d.center : d.rally;
  const dist = Math.hypot(FLY.x - point.x, FLY.z - point.z) * U2M;
  const name = point === d.home ? passenger ? '送返 · 医疗点' : '返航 · 友军起降区' : m.rallyReached ? '接敌 · 目标区域' : '出发 · 前进集结点';
  const text = name + '  ' + (dist >= 1000 ? (dist / 1000).toFixed(2) + ' km' : Math.round(dist) + ' m')
    + (m.returning ? ' · ' + sortieHomeGuidance(checkSortieHome(m, _sortieHomeScratch)) : '');
  const value = UI('sortie-status');
  if (value && _sortieUi.status !== text) { _sortieUi.status = text; value.textContent = text; }
  const button = UI('sortie-cruise');
  if (button) {
    // v6-g3（F8）：6.7Hz 刷新只写变化值（旧实现每次重设文本节点/属性，导致按钮重排）
    const dis = !sortie.on && (FLY.state !== 'hover' || S.spin < FLY.MIN_SPIN);
    if (_sortieUi.disabled !== dis) { _sortieUi.disabled = dis; button.disabled = dis; }
    const pressed = String(sortie.on);
    if (_sortieUi.pressed !== pressed) { _sortieUi.pressed = pressed; button.setAttribute('aria-pressed', pressed); }
    const label = sortie.on ? '接管驾驶' : homeward ? passenger ? '送返医疗点' : m.returning ? '沿航线返航' : '返航补给' : '航线巡航';
    if (_sortieUi.text !== label) { _sortieUi.text = label; button.textContent = label; }
  }
  const back = UI('sortie-return');
  if (back) {
    const bd = FLY.state !== 'hover' || S.spin < FLY.MIN_SPIN
      || Math.hypot(FLY.x - d.home.x, FLY.z - d.home.z) < 16
      || (sortie.on && sortie.returning);
    if (_sortieUi.back !== bd) { _sortieUi.back = bd; back.disabled = bd; }
  }
}
HOST.sortie = { toggle: toggleSortieCruise, returnHome: requestSortieReturn, stop: stopSortieCruise, reset: resetSortie,
  homeGuidance: () => sortieHomeGuidance(checkSortieHome(S._mission)),
  state: () => ({ on: sortie.on, returning: sortie.returning, index: sortie.index, speed: sortie.speed, homeStable: sortie.homeStable,
    homeCheck: checkSortieHome(S._mission) }) };
