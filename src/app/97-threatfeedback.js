// ============================================================
// 97-threatfeedback.js — 威胁状态与交战反馈统一聚合器（阶段四）
// ============================================================
// 纯逻辑、只读派生、零 THREE / DOM 分配（仅依赖 HOST）：
//   将 84-samwar（地空导弹 RWR 链）与 87-enemyair（武装直升机空战链）
//   的真实交战状态（v5-drone 起另含 87 KamikazeModule 自杀无人机的锁定/俯冲）
//   按固定优先级、去重冷却与电子战失效规则映射为统一快照，
//   供 HUD、IHADSS 平显与去重语音/提示消费。
//   绝不修改 AI 状态转移、命中判定、规避物理或难度参数。
// ============================================================

const TF_PRIO = {
  sam_incoming: 90,
  drone_dive: 88,       // v5-drone：自杀无人机俯冲（与导弹来袭同属 tier 4）
  sam_lock: 80,
  drone_lock: 78,       // v5-drone：自杀无人机锁定预警
  air_attack: 70,
  air_evade: 60,
  sam_decoyed: 50,
  sam_lost: 40,
  sam_track: 30,
  air_search: 20,
  sam_suppressed: 10,
  clear: 0,
};

const TF_CLEAR = Object.freeze({
  tier: 0,
  kind: 'none',
  id: 'clear',
  severity: 'clear',
  label: '空域安全',
  action: '',
  ihadss: '',
  cue: null,
});

function _tfSort(a, b) {
  if (b.tier !== a.tier) return b.tier - a.tier;
  const pa = TF_PRIO[a.id] || 0, pb = TF_PRIO[b.id] || 0;
  if (pb !== pa) return pb - pa;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

class ThreatFeedbackModule {
  constructor(opts = {}) {
    this.cueCool = Number.isFinite(opts.cueCool) ? opts.cueCool : 3.0;
    this._lastKey = '';
    this._lastLaunchN = 0;
    this._lastCueAt = Object.create(null);
    this._pendingCue = null;
    this._cueQueue = [];
    this._activeIds = Object.create(null);
    this._nextIds = Object.create(null);   // WP4-C4：活跃 id 集合双缓冲，避免每帧新建对象
    this._seq = 0;
    this._state = {
      top: TF_CLEAR,
      active: [],
      count: 0,
      hudUnavailable: false,
      displayLabel: TF_CLEAR.label,
      displayAction: '',
      displayIhadss: '',
      seq: 0,
      cleared: true,
    };
  }

  reset(opts = {}) {
    this._lastKey = '';
    if (opts.full) this._lastLaunchN = 0;
    this._lastCueAt = Object.create(null);
    this._pendingCue = null;
    this._cueQueue = [];
    this._activeIds = Object.create(null);
    this._nextIds = this._nextIds || Object.create(null);
    this._seq++;
    this._state = {
      top: TF_CLEAR,
      active: [],
      count: 0,
      hudUnavailable: false,
      displayLabel: TF_CLEAR.label,
      displayAction: '',
      displayIhadss: '',
      seq: this._seq,
      cleared: true,
    };
  }

  evaluate(input = {}) {
    const time = Number.isFinite(input.time) ? input.time : 0;
    const sam = input.sam || null;
    const air = input.air || null;
    const drone = input.drone || null;   // v5-drone：{warn, dive, nearest}（KamikazeModule.threatView）
    const hudUnavailable = !!input.hudUnavailable;
    const radarSuppressed = !!input.radarSuppressed;
    const paused = !!input.paused;
    const frozen = !!input.frozen;

    if (sam && Number.isFinite(sam.launchN) && sam.launchN < this._lastLaunchN) {
      this._lastLaunchN = sam.launchN;
    }

    const active = [];
    const incomingSeeker = sam ? (sam.seeker || sam.launchSeeker || sam.siteSeeker || '') : '';
    const siteSeeker = sam ? (sam.siteSeeker || sam.seeker || sam.launchSeeker || '') : '';
    const samClock = sam && Number.isFinite(sam.nearestClock) ? sam.nearestClock : 0;
    const incomingType = incomingSeeker === 'radar' ? '雷达制导'
      : incomingSeeker === 'ir' ? '红外制导' : incomingSeeker === 'mixed' ? '混合制导' : '';
    const siteType = siteSeeker === 'radar' ? '雷达制导'
      : siteSeeker === 'ir' ? '红外制导' : siteSeeker === 'mixed' ? '混合制导' : '';
    const clockText = samClock ? ' · 来向 ' + samClock + ' 点钟' : '';
    const incomingDetail = (incomingType ? ' · ' + incomingType : '') + clockText;
    const siteDetail = (siteType ? ' · ' + siteType : '') + clockText;
    const incomingAction = incomingSeeker === 'radar' ? '机动规避或投放箔条'
      : incomingSeeker === 'ir' ? '机动规避或投放热焰弹' : '机动规避，并按导引类型投放箔条或热焰弹';
    const siteAction = siteSeeker === 'radar' ? '准备机动或投放箔条'
      : siteSeeker === 'ir' ? '准备机动或投放热焰弹' : '准备机动，并按导引类型投放箔条或热焰弹';
    if (!paused && !frozen) {
      const missiles = sam && Number.isFinite(sam.missiles) ? sam.missiles : 0;
      const activeMissiles = sam
        ? (sam.activeMissiles != null ? sam.activeMissiles : (missiles > 0 && !sam.decoyed && !sam.lost ? missiles : 0))
        : 0;

      if (missiles > 0 && activeMissiles > 0) {
        const distM = sam && Number.isFinite(sam.nearest) && sam.nearest >= 0
          ? ' ' + Math.round(sam.nearest * U2M) + 'm' : '';
        active.push({
          tier: 4, kind: 'sam', id: 'sam_incoming', severity: 'critical',
          seeker: incomingSeeker, clock: samClock,
          label: '导弹来袭' + incomingDetail + distM,
          action: incomingAction,
          ihadss: 'MSL INBOUND',
          cue: 'sam_launch',
        });
      } else if (missiles > 0 && activeMissiles === 0 && sam.decoyed) {
        active.push({
          tier: 3, kind: 'sam', id: 'sam_decoyed', severity: 'caution',
          label: '干扰弹诱骗成功',
          action: '导弹偏航，保持机动',
          ihadss: 'MSL DECOYED',
          cue: 'sam_decoyed',
        });
      } else if (missiles > 0 && activeMissiles === 0 && sam.lost) {
        active.push({
          tier: 3, kind: 'sam', id: 'sam_lost', severity: 'caution',
          label: '导弹失锁偏航',
          action: '继续机动脱离杀伤区',
          ihadss: 'MSL TRASHED',
          cue: 'sam_lost',
        });
      }

      if (sam && sam.phase === 'lock') {
        active.push({
          tier: 3, kind: 'sam', id: 'sam_lock', severity: 'danger',
          seeker: siteSeeker, clock: samClock,
          label: '防空导弹锁定' + siteDetail,
          action: siteAction,
          ihadss: 'SAM LOCK',
          cue: 'sam_lock',
        });
      } else if (sam && sam.phase === 'track') {
        active.push({
          tier: 2, kind: 'sam', id: 'sam_track', severity: 'warn',
          seeker: siteSeeker, clock: samClock,
          label: '防空雷达跟踪' + siteDetail,
          action: '利用地形遮蔽或压制雷达',
          ihadss: 'SAM TRACK',
          cue: 'sam_track',
        });
      }

      const units = air && Array.isArray(air.units) ? air.units : null;
      if (units) {
        let hasAttack = false, hasEvade = false, hasSearch = false, hasMemSearch = false;
        for (const u of units) {
          if (!u || !u.on) continue;
          if (u.phase === 'attack') hasAttack = true;
          else if (u.phase === 'evade') hasEvade = true;
          else if (u.phase === 'search') {
            hasSearch = true;
            if (u.memSearch && u.memOk) hasMemSearch = true;
          }
        }
        if (hasAttack) {
          active.push({
            tier: 3, kind: 'air', id: 'air_attack', severity: 'danger',
            label: '敌机接敌开火',
            action: '横向机动降命中并反击',
            ihadss: 'BANDIT ENGAGE',
            cue: 'air_attack',
          });
        } else if (hasEvade) {
          active.push({
            tier: 3, kind: 'air', id: 'air_evade', severity: 'danger',
            label: '敌机规避反击',
            action: '保持跟瞄压制',
            ihadss: 'BANDIT EVADE',
            cue: 'air_evade',
          });
        } else if (hasSearch) {
          active.push({
            tier: 2, kind: 'air', id: 'air_search', severity: 'warn',
            label: hasMemSearch ? '敌机记忆搜索' : '敌机发现跟踪',
            action: '留意周边空域与来向',
            ihadss: hasMemSearch ? 'BANDIT MEM' : 'BANDIT TRACK',
            cue: 'air_search',
          });
        }
      }

      if (drone && drone.dive) {
        const distM = Number.isFinite(drone.nearest) && drone.nearest >= 0
          ? ' ' + Math.round(drone.nearest * U2M) + 'm' : '';
        active.push({
          tier: 4, kind: 'drone', id: 'drone_dive', severity: 'critical',
          label: '自杀无人机俯冲' + distM,
          action: '急转/爬升甩开或机炮拦截',
          ihadss: 'DRONE DIVE',
          cue: 'drone_dive',
        });
      } else if (drone && drone.warn) {
        active.push({
          tier: 3, kind: 'drone', id: 'drone_lock', severity: 'danger',
          label: '自杀无人机锁定',
          action: '准备急转规避或机炮拦截',
          ihadss: 'DRONE LOCK',
          cue: 'drone_lock',
        });
      }

      if (radarSuppressed && (!sam || (sam.phase === 'idle' && missiles === 0))) {
        active.push({
          tier: 1, kind: 'sam', id: 'sam_suppressed', severity: 'info',
          label: '防空雷达压制',
          action: '防空网致盲，趁机推进',
          ihadss: 'SAM SUPP',
          cue: null,
        });
      }
    }

    active.sort(_tfSort);
    const top = active.length ? active[0] : TF_CLEAR;
    const newLaunch = !!(sam && Number.isFinite(sam.launchN) && sam.launchN > this._lastLaunchN);
    if (sam && Number.isFinite(sam.launchN)) this._lastLaunchN = sam.launchN;

    // B8：同帧并发威胁（如 sam_incoming 与 sam_lock 同时在场）逐条入队——
    // 旧实现只取 top.cue，导弹来袭时被压在下面的 sam_lock 语音被吞。
    // 顶层 cue 仍按旧判据（top.id 变化 + cueCool）走 _pendingCue；其余新出现的活跃
    // 威胁按 active 优先级顺序补入同一队列，consumeCue() 按序弹出。
    if (!hudUnavailable && top.cue) {
      const changed = top.id !== this._lastKey || (top.id === 'sam_incoming' && newLaunch);
      const lastT = this._lastCueAt[top.cue];
      const cooled = lastT == null || (time - lastT) >= this.cueCool || newLaunch;
      if (changed && cooled) {
        this._lastCueAt[top.cue] = time;
        this._pendingCue = {
          cue: top.cue,
          id: top.id,
          tier: top.tier,
          label: top.label,
          action: top.action,
          time,
        };
      }
    }
    if (this._pendingCue) {
      this._cueQueue.push(this._pendingCue);
      this._pendingCue = null;
    }
    // WP4-C4：id 集合双缓冲（prev/next 交换 + 复用对象）；active 条目与 _state 快照
    // 仍按帧新建——快照跨帧不可变是被测试锁定的契约（旧帧快照可跨帧持有比对）。
    const prevIds = this._activeIds;
    const nextIds = this._nextIds || (this._nextIds = Object.create(null));
    for (const k in nextIds) delete nextIds[k];
    for (const a of active) {
      nextIds[a.id] = true;
      if (hudUnavailable || !a.cue || a === top) continue;
      if (prevIds[a.id]) continue;   // 同一威胁持续在场不重复播报
      const lastT = this._lastCueAt[a.cue];
      if (lastT != null && (time - lastT) < this.cueCool) continue;
      this._lastCueAt[a.cue] = time;
      this._cueQueue.push({
        cue: a.cue,
        id: a.id,
        tier: a.tier,
        label: a.label,
        action: a.action,
        time,
      });
    }
    this._activeIds = nextIds;
    this._nextIds = prevIds;
    this._lastKey = top.id;
    this._seq++;
    this._state = {
      top,
      active,
      count: active.length,
      hudUnavailable,
      displayLabel: hudUnavailable ? '---' : top.label,
      displayAction: hudUnavailable ? '' : top.action,
      displayIhadss: hudUnavailable ? '' : top.ihadss,
      seq: this._seq,
      cleared: active.length === 0,
    };
    // v5-g3：每帧热路径（70-combat 每帧调用且不读返回值）不再深拷贝快照；
    // 返回的是本帧新建、此后不再改写的只读快照——调用方不得修改它（需可写副本请用 state()）。
    return this._state;
  }

  consumeCue() {
    // B8：先弹队列（同帧可多条，按优先级顺序）；队列空时退回旧单槽字段。
    if (this._cueQueue && this._cueQueue.length) return this._cueQueue.shift();
    const c = this._pendingCue;
    this._pendingCue = null;
    return c;
  }

  // 每帧热路径零分配只读访问（仅供 HUD/IHADSS 使用；外部断言与调试走 state()）
  peek() { return this._state; }

  state() {
    const s = this._state;
    return {
      top: Object.assign({}, s.top),
      active: s.active.map(x => Object.assign({}, x)),
      count: s.count,
      hudUnavailable: s.hudUnavailable,
      displayLabel: s.displayLabel,
      displayAction: s.displayAction,
      displayIhadss: s.displayIhadss,
      seq: s.seq,
      cleared: s.cleared,
    };
  }
}

HOST.makeThreatFeedback = opts => new ThreatFeedbackModule(opts);
HOST.threatFeedback = new ThreatFeedbackModule();
