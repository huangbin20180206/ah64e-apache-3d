// ============================================================
// 95-gamepad.js — 手柄输入纯逻辑（GamepadModel）
// ============================================================
// 纯逻辑模块：零平台 API/页面 DOM/渲染器依赖、无随机源、无自带时钟。
// 输入是标准映射快照（调用方把平台手柄数组的结果转成
// plain object 再喂进来——浏览器粘合层由主会话在 70/72 接，不在本文件）。
// 输出是意图快照：离散动作 intents（边沿触发，按住不重复）+ 持续轴值
// axes（死区/径向/指数曲线/灵敏度处理后）+ 按住态 held/pressed。
//
// 标准映射（W3C Standard）：
//   axes[0/1]=左杆X/Y（Y 下为正），axes[2/3]=右杆X/Y
//   buttons: 0=A 1=B 2=X 3=Y 4=LB 5=RB 6=LT 7=RT 8=Back 9=Start(Menu)
//            10=L3 11=R3 12=上 13=下 14=左 15=右 16=Home
// 意图令牌：takeoff(A) back(B) cannon(X沿+held) rocket(Y沿+held)
//           hellfire(RB) flare(LB) sensor(Menu) triggerL(LT沿) triggerR(RT沿)
// 主会话接线建议（本文件不直接写）：
//   FPV：moveY→W/S 前后、moveX→Z/E 侧飞、viewX→鼠标 yaw、viewY→俯仰、
//        collective→R/Q 升降、held.cannon/rocket→rig.gunOn/rocketOn、
//        hellfire→launchHf、flare→actChaff、takeoff→T、back→C/重试、sensor→O/Y
//   环绕：move→方向键平移、viewX→A/D 蹬舵、collective→userAlt/PageUpDown
// 拓扑：本文件（95）顶层符号 GamepadModel/GAMEPAD_MAP 不得被低编号模块引用；
// 主会话经宿主工厂槽 HOST.makeGamepad() 取用（与 79/80/81/83/84 同款模式）。
// ============================================================
'use strict';

// 唯一数值源（平衡目标：Xbox/PS 标准垫即插即用，误触不进、半杆可微操）
const GAMEPAD_MAP = {
  AXIS: { LX: 0, LY: 1, RX: 2, RY: 3 },
  BTN: {
    A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7,
    BACK: 8, START: 9, L3: 10, R3: 11,
    UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15, HOME: 16,
  },
  DEADZONE: 0.12,   // 径向死区半径（左右杆共用）
  CURVE: 1.5,       // 指数曲线（>1 压中段，微操稳、满杆仍到顶）
  SENS_MIN: 0.5,    // 灵敏度下限
  SENS_MAX: 2.0,    // 灵敏度上限
  TRIGGER_T: 0.35,  // LT/RT 按下阈值（模拟量转边沿用）
  // Sprint 4 Dual-Rumble 档位：按武器/事件区分的强低频与弱高频倍率（× 调用方传入的 s）
  RUMBLE: {
    gun:       { strong: 0.12, weak: 0.75 },   // 机炮：弱高频（连续点射手感）
    rocket:    { strong: 0.35, weak: 0.50 },   // 火箭：中等
    hf:        { strong: 0.50, weak: 0.30 },   // 地狱火：中强
    hit:       { strong: 0.65, weak: 0.15 },   // 中弹：强低频
    explosion: { strong: 1.00, weak: 0.20 },   // 爆炸：强低频
  },
};

// —— 小工具（纯函数，无外部依赖） ——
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
// 轴 sanit：非法→0，钳入 [-1,1]
function _gpAxis(v) {
  const n = +v;
  if (!Number.isFinite(n)) return 0;
  return n < -1 ? -1 : n > 1 ? 1 : n;
}
// 扳机 sanit：非法→0，钳入 [0,1]
function _gpTrig(v) {
  const n = +v;
  if (!Number.isFinite(n)) return 0;
  return n < 0 ? 0 : n > 1 ? 1 : n;
}
// 按键归一：支持 {pressed,value} / 数字（模拟量）/ 布尔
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
  if (typeof b === 'boolean') {
    return { pressed: b, value: b ? 1 : 0 };
  }
  // 未知类型 fail-safe：绝不误触发（畸形快照不得点火武器）
  return { pressed: false, value: 0 };
}
// 径向死区 + 指数曲线（保方向：按向量模处理后再投影回 x/y）
function _gpShape(x, y, dz, curve) {
  let m = Math.sqrt(x * x + y * y);
  if (!(m > 0) || m < dz) return [0, 0];
  if (m > 1) { x /= m; y /= m; m = 1; }
  let s = (m - dz) / (1 - dz);
  s = Math.pow(s, curve);
  return [x / m * s, y / m * s];
}

class GamepadModel {
  constructor(opts) {
    opts = opts || {};
    this._dz = _gpNum(opts.deadzone, GAMEPAD_MAP.DEADZONE);
    if (!Number.isFinite(this._dz) || this._dz < 0 || this._dz >= 0.9) {
      this._dz = GAMEPAD_MAP.DEADZONE;
    }
    this._curve = _gpNum(opts.curve, GAMEPAD_MAP.CURVE);
    if (!Number.isFinite(this._curve) || this._curve < 1 || this._curve > 4) {
      this._curve = GAMEPAD_MAP.CURVE;
    }
    this._sens = { move: 1, view: 1 };
    this.setSensitivity(opts.sensitivity != null ? opts.sensitivity
      : { move: opts.moveSens, view: opts.viewSens });
    // 震动：可注入 playEffect(type, params)→bool；否则尝试快照自带的
    // vibrationActuator；都不支持则 rumble() 回 false（绝不抛错）。
    this._playEffect = typeof opts.playEffect === 'function' ? opts.playEffect : null;
    this._act = null;      // 快照自带的 vibrationActuator（若有）
    this._prev = {};       // 边沿记忆（按下沿才发意图）
    this._resetState();
    this._armed = true;
  }

  // 灵敏度（数字=双通道同值；对象={move,view}；钳入 [0.5,2]；非法忽略保旧值）
  setSensitivity(v) {
    const apply = (x) => {
      const n = +x;
      if (!Number.isFinite(n)) return null;
      return _gpClamp(n, GAMEPAD_MAP.SENS_MIN, GAMEPAD_MAP.SENS_MAX);
    };
    if (v != null && typeof v === 'object') {
      const m = apply(v.move), w = apply(v.view);
      if (m != null) this._sens.move = m;
      if (w != null) this._sens.view = w;
    } else if (v != null) {
      const n = apply(v);
      if (n != null) { this._sens.move = n; this._sens.view = n; }
    } else {
      // 构造期 {moveSens,viewSens} 未传时走这里：保持默认 1
      const m = apply(this._sens.move), w = apply(this._sens.view);
      if (m != null) this._sens.move = m;
      if (w != null) this._sens.view = w;
    }
    return { move: this._sens.move, view: this._sens.view };
  }

  // 断开/后台复位要求先松开再按，避免重连时按住中的武器误发。
  reset(reason) {
    void reason;
    this._resetState();
    this._prev = { a: true, b: true, x: true, y: true,
      lb: true, rb: true, lt: true, rt: true, menu: true, back: true };
    this._armed = false;
  }
  _resetState() {
    this._connected = false;
    this._axes = { moveX: 0, moveY: 0, viewX: 0, viewY: 0, lt: 0, rt: 0, collective: 0 };
    this._held = { cannon: false, rocket: false };
    this._pressed = {
      a: false, b: false, x: false, y: false,
      lb: false, rb: false, lt: false, rt: false, menu: false, back: false,
    };
  }

  // poll：从 getGamepads() 式数组选第一支已连接手柄（无则判断开）
  poll(pads, nowMs) {
    void nowMs;   // 时间由调用方注入（当前边沿逻辑与时间无关，参数为扩展保留）
    let snap = null;
    try {
      if (pads && typeof pads.length === 'number') {
        for (let i = 0; i < pads.length; i++) {
          const p = pads[i];
          if (p && p.connected !== false && (p.axes || p.buttons)) { snap = p; break; }
        }
      }
    } catch (err) { snap = null; }
    return this.sample(snap, nowMs);
  }

  // sample：处理单支快照（null/非法/connected:false 一律按断开处理，绝不抛错）
  sample(snap, nowMs) {
    void nowMs;
    if (!snap || typeof snap !== 'object' || snap.connected === false) {
      this._resetState();
      this._prev = { a: true, b: true, x: true, y: true,
        lb: true, rb: true, lt: true, rt: true, menu: true, back: true };
      this._armed = false;
      return this._out([]);
    }
    let ax = snap.axes, btn = snap.buttons;
    if (!ax && !btn) {   // 空对象：无输入通道，按断开处理
      this._resetState();
      this._prev = { a: true, b: true, x: true, y: true,
        lb: true, rb: true, lt: true, rt: true, menu: true, back: true };
      this._armed = false;
      return this._out([]);
    }
    // 记住自带震动执行器（若有），供 rumble() 回退路径使用
    try {
      if (snap.vibrationActuator) this._act = snap.vibrationActuator;
    } catch (err) { /* 忽略：震动是可选能力 */ }
    const B = GAMEPAD_MAP.BTN;
    const getAx = (i) => {
      try { return _gpAxis(ax ? ax[i] : 0); } catch (err) { return 0; }
    };
    const getBtn = (i) => {
      try { return _gpBtn(btn ? btn[i] : false); } catch (err) { return { pressed: false, value: 0 }; }
    };
    // 左杆：moveX 右+ / moveY 前+（杆 Y 下为正，前推为负→取反）
    const lx = getAx(0), ly = getAx(1), rx2 = getAx(2), ry2 = getAx(3);
    const sL = _gpShape(lx, ly, this._dz, this._curve);
    const sR = _gpShape(rx2, ry2, this._dz, this._curve);
    const bA = getBtn(B.A), bB = getBtn(B.B), bX = getBtn(B.X), bY = getBtn(B.Y);
    const bLB = getBtn(B.LB), bRB = getBtn(B.RB);
    const bLT = getBtn(B.LT), bRT = getBtn(B.RT);
    const bBack = getBtn(B.BACK), bStart = getBtn(B.START);
    const ltV = _gpTrig(bLT.value || (bLT.pressed ? 1 : 0));
    const rtV = _gpTrig(bRT.value || (bRT.pressed ? 1 : 0));
    const ltP = bLT.pressed || ltV >= GAMEPAD_MAP.TRIGGER_T;
    const rtP = bRT.pressed || rtV >= GAMEPAD_MAP.TRIGGER_T;
    // 灵敏度增益（钳入 [-1,1]，4 位量化保证跨端确定性）
    const q = (v) => _gpRound(_gpClamp(v, -1, 1));
    this._axes.moveX = q(sL[0] * this._sens.move);
    this._axes.moveY = q(-sL[1] * this._sens.move);
    this._axes.viewX = q(sR[0] * this._sens.view);
    this._axes.viewY = q(-sR[1] * this._sens.view);
    this._axes.lt = _gpRound(ltV);
    this._axes.rt = _gpRound(rtV);
    this._axes.collective = _gpRound(rtV - ltV);
    this._held.cannon = !!bX.pressed;
    this._held.rocket = !!bY.pressed;
    this._pressed.a = !!bA.pressed;
    this._pressed.b = !!bB.pressed;
    this._pressed.x = !!bX.pressed;
    this._pressed.y = !!bY.pressed;
    this._pressed.lb = !!bLB.pressed;
    this._pressed.rb = !!bRB.pressed;
    this._pressed.lt = !!ltP;
    this._pressed.rt = !!rtP;
    this._pressed.menu = !!bStart.pressed;
    this._pressed.back = !!bBack.pressed;
    // 边沿触发（上升沿才发意图，按住不重复）
    const edge = (key, down) => {
      const was = !!this._prev[key];
      this._prev[key] = !!down;
      return !!down && !was;
    };
    const intents = [];
    // 复位/断连后，所有按钮释放且双杆回到死区才重新武装。
    // 未武装时仅保留 pressed 遥测，持续武器和驾驶轴也必须屏蔽。
    if (!this._armed) {
      let anyDown = bA.pressed || bB.pressed || bX.pressed || bY.pressed || bLB.pressed || bRB.pressed
        || bLT.pressed || bRT.pressed || bStart.pressed || bBack.pressed || ltV > 0 || rtV > 0;
      const buttonCount = btn && Number.isSafeInteger(btn.length) ? btn.length : B.HOME + 1;
      for (let i = 0; i < buttonCount && !anyDown; i++) anyDown = getBtn(i).pressed;
      const sticksCentered = sL[0] === 0 && sL[1] === 0 && sR[0] === 0 && sR[1] === 0;
      if (anyDown || !sticksCentered) {
        this._prev = { a: bA.pressed, b: bB.pressed, x: bX.pressed, y: bY.pressed,
          lb: bLB.pressed, rb: bRB.pressed, lt: ltP, rt: rtP, menu: bStart.pressed, back: bBack.pressed };
        for (const key of Object.keys(this._axes)) this._axes[key] = 0;
        this._held.cannon = false; this._held.rocket = false;
        this._connected = true;
        return this._out([]);
      }
      this._armed = true;
    }
    if (edge('a', bA.pressed)) intents.push('takeoff');
    if (edge('b', bB.pressed)) intents.push('back');
    if (edge('x', bX.pressed)) intents.push('cannon');
    if (edge('y', bY.pressed)) intents.push('rocket');
    if (edge('rb', bRB.pressed)) intents.push('hellfire');
    if (edge('lb', bLB.pressed)) intents.push('flare');
    if (edge('menu', bStart.pressed)) intents.push('sensor');
    if (edge('lt', ltP)) intents.push('triggerL');
    if (edge('rt', rtP)) intents.push('triggerR');
    this._connected = true;
    this._armed = true;
    return this._out(intents);
  }

  _out(intents) {
    return {
      connected: this._connected,
      intents: intents.slice(),
      axes: {
        moveX: this._axes.moveX, moveY: this._axes.moveY,
        viewX: this._axes.viewX, viewY: this._axes.viewY,
        lt: this._axes.lt, rt: this._axes.rt, collective: this._axes.collective,
      },
      held: { cannon: this._held.cannon, rocket: this._held.rocket },
      pressed: {
        a: this._pressed.a, b: this._pressed.b, x: this._pressed.x, y: this._pressed.y,
        lb: this._pressed.lb, rb: this._pressed.rb,
        lt: this._pressed.lt, rt: this._pressed.rt,
        menu: this._pressed.menu, back: this._pressed.back,
      },
      sens: { move: this._sens.move, view: this._sens.view },
    };
  }

  // 只读遥测（__dbg.gamepad.state()；测试断言读此状态源）
  state() {
    return this._out([]);
  }

  // 震动（可选能力）：注入优先 → 快照执行器 → 不支持回 false；绝不抛错
  // Sprint 4 Dual-Rumble：strength/durationMs 保持旧签名兼容；可选第三个参数
  // profile（'gun'|'rocket'|'hf'|'hit'|'explosion'）或 {strong, weak} 对象，
  // 区分弱高频（机炮）与强低频（中弹/爆炸）；未传时强/弱同值（旧行为逐位一致）。
  rumble(strength, durationMs, profile) {
    let s = +strength, d = +durationMs;
    if (!Number.isFinite(s)) s = 1;
    if (!Number.isFinite(d)) d = 200;
    s = _gpClamp(s, 0, 1);
    d = Math.round(_gpClamp(d, 0, 5000));
    let strong = s, weak = s;
    if (profile && typeof profile === 'object') {
      const st = +profile.strong, wk = +profile.weak;
      if (Number.isFinite(st)) strong = _gpClamp(st, 0, 1);
      if (Number.isFinite(wk)) weak = _gpClamp(wk, 0, 1);
    } else if (typeof profile === 'string' && GAMEPAD_MAP.RUMBLE[profile]) {
      const p = GAMEPAD_MAP.RUMBLE[profile];
      strong = _gpClamp(s * p.strong, 0, 1);
      weak = _gpClamp(s * p.weak, 0, 1);
    }
    try {
      if (this._playEffect) {
        const r = this._playEffect('dual-rumble', {
          strongMagnitude: strong, weakMagnitude: weak, duration: d,
        });
        // 注入返回 Promise 时视为已受理（纯逻辑层不等待硬件）
        if (r && typeof r.then === 'function') return true;
        return !!r;
      }
      const act = this._act;
      if (act && typeof act.playEffect === 'function') {
        const r = act.playEffect('dual-rumble', {
          strongMagnitude: strong, weakMagnitude: weak, duration: d,
        });
        if (r && typeof r.then === 'function') {
          // 硬件 Promise 拒绝不得冒泡成全局错误（可选能力语义）
          r.then(null, () => {});
          return true;
        }
        return true;
      }
    } catch (err) { return false; }
    return false;
  }
}

// 经 HOST 注册工厂——主会话（低编号/70-72）不得反向引用 95 的构造器
// （拓扑硬规则），经宿主槽位取用（与 79/80/81/83/84 同款模式）。
if (typeof HOST !== 'undefined' && HOST) HOST.makeGamepad = (opts) => new GamepadModel(opts);
