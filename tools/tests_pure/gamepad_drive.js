// ============================================================
// gamepad_drive.js — 95-gamepad.js 纯逻辑测试驱动器（node 桩，无浏览器）
// ============================================================
// 加载 src/app/95-gamepad.js 源码（纯逻辑：不碰 navigator/window/DOM/THREE），
// 按用例喂标准映射快照，把结果 JSON 打到 stdout 供 pytest 断言。
// 用法：node gamepad_drive.js <case>
// 快照格式：{ connected, axes:[lx,ly,rx,ry], buttons:[b0..b15] }
//   buttons 每项可为数字/布尔/{pressed,value}（驱动器与被测同样归一化）。
// ============================================================
'use strict';
const fs = require('fs');
const path = require('path');

const appFile = name => fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'app', name), 'utf8');
const SRC = appFile('94-gamepad-core.js') + '\n' + appFile('95-gamepad.js');

// 桩：被测只依赖 HOST 工厂槽（与 83/84 同模式），无其他外部符号
const HOST = {};
new Function('HOST', SRC + '\n;void HOST;')(HOST);
const makeGamepad = HOST.makeGamepad;
if (typeof makeGamepad !== 'function') {
  console.error('HOST.makeGamepad 未注册');
  process.exit(1);
}

// ---------- 快照工厂 ----------
function snap(over) {
  const s = {
    connected: true,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
  };
  if (over) {
    if ('connected' in over) s.connected = over.connected;
    if (over.axes) s.axes = over.axes.slice();
    if (over.buttons) {
      s.buttons = over.buttons.map(b => (
        (b && typeof b === 'object') ? { pressed: !!b.pressed, value: +b.value || 0 } : b
      ));
    }
    for (const k of Object.keys(over)) {
      if (k !== 'connected' && k !== 'axes' && k !== 'buttons') s[k] = over[k];
    }
  }
  return s;
}
// 按下指定键索引（其余松开），value 默认 1
function pressBtn(idx, value) {
  const b = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
  b[idx] = { pressed: true, value: value == null ? 1 : value };
  return b;
}
const B = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9 };

// 真实复位入口分别覆盖：后台复位、空设备列表、显式断连与畸形快照。
function rearmBarrier(g, reason) {
  if (reason === 'reset') g.reset('blur');
  else if (reason === 'disconnect') g.poll([], 16);
  else if (reason === 'disconnected') g.sample({ connected: false }, 16);
  else g.sample({}, 16);
}
const REARM_REASONS = ['reset', 'disconnect', 'disconnected', 'invalid'];

function busySnap() {
  const buttons = pressBtn(B.X);
  buttons[B.Y] = { pressed: true, value: 1 };
  buttons[B.RT] = { pressed: true, value: 0.8 };
  return snap({ axes: [0.8, -0.6, 0.7, -0.4], buttons });
}

const CASES = {
  // 未重新武装时，连接仍可见，但持续武器和所有驾驶轴必须中性。
  rearm_continuous() {
    return REARM_REASONS.map(reason => {
      const g = makeGamepad({});
      g.poll([busySnap()], 0);
      rearmBarrier(g, reason);
      const blocked = g.poll([busySnap()], 32);
      const repeated = g.poll([busySnap()], 48);
      return { reason, blocked, repeated, state: g.state() };
    });
  },

  // 单独留下任一根偏杆也不能重新武装；回中之后才接受下一次新输入。
  rearm_axes() {
    const cases = [];
    for (const reason of REARM_REASONS) for (let axis = 0; axis < 4; axis++) {
      const g = makeGamepad({});
      rearmBarrier(g, reason);
      const axes = [0, 0, 0, 0]; axes[axis] = 0.8;
      const blocked = g.poll([snap({ axes })], 32);
      const buttons = pressBtn(B.A);
      const stillBlocked = g.poll([snap({ axes, buttons })], 48);
      const centered = g.poll([snap({ axes: [0.05, 0.05, 0.03, -0.03] })], 64);
      const resumed = g.poll([snap({ axes, buttons })], 80);
      cases.push({ reason, axis, blocked, stillBlocked, centered, resumed });
    }
    return cases;
  },

  // 包括未映射的方向键/摇杆按键/Home，以及低于沿阈值的模拟扳机。
  rearm_buttons() {
    const cases = [];
    for (let button = 0; button <= 18; button++) {
      const g = makeGamepad({}); g.reset('blur');
      const blocked = g.sample(snap({ buttons: pressBtn(button) }), 16);
      const chord = pressBtn(button); chord[B.X] = { pressed: true, value: 1 };
      const stillBlocked = g.sample(snap({ buttons: chord }), 32);
      const released = g.sample(snap(), 48);
      const resumed = g.sample(snap({ buttons: pressBtn(B.X) }), 64);
      cases.push({ button, blocked, stillBlocked, released, resumed });
    }
    for (const button of [B.LT, B.RT]) {
      const g = makeGamepad({}); g.reset('blur');
      const buttons = pressBtn(button, 0.2); buttons[button].pressed = false;
      const blocked = g.sample(snap({ buttons }), 16);
      const chord = buttons.slice(); chord[B.X] = { pressed: true, value: 1 };
      const stillBlocked = g.sample(snap({ buttons: chord }), 32);
      cases.push({ button, partialTrigger: true, blocked, stillBlocked });
    }
    return cases;
  },

  // 复位门控不能改变返回对象与内部状态相互隔离的契约。
  rearm_isolation() {
    const g = makeGamepad({}); g.reset('blur');
    const input = busySnap();
    const out = g.sample(input, 16);
    out.axes.moveX = 99; out.held.cannon = true; out.pressed.a = true;
    out.intents.push('takeoff'); out.sens.move = 99;
    const state = g.state();
    state.axes.viewX = 99; state.held.rocket = true; state.pressed.b = true;
    const finalState = g.state();
    g.sample(snap(), 32);
    const activeInput = busySnap();
    const resumed = g.sample(activeInput, 48);
    const returnedAxes = { ...resumed.axes };
    activeInput.axes[0] = -1; activeInput.buttons[B.X].pressed = false;
    resumed.axes.moveY = 99; resumed.held.rocket = false;
    return { state: finalState, returnedAxes, active: g.state() };
  },

  // 中心：全零快照 → 零轴值、零意图、已连接
  center() {
    const g = makeGamepad({});
    const r = g.poll([snap()], 0);
    return {
      connected: r.connected,
      moveX: r.axes.moveX, moveY: r.axes.moveY,
      viewX: r.axes.viewX, viewY: r.axes.viewY,
      lt: r.axes.lt, rt: r.axes.rt, collective: r.axes.collective,
      intents: r.intents, heldCannon: r.held.cannon, heldRocket: r.held.rocket,
    };
  },

  // 死区：小幅偏移（模 0.07 < 0.12）→ 归零
  deadzone() {
    const g = makeGamepad({});
    const r = g.poll([snap({ axes: [0.05, 0.05, 0.03, -0.03] })], 0);
    return { moveX: r.axes.moveX, moveY: r.axes.moveY, viewX: r.axes.viewX, viewY: r.axes.viewY };
  },

  // 径向死区：单轴看似超 0.09+0.09 组合模 0.1272，但径向语义下仍在死区边沿内 → 归零
  // （逐轴死区会误放行，此用例锁定"径向"实现）
  radial() {
    const g = makeGamepad({});
    const r = g.poll([snap({ axes: [0.084, 0.084, 0, 0] })], 0); // 模≈0.1188<0.12
    const r2 = makeGamepad({}).poll([snap({ axes: [0.11, 0, 0, 0] })], 0); // 单轴 0.11<0.12
    return { moveX: r.axes.moveX, moveY: r.axes.moveY, singleX: r2.axes.moveX };
  },

  // 方向：左杆满偏右/前推、前推语义；右杆满偏右
  direction() {
    const g = makeGamepad({});
    const rx = g.poll([snap({ axes: [1, 0, 0, 0] })], 0);
    const fwd = makeGamepad({}).poll([snap({ axes: [0, -1, 0, 0] })], 0);
    const back = makeGamepad({}).poll([snap({ axes: [0, 1, 0, 0] })], 0);
    const look = makeGamepad({}).poll([snap({ axes: [0, 0, 1, 0] })], 0);
    return {
      rightX: rx.axes.moveX, rightY: rx.axes.moveY,
      fwdY: fwd.axes.moveY, backY: back.axes.moveY,
      lookX: look.axes.viewX, lookY: look.axes.viewY,
    };
  },

  // 指数曲线：半行程输出必须显著小于线性重缩放值（指数>1 压中段）
  curve() {
    const g = makeGamepad({});
    const r = g.poll([snap({ axes: [0.5, 0, 0, 0] })], 0);
    const mag = Math.abs(r.axes.moveX);
    const linear = (0.5 - 0.12) / (1 - 0.12); // 0.4318（指数=1 时的参照）
    return { mag, linear };
  },

  // 边沿触发：按住 A 只发一次意图，松开再按才发第二次；X 按住 held 常真但意图不重复
  edge() {
    const g = makeGamepad({});
    const aDown = snap({ buttons: pressBtn(B.A) });
    const r1 = g.poll([aDown], 0);
    const r2 = g.poll([aDown], 16);   // 一直按住 → 无重复
    const r3 = g.poll([snap()], 32);  // 松开
    const r4 = g.poll([aDown], 48);   // 再按 → 第二次
    const gx = makeGamepad({});
    const xDown = snap({ buttons: pressBtn(B.X) });
    const x1 = gx.poll([xDown], 0);
    const x2 = gx.poll([xDown], 16);
    return {
      first: r1.intents, second: r2.intents, onRelease: r3.intents, third: r4.intents,
      xFirst: x1.intents, xHeld1: x1.held.cannon, xSecond: x2.intents, xHeld2: x2.held.cannon,
    };
  },

  // 动作映射：B/X/Y/RB/LB/Menu 各自意图令牌
  mapping() {
    const out = {};
    const cases = [
      ['B', B.B, 'back'], ['X', B.X, 'cannon'], ['Y', B.Y, 'rocket'],
      ['RB', B.RB, 'hellfire'], ['LB', B.LB, 'flare'], ['START', B.START, 'sensor'],
    ];
    for (const [name, idx, token] of cases) {
      const g = makeGamepad({});
      const r = g.poll([snap({ buttons: pressBtn(idx) })], 0);
      out[name] = r.intents;
      out[name + '_token'] = token;
    }
    // A 另测（takeoff），避免与上面复用同一实例污染边沿
    const g = makeGamepad({});
    out.A = g.poll([snap({ buttons: pressBtn(B.A) })], 0).intents;
    return out;
  },

  // 扳机：LT 模拟量 + 阈值边沿 + collective = RT-LT
  trigger() {
    const g = makeGamepad({});
    const r1 = g.poll([snap({ buttons: pressBtn(B.LT, 0.8) })], 0);
    const r2 = g.poll([snap({ buttons: pressBtn(B.LT, 0.8) })], 16); // 按住不重复
    const g2 = makeGamepad({});
    const both = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
    both[B.LT] = { pressed: true, value: 0.3 };
    both[B.RT] = { pressed: true, value: 1.0 };
    const r3 = g2.poll([snap({ buttons: both })], 0);
    return {
      lt: r1.axes.lt, ltPressed: r1.pressed.lt, first: r1.intents, second: r2.intents,
      lt2: r3.axes.lt, rt2: r3.axes.rt, collective: r3.axes.collective,
    };
  },

  // 断开/后台复位：输出全清，但重连时必须先松开再按，避免按住中的武器误发。
  disconnect() {
    const g = makeGamepad({});
    const xDown = snap({ buttons: pressBtn(B.X) });
    g.poll([xDown], 0);
    const off = g.poll([], 16);
    g.reset('disconnect');
    const heldRe = g.poll([xDown], 32);
    const released = g.poll([snap()], 48);
    const re = g.poll([snap({ buttons: pressBtn(B.A) })], 64);
    return {
      connected: off.connected, moveX: off.axes.moveX, heldCannon: off.held.cannon,
      intents: off.intents, heldReIntents: heldRe.intents, releasedIntents: released.intents,
      reConnected: re.connected, reIntents: re.intents,
    };
  },

  // reset：按住中复位 → 全清；先松开再按才重新触发
  reset() {
    const g = makeGamepad({});
    g.poll([snap({ axes: [0.8, 0, 0.5, 0], buttons: pressBtn(B.X) })], 0);
    g.reset('test');
    const st = g.state();
    const reDown = snap({ buttons: pressBtn(B.A) });
    const reHeld = g.poll([reDown], 16);
    const reRelease = g.poll([snap()], 24);
    const re = g.poll([reDown], 32);
    return {
      connected: st.connected, heldCannon: st.held.cannon,
      moveX: st.axes.moveX, reHeldIntents: reHeld.intents,
      reReleaseIntents: reRelease.intents, reIntents: re.intents,
    };
  },

  // 灵敏度：2x 放大半行程；下限钳 0.5；非法输入忽略保旧值；上限钳 2
  sens() {
    const g = makeGamepad({});
    const half1 = g.poll([snap({ axes: [0.5, 0, 0, 0] })], 0).axes.moveX;
    g.setSensitivity(2);
    const half2 = g.poll([snap({ axes: [0.5, 0, 0, 0] })], 16).axes.moveX;
    g.setSensitivity(0.1); // → 钳到 0.5
    const s1 = g.state().sens;
    g.setSensitivity(NaN); // 非法忽略
    const s2 = g.state().sens;
    g.setSensitivity(99); // → 钳到 2
    const s3 = g.state().sens;
    return { half1, half2, s1, s2, s3 };
  },

  // 非法输入：永远不抛、永远给稳定形状（零轴、空意图）
  illegal() {
    const g = makeGamepad({});
    const outs = [];
    try {
      outs.push(g.poll(null, 0));
      outs.push(g.poll('x', 0));
      outs.push(g.poll([null], 0));
      outs.push(g.poll([{ connected: false }], 0));
      outs.push(g.sample(undefined, 0));
      outs.push(g.sample({ axes: ['a', NaN, null, {}], buttons: 'nope' }, 0));
      outs.push(g.sample({ connected: true, axes: [9, -9, 1e9, -1e9], buttons: [{ pressed: 0, value: 'z' }] }, 0));
    } catch (e) {
      return { threw: String(e && e.message || e) };
    }
    return {
      threw: null,
      allShaped: outs.every(o => o && Array.isArray(o.intents) && o.axes && o.held && o.pressed),
      allEmptyIntents: outs.every(o => o.intents.length === 0),
      clamped: outs[outs.length - 1].axes,
    };
  },

  // 震动：无执行器 → false 不抛；可注入 playEffect → 按注入返回值走
  rumble() {
    const g = makeGamepad({});
    let r1 = null, r2 = null, threw = null;
    try {
      r1 = g.rumble(1, 200); // 无垫/无注入 → false
      const g2 = makeGamepad({ playEffect: () => true });
      r2 = g2.rumble(1, 200);
      const g3 = makeGamepad({ playEffect: () => { throw new Error('no'); } });
      const r3 = g3.rumble(1, 200); // 注入抛错 → 吞掉回 false
      return { r1, r2, r3, threw };
    } catch (e) {
      threw = String(e && e.message || e);
      return { r1, r2, threw };
    }
  },
};

const name = process.argv[2];
if (!name || !CASES[name]) {
  console.error('usage: node gamepad_drive.js <' + Object.keys(CASES).join('|') + '>');
  process.exit(2);
}
console.log(JSON.stringify(CASES[name]()));
