// ============================================================
// 49-assist.js — Sprint 4 纯逻辑：街机快飞·准星智能吸附 + 径向轮盘扇区数学
// ============================================================
// 纯函数集合：无 DOM / 无 THREE / 无时钟 / 无随机源，tests_pure 可直接 vm 加载。
// 1) aimAssist(from, dir, tgt, enabled, out)：准星智能吸附
//    - 仅在街机快飞开启（enabled=true）时生效；拟真模式原样返回 dir。
//    - 偏转角硬上限 ASSIST_CFG.MAX_DEG（4.5°），并随距离衰减，不会"拐弯命中"。
// 2) RADIAL_ITEMS / radialPick(dx, dy)：战术快捷径向轮盘的 9 个扇区与命中角。
//    UI 挂载与执行在 73-wheel.js；本文件只提供数据与纯数学。
// 拓扑：本文件（49）提供符号给 65-weapons / 72-uibind / 73-wheel（均高编号，正向引用）。
// ============================================================
const ASSIST_CFG = {
  MAX_DEG: 4.5,       // 单次吸附最大偏转角（度）——硬上限
  BEGIN_DEG: 6.0,     // 进入吸附窗（度）：准星与目标夹角 ≤ 此值才开始吸附
  FULL_DEG: 2.2,      // 满吸附内窗（度）：窗内强度 1，窗外线性衰减
  MAX_RANGE: 180,     // 最远作用距离（u），超过不吸附
  FALLOFF: 0.55,      // 距离衰减：strength ×= 1/(1 + FALLOFF*d/MAX_RANGE)
};

function _aaLen(v) { return Math.hypot(v.x, v.y, v.z); }
function _aaAngleDeg(ax, ay, az, bx, by, bz) {
  const la = Math.hypot(ax, ay, az), lb = Math.hypot(bx, by, bz);
  if (!(la > 1e-6) || !(lb > 1e-6)) return 180;
  const c = Math.max(-1, Math.min(1, (ax * bx + ay * by + az * bz) / (la * lb)));
  return Math.acos(c) * 180 / Math.PI;
}

// 准星智能吸附（零分配：out 由调用方复用）
// from 发射点，dir 瞄准方向（任意长度），tgt 目标点；返回 { applied, deg, turnDeg, strength }
function aimAssist(from, dir, tgt, enabled, out) {
  if (!out || !dir || !from || !tgt) return { applied: false, deg: 0, turnDeg: 0, strength: 0 };
  const dl = _aaLen(dir) || 1;
  const dx = dir.x / dl, dy = dir.y / dl, dz = dir.z / dl;
  out.x = dx; out.y = dy; out.z = dz;
  if (!enabled) return { applied: false, deg: 0, turnDeg: 0, strength: 0 };
  const tx = tgt.x - from.x, ty = tgt.y - from.y, tz = tgt.z - from.z;
  const dist = Math.hypot(tx, ty, tz);
  if (!(dist > 1e-4) || dist > ASSIST_CFG.MAX_RANGE) return { applied: false, deg: 0, turnDeg: 0, strength: 0 };
  const deg = _aaAngleDeg(dx, dy, dz, tx, ty, tz);
  if (deg > ASSIST_CFG.BEGIN_DEG) return { applied: false, deg: +deg.toFixed(3), turnDeg: 0, strength: 0 };
  // 内窗满吸附、外窗线性衰减，再乘距离衰减
  const inner = ASSIST_CFG.FULL_DEG, outer = ASSIST_CFG.BEGIN_DEG;
  const win = Math.max(0, Math.min(1, (outer - deg) / Math.max(1e-3, outer - inner)));
  const strength = Math.max(0, Math.min(1, win / (1 + ASSIST_CFG.FALLOFF * dist / ASSIST_CFG.MAX_RANGE)));
  // 偏转角 = min(夹角 × 强度, MAX_DEG) —— 硬上限
  const turnDeg = Math.min(deg * strength, ASSIST_CFG.MAX_DEG);
  if (!(turnDeg > 1e-4)) return { applied: false, deg: +deg.toFixed(3), turnDeg: 0, strength: +strength.toFixed(3) };
  const ux = tx / dist, uy = ty / dist, uz = tz / dist;
  const k = Math.min(1, turnDeg / Math.max(1e-3, deg));
  const nx = dx + (ux - dx) * k, ny = dy + (uy - dy) * k, nz = dz + (uz - dz) * k;
  const nl = Math.hypot(nx, ny, nz) || 1;
  out.x = nx / nl; out.y = ny / nl; out.z = nz / nl;
  return { applied: true, deg: +deg.toFixed(3), turnDeg: +turnDeg.toFixed(3), strength: +strength.toFixed(3) };
}

// 径向轮盘扇区（从正上方起顺时针）：武器 3 + 夜视 4 + 机位 2
const RADIAL_ITEMS = Object.freeze([
  { id: 'gun',    label: '机炮',     group: 'weapon', key: 'gun' },
  { id: 'rk',     label: '火箭',     group: 'weapon', key: 'rk' },
  { id: 'hf',     label: '地狱火',   group: 'weapon', key: 'hf' },
  { id: 'nv_off', label: '夜视关',   group: 'nv',     mode: 'off' },
  { id: 'nv_flir',label: 'FLIR',    group: 'nv',     mode: 'flir' },
  { id: 'nv_white',label: '白热',    group: 'nv',     mode: 'whitehot' },
  { id: 'nv_black',label: '黑热',    group: 'nv',     mode: 'blackhot' },
  { id: 'view_prev', label: '上一机位', group: 'view', dir: -1 },
  { id: 'view_next', label: '下一机位', group: 'view', dir: 1 },
]);

// 指针相对轮盘中心的偏移 (dx,dy 屏幕坐标，y 向下) → 扇区索引与角度（0°=正上，顺时针）
function radialPick(dx, dy, n) {
  const count = n || RADIAL_ITEMS.length;
  if (!(Math.hypot(dx, dy) > 1e-6)) return { index: -1, angle: 0 };
  // 屏幕坐标：正上 = (0,-1)；atan2(dx, -dy) 给出顺时针偏移
  let ang = Math.atan2(dx, -dy) * 180 / Math.PI;
  if (ang < 0) ang += 360;
  const step = 360 / count;
  // 扇区以每个项目正对方向为中心：index = round(ang/step) % count
  const index = Math.round(ang / step) % count;
  return { index, angle: +ang.toFixed(2) };
}

// 街机快飞默认配置（默认关闭；面板开关持久化于 localStorage ah64_arcade_fly）
function arcadeFlyDefaults() {
  return { on: false, assistMaxDeg: ASSIST_CFG.MAX_DEG, assistBeginDeg: ASSIST_CFG.BEGIN_DEG };
}
