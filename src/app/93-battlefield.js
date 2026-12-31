// ============================================================
// 93-battlefield.js — 动态战场事件（纯逻辑，零 THREE/零 DOM）
// ============================================================
// 固定种子按任务时间生成至多 2 次事件：增援 / 巡逻改道 / 车队 /
// 备用雷达 / 撤退。事件有预告（提前 8s）、触发、过期 / 取消。
//
// 主会话接线（本文件只产指令、不碰场景）：
//   const bf = HOST.makeBattlefield(); HOST.battlefield = bf;
//   bf.reset(seed, levelId)                 // 简报后调用一次
//   bf.update(dt, ctx)                      // 每帧调用（见 ctx 字段）
//   bf.plan()                               // 确定性事件表（渲染简报/测试）
//   let ev; while ((ev = bf.consumeEvent())) // 通知队列：warn→trigger→expired/cancelled
//   bf.actions()                            // 当前可执行动作（映射层每帧读）
//   bf.state()                              // 只读快照（HUD/测试）
//
// ctx 字段（全可选、缺省安全）：
//   phase | missionPhase | active | missionActive —— 'active'/true 才推进时钟
//   aliveIds —— 存活目标 id 数组（动作只引用其中 id，已毁/撤离不复活）
//   aliveCount / totalCount —— 清零（或空表+总数>0）取消待发事件
//   radarAlive —— 雷达状态（只读记录，供备用雷达事件参考）
//   wave —— 任务波次（无尽模式推进；波次变化时触发中/预告中事件按 wave_changed
//          过期，动作不漂移到新波目标——"只增援当前波"由状态机保证）
//   playerPos {x,y,z} / playerFar / leftArea —— 离开区域取消待发事件
//
// 动作 op 表（映射层按前缀分发，均只改变现有目标或提示，无新建）：
//   toast —— 文本提示（→ toast/narrative）
//   targets.converge {ids} —— 存活目标向战场收拢（→ 增援语义，不新增）
//   targets.reroute {ids, heading} —— 存活目标改道（→ 巡逻改道）
//   targets.convoy {ids, lane} —— 存活车辆转移（→ 车队）
//   targets.retreat {ids} —— 存活目标撤离（→ 撤退提示）
//   narrative.radarBackup {on} —— 备用雷达叙事（→ narrative/toast）
// 禁止：任何 dmg/damage/rate/hp/spawn/create/revive 语义（见纯测试门禁）。
//
// 确定性：随机只走自带 mulberry32（种子=seed^levelId 哈希），
// 不用全局随机函数、日期与高精度计时器；同 seed+同 ctx 序列逐位一致。
// ============================================================

const BF_WARN_LEAD = 8;      // 预告提前量（秒）
const BF_FIRST_MIN = 12;    // 首个事件不早于 12 秒
const BF_FIRST_SPAN = 20;   // 首个事件窗口 12~32 秒
const BF_GAP_MIN = 35;      // 后续间隔 35~70 秒
const BF_GAP_SPAN = 35;
const BF_MAX_EVENTS = 2;    // 至多 2 次事件
const BF_EXPIRE_AFTER = 30; // 触发后 30 秒过期（动作撤回）
const BF_LEAVE_R = 160;     // 玩家离场半径（u，x/z 平面）
const BF_TYPES = ['reinforce', 'patrol_shift', 'convoy', 'backup_radar', 'retreat'];
const BF_TEXT = {
  reinforce: '敌增援正向战场机动，注意侧翼',
  patrol_shift: '敌巡逻队改变巡逻路线',
  convoy: '敌补给车队正在转移',
  backup_radar: '敌备用雷达开机，注意防空',
  retreat: '残敌开始撤离',
};

// 字符串哈希（FNV-1a，同种子不同关卡走不同事件表，确定性不变）
function _bfHash(s) {
  let h = 2166136261;
  const str = String(s);
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// 可复现 PRNG（mulberry32 同式；独立命名防顶层符号冲突）
function _bfRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class BattlefieldModel {
  constructor() {
    this._plan = [];
    this._queue = [];
    this._t = 0;
    this._seed = 0;
    this._levelId = '';
    this._consumed = 0;
    this._alive = [];        // 存活 id 缓存（动作引用唯一来源）
    this._aliveCount = null;
    this._radar = null;
    this._wave = 1;
    this._player = null;
    this._active = false;
  }

  // ---------- 任务生命周期：简报后调用一次 ----------
  reset(seed, levelId) {
    this._seed = seed >>> 0;
    this._levelId = levelId || '';
    this._t = 0;
    this._queue = [];
    this._consumed = 0;
    this._alive = [];
    this._aliveCount = null;
    this._radar = null;
    this._wave = 1;
    this._player = null;
    this._active = false;
    // 确定性事件表：数量 1~2；首类按种子轮转保证多种子覆盖五类
    const rng = _bfRng(this._seed ^ _bfHash(this._levelId));
    const n = 1 + Math.floor(rng() * BF_MAX_EVENTS);
    const mixed = (this._seed ^ _bfHash(this._levelId)) >>> 0;   // 先异或再取模（^ 优先级低于 %，必须加括号）
    const i0 = mixed % BF_TYPES.length;
    const types = [BF_TYPES[i0]];
    if (n > 1) types.push(BF_TYPES[(i0 + 1 + Math.floor(rng() * (BF_TYPES.length - 1))) % BF_TYPES.length]);
    let at = BF_FIRST_MIN + rng() * BF_FIRST_SPAN;
    this._plan = types.map((type, k) => {
      if (k > 0) at = at + BF_GAP_MIN + rng() * BF_GAP_SPAN;
      const t = +at.toFixed(3);
      return {
        id: 'bf' + k, type, at: t, warnAt: +(t - BF_WARN_LEAD).toFixed(3),
        status: 'scheduled', reason: null,
        params: {
          heading: Math.floor(rng() * 8),
          lane: 1 + Math.floor(rng() * 3),
          count: 1 + Math.floor(rng() * 2),
        },
      };
    });
  }

  // ---------- 主更新（每帧；ctx 全只读、缺省安全） ----------
  update(dt, ctx) {
    const c = ctx || {};
    // 可读字段缓存（无则保留上次，空 ctx 不抛异常）
    if (Array.isArray(c.aliveIds)) {
      this._alive = c.aliveIds.slice();
      if (typeof c.aliveCount !== 'number') this._aliveCount = this._alive.length;
    }
    if (typeof c.aliveCount === 'number') this._aliveCount = c.aliveCount;
    if (typeof c.radarAlive === 'boolean') this._radar = c.radarAlive;
    let waveChanged = false;
    if (c.wave != null && c.wave !== this._wave) { waveChanged = true; this._wave = c.wave; }
    if (c.playerPos && isFinite(c.playerPos.x) && isFinite(c.playerPos.z)) {
      this._player = { x: +c.playerPos.x, y: +c.playerPos.y || 0, z: +c.playerPos.z };
    }
    // 门控：非 active 不推进（缺省 ctx 直接返回）
    const active = c.active === true || c.phase === 'active'
      || c.missionPhase === 'active' || c.missionActive === true;
    this._active = active;
    if (!active) return;
    if (!(dt > 0)) return;
    this._t += dt;
    // 取消：目标清零 / 玩家离开区域 → 待发事件取消（不阻塞胜利条件）
    const cleared = c.cleared === true
      || (typeof c.aliveCount === 'number' && c.aliveCount === 0)
      || (Array.isArray(c.aliveIds) && c.aliveIds.length === 0 && (c.totalCount > 0 || this._aliveCount === 0));
    const left = c.leftArea === true || c.playerFar === true || this._isPlayerFar();
    for (const ev of this._plan) {
      if (ev.status !== 'scheduled' && ev.status !== 'warned') continue;
      if (cleared) this._cancel(ev, 'targets_cleared');
      else if (left) this._cancel(ev, 'player_left');
    }
    // 波次边界（设计契约：无尽模式沿用波次边界，动态事件只增援当前波）：
    // 波次推进时，触发中/预告中的事件按波次变化处置——旧波事件的动作不得
    // 经 actions() 重建漂移到新波目标（新波敌人未交战，不该被旧事件判定）。
    if (waveChanged) {
      for (const ev of this._plan) {
        if (ev.status !== 'triggered' && ev.status !== 'warned') continue;
        ev.status = 'expired';
        ev.reason = 'wave_changed';
        this._queue.push({ kind: 'expired', id: ev.id, type: ev.type, at: ev.at, reason: 'wave_changed' });
      }
    }
    // 预告 → 触发（大步长同帧内依次推进，保证 warn→trigger 成对）
    for (const ev of this._plan) {
      if (ev.status === 'scheduled' && this._t >= ev.warnAt) {
        ev.status = 'warned';
        this._queue.push({ kind: 'warn', id: ev.id, type: ev.type, at: ev.at });
      }
      if (ev.status === 'warned' && this._t >= ev.at) {
        ev.status = 'triggered';
        this._queue.push({ kind: 'trigger', id: ev.id, type: ev.type, at: ev.at, actions: this._buildActions(ev) });
      }
    }
    // 过期：触发后超时未处置则过期（动作撤回）
    for (const ev of this._plan) {
      if (ev.status === 'triggered' && this._t > ev.at + BF_EXPIRE_AFTER) {
        ev.status = 'expired';
        ev.reason = 'timeout';
        this._queue.push({ kind: 'expired', id: ev.id, type: ev.type, at: ev.at });
      }
    }
  }

  _isPlayerFar() {
    if (!this._player) return false;
    return Math.hypot(this._player.x, this._player.z) > BF_LEAVE_R;
  }

  _cancel(ev, reason) {
    ev.status = 'cancelled';
    ev.reason = reason;
    this._queue.push({ kind: 'cancelled', id: ev.id, type: ev.type, at: ev.at, reason });
  }

  // 动作构建：只引用当前存活 id（排序取前 K，确定性）；无存活表时仅 toast
  _buildActions(ev) {
    const out = [{ op: 'toast', text: BF_TEXT[ev.type] || ev.type, eventId: ev.id }];
    const ids = this._alive.filter(v => typeof v === 'number' || typeof v === 'string')
      .slice().sort((a, b) => typeof a === 'number' && typeof b === 'number'
        ? a - b : String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0).slice(0, 2);
    if (ev.type === 'backup_radar') {
      out.push({ op: 'narrative.radarBackup', on: true, eventId: ev.id });
      return out;
    }
    if (!ids.length) return out;
    if (ev.type === 'reinforce') out.push({ op: 'targets.converge', ids, eventId: ev.id });
    else if (ev.type === 'patrol_shift') out.push({ op: 'targets.reroute', ids, heading: ev.params.heading, eventId: ev.id });
    else if (ev.type === 'convoy') out.push({ op: 'targets.convoy', ids, lane: ev.params.lane, eventId: ev.id });
    else if (ev.type === 'retreat') out.push({ op: 'targets.retreat', ids, eventId: ev.id });
    return out;
  }

  _focusEvent() {
    // 触发中的事件优先于下一事件预告；只读派生，不改变事件状态机。
    const ev = this._plan.find(x => x.status === 'triggered')
      || this._plan.find(x => x.status === 'warned');
    if (!ev) return null;
    const end = ev.status === 'warned' ? ev.at : ev.at + BF_EXPIRE_AFTER;
    return {
      id: ev.id,
      type: ev.type,
      status: ev.status,
      text: BF_TEXT[ev.type] || ev.type,
      remaining: Math.max(0, +(end - this._t).toFixed(3)),
    };
  }

  // ---------- 确定性事件表（简报/测试读） ----------
  plan() {
    return this._plan.map(ev => ({
      id: ev.id, type: ev.type, at: ev.at, warnAt: ev.warnAt,
      status: ev.status, reason: ev.reason, params: { ...ev.params },
    }));
  }

  // 当前可执行动作（仅已触发未过期事件；映射层每帧读）
  actions() {
    const out = [];
    for (const ev of this._plan) {
      if (ev.status !== 'triggered') continue;
      for (const a of this._buildActions(ev)) out.push({ ...a });
    }
    return out;
  }

  // ---------- 只读快照（HUD/测试；深拷贝防外部篡改） ----------
  state() {
    return {
      seed: this._seed, levelId: this._levelId, t: +this._t.toFixed(3),
      active: this._active, wave: this._wave, radarAlive: this._radar,
      aliveCount: this._aliveCount, aliveIds: this._alive.slice(),
      queueLen: this._queue.length, consumed: this._consumed,
      focus: this._focusEvent(),
      events: this.plan(),
    };
  }

  // 单消费者通知队列：warn→trigger→expired/cancelled，队空返回 null
  consumeEvent() {
    if (!this._queue.length) return null;
    this._consumed++;
    return this._queue.shift();
  }
}

// 经宿主暴露工厂（87-enemyair 同款拓扑：70 层经 HOST 取用）
HOST.makeBattlefield = () => new BattlefieldModel();
