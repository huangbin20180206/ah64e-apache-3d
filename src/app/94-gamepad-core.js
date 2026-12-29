// ============================================================
// 94-gamepad-core.js — 手柄快照归一化纯逻辑内核
// ============================================================
// 零平台 API、DOM 与时钟依赖；95-gamepad.js 保留状态机、边沿和震动外观。
const GAMEPAD_MAP = {
  AXIS: { LX: 0, LY: 1, RX: 2, RY: 3 },
  BTN: {
    A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7,
    BACK: 8, START: 9, L3: 10, R3: 11,
    UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15, HOME: 16,
  },
  DEADZONE: 0.12,
  CURVE: 1.5,
  SENS_MIN: 0.5,
  SENS_MAX: 2.0,
  TRIGGER_T: 0.35,
  RUMBLE: {
    gun:       { strong: 0.12, weak: 0.75 },
    rocket:    { strong: 0.35, weak: 0.50 },
    hf:        { strong: 0.50, weak: 0.30 },
    hit:       { strong: 0.65, weak: 0.15 },
    explosion: { strong: 1.00, weak: 0.20 },
  },
};
function _gpNum(v, fb) {
  const n = +v;
  return Number.isFinite(n) ? n : fb;
}
function _gpClamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
function _gpRound(v) {
  return Math.round(v * 10000) / 10000;
}
function _gpAxis(v) {
  const n = +v;
  if (!Number.isFinite(n)) return 0;
  return n < -1 ? -1 : n > 1 ? 1 : n;
}
function _gpTrig(v) {
  const n = +v;
  if (!Number.isFinite(n)) return 0;
  return n < 0 ? 0 : n > 1 ? 1 : n;
}
function _gpBtn(b) {
  if (b && typeof b === 'object') {
    const v = _gpTrig(b.value);
    const p = !!b.pressed || v > 0.5;
    return { pressed: p, value: v };
  }
  if (typeof b === 'number') {
    const v = _gpTrig(b);
    return { pressed: v > 0.5, value: v };
  }
  if (typeof b === 'boolean') return { pressed: b, value: b ? 1 : 0 };
  return { pressed: false, value: 0 };
}
function _gpShape(x, y, dz, curve) {
  let m = Math.sqrt(x * x + y * y);
  if (!(m > 0) || m < dz) return [0, 0];
  if (m > 1) { x /= m; y /= m; m = 1; }
  let s = (m - dz) / (1 - dz);
  s = Math.pow(s, curve);
  return [x / m * s, y / m * s];
}
