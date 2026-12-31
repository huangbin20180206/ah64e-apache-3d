// ============================================================
// battlefield_drive.js — 93-battlefield.js 纯逻辑测试驱动器
// ============================================================
// 无浏览器：经 new Function 载入源码，按用例驱动 BattlefieldModel，
// 结果 JSON 打到 stdout 供 pytest 断言。不 mock 被测对象，只喂 ctx。
// 用法：node battlefield_drive.js <case>
// ============================================================
'use strict';
const fs = require('fs');
const path = require('path');

const SRC = fs.readFileSync(
  path.join(__dirname, '..', '..', 'src', 'app', '93-battlefield.js'), 'utf8');
const BattlefieldModel =
  new Function('HOST', SRC + '\nreturn BattlefieldModel;')({});

// ---------- 测试 ctx 工厂（标准任务进行中） ----------
function activeCtx(over) {
  return Object.assign({
    phase: 'active',
    aliveIds: [11, 22, 33],
    aliveCount: 3,
    radarAlive: true,
    wave: 1,
    playerPos: { x: 0, y: 10, z: 0 },
  }, over || {});
}
// 推进 total 秒（dt 步长），每步可选喂 ctx；返回每次 update 后排空队列拿到的通知
function drive(mod, total, dt, ctxFn, collect) {
  const notes = [];
  const n = Math.ceil(total / dt);
  for (let i = 0; i < n; i++) {
    const ctx = typeof ctxFn === 'function' ? ctxFn(i) : ctxFn;
    mod.update(dt, ctx);
    if (collect) {
      let e;
      while ((e = mod.consumeEvent())) notes.push(e);
    }
  }
  return notes;
}
// 不消费、只推进到 tick 条件满足（上限 steps 步），返回步数（-1=未达到）
function driveUntil(mod, dt, ctx, pred, maxSteps) {
  for (let i = 0; i < (maxSteps || 4000); i++) {
    mod.update(dt, ctx);
    if (pred()) return i;
  }
  return -1;
}

const CASES = {
  // 事件表：种子 7 的完整计划（时间/类型/预告点）
  plan() {
    const mod = new BattlefieldModel();
    mod.reset(7, '2-1');
    return { plan: mod.plan() };
  },

  // 多种子扫描：事件数量/间隔/首发时间的分布（python 侧断言上下限）
  sweep() {
    const rows = [];
    for (let s = 1; s <= 20; s++) {
      const mod = new BattlefieldModel();
      mod.reset(s, '2-1');
      const p = mod.plan();
      rows.push({
        seed: s, n: p.length,
        types: p.map(e => e.type),
        ats: p.map(e => e.at),
        warns: p.map(e => e.warnAt),
      });
    }
    return { rows };
  },

  // 门控：非 active 不推进时钟
  gate() {
    const mod = new BattlefieldModel();
    mod.reset(7, '2-1');
    mod.update(5, { phase: 'briefing', aliveIds: [11, 22, 33] });
    mod.update(5, {});
    mod.update(5, null);
    mod.update(5, { active: false });
    const t0 = mod.state().t;
    mod.update(5, activeCtx());
    const t1 = mod.state().t;
    return { t0, t1 };
  },

  // 确定性：两实例同 seed 同 ctx 序列 → 状态/动作逐位一致
  determinism() {
    const run = () => {
      const mod = new BattlefieldModel();
      mod.reset(42, '3-1');
      const log = [];
      for (let i = 0; i < 400; i++) {
        // 第 100 步后 33 号目标被摧毁（两实例 identical）
        const alive = i < 100 ? [11, 22, 33] : [11, 22];
        mod.update(0.1, activeCtx({ aliveIds: alive, aliveCount: alive.length }));
        let e;
        while ((e = mod.consumeEvent())) log.push(e);
        if (i % 10 === 0) log.push({ k: 'actions', a: mod.actions() });
      }
      log.push({ k: 'state', s: mod.state() });
      return JSON.stringify(log);
    };
    const a = run(), b = run();
    return { a, b, same: a === b };
  },

  // 预告→触发顺序与 8s 提前量（消费队列观察）
  warn_trigger() {
    const mod = new BattlefieldModel();
    mod.reset(7, '2-1');
    const p0 = mod.plan()[0];
    const kinds = [];
    let tWarn = -1, tTrig = -1;
    driveUntil(mod, 0.1, activeCtx(), () => {
      let e;
      while ((e = mod.consumeEvent())) {
        kinds.push(e.kind);
        if (e.kind === 'warn' && tWarn < 0) tWarn = mod.state().t;
        if (e.kind === 'trigger' && tTrig < 0) tTrig = mod.state().t;
      }
      return tTrig >= 0;
    });
    return {
      warnAt: p0.warnAt, at: p0.at,
      tWarn: +tWarn.toFixed(2), tTrig: +tTrig.toFixed(2),
      kinds: kinds.slice(0, 4),
    };
  },

  // 取消：目标清零 → 待发事件全部取消
  cancel() {
    const mod = new BattlefieldModel();
    mod.reset(7, '2-1');
    const p0 = mod.plan()[0];
    // 先推进到预告之后（已 warned），再清零
    drive(mod, p0.warnAt + 1, 0.1, activeCtx(), true);
    mod.update(0.5, activeCtx({ aliveIds: [], aliveCount: 0, totalCount: 3 }));
    const st = mod.state();
    const notes = [];
    let e;
    while ((e = mod.consumeEvent())) notes.push({ kind: e.kind, reason: e.reason || null });
    return {
      statuses: st.events.map(x => x.status),
      reasons: st.events.map(x => x.reason),
      notes,
    };
  },

  // 离开区域 → 待发事件取消
  leave() {
    const mod = new BattlefieldModel();
    mod.reset(7, '2-1');
    drive(mod, 5, 0.1, activeCtx(), true);
    mod.update(0.5, activeCtx({ leftArea: true }));
    const st = mod.state();
    return { statuses: st.events.map(x => x.status), reasons: st.events.map(x => x.reason) };
  },

  // 过期：触发后 35s 不消费 → 过期，动作撤回
  expire() {
    const mod = new BattlefieldModel();
    mod.reset(7, '2-1');
    const p0 = mod.plan()[0];
    // 推进到触发，但只消费 warn、留下 trigger 不消费
    driveUntil(mod, 0.1, activeCtx(), () => {
      let e;
      while ((e = mod.consumeEvent())) { if (e.kind === 'trigger') return true; }
      return false;
    });
    const trigT = mod.state().t;
    // 继续推进 35s（trigger 一直不消费）
    drive(mod, 35, 0.5, activeCtx(), false);
    const st = mod.state();
    const notes = [];
    let e;
    while ((e = mod.consumeEvent())) notes.push(e.kind);
    return {
      trigT: +trigT.toFixed(2), t: st.t,
      status0: st.events[0].status,
      actionsAfter: mod.actions(),
      notes,
    };
  },

  // 动作目标存活：全部触发动作引用的目标 id 必须来自存活表；
  // 中途被摧毁的 id 后续不再被引用；无复活类动作
  actions_alive() {
    const mod = new BattlefieldModel();
    mod.reset(9, '2-2');
    let alive = [101, 102, 103, 104];
    const allActions = [];
    for (let i = 0; i < 2000; i++) {
      if (i === 600) alive = [101, 103];   // 102/104 中途被摧毁
      mod.update(0.1, activeCtx({ aliveIds: alive.slice(), aliveCount: alive.length }));
      let e;
      while ((e = mod.consumeEvent())) {
        if (e.kind === 'trigger' && e.actions) {
          for (const a of e.actions) allActions.push({ a, aliveNow: alive.slice() });
        }
      }
      if (mod.state().events.every(x => x.status !== 'scheduled' && x.status !== 'warned')) break;
    }
    // 收集所有目标类 op 引用的 id
    const refs = [];
    for (const { a } of allActions) {
      if (Array.isArray(a.ids)) for (const id of a.ids) refs.push(id);
    }
    // 第二事件触发时 102/104 已死：检查其 actions 是否引用
    const lateRefs = [];
    for (const { a, aliveNow } of allActions) {
      if (Array.isArray(a.ids)) for (const id of a.ids) {
        if (!aliveNow.includes(id)) lateRefs.push(id);
      }
    }
    return {
      refs,
      lateRefs,
      ops: allActions.map(x => x.a.op),
      actions: allActions.map(x => x.a),
    };
  },

  // 空 ctx 安全：各种缺省调用不抛异常；显式 active 照常推进
  empty_ctx() {
    const mod = new BattlefieldModel();
    mod.reset(7, '2-1');
    let ok = true, err = '';
    try {
      mod.update();
      mod.update(null);
      mod.update(0.1);
      mod.update(0.1, {});
      mod.update(-1, activeCtx());
      mod.update(0, activeCtx());
    } catch (ex) { ok = false; err = String(ex && ex.message || ex); }
    const tQuiet = mod.state().t;
    try {
      mod.update(0.1, { phase: 'active' });   // 无存活表也必须安全（照常走时钟）
    } catch (ex) { ok = false; err = String(ex && ex.message || ex); }
    return { ok, err, tQuiet, t: mod.state().t };
  },

  // reset 完全清理：推进消费后 reset → 时钟/队列/计划复位
  reset_clears() {
    const mod = new BattlefieldModel();
    mod.reset(7, '2-1');
    const planBefore = JSON.stringify(mod.plan());
    drive(mod, 60, 0.5, activeCtx(), true);
    const tMid = mod.state().t;
    mod.reset(7, '2-1');
    const st = mod.state();
    return {
      tMid,
      t: st.t,
      queueLen: st.queueLen,
      consumed: st.consumed,
      planSame: JSON.stringify(mod.plan()) === planBefore,
      statuses: st.events.map(x => x.status),
    };
  },

  // 快照隔离：改 state() 返回物不影响模型
  snapshot() {
    const mod = new BattlefieldModel();
    mod.reset(7, '2-1');
    drive(mod, 20, 0.5, activeCtx(), true);
    const s1 = JSON.stringify(mod.state());
    const m = mod.state();
    m.events[0].status = 'HACK';
    m.aliveIds.push(99999);
    m.t = -123;
    const s2 = JSON.stringify(mod.state());
    return { same: s1 === s2 };
  },

  // 单消费者：通知按 warn→trigger 出队，队空返回 null
  consume() {
    const mod = new BattlefieldModel();
    mod.reset(7, '2-1');
    drive(mod, 200, 0.2, activeCtx(), false);   // 全程不消费
    const seq = [];
    let e, guard = 0;
    while ((e = mod.consumeEvent()) && guard++ < 20) {
      seq.push({ kind: e.kind, id: e.id, hasActions: Array.isArray(e.actions) });
    }
    const tail = mod.consumeEvent();
    return { seq, tailNull: tail === null };
  },

  // 持续态势：预告和触发都提供同一事件的可读状态与剩余窗口
  focus() {
    const mod = new BattlefieldModel();
    mod.reset(7, '2-1');
    const first = mod.plan()[0];
    const before = mod.state().focus;
    while (mod.state().t < first.warnAt) mod.update(0.1, activeCtx());
    const warned = mod.state().focus;
    while (mod.state().t < first.at) mod.update(0.1, activeCtx());
    const triggered = mod.state().focus;
    return { before, warned, triggered };
  },

  // 波次边界（设计契约："无尽模式沿用波次边界，动态事件只增援当前波"）：
  // 事件在 N 波触发后，若波次推进到 N+1（无尽清波重建目标），触发中的事件
  // 不得把动作漂移到新波目标——应按波次变化处置（过期），actions() 不再输出。
  wave_boundary() {
    const mod = new BattlefieldModel();
    mod.reset(7, '2-1');
    const first = mod.plan()[0];
    // 推进到事件触发（wave=1，目标 11/22/33）
    while (mod.state().t < first.at + 0.5) mod.update(0.1, activeCtx());
    const trigWave1 = mod.state().events[0].status;
    const actionsWave1 = mod.actions().map(a => a.op);
    // 无尽清波：wave→2，存活表换为新波目标 201/202
    mod.update(0.1, activeCtx({ wave: 2, aliveIds: [201, 202], aliveCount: 2 }));
    const st = mod.state();
    const actionsAfter = mod.actions();
    const notes = [];
    let e;
    while ((e = mod.consumeEvent())) notes.push({ kind: e.kind, reason: e.reason || null });
    return {
      trigWave1,
      actionsWave1,
      statusAfter: st.events[0].status,
      reasonAfter: st.events[0].reason,
      actionsAfter,
      notes,
    };
  },
};

const name = process.argv[2];
if (!name || !CASES[name]) {
  console.error('usage: node battlefield_drive.js <' + Object.keys(CASES).join('|') + '>');
  process.exit(2);
}
console.log(JSON.stringify(CASES[name]()));
