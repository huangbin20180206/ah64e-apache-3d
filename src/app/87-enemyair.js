// ============================================================
// 87-enemyair.js — 敌方空中力量 AI（Phase 20-A：A2A 武装直升机编队）
// ============================================================
// 纯逻辑模块（84-samwar 同款纪律）：零 THREE、零 DOM、零 localStorage——
// 全部状态为普通对象与数字，坐标用普通 {x,y,z}，时间由 70-app loop 每帧
// 喂 update(env)。渲染薄层（88-enemyvis，浏览器接线批）只读 state() 把
// 数字同步到 mesh；命中入口 hitTest(pos,dmg,margin) 由 65-weapons 对空
// 链经渲染层桥接调用（pos 为普通对象 {x,y,z}，不要求 THREE.Vector3）。
//
//   编队与状态机（任务 §A 全链）：
//     patrol  —— 绕任务锚点环形巡逻（僚机相位差+高度差跟随长机）
//     search  —— 视距/视锥内发现玩家：0.8s 转向确认（脱离视距即回巡逻）
//     attack  —— 保持 24~32u 攻击站位（僚机侧翼分散），机炮+火箭按节奏
//                 开火；命中概率随距离衰减、随玩家机动稳定度减半——
//                 玩家侧的规避手段是机动（与 SAM 的干扰弹互补）。
//     evade   —— 被玩家持续瞄准（LOCKED_T）或受损超阈：对角侧向蛇形
//                 （两机反向=编队分散），期间仍以半概率还击。
//     withdraw — 弹药耗尽或损伤超阈：向锚点外爬升撤离，出界即退场。
//     down    —— 被击落：killEvent 交消费方计分/坠毁动画（纯逻辑退场）。
//
//   事件（消费后置 null，84 hitPending 同款单槽约定）：
//     hitPending —— 敌机火力命中玩家 {x,y,z,dmg}（70-app 走 _heliDmg 链）
//     killEvent  —— 玩家击落敌机 {i,type:'enemy',label,x,y,z}（计分挂
//                   83-arcade TARGET_SCORES.enemy + ace 成就）
//
//   随机性全部走注入 rng（缺省 _swMulberry32 固定种子——可复现纪律）。
//
// 拓扑：本文件（87）顶层符号不得被低编号模块引用；70-app 经宿主工厂槽
// HOST.makeEnemyAir() 取用（79/80/81/83/84/86 先例）。
// ============================================================

// 参数表（唯一数值源；纯 pytest 期望值与此表同源）
const ENEMYCFG = {
  N: 2,                 // 编队机数
  HP: 8,                // 每机血量（机炮 8 发；地狱火 3 发）
  HIT_R: 2.2,           // 被命中判定半径 u（对机身中心；旋翼尺度放宽）
  SPEED: 12,            // 巡航速度 u/s（低于玩家 FPV 上限 16——追不上满速玩家）
  PATROL_W: 0.10,       // 巡逻角速度 rad/s
  PATROL_R: 30,         // 巡逻半径 u（绕任务锚点）
  PATROL_H: 18,         // 巡逻高度 u
  WING_DH: 2.5,         // 僚机高度差 u（编队立体疏散）
  WING_DPH: 0.6,        // 巡逻相位差 rad
  VISION: 55,           // 索敌视距 u
  VISION_LOSE: 66,      // 失去接触视距（>VISION 宽 20% 防边界抖动）
  FOV: 0.80,            // 索敌视锥半角 rad（巡逻机头向为轴）
  SEARCH_T: 0.8,        // 索敌确认时长 s
  ATK_NEAR: 24, ATK_FAR: 32,   // 攻击站位保持带 u（<近拉远、>远逼近）
  ATK_FLANK: 10,        // 攻击态僚机侧翼偏移 u（编队分散）
  GUN_DMG: 1,           // 敌机机炮单发伤害（×难度 aaDmg，与 AA 单发同量级）
  GUN_RATE: 0.35,       // 机炮开火间隔 s
  GUN_N: 40,            // 机炮弹数（耗尽转火箭打光即撤出条件的一半）
  GUN_HIT_P: 0.22,      // 机炮命中概率（×距离衰减 ×玩家稳定度因子）
  RK_DMG: 3,            // 敌机火箭单发伤害
  RK_RATE: 4.0,         // 火箭开火间隔 s
  RK_N: 4,              // 火箭弹数
  RK_HIT_P: 0.30,       // 火箭命中概率
  P_DIST0: 30,          // 命中概率的距离衰减基准（p_dist = 1-0.5×min(1,d/P_DIST0)：贴脸 1.0 → ≥30u 0.5）
  P_STAB0: 0.5,         // 玩家稳定度因子底（=P_STAB0+(1-P_STAB0)×stability；机动规避收益）
  EVADE_T: 3.5,         // 规避持续时长 s
  EVADE_DMG: 3,         // 受损规避阈值（累计）
  WITHDRAW_DMG: 6,      // 撤出损伤阈值
  EVADE_VY: 5,          // 规避垂直机动速度 u/s
  EVADE_SIN: 6,         // 蛇形频率
  LOCKED_ARC: 0.35,     // 玩家瞄准角窗 rad（|敌-机头夹角|<此值算被瞄准）
  LOCKED_T: 1.2,        // 被持续瞄准触发规避的秒数
  EXIT_R: 70,           // 撤出离场距离（超此值退场）
  CLAMP_R: 60,          // 位置边界（与玩家活动区一致 58+余量）
  MEM_TTL: 12,          // 接触记忆有效时长 s（超时置信度归零→回 patrol）
  MEM_SEARCH_T: 5,      // 记忆搜索最大时长 s（含到达后局部搜索）
  MEM_ARRIVE_R: 6,      // 到达记忆点半径 u（进入局部搜索）
};

// 敌机单元工厂（普通对象，预分配复用——零每帧分配纪律）
function _enemyUnit(i) {
  return {
    i, on: false,               // i=0 长机 / 1 僚机
    x: 0, y: 0, z: 0,           // 位置（世界系普通数）
    hx: 0, hy: 0, hz: 1,        // 机头单位向量
    ang: 0,                     // 巡逻相位
    phase: 'patrol',
    pt: 0,                      // 状态内计时
    hp: ENEMYCFG.HP,
    gunN: ENEMYCFG.GUN_N, rkN: ENEMYCFG.RK_N,
    gunT: 0, rkT: 0,            // 开火节奏钟
    aimT: 0,                   // 被玩家持续瞄准时长
    dmg: 0,                    // 累计受伤（EVADE/WITHDRAW 判定源）
    kills: 0,
    memX: 0, memY: 0, memZ: 0,   // 最后目视/攻击位置（接触记忆，标量预分配）
    memConf: 0,                  // 记忆置信度 0~1（1-超时/TTL，归零即过期）
    memT: -99,                   // 记忆时间戳（模块 _time 系，与 env.dt 同源）
    memOk: false,                // 记忆有效标志
    memSearch: false,            // 当前 search 是否记忆驱动（目视确认=false）
    memPt: 0,                    // 记忆搜索已耗时 s（含局部搜索）
  };
}

class EnemyAirModule {
  constructor(opts = {}) {
    this.units = [_enemyUnit(0), _enemyUnit(1)];
    this.active = false;         // 任务局门控（spawn 置 true）
    this.anchor = { x: 0, z: 42 };   // 巡逻锚（任务锚点；spawn 传入）
    this.bounds = null;
    this.hitPending = null;      // 敌机→玩家命中事件（消费后置 null）
    // opt1（2026-10-20）：killEvent 改为事件队列——同一帧连毁两个时第二个不再被覆盖丢分。
    // 对外语义不变：读 killEvent = 队首（无则 null）；消费方写 null = 出队一个；写对象 = 入队。
    this._kq = [];
    Object.defineProperty(this, 'killEvent', {
      get() { return this._kq.length ? this._kq[0] : null; },
      set(v) { if (v == null) this._kq.shift(); else this._kq.push(v); },
      configurable: true,
    });
    this.fireEvent = null;       // 敌机开火事件（渲染层曳光；消费后置 null）
    this._res = 1;               // 难度抗打击系数缓存（env 喂入）
    this._env = null;            // 上次 env 引用
    this._rng = opts.rng || _swMulberry32(opts.seed || 20260918);
    this.withdrawN = 0;          // 撤离进入计数（单调递增）
    this._time = 0;              // 模块时钟 s（env.dt 累加；记忆时间戳系）
    this._sharedX = 0; this._sharedY = 0; this._sharedZ = 0;  // 双机共享接触区
    this._sharedT = -99; this._sharedOk = false;              // 共享时间戳/有效位
    this._mt = { x: 0, y: 0, z: 0 };   // 记忆目标草稿（复用，零每帧分配）
  }

  get escapedN()   { let n = 0; for (const u of this.units) if (!u.on && u.phase === 'withdraw') n++; return n; }
  get egressingN() { let n = 0; for (const u of this.units) if (u.on && u.phase === 'withdraw') n++; return n; }
  get killableN()  { let n = 0; for (const u of this.units) if (u.on && u.phase !== 'down') n++; return n; }

  // ---------- 任务生命周期：spawn（startMission 调）/ reset（清场调） ----------
  // anchor：巡逻锚点（任务锚=敌方基地方位；由接线层传 baseCenter 侧翼）
  spawn(anchor) {
    this.active = true;
    this.anchor = { x: anchor ? anchor.x : 0, z: anchor ? anchor.z : 42 };
    // 新战区以任务边界和锚点共同限定活动域，旧展示保留原有边界。
    const d = HOST.S && HOST.S._mission && HOST.S._mission.deployment;
    this.bounds = d && d.bounds ? { ...d.bounds } : null;
    this.hitPending = null;
    this._kq.length = 0;          // 清空击落事件队列
    this.fireEvent = null;
    this._time = 0;               // 时钟清零（记忆时间戳系复位）
    this._sharedOk = false; this._sharedT = -99;
    const h = ENEMYCFG.PATROL_H;
    for (const u of this.units) {
      u.on = true;
      u.ang = u.i * ENEMYCFG.WING_DPH;
      const r = this._patrolRadius(u);
      u.x = this.anchor.x + Math.cos(u.ang) * r;
      u.z = this.anchor.z + Math.sin(u.ang) * r;
      u.y = h + u.i * ENEMYCFG.WING_DH;
      if (this.bounds) this._clampPos(u);
      else this._keepAboveGround(u);
      u.phase = 'patrol'; u.pt = 0;
      u.hp = ENEMYCFG.HP; u.dmg = 0; u.kills = 0;
      u.gunN = ENEMYCFG.GUN_N; u.rkN = ENEMYCFG.RK_N;
      u.gunT = -u.i * 0.4; u.rkT = -u.i;   // 僚机错开节奏（编队火力分配）
      u.aimT = 0;
      u._withdrawNoticed = false;
      u.memOk = false; u.memConf = 0; u.memT = -99;   // 接触记忆清空
      u.memSearch = false; u.memPt = 0;
      this._facePatrol(u);
    }
  }
  reset() {
    this.active = false;
    this.hitPending = null;
    this._kq.length = 0;          // 清空击落事件队列
    this.fireEvent = null;
    this._time = 0; this._sharedOk = false; this._sharedT = -99;
    for (const u of this.units) { u.on = false; u.phase = 'patrol'; u.pt = 0; u.aimT = 0; u.memOk = false; u.memConf = 0; u.memSearch = false; u.memPt = 0; }
  }
  _facePatrol(u) {
    // 巡逻机头 = 环切线方向（角速度正向）
    u.hx = -Math.sin(u.ang); u.hy = 0; u.hz = Math.cos(u.ang);
  }
  _faceTo(u, tx, ty, tz) {
    const dx = tx - u.x, dy = ty - u.y, dz = tz - u.z;
    const l = Math.max(1e-4, Math.hypot(dx, dy, dz));
    u.hx = dx / l; u.hy = dy / l; u.hz = dz / l;
  }
  // ---------- 接触记忆与双机共享（标量预分配，零每帧分配） ----------
  // _remember：刷新本机记忆 + 共享接触区（目标区域级共享，各机状态独立）
  _remember(u, hx, hy, hz, env) {
    u.memX = hx; u.memY = hy; u.memZ = hz;
    u.memConf = 1; u.memT = this._time; u.memOk = true;
    if (env.shareContact === false) return;   // 可选关闭共享（缺省开启）
    this._sharedX = hx; this._sharedY = hy; this._sharedZ = hz;
    this._sharedT = this._time; this._sharedOk = true;
  }
  // _memConf：置信度 = 1-超时/TTL；归零即过期（清有效位），时间由模块时钟驱动
  _memConf(u, ttl) {
    if (!u.memOk) return 0;
    const c = 1 - (this._time - u.memT) / ttl;
    if (c <= 0) { u.memOk = false; u.memConf = 0; return 0; }
    u.memConf = c; return c;
  }
  // _memTarget：记忆目标（自身优先、共享兜底）→ 复用 _mt 草稿返回（null=无记忆）
  _memTarget(u, ttl, env) {
    if (this._memConf(u, ttl) > 0) {
      this._mt.x = u.memX; this._mt.y = u.memY; this._mt.z = u.memZ; return this._mt;
    }
    if (env.shareContact !== false && this._sharedOk) {
      const sc = 1 - (this._time - this._sharedT) / ttl;
      if (sc > 0) {
        this._mt.x = this._sharedX; this._mt.y = this._sharedY; this._mt.z = this._sharedZ;
        return this._mt;
      }
      this._sharedOk = false;
    }
    return null;
  }
  // 共享接触置信度（与 _memTarget 同口径；归零清有效位）
  _sharedConf(ttl) {
    if (!this._sharedOk) return 0;
    const sc = 1 - (this._time - this._sharedT) / ttl;
    if (sc <= 0) { this._sharedOk = false; return 0; }
    return sc;
  }
  // _flankFor：攻击侧向——按玩家机头两侧分配（长机牵制侧、僚机反侧大包抄，
  // 两机必分居两侧防重叠）；无 aim 回退固定站位（向后兼容 wing 用例）
  _flankFor(u, env) {
    if (!env.aim) return (u.i === 0 ? 8 : -16);
    const L = this.units[0];
    const cL = env.aim.x * (L.z - env.heli.z) - env.aim.z * (L.x - env.heli.x);
    const sL = cL >= 0 ? 1 : -1;
    return (u.i === 0 ? sL * 8 : -sL * 16);
  }

  // ---------- 主更新（每帧；env 全部只读） ----------
  // env = { dt, heli:{x,y,z}, stability, aim:{x,y,z}|null,  // 玩家机头单位向量
  //         aaRate, aaDmg, res,                              // 难度系数（缺省 1）
  //         shareContact=true, memTTL/memSearchT/memArriveR } // 可选覆盖（缺省见 ENEMYCFG）
  update(env) {
    const dt = env.dt || 0;
    this._env = env;
    this._res = env.res || 1;
    this._time += dt;             // 模块时钟（记忆时间戳/置信度衰减系）
    if (!this.active) return;
    for (const u of this.units) {
      if (!u.on || u.phase === 'down') continue;
      this._updateUnit(u, env, dt);
      this._keepAboveGround(u);
    }
  }

  _updateUnit(u, env, dt) {
    const C = ENEMYCFG;
    const hx = env.heli.x, hy = env.heli.y, hz = env.heli.z;
    const dist = Math.hypot(hx - u.x, hy - u.y, hz - u.z);
    // 索敌与开火共用同一条视线判定：掩体后只能搜索最后接触点，不能
    // 继续刷新玩家实时位置；没有遮挡回调时保持旧版纯逻辑兼容。
    // v5-g3：遮挡射线（地形逐 2u 采样 + 城镇/峡谷）按需求值——超出失联视距的
    // 判定结果从不被使用，直接视为不可见；同帧 _fire 复用本次结果，不再重复投射。
    const visible = u.phase !== 'withdraw' && dist <= C.VISION_LOSE
      && (!env.occluded || !env.occluded(u.x, u.y, u.z, hx, hy, hz));
    u.pt += dt;

    // 被玩家持续瞄准检测（aim=玩家机头单位向量；缺席视为未瞄准）
    let aimed = false;
    if (env.aim && visible) {
      const dx = u.x - hx, dy = u.y - hy, dz = u.z - hz;
      const l = Math.max(1e-4, Math.hypot(dx, dy, dz));
      const dot = (dx * env.aim.x + dy * env.aim.y + dz * env.aim.z) / l;
      if (dot > Math.cos(C.LOCKED_ARC)) aimed = true;
    }
    u.aimT = aimed ? u.aimT + dt : Math.max(0, u.aimT - dt * 2);

    if (u.phase === 'patrol') {
      u.ang += C.PATROL_W * dt;
      const r = this._patrolRadius(u);
      // 从搜索/攻击返回巡逻时以飞行速度接入环线，不能按半径投影瞬移。
      this._advanceToward(u, this.anchor.x + Math.cos(u.ang) * r,
        C.PATROL_H + u.i * C.WING_DH, this.anchor.z + Math.sin(u.ang) * r, dt, false);
      this._facePatrol(u);
      // 索敌：视距 + 视锥（巡逻机头向为轴）——若处于安全期/停机坪停放，保持警戒巡逻不主动攻击
      if (!env.safe && visible && dist < C.VISION) {
        const dx = hx - u.x, dy = hy - u.y, dz = hz - u.z;
        const l = Math.max(1e-4, Math.hypot(dx, dy, dz));
        const dot = (dx * u.hx + dy * u.hy + dz * u.hz) / l;
        if (dot > Math.cos(C.FOV)) {
          u.phase = 'search'; u.pt = 0; u.memSearch = false; u.memPt = 0;
          this._remember(u, hx, hy, hz, env);   // 初见即记（共享接触源）
        }
      }
      return;
    }
    if (u.phase === 'search') {
      if (env.safe) {
        u.ang = Math.atan2(u.z - this.anchor.z, u.x - this.anchor.x);
        u.phase = 'patrol'; u.pt = 0; u.memSearch = false; return;
      }
      if (visible && dist <= C.VISION_LOSE) {
        // 目视确认中：刷新接触记忆，直飞玩家；确认满 SEARCH_T 转攻击
        this._remember(u, hx, hy, hz, env);
        u.memSearch = false; u.memPt = 0;
        this._faceTo(u, hx, hy, hz);
        this._advance(u, dt);
        if (u.pt >= C.SEARCH_T) { u.phase = 'attack'; u.pt = 0; }
        return;
      }
      // 失去目视：飞向记忆位置（自身记忆优先、共享接触兜底），到达后局部搜索，
      // 超时/置信度归零再回 patrol（回前按当前位置反算相位，防瞬移闪现）
      const ttl = env.memTTL || C.MEM_TTL;
      const mT = this._memTarget(u, ttl, env);
      if (!mT) {
        u.ang = Math.atan2(u.z - this.anchor.z, u.x - this.anchor.x);
        u.phase = 'patrol'; u.pt = 0; u.memSearch = false; return;
      }
      if (!u.memSearch) { u.memSearch = true; u.memPt = 0; }
      this._faceTo(u, mT.x, mT.y, mT.z);
      const dM = Math.hypot(mT.x - u.x, mT.y - u.y, mT.z - u.z);
      const arriveR = env.memArriveR || C.MEM_ARRIVE_R;
      if (dM > arriveR) {
        this._advanceToward(u, mT.x, mT.y, mT.z, dt);
      } else {
        // 局部搜索：绕记忆点慢速环绕（两机反向=扩大覆盖），机头朝向记忆点
        const ox = u.x - mT.x, oz = u.z - mT.z;
        const ol = Math.max(1e-4, Math.hypot(ox, oz));
        const sgn = u.i === 0 ? 1 : -1;
        u.x += (-oz / ol) * sgn * C.SPEED * dt * 0.35;
        u.z += (ox / ol) * sgn * C.SPEED * dt * 0.35;
        this._clampPos(u);
      }
      u.memPt += dt;
      const searchT = env.memSearchT || C.MEM_SEARCH_T;
      // 超时或目标置信度归零（自身/共享谁提供目标看谁）→ 回 patrol
      const tConf = u.memOk ? u.memConf : this._sharedConf(ttl);
      if (u.memPt >= searchT || tConf <= 0) {
        u.ang = Math.atan2(u.z - this.anchor.z, u.x - this.anchor.x);
        u.phase = 'patrol'; u.pt = 0; u.memSearch = false; u.memOk = false; u.memConf = 0;
      }
      return;
    }
    if (u.phase === 'attack') {
      if (env.safe) {
        u.ang = Math.atan2(u.z - this.anchor.z, u.x - this.anchor.x);
        u.phase = 'patrol'; u.pt = 0; return;
      }
      if (!visible || dist > C.VISION_LOSE) {
        // 失去目视：转记忆搜索（位置连续，下帧 search 分支飞向记忆点）
        u.phase = 'search'; u.pt = 0; u.memSearch = true; u.memPt = 0;
        return;
      }
      this._remember(u, hx, hy, hz, env);   // 攻击中持续刷新接触记忆
      // 双机协同：一侧牵制、另一侧翼进入——侧向按玩家机头两侧分配
      //（长机牵制侧、僚机反侧大包抄；无 aim 回退固定站位，保证向后兼容）
      const dx = hx - u.x, dy = hy - u.y, dz = hz - u.z;
      const l = Math.max(1e-4, Math.hypot(dx, dy, dz));
      const sgn = dist > C.ATK_FAR ? 1 : dist < C.ATK_NEAR ? -1 : 0;
      const flank = this._flankFor(u, env);
      const hold = (C.ATK_NEAR + C.ATK_FAR) * 0.5;
      const tx = hx - dx / l * hold - dz / l * flank;
      const tz = hz - dz / l * hold + dx / l * flank;
      const ty = hy + (u.i === 0 ? 2 : 4.5);
      this._faceTo(u, hx, hy, hz);
      if (sgn !== 0) this._advanceToward(u, tx, ty, tz, dt);
      else if (env.aim && u.i === 1) {
        // 在带悬停：长机牵制不动；两机同处机头一侧时僚机向轴对称点漂移换侧
        //（等距镜像，确定性换侧；已分居两侧则悬停，保持火力节奏稳定）
        const o = this.units[0];
        const Cu = env.aim.x * (u.z - hz) - env.aim.z * (u.x - hx);
        const Co = env.aim.x * (o.z - hz) - env.aim.z * (o.x - hx);
        if (Cu * Co >= 0) {
          const vx = u.x - hx, vz = u.z - hz;
          const al = Math.max(1e-4, Math.hypot(env.aim.x, env.aim.z));
          const axn = env.aim.x / al, azn = env.aim.z / al;
          const dot = vx * axn + vz * azn;
          this._advanceToward(u, hx + (2 * dot * axn - vx), u.y, hz + (2 * dot * azn - vz), dt);
        }
      }
      this._fire(u, env, dist, 1, visible);   // 本帧位移 ≤SPEED·dt，与 dist 同口径沿用帧首视线
      // 转移：受损超阈/被持续锁定 → 规避；弹药耗尽或重损 → 撤出
      if (u.dmg >= C.WITHDRAW_DMG || (u.gunN <= 0 && u.rkN <= 0)) {
        u.phase = 'withdraw'; u.pt = 0; this.withdrawN++;
        this.withdrawEvent = { i: u.i, label: u.label || '敌武装直升机' };
        return;
      }
      if (u.dmg >= C.EVADE_DMG || u.aimT >= C.LOCKED_T) { u.phase = 'evade'; u.pt = 0; }
      return;
    }
    if (u.phase === 'evade') {
      if (env.safe) {
        u.ang = Math.atan2(u.z - this.anchor.z, u.x - this.anchor.x);
        u.phase = 'patrol'; u.pt = 0; return;
      }
      // 超低空地貌突防（NOE战术）：快速下压高度贴地飞行，加大横向蛇形机动甩开导引线
      const dx = hx - u.x, dz = hz - u.z;
      const l = Math.max(1e-4, Math.hypot(dx, dz));
      const px = -dz / l, pz = dx / l;
      const sgn = u.i === 0 ? 1 : -1;
      const w = Math.sin(u.pt * C.EVADE_SIN);
      u.x += px * sgn * C.SPEED * dt * 0.95;
      u.z += pz * sgn * C.SPEED * dt * 0.95;
      const noeAlt = 6.0 + u.i * 2.5;
      u.y += (noeAlt - u.y) * Math.min(1, dt * 2.2) + w * 1.6 * dt;
      u.y = Math.max(4, Math.min(40, u.y));
      this._clampPos(u);
      this._faceTo(u, hx, hy, hz);
      this._fire(u, env, dist, 0.5);          // 规避中仍以半概率还击（威胁性）
      if (visible && dist <= C.VISION_LOSE) this._remember(u, hx, hy, hz, env);
      if (u.pt >= C.EVADE_T) {
        if (u.dmg >= C.WITHDRAW_DMG || (u.gunN <= 0 && u.rkN <= 0)) {
          u.phase = 'withdraw'; this.withdrawN++;
          this.withdrawEvent = { i: u.i, label: u.label || '敌武装直升机' };
        }
        else if (dist > C.VISION_LOSE) { u.phase = 'search'; u.memSearch = true; u.memPt = 0; }
        else { u.phase = 'attack'; }
        u.pt = 0;
      }
      return;
    }
    if (u.phase === 'withdraw') {
      // 撤离：背对锚点外爬升，出界退场（不再回来——本局威胁解除）
      const ax = u.x - this.anchor.x, az = u.z - this.anchor.z;
      const l = Math.max(1e-4, Math.hypot(ax, az));
      u.x += ax / l * C.SPEED * dt;
      u.z += az / l * C.SPEED * dt;
      u.y = Math.min(45, u.y + 6 * dt);
      u.hx = ax / l; u.hy = 0.15; u.hz = az / l;
      const hl = Math.max(1e-4, Math.hypot(u.hx, u.hy, u.hz));
      u.hx /= hl; u.hy /= hl; u.hz /= hl;
      const dA = Math.hypot(u.x - this.anchor.x, u.z - this.anchor.z);
      if (dA > C.EXIT_R) u.on = false;
      const b = this.bounds;
      if (b && (u.x < b.minX || u.x > b.maxX || u.z < b.minZ || u.z > b.maxZ)) u.on = false;
      return;
    }
  }

  _patrolRadius(u) {
    const r = ENEMYCFG.PATROL_R + u.i * 4;
    if (!this.bounds) return r;
    const b = this.bounds, a = this.anchor;
    return Math.max(0, Math.min(r, a.x - b.minX, b.maxX - a.x, a.z - b.minZ, b.maxZ - a.z));
  }
  _clampPos(u) {
    if (this.bounds) {
      const r = Math.max(ENEMYCFG.EXIT_R + 20, ENEMYCFG.PATROL_R + 24);
      const b = this.bounds;
      const minX = Math.max(b.minX, this.anchor.x - r), maxX = Math.min(b.maxX, this.anchor.x + r);
      const minZ = Math.max(b.minZ, this.anchor.z - r), maxZ = Math.min(b.maxZ, this.anchor.z + r);
      u.x = Math.max(minX, Math.min(maxX, u.x));
      u.z = Math.max(minZ, Math.min(maxZ, u.z));
      this._keepAboveGround(u);
      return;
    }
    // 基地锚点外推（BASE_C.z=75 / endless=80）时按真实活动域(160u)限幅，防 search/attack/evade 瞬间拉回 60u 造成闪烁瞬移
    const r = (Math.abs(this.anchor.x) > 45 || Math.abs(this.anchor.z) > 45)
      ? Math.max(160, Math.hypot(this.anchor.x, this.anchor.z) + ENEMYCFG.PATROL_R + 20)
      : ENEMYCFG.CLAMP_R;
    u.x = Math.max(-r, Math.min(r, u.x));
    u.z = Math.max(-r, Math.min(r, u.z));
    this._keepAboveGround(u);
  }
  _keepAboveGround(u) {
    if (!HOST.groundHeightAt) return;
    const h = HOST.groundHeightAt(u.x, u.z);
    if (Number.isFinite(h)) u.y = Math.max(u.y, h + 4);
  }
  _advance(u, dt) { this._advanceToward(u, u.x + u.hx * 8, u.y + u.hy * 8, u.z + u.hz * 8, dt); }
  _advanceToward(u, tx, ty, tz, dt, clampPosition = true) {
    const dx = tx - u.x, dy = ty - u.y, dz = tz - u.z;
    const l = Math.max(1e-4, Math.hypot(dx, dy, dz));
    const s = Math.min(l, ENEMYCFG.SPEED * dt);
    u.x += dx / l * s; u.y += dy / l * s; u.z += dz / l * s;
    if (clampPosition || this.bounds) this._clampPos(u);
  }

  // 开火（rateMul：attack=1 / evade=0.5）：先检查地形/城镇建筑视线遮挡，避免穿山透射
  _fire(u, env, dist, rateMul, visible) {
    if (env.safe) return;   // 若玩家在地面或处于安全期，敌机不得开火或消耗弹药
    const C = ENEMYCFG;
    if (dist > C.VISION_LOSE) return;
    // 视线：attack 传入帧首判定（与 dist 同口径）；evade 横移幅度大，未传则按当前位置重测。
    const vis = (visible === true || visible === false) ? visible
      : !(env.occluded && env.occluded(u.x, u.y, u.z, env.heli.x, env.heli.y, env.heli.z));
    if (!vis) return;
    const aaRate = env.aaRate || 1;
    // 本地修补 2026-10-30：距离衰减方向调正：贴脸 1.0 → P_DIST0 外 0.5
    const pDist = 1 - 0.5 * Math.min(1, dist / C.P_DIST0);
    const pStab = C.P_STAB0 + (1 - C.P_STAB0) * Math.max(0, Math.min(1, env.stability == null ? 1 : env.stability));
    const aaDmg = env.aaDmg || 1;
    u.gunT += (env.dt || 0) * rateMul * aaRate;
    u.rkT += (env.dt || 0) * rateMul * aaRate;
    if (u.gunN > 0 && u.gunT >= C.GUN_RATE) {
      u.gunT = 0; u.gunN--;
      const hit = this._rng() < C.GUN_HIT_P * pDist * pStab;
      // 开火事件（渲染层曳光/枪口焰视觉；单槽——两机同帧开火概率极低，
      // 视觉层丢一帧曳光无感，84 hitPending 同款约定）
      this.fireEvent = { i: u.i, x: u.x, y: u.y, z: u.z, hit, big: false };
      if (hit) this._hitPlayer(env, C.GUN_DMG * aaDmg, u);
    }
    if (u.rkN > 0 && u.rkT >= C.RK_RATE) {
      u.rkT = 0; u.rkN--;
      const hit = this._rng() < C.RK_HIT_P * pDist * pStab;
      this.fireEvent = { i: u.i, x: u.x, y: u.y, z: u.z, hit, big: true };
      if (hit) this._hitPlayer(env, C.RK_DMG * aaDmg, u);
    }
  }
  // u（可选）= 开火敌机：附带开火位 sx/sy/sz，供受击来向弧与死因分析（不消耗 rng，确定性不变）
  _hitPlayer(env, dmg, u) {
    // 单槽事件（84 hitPending 同款约定）：同帧双机命中的后发覆盖先发——
    // 命中频率 ≤2/s 量级，覆盖窗口可忽略（REPORT 已声明）
    this.hitPending = {
      x: env.heli.x + (this._rng() - 0.5) * 2,
      y: env.heli.y + (this._rng() - 0.5),
      z: env.heli.z + (this._rng() - 0.5) * 2,
      dmg: Math.round(dmg * 100) / 100,
      sx: u ? u.x : undefined, sy: u ? u.y : undefined, sz: u ? u.z : undefined,
    };
  }

  // ---------- 玩家武器命中入口（渲染层桥接 65-weapons 对空链） ----------
  // pos：普通对象 {x,y,z}（Vector3 也可——只读三个分量）；dmg：武器威力；
  // margin：判定余量（与 airtargets.hitTest 同语义）。命中扣 hp/累加 dmg，
  // 击落产 killEvent（type='enemy'——83-arcade 计分与 ace 成就判定源）。
  hitTest(pos, dmg, margin = 0) {
    if (!this.active) return null;
    for (const u of this.units) {
      if (!u.on || u.phase === 'down') continue;
      const d = Math.hypot(pos.x - u.x, pos.y - u.y, pos.z - u.z);
      if (d > ENEMYCFG.HIT_R + margin) continue;
      const eff = (dmg || 0) / (this._res || 1);   // 难度抗打击（res 大更耐打）
      u.hp -= eff; u.dmg += eff;
      if (u.hp <= 0) {
        u.phase = 'down'; u.on = false;
        this.killEvent = { i: u.i, type: 'enemy', label: '敌方武装直升机', x: u.x, y: u.y, z: u.z };
      } else if (u.phase === 'patrol') {
        // v5-g3：巡逻机被视锥外/掩体后的火力命中时不能继续若无其事地绕圈——
        // 以中弹时刻的玩家位置作为接触记忆转入记忆搜索（飞向火力来向）；
        // 真正开火仍要等 search 分支重新目视确认，掩体脱战语义不变。
        const e = this._env;
        if (e && e.heli && !e.safe) {
          u.phase = 'search'; u.pt = 0; u.memSearch = true; u.memPt = 0;
          this._remember(u, e.heli.x, e.heli.y, e.heli.z, e);
        }
      }
      return u;
    }
    return null;
  }

  // 只读遥测（__dbg.enemyAir.state()；测试断言一律读此状态源，不解析截图）
  // v5-polish：威胁反馈（97-threatfeedback evaluate）每帧只读的轻量视图——复用视图对象与
  // 单机条目，不做 toFixed、不建新数组；只带 evaluate 读取的 on/phase/memSearch/memOk。
  // 返回值只在本帧有效，调用方不得持有或修改；完整快照请用 state()。
  threatView() {
    const v = this._tv || (this._tv = { units: [] });
    const arr = v.units;
    let n = 0;
    for (const u of this.units) {
      if (!u.on) continue;   // evaluate 只看在场单位（state() 额外列出的 down 单位 on=false，会被跳过）
      const o = arr[n] || (arr[n] = { on: true, phase: '', memSearch: false, memOk: false });
      o.on = true; o.phase = u.phase; o.memSearch = !!u.memSearch; o.memOk = !!u.memOk;
      n++;
    }
    arr.length = n;
    return v;
  }
  state() {
    let live = 0, attacking = 0;
    const arr = [];
    for (const u of this.units) {
      if (!u.on && u.phase !== 'down') continue;
      arr.push({
        i: u.i, on: u.on, phase: u.phase, hp: +u.hp.toFixed(2),
        x: +u.x.toFixed(1), y: +u.y.toFixed(1), z: +u.z.toFixed(1),
        gunN: u.gunN, rkN: u.rkN, dmg: +u.dmg.toFixed(2),
        memOk: !!u.memOk, memConf: +(u.memConf || 0).toFixed(2), memSearch: !!u.memSearch,
        memX: +u.memX.toFixed(1), memY: +u.memY.toFixed(1), memZ: +u.memZ.toFixed(1),
      });
      if (u.on) { live++; if (u.phase === 'attack' || u.phase === 'evade') attacking++; }
    }
    return { active: this.active, live, attacking, units: arr,
      hitPending: !!this.hitPending, killEvent: !!this.killEvent,
      sharedOk: !!this._sharedOk,
      escaped: this.escapedN, egressing: this.egressingN, killable: this.killableN,
      withdrawN: this.withdrawN };
  }
}

// 经 HOST 注册工厂——70-app（低编号）不得反向引用 87 的构造器（拓扑硬规则），
// 经宿主槽位取用（与 79/80/81/83/84/86 同款模式）。
HOST.makeEnemyAir = (opts) => new EnemyAirModule(opts);
