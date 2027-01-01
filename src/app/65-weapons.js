// ============================================================
// 65-weapons.js — WeaponRig 武器运行时状态机
// ============================================================
// 2026-11-08 P2-2：贴图工厂与常量已拆到 64-weapontex.js（见模块契约）。
// ============================================================

// v6-g2：空中锁定类型（每发机炮/地狱火判定用；旧实现每发新建数组字面量）
const _W_AIR_TYPES = new Set(['drone', 'balloon', 'plane', 'enemy']);
// v8-g2：弹体尾烟 / 命中火花 / 触地尘的烟团参数常量化。旧实现每次调用 _puff 都新建
// 选项对象（火箭尾烟每弹每帧 1–4 个，齐射 24 弹时每帧数十个短命对象）；_puff 只读选项，
// 冻结后共享，参数与旧字面量逐项相同。爆炸等按威力缩放的参数仍按次构造。
const _WP_RK_SMOKE = Object.freeze({ color: 0xd8dde0, s0: 0.06, s1: 0.55, life: 0.55, base: 0.38 });
const _WP_RK_FLAME = Object.freeze({ color: 0xffb15a, s0: 0.06, s1: 0.2, life: 0.12, base: 0.8, add: true });
const _WP_HF_SMOKE = Object.freeze({ color: 0xcfd6da, s0: 0.06, s1: 0.5, life: 0.6, base: 0.30 });
const _WP_HF_FLAME = Object.freeze({ color: 0xffb15a, s0: 0.10, s1: 0.28, life: 0.18, base: 0.85, add: true });
const _WP_GUN_AIR_HIT = Object.freeze({ color: 0xffe9a8, s0: 0.12, s1: 0.5, life: 0.16, base: 0.85, add: true });
const _WP_GUN_ENEMY_HIT = Object.freeze({ color: 0xffe9a8, s0: 0.14, s1: 0.55, life: 0.16, base: 0.85, add: true });
const _WP_GUN_BARREL_HIT = Object.freeze({ color: 0xffb054, s0: 0.20, s1: 0.85, life: 0.22, base: 0.9, add: true });
const _WP_GUN_SOFT_FLASH = Object.freeze({ color: 0xffd28a, s0: 0.10, s1: 0.42, life: 0.15, base: 0.85, add: true });
const _WP_GUN_SOFT_DUST = Object.freeze({ color: 0x9a8f7c, s0: 0.12, s1: 0.45, life: 0.25, base: 0.4 });
const _WP_GUN_TANK_SMOKE = Object.freeze({ color: 0x5a554e, s0: 0.10, s1: 0.35, life: 0.22, base: 0.45 });
const _WP_GUN_GROUND_A = Object.freeze({ color: 0xa49277, s0: 0.16, s1: 0.72, life: 0.38, base: 0.42, rise: 0.38 });
const _WP_GUN_GROUND_B = Object.freeze({ color: 0x86745c, s0: 0.10, s1: 0.48, life: 0.26, base: 0.35, rise: 0.24 });
const _WP_RK_AIR_HIT = Object.freeze({ color: 0xffe9a8, s0: 0.2, s1: 0.8, life: 0.2, base: 0.9, add: true });
const _WP_RK_ENEMY_HIT = Object.freeze({ color: 0xffe9a8, s0: 0.25, s1: 0.9, life: 0.22, base: 0.9, add: true });
const _WP_RK_GROUND_A = Object.freeze({ color: 0x9a8f7c, s0: 0.3, s1: 1.7, life: 0.8, base: 0.55, rise: 0.6 });
const _WP_RK_GROUND_B = Object.freeze({ color: 0xc9b896, s0: 0.15, s1: 0.6, life: 0.4, base: 0.5, rise: 0.8 });
const _WP_GUN_TANK_SPARK = Object.freeze({ color: 0xfff0aa, s0: 0.08, s1: 0.38, life: 0.12, base: 0.98, add: true });
const _WP_GUN_TANK_EMBER = Object.freeze({ color: 0xff8c20, s0: 0.06, s1: 0.28, life: 0.16, base: 0.9, add: true });
// 地狱火导引每帧的视线终点（旧实现每弹每帧新建 {x,y,z}）
const _WP_SIGHT = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };

function weaponReadiness(weapon, out) {
  const result = out || {};
  result.weapon = weapon;
  let state = 'ready', reason = '武器就绪', action = '可立即发射';
  if (weapon === 'gun') {
    if (!this.barrel || !this.barrel.visible) { state = 'unmounted'; reason = '未挂载机炮'; action = '检查任务挂载配置'; }
    else if (this.gunAmmo <= 0) { state = 'empty'; reason = '机炮弹药耗尽'; action = HOST.weaponReloadHint ? HOST.weaponReloadHint() : '前往补给点装填'; }
    else if (this._jam) { state = 'jammed'; reason = '机炮卡壳'; action = '执行机炮上膛'; }
  } else if (weapon === 'rk') {
    if (!this.pod || !this.pod.visible) { state = 'unmounted'; reason = '未挂载火箭巢'; action = '检查任务挂载配置'; }
    else if (this.rocketAmmo <= 0) { state = 'empty'; reason = '火箭弹药耗尽'; action = HOST.weaponReloadHint ? HOST.weaponReloadHint() : '前往补给点装填'; }
  } else if (weapon === 'hf') {
    {
      let present = false, available = false;
      for (const node of this.hfList) {
        if (node.visible || this.launched.has(node)) present = true;
        if (node.visible && !this.launched.has(node)) available = true;
      }
      if (!present) { state = 'unmounted'; reason = '未挂载地狱火'; action = '检查任务挂载配置'; }
      else if (this.hfAmmo <= 0 || !available) { state = 'empty'; reason = '地狱火弹药耗尽'; action = HOST.weaponReloadHint ? HOST.weaponReloadHint() : '前往补给点装填'; }
      else if (this._hfOff) {
        state = 'offline'; reason = '地狱火系统离线';
        const mission = HOST.S && HOST.S._mission;
        action = mission && mission.variant === 'limited_ammo'
          ? '本任务无法维修，切换可用武器'
          : (HOST.S && HOST.S.app === 'show' && !mission ? '使用机务面板检修或切换可用武器' : '返场检修武器系统');
      }
    }
  } else {
    state = 'offline'; reason = '未知武器'; action = '检查武器配置';
  }
  result.state = state; result.reason = reason; result.action = action;
  return result;
}

function emitTerrainOutcome(weapon, at) {
  if (weapon === 'gun') {
    const times = this._terrainGunOutcomeTimes || (this._terrainGunOutcomeTimes = []);
    while (times.length && at - times[0] >= 1) times.shift();
    if (times.length >= 2 || (times.length && at - times[times.length - 1] < .5)) return false;
    times.push(at);
  }
  if (this.onShotOutcome) this.onShotOutcome({ weapon, kind: 'terrain-blocked', at });
  return true;
}

class WeaponRig {
  constructor(scene, apache) {
    this.apache = apache;
    this.scene = scene;
    this._initImpactFx();
    this._initRicochetFx();
    this.retainImpacts = false;
    this.persistent = null;
    this.gunAmmo = GUN.AMMO;
    this.hfAmmo = 8;
    this.rocketAmmo = ROCKET.AMMO;
    // 任务简报/结算只禁止实际发射，不抹掉键盘、面板、触屏或手柄的持有状态。
    // 这样遮挡层关闭后同一次物理按压仍能按既有输入语义结束，而不会被逐帧清键。
    this._fireBlocked = false;
    this._triggers = HOST.makeHeldInputs(['gun', 'rocket']);
    this.gunOn = false;            // 扳机（按住连发）
    this.rocketOn = false;         // 火箭扳机（按住连发，左右巢交替）
    this.launched = new Set();     // 已离架的地狱火节点
    this.onToast = null;           // 提示回调（由 app 注入）
    this.onSfx = null;             // 武器/命中音效回调（由 app 注入 → RotorAudio.playSfx）
    this.onHitMark = null;         // 有效命中回调（FPV 十字线收缩闪白）
    this.onRicochet = null;        // 跳弹反馈（HUD/声音/火花，由 app 注入）
    this._ricochetCount = 0;
    this._lastHitKind = '';
    this.onAmmo = null;            // 弹药变化回调
    this.onShot = null;            // 实际扣弹事件（装填不触发，用于任务累计用弹）
    this.onShotOutcome = null;     // 弹体真实终止反馈
    this.onEffectiveHit = null;    // 非地面目标直接命中（地面沿 targets.onHitFx 统计）
    this.onExplosionImpact = null; // 2026-12-15：分级震屏/近爆气浪/受控顿帧回调

    // v6-g2：机炮弹速唯一真源（曳光推进与 46-fpview IHADSS 提前量环共用；
    // phys1：M230 炮口初速 805m/s ≈ 355u/s）
    this.gunVel = 355;
    this._gt = 0;                  // 机炮发射计时
    this._kick = 0;                // 炮管后坐量
    this.glow = makeGlowTex();
    this.smokeTex = makeSmokeTex();   // E3 浓烟柱专用：宽而软的团状烟（glow 贴图核心太集中，暗烟几乎看不见）
    this.targets = null;           // TargetRange 引用（app 注入，null=无靶场）

    // 炮口（机体局部坐标；机头朝 +Z，模型 1u ≈ 2m）
    this.muzzle = new THREE.Vector3(0.04, 0.46, 3.70);
    // 炮管节点（后坐动画）
    this.barrel = apache.get('Cylinder.014');
    // 8 枚地狱火挂架节点（按挂位顺序轮流发射）
    this.hfList = apache.hellfire.slice();
    // 火箭巢 ×2（左右各一；坐标为已含 MODEL_LIFT 的世界系，
    // 实测 Cube007_1：X ±1.15~1.556，Y 0.65~0.94，Z 前脸 2.06）
    this.pod = apache.rocketPods[0] || null;
    this.rkMuzzles = [new THREE.Vector3(-1.31, 0.79, 2.06), new THREE.Vector3(1.31, 0.79, 2.06)];

    // ---- 曳光弹池（建模实体：铜壳弹身 + 风帽 + 尾部燃烧的曳光管）----
    // 旧实现是一张贴地加色平面；30mm HEI 弹改为真实几何——
    // 弹体沿 +Z（风帽朝前），尾部曳光管用不受光照的亮橙色表现燃烧
    this.tracers = [];
    const tg = {
      body: new THREE.CylinderGeometry(0.020, 0.020, 0.46, 6),
      tip: new THREE.ConeGeometry(0.020, 0.10, 6),
      burn: new THREE.CylinderGeometry(0.027, 0.032, 0.30, 6),   // 曳光管略粗（燃烧辉光感）
    };
    const tmat = {
      body: new THREE.MeshStandardMaterial({ color: 0x8a6a35, roughness: 0.35, metalness: 0.6 }),
      tip: new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.3, metalness: 0.4 }),
      burn: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.4, 0.45) }),     // 曳光火焰不受光照（HDR 激发 Bloom 辉光）
    };
    for (let i = 0; i < 20; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(tg.body, tmat.body);
      body.rotation.x = PI / 2;
      const tip = new THREE.Mesh(tg.tip, tmat.tip);
      tip.rotation.x = PI / 2;
      tip.position.z = 0.28;
      const burn = new THREE.Mesh(tg.burn, tmat.burn);
      burn.rotation.x = PI / 2;
      burn.position.z = -0.30;
      g.add(body, tip, burn);
      g.visible = false; g.renderOrder = 8;
      this.scene.add(g);
      this.tracers.push({ m: g, life: 0, dir: new THREE.Vector3(), vel: 0 });
    }

    // ---- 炮口焰池（两张十字交叉的柔光片）----
    this.flashes = [];
    const fg = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({
        map: this.glow, color: new THREE.Color(2.4, 1.8, 1.1), transparent: true, opacity: 0, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      m.visible = false; m.renderOrder = 9;
      this.scene.add(m);
      this.flashes.push({ m, life: 0, len: 0.5 });
    }

    // ---- 烟尘池（尾烟 / 加力焰 / 起飞扬尘）----
    this._initPuffPool();

    // ---- 飞行中的地狱火 ----
    this.flying = [];

    // ---- 飞行中的 Hydra 70 火箭 ----
    // 弹体小、速度快、带轻微弹道下坠，用对象池循环复用
    this.rockets = [];
    const rkGeo = {
      body: new THREE.CylinderGeometry(0.035, 0.035, 0.55, 8),
      nose: new THREE.ConeGeometry(0.035, 0.12, 8),
      fin: new THREE.BoxGeometry(0.14, 0.008, 0.16),
    };
    const rkMat = {
      body: new THREE.MeshStandardMaterial({ color: 0x9aa08f, roughness: 0.55, metalness: 0.1 }),
      nose: new THREE.MeshStandardMaterial({ color: 0x4c5148, roughness: 0.4 }),
      fin: new THREE.MeshStandardMaterial({ color: 0x4c5148, roughness: 0.5 }),
    };
    for (let i = 0; i < 24; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(rkGeo.body, rkMat.body);
      body.rotation.x = PI / 2;
      const nose = new THREE.Mesh(rkGeo.nose, rkMat.nose);
      nose.rotation.x = PI / 2;
      nose.position.z = 0.34;
      // 尾翼十字
      const f1 = new THREE.Mesh(rkGeo.fin, rkMat.fin);
      const f2 = new THREE.Mesh(rkGeo.fin, rkMat.fin);
      f2.rotation.z = PI / 2;
      f1.position.z = f2.position.z = -0.18;
      g.add(body, nose, f1, f2);
      g.visible = false;
      this.scene.add(g);
      this.rockets.push({ g, life: 0, vel: 0, dir: new THREE.Vector3(), spin: 0, smoke: 0 });
    }
    this._rkT = 0;
    this._rkSide = 0;

    // ---- 地狱火弹体共享模板（避免每次发射都建/销毁几何与材质）----
    this.hfGeo = {
      body: new THREE.CylinderGeometry(0.062, 0.062, 0.92, 10),
      nose: new THREE.ConeGeometry(0.062, 0.22, 10),
      fin: new THREE.BoxGeometry(0.005, 0.20, 0.26),    // 尾部舵翼（X 形布局）
      wing: new THREE.BoxGeometry(0.004, 0.34, 0.15),   // 中段弹翼（离架展开）
    };
    this.hfMat = {
      body: new THREE.MeshStandardMaterial({ color: 0x2a2d30, roughness: 0.45, metalness: 0.15 }),
      nose: new THREE.MeshStandardMaterial({ color: 0x565b60, roughness: 0.3 }),
      fin: new THREE.MeshStandardMaterial({ color: 0x3a3e42, roughness: 0.4 }),
      wing: new THREE.MeshStandardMaterial({ color: 0x3a3e42, roughness: 0.4 }),
    };

    // ---- 破片池（爆炸抛射的实体碎块，落地停留片刻再消隐）----
    this.frags = [];
    const frGeo = new THREE.BoxGeometry(0.14, 0.10, 0.18);
    const frMat = new THREE.MeshStandardMaterial({ color: 0x2b2620, roughness: 0.9 });
    // phys2：真实重力下碎块滞空更久（4~16 米/秒抛出要 1~3 秒才落地），寿命加长 → 池 14→24 防连发火箭时抢光
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(frGeo, frMat);
      m.visible = false;
      this.scene.add(m);
      this.frags.push({ m, v: new THREE.Vector3(), w: new THREE.Vector3(), t: 0, life: 0 });
    }

    // ---- 冲击波环池（大威力爆炸的贴地扩张气浪圈）----
    this.shocks = [];
    // vis1 2026-10-23：旧版是实心奶白细环（近看像画上去的白圈）。改为软边尘土环：
    // 径向渐变贴图（内淡→外缘最浓→外沿消散）+ 土黄色，读作冲击波掀起的一圈尘土。
    const shCv = document.createElement('canvas'); shCv.width = shCv.height = 128;
    {
      const c2 = shCv.getContext('2d'), gr = c2.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.10)');
      gr.addColorStop(0.82, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.9, 'rgba(255,255,255,0.55)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      c2.fillStyle = gr; c2.fillRect(0, 0, 128, 128);
    }
    const shTex = new THREE.CanvasTexture(shCv);
    const shGeo = new THREE.PlaneGeometry(2, 2);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(shGeo, new THREE.MeshBasicMaterial({ map: shTex,
        color: 0xb8a483, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
      m.rotation.x = -PI / 2;
      m.visible = false; m.renderOrder = 9;
      this.scene.add(m);
      this.shocks.push({ m, t: 0 });
    }

    // ---- 空中打击目标（由 70-app 注入 AirTargets 实例）----
    this.airTargets = null;
  }

  // 反射曳光独立池：入射弹立即消失，反射弹继续飞，不会复用原弹对象造成“隐形反转”。
  // 各输入设备只释放自己的扳机；旧的 false 赋值仍是安全总释放。
  get gunOn() { return this._triggers.state.gun; }
  set gunOn(on) { if (on) this._triggers.set('direct', 'gun', true); else this._triggers.clearKey('gun'); }
  get rocketOn() { return this._triggers.state.rocket; }
  set rocketOn(on) { if (on) this._triggers.set('direct', 'rocket', true); else this._triggers.clearKey('rocket'); }
  setTrigger(source, weapon, on) { this._triggers.set(source, weapon, on); }
  weaponReadiness(weapon, out) { return weaponReadiness.call(this, weapon, out); }
  isFireBlocked() {
    const mission = typeof HOST !== 'undefined' && HOST.S && HOST.S._mission;
    return !!this._fireBlocked
      || !!(mission && (mission.phase === 'briefing' || mission.frozen));
  }

  // 弹尽判定必须等仍能造成伤害的弹体落定；烟、碎片与跳弹尾迹不延长任务。
  hasPendingDamage() {
    for (const t of this.tracers) if (t.m.visible && t.life > 0) return true;
    for (const r of this.rockets) if (r.g.visible && r.life > 0) return true;
    for (const f of this.flying) if (f.t <= 5.2) return true;
    return false;
  }

  _initRicochetFx() {
    this.ricochetTracers = [];
    const geo = new THREE.CylinderGeometry(0.022, 0.022, 0.7, 6);
    geo.rotateX(PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.1, 0.65),
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.visible = false; m.renderOrder = 8;
      this.scene.add(m);
      this.ricochetTracers.push({ m, dir: new THREE.Vector3(), t: 0, life: 0, reflected: true });
    }
  }

  ricochet(pos, dir) {
    if (!dir || !pos) return;
    this._ricochetCount = (this._ricochetCount || 0) + 1;
    this._lastHitKind = 'ricochet';
    for (const r of this.ricochetTracers) {
      if (r.m.visible) continue;
      r.m.visible = true; r.m.position.copy(pos);
      r.dir.set(-dir.x, -dir.y, -dir.z).normalize();
      r.m.quaternion.setFromUnitVectors(HF_FWD, r.dir);
      r.t = 0; r.life = 0.22;
      break;
    }
    for (let i = 0; i < 6; i++) {
      const a = rnd(TAU), len = 0.12 + rnd(0.2);
      this._puff(pos.x, pos.y, pos.z,
        { color: i % 2 ? 0xfff2b0 : 0xff9b32, s0: 0.05, s1: len, life: 0.12 + rnd(0.12), base: 1, add: true, hdr: 1.5 });
    }
    if (this.onRicochet) this.onRicochet(pos);
    if (this.onBattlefieldRumble) this.onBattlefieldRumble(0.25, 110, 'hit');
  }

  _updateRicochetTracers(dt) {
    for (const r of this.ricochetTracers) {
      if (!r.m.visible) continue;
      r.t += dt;
      if (r.t >= r.life) { r.m.visible = false; continue; }
      if (this._terrainAdvanceBlocked(r.m.position, r.dir, 150 * dt)) { r.m.visible = false; continue; }
      r.m.scale.setScalar(Math.max(0.05, 1 - r.t / r.life));
    }
  }

  // 2026-12-31 WP5-A 烟尘池池化：112 个独立 Mesh+MeshBasicMaterial（各自建材质、逐粒子写
  // material.map/color/blending/opacity）→ 4 个 InstancedMesh（2 贴图 × 2 混合），
  // 每次 draw 至多 4 次画完全部烟尘（原先最坏 112 次 draw）。
  // 保留 puffs[i].m.visible 与 _puff() 契约（外部 16-targets/16-town/27-life 与测试按可见性计数）；
  // m 是轻量 façade：visible/position/scale 仍在，update 末尾折算到实例矩阵与逐实例属性。
  _initPuffPool() {
    this.puffs = [];
    // E3：48→112，残骸烟柱燃烧拉长后不挤占爆炸/尾烟粒子（槽位上限）
    const MAXPUFF = 112;
    this._puffMax = MAXPUFF;
    this._puffTint = this._puffTint || new THREE.Color();
    const UNIT = new THREE.PlaneGeometry(1, 1);
    const mkInst = (tex, blending) => {
      // MeshBasicMaterial 的 onBeforeCompile 注入：保住 fog/tone/colorSpace 管线，
      // 只把贴图采样换成逐实例 alpha（aPuff.x）与逐实例颜色（instanceColor）。
      // 贴图与混合由材质实例固定（4 池），vUv 直接用 uv（three 内建），无需自定义 shader。
      const mat = new THREE.MeshBasicMaterial({
        map: tex, color: 0xffffff, transparent: true, opacity: 1,
        depthWrite: false, blending, side: THREE.FrontSide,
      });
      mat.onBeforeCompile = (sh) => {
        if (!sh.vertexShader.includes('attribute vec4 aPuff;')) {
          sh.vertexShader = sh.vertexShader.replace('#include <common>',
            '#include <common>\nattribute vec4 aPuff;\nvarying float vPuffAlpha;');
        }
        if (!sh.vertexShader.includes('vPuffAlpha = aPuff.x;')) {
          sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\nvPuffAlpha = aPuff.x;');
        }
        if (!sh.fragmentShader.includes('vPuffAlpha')) {
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>',
            '#include <common>\nvarying float vPuffAlpha;');
        }
        // map_fragment 之后：把 map 的 alpha 与实例 alpha 相乘，颜色乘 instanceColor
        if (!sh.fragmentShader.includes('* vPuffAlpha')) {
          sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>',
            '#include <map_fragment>\n\tdiffuseColor.a *= vPuffAlpha;');
        }
      };
      mat.customProgramCacheKey = () => 'puff-inst-' + (blending === THREE.AdditiveBlending ? 'a' : 'n');
      const im = new THREE.InstancedMesh(UNIT, mat, MAXPUFF);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false;
      im.renderOrder = 7;
      im.visible = false;
      im.count = 0;
      // 逐实例 alpha：xyzw 中 x=不透明度(0..1)；预留 y/z/w 供未来扩展
      const aPuff = new THREE.InstancedBufferAttribute(new Float32Array(MAXPUFF * 4), 4);
      aPuff.setUsage(THREE.DynamicDrawUsage);
      // 注意：InstancedMesh 的实例属性必须挂在 geometry 上（与 instanceMatrix 同机制），
      // 为避免 4 个材质共享同一 PlaneGeometry 时互相覆盖，逐池克隆几何。
      const geo = UNIT.clone();
      geo.setAttribute('aPuff', aPuff);
      im.geometry = geo;
      this.scene.add(im);
      return { im, geo, mat, aPuff };
    };
    // 池序：0 glow+normal, 1 glow+additive, 2 smoke+normal, 3 smoke+additive
    this._puffPools = [
      mkInst(this.glow, THREE.NormalBlending),
      mkInst(this.glow, THREE.AdditiveBlending),
      mkInst(this.smokeTex, THREE.NormalBlending),
      mkInst(this.smokeTex, THREE.AdditiveBlending),
    ];
    UNIT.dispose();
    for (let i = 0; i < MAXPUFF; i++) {
      const m = new THREE.Object3D();
      m.visible = false;
      this.puffs.push({
        m, life: 0, life0: 1, base: 0, s0: 0.1, s1: 1, rise: 0,
        prio: false, lin: false, add: false, alpha: 0,
        cr: 1, cg: 1, cb: 1,   // 逐实例颜色（线性空间乘 color 后的值）
      });
    }
  }

  // 取一个可用烟尘对象（opt.prio=true 时池满可回收剩余寿命最短的非优先烟团，保障爆炸闪光/黑烟不被尾烟挤掉）
  _puff(x, y, z, opt) {
    let p = null;
    for (const q of this.puffs) { if (!q.m.visible) { p = q; break; } }
    if (!p && opt.prio) {
      let best = Infinity;
      for (const q of this.puffs) { if (!q.prio && q.life < best) { best = q.life; p = q; } }
    }
    if (p) {
      p.prio = !!opt.prio;
      p.m.visible = true;
      p.m.position.set(x, y, z);
      p.base = opt.base ?? 0.5;
      p.life0 = p.life = opt.life ?? 0.5;
      p.s0 = opt.s0 ?? 0.2; p.s1 = opt.s1 ?? 0.9; p.rise = opt.rise ?? 0.4;
      p.lin = !!opt.lin;
      p.add = !!opt.add;
      // 颜色：与旧实现逐位等价（color.setHex → additive hdr 乘 → 非 additive 乘环境 SMOKE_TINT）
      _SMOKE_C.setHex(opt.color ?? 0x8b949c);
      if (opt.add && opt.hdr) _SMOKE_C.multiplyScalar(opt.hdr);
      if (!opt.add) { const k = SMOKE_TINT[(HOST.S && HOST.S.env) || 'day'] || SMOKE_TINT.day; _SMOKE_C.multiply(this._puffTint.setRGB(k[0], k[1], k[2])); }
      p.cr = _SMOKE_C.r; p.cg = _SMOKE_C.g; p.cb = _SMOKE_C.b;
      return p;
    }
    return null;
  }

  // 把 puffs 状态折算到 4 个 InstancedMesh（每 pool 用 count 连续填充，跳过空闲槽）
  _syncPuffInstances(cam) {
    const pools = this._puffPools;
    if (!pools) return;
    const cnt = [0, 0, 0, 0];
    const arrs = pools.map(p => p.aPuff.array);
    const dummy = this._puffDummy || (this._puffDummy = new THREE.Object3D());
    const col = this._puffCol || (this._puffCol = new THREE.Color());
    for (const p of this.puffs) {
      if (!p.m.visible) continue;
      // 池索引：lin→smoke(2), add→additive(1) → 0..3
      const idx = (p.lin ? 2 : 0) + (p.add ? 1 : 0);
      const pool = pools[idx];
      const k = cnt[idx];
      if (k >= this._puffMax) continue;
      dummy.position.copy(p.m.position);
      dummy.scale.copy(p.m.scale);
      if (cam) dummy.quaternion.copy(cam.quaternion); else dummy.quaternion.copy(p.m.quaternion);
      dummy.updateMatrix();
      pool.im.setMatrixAt(k, dummy.matrix);
      const a = arrs[idx];
      a[k * 4] = p.alpha;
      a[k * 4 + 1] = 0; a[k * 4 + 2] = 0; a[k * 4 + 3] = 0;
      col.setRGB(p.cr, p.cg, p.cb);
      pool.im.setColorAt(k, col);
      cnt[idx] = k + 1;
    }
    for (let i = 0; i < 4; i++) {
      const pool = pools[i];
      pool.im.count = cnt[i];
      pool.im.visible = cnt[i] > 0;
      if (cnt[i] > 0) {
        pool.im.instanceMatrix.needsUpdate = true;
        if (pool.im.instanceColor) pool.im.instanceColor.needsUpdate = true;
        pool.aPuff.needsUpdate = true;
      }
    }
  }

  // 曳光：从炮口飞出的建模弹体。precise=对空精确射击（散布减半）
  // P7+P8：散布 = 基础 × 稳定度放大 × 受损惩罚——悬停射击（_stability=1）用基础散布，
  // 高速/机动中放大至 ~2.9×；机体受损（_dmgPenalty，70-app 由 _heliDmg 派生）再叠加
  // 至 +50% 上限。移动射击 vs 悬停射击、健康 vs 受损的可解释差异。
  _tracer(from, dir, precise) {
    const stab = this._stability ?? 1;
    const dmg = this._dmgPenalty ?? 0;
    const base = precise ? 0.012 : 0.03;
    const sp = base * (1 + (1 - stab) * 2.5) * (1 + dmg);
    for (const t of this.tracers) {
      if (t.m.visible) continue;
      t.m.visible = true;
      t.m.position.copy(from);
      t.dir.copy(dir)
        .add(_W_SPREAD.set((rnd() - 0.5) * sp, (rnd() - 0.5) * sp, 0))
        .normalize();
      t.vel = this.gunVel || 355;   // phys1：M230 炮口初速 805m/s ≈ 355u/s（旧 260 偏慢）；射程 213u
      // 【射程修正（2026-09-15，用户反馈"空中飞行目标永远打不到"）】
      // 旧值 vel=95 / life=0.55 ⇒ 射程硬上限 ≈52u，曳光到点即消失——
      // 实测（精确瞄准、3s 连发）：30u 与 45u 稳定击落；60u 与 75u **0 命中**。
      // 现 vel=260 / life=0.60 ⇒ 射程 ≈156u，覆盖全部交战距离；因为 life 基本
      // 没变，并发中的曳光数量不变（不增加 draw call 压力）。
      // 代价：单帧位移从 ~1.6u 涨到 ~4.3u，逐帧"点测"会直接穿过无人机
      // （命中半径 0.85+1）——故 update 里改为按 ≤0.8u 分段推进判定。
      t.life = 0.60;
      t.m.quaternion.setFromUnitVectors(HF_FWD, t.dir);
      return;
    }
  }

  // 炮口焰：十字两片 + 随机闪烁
  _flash(pos) {
    let used = 0;
    for (const f of this.flashes) {
      if (f.m.visible) continue;
      f.m.visible = true;
      f.m.position.copy(pos);
      f.m.quaternion.copy(this._camQuat);
      f.m.rotateZ(rnd(TAU));
      const s = 0.45 + rnd(0.5);
      f.m.scale.set(s * 0.8, s, 1);
      f.life = 0.055;
      f.m.material.opacity = 0.95;
      if (++used >= 2) break;
    }
  }

  // 击毁特效：按武器威力分档 —— tier 1 机炮击毁 / 2 火箭 / 3 地狱火·殉爆
  // （倍率缩放爆闪与烟柱；地狱火级追加冲击波环 + 实体破片抛射）
  // ---- P5-G1 爆炸照亮 + 地面弹坑（2026-10-16）----
  // 一盏常驻橙色点光源（空闲时亮度 0，常驻不增删 → 不触发材质重编；不投影 → 不加
  // 阴影绘制）。每次爆炸把它挪到爆心，按威力闪一下再快速熄灭：地面、房子、树、机身
  // 都会被照亮一瞬，夜间关最明显。同时有多个爆炸时取更亮的那个。
  // 弹坑：48 块焦痕贴花环形复用（最旧的被新的顶掉），贴地爆炸（y<1.6）才留，整关保留，
  // 换场地/新任务清空。水面不留。
  _initImpactFx() {
    this._xLight = new THREE.PointLight(0xff9440, 0, 34, 2);
    this._xLight.castShadow = false;
    this.scene.add(this._xLight);
    this._xl = { t: 1, life: 1, peak: 0 };
    this._craters = [];
    this._craterI = 0;
    this._craterTerr = null;
    this._craterEmbers = [];
    this._craterEmberI = 0;
    this._craterUp = new THREE.Vector3(0, 1, 0);
    this._craterN = new THREE.Vector3();
    this._craterQ = new THREE.Quaternion();
    this._craterYawQ = new THREE.Quaternion();
    // 2026-12-15 Sprint 2：生成弹坑凹凸法线图（中心深坑下凹 + 外圈翻土隆起 + 碎土颗粒），PBR 受光立显立体弹坑
    const CN = 256, CH = CN * 0.5;
    const hCv = document.createElement('canvas'); hCv.width = hCv.height = CN;
    const hx = hCv.getContext('2d');
    const id = hx.createImageData(CN, CN), pd = id.data;
    let cSeed = 31337;
    const cr = () => { cSeed = (cSeed * 16807) % 2147483647; return cSeed / 2147483647; };
    const hBuf = new Float32Array(CN * CN);
    for (let y = 0; y < CN; y++) {
      for (let x = 0; x < CN; x++) {
        const dx = (x - CH) / CH, dy = (y - CH) / CH;
        const r = Math.hypot(dx, dy);
        // 中心凹陷 + 外缘翻土隆起脊 + 微噪砾石
        const bowl = -Math.max(0, 1 - (r / 0.42) * (r / 0.42)) * 0.72;
        const rim = Math.exp(-Math.pow((r - 0.46) / 0.12, 2)) * 0.42;
        const grain = (cr() - 0.5) * 0.14 * Math.max(0, 1 - r);
        hBuf[y * CN + x] = 0.5 + bowl + rim + grain;
      }
    }
    for (let y = 0; y < CN; y++) {
      for (let x = 0; x < CN; x++) {
        const gx = (hBuf[y * CN + Math.min(CN - 1, x + 1)] - hBuf[y * CN + Math.max(0, x - 1)]) * 2.8;
        const gy = (hBuf[Math.min(CN - 1, y + 1) * CN + x] - hBuf[Math.max(0, y - 1) * CN + x]) * 2.8;
        const nx = -gx, ny = -gy, nz = 1.0;
        const inv = 1 / Math.hypot(nx, ny, nz);
        const i = (y * CN + x) * 4;
        pd[i] = Math.round((nx * inv * 0.5 + 0.5) * 255);
        pd[i + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
        pd[i + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
        pd[i + 3] = 255;
      }
    }
    hx.putImageData(id, 0, 0);
    const craterNorm = new THREE.CanvasTexture(hCv);
    const mat = new THREE.MeshStandardMaterial({
      map: scorchTexture(), normalMap: craterNorm, normalScale: new THREE.Vector2(2.2, 2.2),
      roughness: 0.96, metalness: 0.0, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });
    // 2026-12-15 Sprint 2：真实 3D 碗形隆起弹坑（16×16 细分平面压出中心深坑+不规则翻土埂，外缘严密贴地不穿模）
    const geo = new THREE.PlaneGeometry(1, 1, 16, 16);
    geo.rotateX(-PI / 2);
    const gPos = geo.attributes.position;
    for (let i = 0; i < gPos.count; i++) {
      const x = gPos.getX(i), z = gPos.getZ(i);
      const r = Math.hypot(x, z);
      let py = 0.012;
      if (r < 0.49) {
        const ang = Math.atan2(z, x);
        const ragged = 0.78 + 0.24 * Math.sin(ang * 5 + 0.4) + 0.14 * Math.cos(ang * 9 - 1.2);
        const rim = Math.exp(-Math.pow((r - 0.30) / 0.085, 2)) * ragged;
        const innerFade = r < 0.20 ? (r / 0.20) : 1.0;
        const outerFade = r > 0.40 ? Math.max(0, 1 - (r - 0.40) / 0.09) : 1.0;
        py = 0.015 + 0.26 * rim * innerFade * outerFade;
      }
      gPos.setY(i, py);
    }
    gPos.needsUpdate = true;
    geo.computeVertexNormals();
    for (let i = 0; i < 64; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.visible = false; m.renderOrder = 2; m.receiveShadow = true; m.castShadow = false;
      m.matrixAutoUpdate = false;
      this.scene.add(m);
      this._craters.push(m);
    }
    // 8 槽新鲜弹坑余烬渐冷贴花（像素级焦炭掩膜 + 炽热裂纹火丝纹理，6~10s 平滑熄灭）
    const emCv = document.createElement('canvas'); emCv.width = emCv.height = 128;
    const ex = emCv.getContext('2d');
    const emId = ex.createImageData(128, 128), emD = emId.data;
    let eSeed = 9187;
    const er = () => { eSeed = (eSeed * 16807) % 2147483647; return eSeed / 2147483647; };
    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 128; x++) {
        const dx = (x - 64) / 64, dy = (y - 64) / 64;
        const r = Math.hypot(dx, dy);
        const fall = Math.max(0, 1 - r / 0.86);
        const u = x * 0.19 + y * 0.07, v = y * 0.21 - x * 0.09;
        const f1 = Math.sin(u + Math.sin(v * 0.8) * 1.4) * Math.cos(v + Math.sin(u * 0.7) * 1.3);
        const f2 = Math.sin(x * 0.37 - y * 0.31) * Math.cos(x * 0.29 + y * 0.41);
        const crack = Math.pow(Math.max(0, 0.52 + 0.48 * (f1 * 0.65 + f2 * 0.35)), 2.2);
        const chunk = er() < 0.22 ? 0.28 : 1.0;
        const charMask = (0.28 + 0.72 * crack) * chunk;
        const heat = Math.min(1, fall * fall * charMask * 1.55);
        const i = (y * 128 + x) * 4;
        emD[i] = Math.round(Math.min(255, 255 * heat * 1.25));
        emD[i + 1] = Math.round(Math.min(255, 165 * Math.pow(heat, 1.5)));
        emD[i + 2] = Math.round(Math.min(255, 45 * Math.pow(heat, 2.2)));
        emD[i + 3] = Math.round(Math.min(255, 255 * fall * (0.20 + 0.80 * charMask)));
      }
    }
    ex.putImageData(emId, 0, 0);
    const emTex = new THREE.CanvasTexture(emCv);
    emTex.colorSpace = THREE.SRGBColorSpace;
    const emberGeo = new THREE.PlaneGeometry(1, 1);
    emberGeo.rotateX(-PI / 2);
    for (let i = 0; i < 8; i++) {
      const emMat = new THREE.MeshBasicMaterial({
        map: emTex, transparent: true, opacity: 0.85, depthWrite: false,
        blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      });
      const em = new THREE.Mesh(emberGeo, emMat);
      em.visible = false; em.renderOrder = 3;
      em.matrixAutoUpdate = false;
      this.scene.add(em);
      this._craterEmbers.push({ m: em, t: 0, life: 8, baseOp: 0.8 });
    }
    // 30mm 链炮枪口动态火光（常驻点光源）
    this._mzlLight = new THREE.PointLight(0xffbe44, 0, 16, 2);
    this._mzlLight.castShadow = false;
    this.scene.add(this._mzlLight);
    // 30mm 黄铜抛壳池（24 枚）
    this._shells = [];
    const shellGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.07, 6);
    const shellMat = new THREE.MeshBasicMaterial({ color: 0xdfb440 });
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(shellGeo, shellMat);
      m.visible = false;
      this.scene.add(m);
      this._shells.push({ m, v: new THREE.Vector3(), w: new THREE.Vector3(), t: 0, life: 0, groundH: 0 });
    }
  }
  _ejectShell(from) {
    for (const sh of this._shells) {
      if (sh.m.visible) continue;
      sh.m.visible = true;
      // v5-g2：抛壳偏移复用 scratch（机炮约 10 发/s，旧实现每发 new Vector3）
      const off = this._shellOff || (this._shellOff = new THREE.Vector3());
      sh.m.position.copy(from).add(off.set(0.08, -0.12, -0.15).applyQuaternion(this.apache.root.quaternion));
      sh.v.set(1.6 + rnd() * 1.4, -0.6 - rnd() * 0.6, -0.5 + (rnd() - 0.5) * 0.8).applyQuaternion(this.apache.root.quaternion);
      sh.w.set(rnd(-18, 18), rnd(-18, 18), rnd(-18, 18));
      sh.t = 0; sh.life = 1.3;
      sh.groundH = this._groundH(sh.m.position.x, sh.m.position.z);
      return;
    }
  }
  _groundH(x, z) {
    if (HOST.groundHeightAt) return HOST.groundHeightAt(x, z);
    const cv = this.targets && this.targets.canyon;
    if (cv && cv.active && cv.inZone({ x, z })) return cv.heightAt(x, z);
    if (this.terrainKey === 'desert') return Math.max(0, duneFarH(x, z));
    return 0;
  }
  _clearTerrainSight(from, to) {
    return !(HOST.theater && HOST.theater.occluded(from.x, from.y, from.z, to.x, to.y, to.z));
  }

  // 每个弹道切片先判山体，再判目标，避免山坡另一侧的目标先吃到伤害。
  // v6-g2：本切片终点的地面高度记入 _advGy/_advX/_advZ，随后同一点的触地判定
  // 直接复用（旧实现同一切片对同一点采样两次 groundHeightAt：网格三角查找 +
  // 战区 + 峡谷三源取 max，连发时每帧上百次冗余）。
  _terrainAdvanceBlocked(position, dir, distance) {
    const x = position.x, y = position.y, z = position.z;
    position.addScaledVector(dir, distance);
    const gy = this._groundH(position.x, position.z);
    this._advGy = gy; this._advX = position.x; this._advZ = position.z;
    return position.y <= gy + 0.03
      || !!(HOST.theater && HOST.theater.occluded(x, y, z, position.x, position.y, position.z));
  }
  // 取切片终点地面高度：坐标未变则复用推进时的采样，否则重新采样（防御性兜底）
  _sliceGround(p) {
    return (p.x === this._advX && p.z === this._advZ) ? this._advGy : this._groundH(p.x, p.z);
  }
  _crater(x, z, size, tier = 2) {
    if (this.terrainKey === 'water') return;
    const m = this._craters[this._craterI];
    this._craterI = (this._craterI + 1) % this._craters.length;
    const d = 0.5;
    const hc = this._groundH(x, z);
    const hx = (this._groundH(x + d, z) - this._groundH(x - d, z)) / (2 * d);
    const hz = (this._groundH(x, z + d) - this._groundH(x, z - d)) / (2 * d);
    this._craterN.set(-hx, 1, -hz).normalize();
    this._craterQ.setFromUnitVectors(this._craterUp, this._craterN);
    this._craterYawQ.setFromAxisAngle(this._craterUp, rnd(TAU));
    m.quaternion.copy(this._craterQ).multiply(this._craterYawQ);
    m.position.set(x + this._craterN.x * 0.025, hc + this._craterN.y * 0.025, z + this._craterN.z * 0.025);
    m.scale.set(size, Math.max(0.28, Math.min(0.95, size * 0.28)), size);
    m.updateMatrix();
    m.visible = true;
    if (tier >= 2 && this._craterEmbers && this._craterEmbers.length) {
      const slot = this._craterEmbers[this._craterEmberI];
      this._craterEmberI = (this._craterEmberI + 1) % this._craterEmbers.length;
      slot.t = 0;
      slot.life = tier >= 3 ? 9.5 : 6.5;
      slot.baseOp = tier >= 3 ? 0.9 : 0.7;
      slot.m.material.opacity = slot.baseOp;
      slot.m.quaternion.copy(m.quaternion);
      slot.m.position.set(x + this._craterN.x * 0.04, hc + this._craterN.y * 0.04, z + this._craterN.z * 0.04);
      slot.m.scale.set(size * 0.48, 1, size * 0.48);
      slot.m.updateMatrix();
      slot.m.visible = true;
    }
  }
  clearImpacts() {
    if (!this.retainImpacts) {
      for (const m of this._craters) m.visible = false;
      if (this._craterEmbers) for (const s of this._craterEmbers) s.m.visible = false;
      if (this.persistent) this.persistent.reset();
    }
    this._xl.t = this._xl.life; this._xLight.intensity = 0;
    if (this._mzlLight) this._mzlLight.intensity = 0;
    if (this._shells) for (const sh of this._shells) sh.m.visible = false;
  }

  // 战场持续痕迹：独立小池保留最近 24 处焦痕/燃烧残片，跨无尽波次保留，新任务清理。
  _initPersistentFx() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d');
    const gr = g.createRadialGradient(32,32,2,32,32,30);
    gr.addColorStop(0,'rgba(20,16,12,.95)'); gr.addColorStop(.48,'rgba(45,32,22,.55)');
    gr.addColorStop(1,'rgba(30,20,10,0)');
    g.fillStyle=gr; g.fillRect(0,0,64,64);
    const tex=new THREE.CanvasTexture(cv), geo=new THREE.PlaneGeometry(1,1);
    const mats=[0x14100c,0x34271c,0x0f0d0b].map(c=>new THREE.MeshBasicMaterial({map:tex,color:c,
      transparent:true,opacity:.72,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));
    const nodes=[];
    for(let i=0;i<24;i++){
      const m=new THREE.Mesh(geo,mats[i%mats.length]); m.rotation.x=-PI/2; m.visible=false; m.renderOrder=2;
      m.matrixAutoUpdate=false; this.scene.add(m); nodes.push(m);
    }
    this.persistent={nodes,i:0,reset:()=>{for(const m of nodes)m.visible=false;this.persistent.i=0;}};
  }

  _persistBlast(x,y,z,tier) {
    if (!this.persistent) this._initPersistentFx();
    const P=this.persistent, m=P.nodes[P.i]; P.i=(P.i+1)%P.nodes.length;
    m.position.set(x,this._groundH(x,z)+.035,z);
    m.rotation.z=rnd(TAU);
    const s=(tier>=3?3.4:tier<=1?1.0:2.0)*(.85+rnd()*.35);
    m.scale.set(s,s,1); m.updateMatrix(); m.visible=true;
  }
  _updateImpactFx(dt) {
    if (this._mzlLight && this._mzlLight.intensity > 0.02) {
      // v6-g2：帧率无关衰减（60fps 与旧式 1-dt*26 等价；旧式 30fps 一帧衰减 87%）
      this._mzlLight.intensity *= Math.pow(1 - 26 / 60, dt * 60);
      if (this._mzlLight.intensity <= 0.05) this._mzlLight.intensity = 0;
    }
    if (this._shells) {
      for (const sh of this._shells) {
        if (!sh.m.visible) continue;
        sh.t += dt;
        if (sh.t >= sh.life) { sh.m.visible = false; continue; }
        sh.v.y -= 15 * dt;
        sh.m.position.addScaledVector(sh.v, dt);
        sh.m.rotation.x += sh.w.x * dt;
        sh.m.rotation.y += sh.w.y * dt;
        sh.m.rotation.z += sh.w.z * dt;
        if (sh.m.position.y <= sh.groundH + 0.035) {
          sh.m.position.y = sh.groundH + 0.035;
          sh.v.y = -sh.v.y * 0.38;
          sh.v.x *= 0.7; sh.v.z *= 0.7;
          sh.w.multiplyScalar(0.6);
        }
      }
    }
    const tk = this.terrainKey || null;   // 70-loop 每帧写入（避免反向引用 W）
    if (tk !== this._craterTerr) {
      this._craterTerr = tk;
      for (const m of this._craters) m.visible = false;
      if (this._craterEmbers) for (const s of this._craterEmbers) s.m.visible = false;
    }
    if (this._craterEmbers) {
      for (const s of this._craterEmbers) {
        if (!s.m.visible) continue;
        s.t += dt;
        if (s.t >= s.life) { s.m.visible = false; continue; }
        const k = 1 - s.t / s.life;
        s.m.material.opacity = s.baseOp * k * k;
      }
    }
    const L = this._xl;
    if (L.t < L.life) {
      L.t += dt;
      const k = Math.max(0, 1 - L.t / L.life);
      this._xLight.intensity = L.peak * k * k * (0.85 + rnd() * 0.3);
    } else {
      // P5-G3 火光：没有爆炸时，这盏灯挪到最近一处正在燃烧的残骸上微弱闪烁（夜里看得见火光映地）
      let best = null, bd = 1e9;
      const T = this.targets, cam = this._cam;
      if (T && T.enabled && cam) for (const t of T.targets) {
        if (t.alive || !(t.burn > 1) || !t.wreck) continue;
        const d = cam.position.distanceToSquared(t.wreck.position);
        if (d < bd) { bd = d; best = t; }
      }
      if (best) {
        const w = best.wreck.position;
        this._xLight.position.set(w.x, w.y + 1.1, w.z);
        this._xLight.intensity = 26 * Math.min(1, best.burn / 4) * (0.7 + rnd() * 0.5);
      } else if (this._xLight.intensity !== 0) this._xLight.intensity = 0;
    }
  }

  explosion(x, y, z, tier = 2) {
    if (this.onSfx) this.onSfx('explo', tier, { x, y, z });   // sfx3：带位置 → 远处爆炸声音晚到、变闷
    {
      const peak = tier >= 3 ? 260 : tier <= 1 ? 70 : 150;
      const L = this._xl;
      const cur = L.t < L.life ? L.peak * Math.pow(1 - L.t / L.life, 2) : 0;
      if (peak >= cur) {
        L.peak = peak; L.t = 0; L.life = tier >= 3 ? 0.55 : tier <= 1 ? 0.25 : 0.4;
        this._xLight.position.set(x, y + 1.4, z);
      }
      if (y - this._groundH(x, z) < 1.6) { this._crater(x, z, tier >= 3 ? 3.6 : tier <= 1 ? 1.2 : 2.4, tier); this._persistBlast(x, y, z, tier); }
    }
    if (this.onBlast) this.onBlast(x, y, z, tier);   // 31-scenery：附近树木摇晃/折倒/起火
    if (this.onBattlefieldRumble) this.onBattlefieldRumble(Math.min(1, tier * 0.3), 130 + tier * 50, 'explosion');
    const T = tier >= 3 ? 1.45 : tier <= 1 ? 0.55 : 1.0;
    // 四段式复合爆炸（2026-12-15 升级，全部复用零分配对象池）：
    // 1. HDR 白炽核 + 亮黄高温火星飞溅
    this._puff(x, y, z, { color: 0xffffff, s0: 0.6 * T, s1: 2.6 * T, life: 0.18, base: 0.95, add: true, hdr: 2.6, prio: true });
    this._puff(x, y, z, { color: 0xffb054, s0: 0.8 * T, s1: 3.4 * T, life: 0.4, base: 0.85, add: true, hdr: 1.8, prio: true });
    const sparkN = tier >= 3 ? 7 : tier >= 2 ? 4 : 0;
    for (let i = 0; i < sparkN; i++) {
      const a = rnd(TAU), rad = (0.7 + rnd() * 1.9) * T;
      this._puff(x + Math.cos(a) * rad, y + 0.25 + rnd() * 0.9 * T, z + Math.sin(a) * rad,
        { color: 0xffdc78, s0: 0.16 * T, s1: 0.04 * T, life: 0.34 + rnd() * 0.22, base: 0.95, add: true, hdr: 2.2, rise: 1.8 + rnd() * 1.4 });
    }
    // 2. 翻滚橙红火球（略偏心形成非球对称爆焰）
    this._puff(x, y + 0.3 * T, z, { color: 0xd8651e, s0: 1.0 * T, s1: 4.2 * T, life: 0.65, base: 0.55, rise: 0.8, prio: true });
    if (tier >= 2) {
      for (let i = 0; i < 2; i++) {
        const a = rnd(TAU), off = 0.45 * T;
        this._puff(x + Math.cos(a) * off, y + (0.45 + i * 0.35) * T, z + Math.sin(a) * off,
          { color: 0xff5a18, s0: 0.65 * T, s1: 2.7 * T, life: 0.48, base: 0.72, add: true, hdr: 1.6, rise: 1.35, prio: true });
      }
    }
    // 3. 黑烟柱 + 大威力顶部蘑菇烟冠
    const col = tier >= 3 ? 8 : tier <= 1 ? 2 : 5;
    for (let i = 0; i < col; i++) {
      this._puff(x + (rnd() - 0.5) * 1.2 * T, y + 0.4 + i * 0.5 * T, z + (rnd() - 0.5) * 1.2 * T,
        { color: 0x2b2620, s0: 0.7 * T, s1: (2.6 + i * 0.5) * T, life: 1.4 + i * 0.25, base: 0.5, rise: 1.1, prio: true });
    }
    if (tier >= 3) {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU + rnd(0.5);
        this._puff(x + Math.cos(a) * 1.1 * T, y + 2.6 * T, z + Math.sin(a) * 1.1 * T,
          { color: 0x231f1b, s0: 1.1 * T, s1: 4.5 * T, life: 2.2, base: 0.46, rise: 0.45, prio: true });
      }
    }
    // 4. 飞溅碎片烟 + 实体破片 + 贴地/凝结双层冲击波环（火箭以上）
    const spl = tier >= 3 ? 10 : tier <= 1 ? 4 : 8;
    for (let i = 0; i < spl; i++) {
      const a = rnd(TAU), r = rnd(1.2, 3.5);
      // v6-g2：飞溅尘贴当地地面（旧写死世界 y=0.15，高地爆炸时埋在地下看不见）
      const sx = x + Math.cos(a) * r, sz = z + Math.sin(a) * r;
      this._puff(sx, this._groundH(sx, sz) + 0.15, sz,
        { color: 0x8a8175, s0: 0.2, s1: 0.9, life: 0.6, base: 0.4, rise: 0.3 });
    }
    this.spawnFrags(x, y, z, tier >= 3 ? 10 : tier <= 1 ? 2 : 5);
    // v8-g2：贴地气浪环以当地地面为基准（旧式按世界 y·0.25，高地/远征关卡地面抬高后
    // 环被压到地面以下整圈看不见；平地 gy=0 时与旧值逐位相同）
    if (tier >= 2) {
      const sg = this._groundH(x, z), gy = Number.isFinite(sg) ? sg : 0;
      this._shock(x, gy + Math.max(0.06, (y - gy) * 0.25), z, tier);
    }
    if (tier >= 3) this._shock(x, Math.max(0.45, y + 0.55), z, 2);
    if (this.onExplosionImpact) this.onExplosionImpact(x, y, z, tier);
  }

  // 抛射 n 块实体破片（径向散开 + 重力 + 翻滚，落地停留至寿命结束）
  spawnFrags(x, y, z, n) {
    for (const f of this.frags) {
      if (n <= 0) break;
      if (f.m.visible) continue;
      f.m.visible = true;
      f.m.scale.setScalar(1);
      f.m.rotation.set(0, 0, 0);
      f.m.position.set(x, y, z);
      const a = rnd(TAU);
      f.v.set(Math.cos(a) * rnd(2, 7), rnd(2.5, 6.5), Math.sin(a) * rnd(2, 7));
      f.w.set(rnd(-12, 12), rnd(-12, 12), rnd(-12, 12));
      f.t = 0; f.rest = false;
      f.life = rnd(3.2, 4.0);   // phys2：旧 1.6~2.4 秒，真实重力下会在半空缩没
      n--;
    }
  }

  // 大威力爆炸的贴地冲击波环
  _shock(x, y, z, tier = 2) {
    for (const s of this.shocks) {
      if (s.m.visible) continue;
      s.m.visible = true;
      s.m.position.set(x, y, z);
      s.tier = tier;
      s.t = 0;
      s.m.scale.setScalar(0.5);
      s.m.material.opacity = tier >= 3 ? 0.85 : 0.65;
      return;
    }
  }

  // 机炮单发：弹药递减 + 后坐 + 曳光 + 炮口焰
  // M230 为可转向炮塔（±110°方位），演示模式下自动追踪机头锥角内最近靶标
  // M230 炮塔射界内最近的空中目标（机体坐标系：方位 ±86°，俯仰 -60°..+11°）
  _turretAir(from) {
    const root = this.apache.root;
    let best = null, bestD = 1e9;
    for (const t of this.airTargets.list) {
      if (!t.alive || t.off) continue;
      const v = _W_TUR.copy(t.pos);
      root.worldToLocal(v);
      const m = _W_TUR2.copy(this.muzzle);
      v.sub(m);
      const h = Math.hypot(v.x, v.z), d = v.length();
      const el = Math.atan2(v.y, h) * RAD2DEG, az = Math.atan2(v.x, v.z) * RAD2DEG;   // 弧度→度
      if (Math.abs(az) > 86 || el > 11 || el < -60 || d > 150) continue;
      if (d < bestD) { best = t; bestD = d; }
    }
    return best ? { t: best, d: bestD } : null;
  }

  _aimForward(out) {
    const f = typeof HOST !== 'undefined' && HOST.fp;
    if (f && f.active && f.aimDir) return out.copy(f.aimDir).normalize();
    return out.set(0, 0, 1).applyQuaternion(this.apache.root.quaternion).normalize();
  }

  // Sprint 4 街机快飞：准星智能吸附（仅 S.arcadeFly 开启且处于 FPV 座舱瞄准时生效；
  // 拟真模式原样返回。偏转角上限 ASSIST_CFG.MAX_DEG，由 49-assist.js 纯函数计算）
  _arcadeAimAssist(from, dir) {
    const S = typeof HOST !== 'undefined' ? HOST.S : null;
    if (!S || !S.arcadeFly || typeof aimAssist !== 'function' || !HOST.fp || !HOST.fp.active) return null;
    let tgt = null, best = null;
    const locked = HOST.fp.lockedTarget;
    if (locked && locked.alive && !locked.crashed && !locked.off) {
      const lp = locked.pos || (locked.group && locked.group.position);
      if (lp) tgt = { x: lp.x, y: lp.y || 0, z: lp.z };
    }
    if (!tgt) {
      // 与机炮/火箭同一批目标源：取锥内最近候选（只用 8° 小锥，避免拉向远处目标）
      const S8 = Math.PI / 22.5;
      const cands = [];
      if (this.targets && this.targets.enabled && this.targets.nearestAhead) {
        const t = this.targets.nearestAhead(from, dir, 8, null);
        if (t) { const p = t.pos || (t.group && t.group.position); if (p) cands.push({ x: p.x, y: (p.y || 0) + 0.9, z: p.z }); }
      }
      if (this.airTargets && this.airTargets.enabled && this.airTargets.nearest) {
        const at = this.airTargets.nearest(from, dir, 8);
        if (at && at.t && at.t.pos) cands.push({ x: at.t.pos.x, y: at.t.pos.y, z: at.t.pos.z });
      }
      if (this.enemyAir && this.enemyAir.enabled && this.enemyAir.nearest) {
        const et = this.enemyAir.nearest(from, dir, 8);
        if (et && et.t && et.t.pos) cands.push({ x: et.t.pos.x, y: et.t.pos.y, z: et.t.pos.z });
      }
      if (this.narrative && this.narrative.enabled && this.narrative.nearest) {
        const nt = this.narrative.nearest(from, dir, 8);
        if (nt && nt.t && nt.t.pos) cands.push({ x: nt.t.pos.x, y: nt.t.pos.y, z: nt.t.pos.z });
      }
      for (const c of cands) {
        const dx = c.x - from.x, dy = c.y - from.y, dz = c.z - from.z;
        const dl = Math.hypot(dir.x, dir.y, dir.z) || 1, cl = Math.hypot(dx, dy, dz) || 1;
        const dot = (dx * dir.x + dy * dir.y + dz * dir.z) / (dl * cl);
        if (dot >= Math.cos(S8)) { if (!best || dot > best.dot) best = { dot, c }; }
      }
      if (best) tgt = best.c;
    }
    if (!tgt) return null;
    return aimAssist(from, dir, tgt, true, dir);
  }

  shoot() {
    if (this.isFireBlocked()) return false;
    const a = this.apache;
    if (this.gunAmmo <= 0) return;
    if (this._jam) return;   // Phase 19：武器卡壳（86-damage 状态机经 70-app 写入；undefined=falsy 零变化）
    this.gunAmmo--;
    if (this.onShot) this.onShot('gun');
    a.root.updateMatrixWorld(true);
    const from = _W_MZL.copy(this.muzzle);
    from.x += (rnd() - 0.5) * 0.03;
    a.root.localToWorld(from);
    let dir = this._aimForward(_W_DIR);
    this._arcadeAimAssist(from, dir);
    // 炮塔瞄准：机头/视线锥角内取目标——FPV 时按座舱准星视线收束到 24° 提升真实手感，
    // 优先咬住 HUD 已锁定目标；非 FPV 维持原有 60° 软锁。
    let aim = null, aimD = 1e9, aimAir = false;
    const fpOn = !!(typeof HOST !== 'undefined' && HOST.fp && HOST.fp.active);
    // B4：自动吸附锥角——默认（拟真）收紧到 8°（旧 24° 强制吸附过大）；仅街机快飞
    // （S.arcadeFly）保留原 24° 强锁。非 FPV 地面软锁维持原 60° 环绕射击手感。
    const aimArc = !!(typeof HOST !== 'undefined' && HOST.S && HOST.S.arcadeFly);
    const coneLock = aimArc ? 24 : 8;
    const locked = fpOn ? HOST.fp.lockedTarget : null;
    if (locked && locked.alive && !locked.crashed && !locked.off && (locked.pos || (locked.group && locked.group.position))) {
      const lp = locked.pos || locked.group.position;
      const isAirLock = _W_AIR_TYPES.has(locked.type || '');
      const lPos = _W_AIM.set(lp.x, isAirLock ? lp.y : (lp.y || 0) + 0.9, lp.z);
      const lTo = _W_TO.copy(lPos).sub(from);
      const ld = lTo.length();
      if (ld > 1e-4 && lTo.divideScalar(ld).dot(dir) >= Math.cos(coneLock * Math.PI / 180) && this._clearTerrainSight(from, lPos)) {
        aim = lPos; aimD = ld; aimAir = isAirLock;
      }
    }
    if (!aim && this.airTargets && this.airTargets.enabled) {
      const at = (HOST.S && HOST.S.app === 'show')
        ? this._turretAir(from) : this.airTargets.nearest(from, dir, 14);
      if (at && this._clearTerrainSight(from, at.t.pos)) { aim = _W_AIM.copy(at.t.pos); aimD = at.d; aimAir = true; }
    }
    // Phase 20-A：A2A 敌机同台竞争软锁（非 FPV 环绕维持原 24°/30°；FPV 拟真收到 8°）
    if (!aim && !aimAir && this.enemyAir && this.enemyAir.enabled) {
      const et = this.enemyAir.nearest(from, dir, fpOn ? coneLock : 30);
      if (et && this._clearTerrainSight(from, et.t.pos)) { aim = _W_AIM.copy(et.t.pos); aimD = et.d; aimAir = true; }
    }
    // 空中巡逻无人机竞争软锁
    if (!aim && !aimAir && this.narrative && this.narrative.enabled && this.narrative.nearest) {
      const nt = this.narrative.nearest(from, dir, fpOn ? coneLock : 30);
      if (nt && this._clearTerrainSight(from, nt.t.pos)) { aim = _W_AIM.copy(nt.t.pos); aimD = nt.d; aimAir = true; }
    }
    if (!aim && !aimAir && this.narrative && this.narrative.enabled && this.narrative.strikeTargets) {
      let bestS = null, bestSD = 1e9;
      const strikeCone = fpOn ? coneLock : 45;
      const cosS = Math.cos(strikeCone * Math.PI / 180);
      for (const st of this.narrative.strikeTargets()) {
        const sp = st.pos || (st.group && st.group.position);
        if (!sp) continue;
        const to = _W_TO.set(sp.x - from.x, (sp.y || 0) + 0.9 - from.y, sp.z - from.z);
        const sd = to.length();
        if (sd < 1e-4 || sd >= bestSD) continue;
        if (to.divideScalar(sd).dot(dir) >= cosS && this._clearTerrainSight(from, sp)) { bestS = st; bestSD = sd; }
      }
      if (bestS) { aim = _W_AIM.set(bestS.pos.x, (bestS.pos.y || 0) + 0.9, bestS.pos.z); aimD = bestSD; }
    }
    if (!aim && !aimAir && this.targets && this.targets.enabled) {
      const groundCone = fpOn ? coneLock : 60;
      const tgt = this.targets.nearestAhead(a.root.position, dir, groundCone, ['truck', 'barrel', 'tank']);
      if (tgt) { aim = _W_AIM.set(tgt.pos.x, (tgt.pos.y || 0) + 0.9, tgt.pos.z); aimD = aim.distanceTo(from); }
    }
    if (aim) {
      const to = aim.sub(from).normalize();
      // #6 鼠标容错③·接近吸附：十字线已贴近目标（夹角 ≤10°，cos≥0.985）时，
      // 把地面软锁 lerp 从 0.92 提到 1.0（满吸附）——最后一点角差自动咬合，
      // 玩家只需大致压住目标即命中，无需像素级微调。对空本就 1.0，不变。
      const snap = to.dot(dir) >= 0.985;
      dir = dir.lerp(to, aimAir ? 1.0 : (snap ? 1.0 : 0.92)).normalize();
    }
    this._tracer(from, dir, aimAir);
    this._flash(from);
    if (this._mzlLight) {
      this._mzlLight.intensity = 5.2;
      this._mzlLight.position.copy(from);
    }
    this._ejectShell(from);
    this._kick = 0.10;
    if (this.onSfx) this.onSfx('gun');
    if (this.onAmmo) this.onAmmo('gun');
  }

  // B1 载机速度投影（私有）：FPV 前向/侧飞/垂直速度经机体四元数转世界系，
  // 再向发射方向投影；非 FPV（环绕平移无显式速度）或 HOST.fp 不可用时为 0。
  // 机体系：前向 +Z=spd，右向体现在 -X（与 46 位移公式同约定），垂直 +Y=vy。
  _carrierBoost(dir) {
    const f = (typeof HOST === 'undefined' ? null : HOST.fp) || null;
    if (!f || !f.active || !dir) return 0;
    const sp = +f.spd || 0, vs = +f.vSide || 0, vy = +f.vy || 0;
    if (!sp && !vs && !vy) return 0;
    const q = this.apache && this.apache.root && this.apache.root.quaternion;
    if (!q) return 0;
    const v = this._cbV || (this._cbV = new THREE.Vector3());
    v.set(-vs, vy, sp).applyQuaternion(q);
    const b = v.dot(dir);
    return b > 0 ? b : 0;   // 只继承前向分量，后退不扣初速
  }

  // 发射一枚地狱火（下一枚挂架位），弹体离架后直线飞出
  launchHf() {
    if (this.isFireBlocked()) return false;
    if (this.hfAmmo <= 0) return false;
    if (this._hfOff) return false;   // Phase 19：武器系统失效（weapons lvl4，经 70-app 写入）
    const a = this.apache;
    let node = null;
    for (let i = 0; i < this.hfList.length; i++) {
      const o = this.hfList[(this._hfIdx ?? 0) % this.hfList.length];
      this._hfIdx = (this._hfIdx ?? 0) + 1;
      if (o.visible && !this.launched.has(o)) { node = o; break; }
    }
    if (!node) return false;
    this.launched.add(node);
    node.visible = false;
    this.hfAmmo--;
    if (this.onShot) this.onShot('hf');
    if (this.onSfx) this.onSfx('hf');

    node.updateWorldMatrix(true, false);
    const c = new THREE.Box3().setFromObject(node).getCenter(new THREE.Vector3());
    let dir = this._aimForward(new THREE.Vector3());
    this._arcadeAimAssist(c, dir);
    const airborne = a.root.position.y - this._groundH(a.root.position.x, a.root.position.z) > 4;
    const lockDir = dir.clone();
    let tgtRef = null, tgtAir = false, aimP = null, bestAng = 1e9;
    const lookingUp = lockDir.y > -0.05;

    // 火控统一：FPV 下优先锁定当前 HUD 已锁定目标（保证指哪打哪、HUD 与导引一致）。
    const fpLocked = (typeof HOST !== 'undefined' && HOST.fp && HOST.fp.active) ? HOST.fp.lockedTarget : null;
    if (fpLocked && fpLocked.alive && !fpLocked.crashed && !fpLocked.off && (fpLocked.pos || (fpLocked.group && fpLocked.group.position))) {
      const lp = fpLocked.pos || fpLocked.group.position;
      const isAirLock = _W_AIR_TYPES.has(fpLocked.type || fpLocked.key || '');
      const candPos = new THREE.Vector3(lp.x, isAirLock ? lp.y : (lp.y || 0) + 0.9, lp.z);
      if (this._clearTerrainSight(c, candPos)) {
        const ang = Math.acos(Math.max(-1, Math.min(1, candPos.clone().sub(c).normalize().dot(lockDir))));
        if (ang <= 40 * Math.PI / 180) {
          aimP = candPos; tgtRef = fpLocked; tgtAir = isAirLock; bestAng = ang;
        }
      }
    }
    const hudLocked = !!tgtRef;

    // 对空火控锥放宽至 32°（容错提升）。当视线朝上或空中瞄准时优先锁定空中目标（无人机/巡飞弹/敌机）
    if (!hudLocked && this.airTargets && this.airTargets.enabled && (airborne || lookingUp || !this.targets || !this.targets.enabled)) {
      const at = this.airTargets.nearest(c, lockDir, 32);
      if (at && this._clearTerrainSight(c, at.t.pos)) {
        const to = at.t.pos.clone().sub(c).normalize();
        const ang = Math.acos(Math.max(-1, Math.min(1, to.dot(lockDir))));
        if (ang < bestAng) {
          aimP = at.t.pos.clone();
          tgtRef = at.t;
          tgtAir = true;
          bestAng = ang;
        }
      }
    }
    // Phase 20-A：A2A 敌机参与角偏移竞争
    if (!hudLocked && this.enemyAir && this.enemyAir.enabled && (airborne || lookingUp || !this.targets || !this.targets.enabled)) {
      const et = this.enemyAir.nearest(c, lockDir, 32);
      if (et && this._clearTerrainSight(c, et.t.pos)) {
        const to = et.t.pos.clone().sub(c).normalize();
        const ang = Math.acos(Math.max(-1, Math.min(1, to.dot(lockDir))));
        if (ang < bestAng) {
          aimP = et.t.pos.clone();
          tgtRef = et.t;
          tgtAir = true;
          bestAng = ang;
        }
      }
    }
    // 空中巡逻无人机参与地狱火锁定角偏移竞争
    if (!hudLocked && this.narrative && this.narrative.enabled && this.narrative.nearest && (airborne || lookingUp || !this.targets || !this.targets.enabled)) {
      const nt = this.narrative.nearest(c, lockDir, 32);
      if (nt && this._clearTerrainSight(c, nt.t.pos)) {
        const to = nt.t.pos.clone().sub(c).normalize();
        const ang = Math.acos(Math.max(-1, Math.min(1, to.dot(lockDir))));
        if (ang < bestAng) {
          aimP = nt.t.pos.clone();
          tgtRef = nt.t;
          tgtAir = true;
          bestAng = ang;
        }
      }
    }
    // SEAD 关键基地设施（雷达站 / SAM 阵地 / 弹药库）纳入地狱火锁定候选
    if (!hudLocked && this.narrative && this.narrative.enabled && this.narrative.strikeTargets && (!lookingUp || !tgtRef)) {
      for (const st of this.narrative.strikeTargets()) {
        const sp = st.pos || (st.group && st.group.position);
        if (!sp) continue;
        const gAim = new THREE.Vector3(sp.x, (sp.y || 0) + 0.9, sp.z);
        if (!this._clearTerrainSight(c, gAim)) continue;
        const gAng = Math.acos(Math.max(-1, Math.min(1, gAim.clone().sub(c).normalize().dot(lockDir))));
        if (gAng <= 30 * Math.PI / 180 && (!tgtRef || (!lookingUp && gAng < bestAng))) {
          aimP = gAim; tgtRef = st; bestAng = gAng; tgtAir = false;
        }
      }
    }

    // 地面车辆候选（30° 锥）：优先装甲与防空车，也支持锁定补给卡车
    if (!hudLocked && this.targets && this.targets.enabled && (!lookingUp || !tgtRef)) {
      const tgt = this.targets.nearestAhead(a.root.position, lockDir, 30, ['tank', 'sam', 'radar', 'truck']);
      if (tgt) {
        const gAim = new THREE.Vector3(tgt.pos.x, (tgt.pos.y || 0) + 0.9, tgt.pos.z);
        const to = gAim.clone().sub(a.root.position).normalize();
        const gAng = Math.acos(Math.max(-1, Math.min(1, to.dot(lockDir))));
        if (!tgtRef || (!lookingUp && gAng < bestAng)) {
          aimP = gAim;
          tgtRef = tgt;
          bestAng = gAng;
          tgtAir = false;
        }
      }
    }
    if (aimP) {
      dir = dir.lerp(aimP.sub(c).normalize(), 0.95).normalize();
      // 锁定播报：玩家必须知道这一发去打谁，否则"弹体飞出画面"永远像 bug
      if (this.onToast) this.onToast(`地狱火锁定：${tgtRef.label || tgtRef.type || '目标'}`);
    }

    // 弹体替身：深灰弹身 + 白弹头 + X 形尾舵 + 中段弹翼（AGM-114 实弹布局），
    // 从挂架位置起飞（几何/材质为共享模板，回收不 dispose）
    const g = new THREE.Group();
    const body = new THREE.Mesh(this.hfGeo.body, this.hfMat.body);
    body.rotation.x = PI / 2;
    const nose = new THREE.Mesh(this.hfGeo.nose, this.hfMat.nose);
    nose.rotation.x = PI / 2;
    nose.position.z = 0.57;
    g.add(body, nose);
    for (let i = 0; i < 4; i++) {
      const a = i * PI / 2 + PI / 4;                    // 尾舵 X 形（滚转稳定布局）
      const fin = new THREE.Mesh(this.hfGeo.fin, this.hfMat.fin);
      fin.position.set(Math.cos(a) * 0.078, Math.sin(a) * 0.078, -0.38);
      fin.rotation.z = a;
      const wing = new THREE.Mesh(this.hfGeo.wing, this.hfMat.wing);
      wing.position.set(Math.cos(a) * 0.135, Math.sin(a) * 0.135, -0.02);
      wing.rotation.z = a;
      g.add(fin, wing);
    }
    g.position.copy(c).addScaledVector(dir, 0.5);
    // 弹体朝向对齐飞行方向（用户反馈：导弹飞出与发射方向垂直——弹体几何
    // 沿 +Z 但 Group 未旋转，机头转向后弹体外观横飞；与火箭发射同法：
    // 把几何长轴 Z 对齐到 dir，比例导引变向时飞行循环里再逐帧跟随）
    g.quaternion.setFromUnitVectors(HF_FWD, dir);
    // 激光/雷达持续制导：飞行中向锁定目标比例导引（存目标引用，
    // 目标被其他火力摧毁则转入直线飞行）
    // B1 发射初速继承：载机前向速度投影（FPV 才有值，非 FPV 为 0），写入 flying 记录
    const boost = this._carrierBoost(dir);
    this.scene.add(g);
    this.flying.push({ g, dir, v: boost, v0: boost, t: 0, smoke: 0, tgt: tgtRef, air: tgtAir });
    // 离架烟雾
    this._puff(c.x, c.y, c.z, { color: 0x9aa4ac, s0: 0.3, s1: 1.4, life: 0.7, base: 0.55, rise: 0.2 });
    this._puff(c.x, c.y, c.z, { color: 0xffa04d, s0: 0.2, s1: 0.5, life: 0.3, base: 0.8, add: true });
    return true;
  }

  // 发射一枚 Hydra 70 火箭（左右巢交替），出巢即加速、带轻微下坠
  launchRocket() {
    if (this.isFireBlocked()) return false;
    if (this.rocketAmmo <= 0) return false;
    for (const r of this.rockets) {
      if (r.g.visible) continue;
      const a = this.apache;
      a.root.updateMatrixWorld(true);
      // 巢口起点：左右交替 + 孔位微散布
      const m = _W_MZL.copy(this.rkMuzzles[this._rkSide]);
      this._rkSide = 1 - this._rkSide;
      m.y += (rnd() - 0.5) * 0.18;
      m.x += (rnd() - 0.5) * 0.1;
      a.root.localToWorld(m);
      // 方向 = 机头朝向 + 轻微垂直散布；火箭为直射武器，
      // 演示模式下向靶区半瞄准（模拟飞行员压坡度进入射击航线）。
      // 高空不做对地半瞄准：地面靶标全在机腹下方，半瞄准会把整巢火箭拽成
      // 向下扎的弹雨（与地狱火同一类问题），高空按机头直射更符合观感。
      let dir0 = this._aimForward(new THREE.Vector3());
      this._arcadeAimAssist(m, dir0);
      dir0.x += (rnd() - 0.5) * 0.02;
      dir0.y += (rnd() - 0.5) * 0.015;
      dir0.normalize();
      // 对地半瞄准门（2026-09-19 #6 修复）：旧门 `y<=4` 在悬停高度（14）永远
      // 为假——火箭只会沿机头水平飞出、从地面目标头顶掠过，"火箭对地打不着"。
      // 改为「低空 或 机头已下俯」：dir0 是机头朝向单位向量，下俯时 dir0.y<0。
      // 阈值 -0.12（约下俯 7°）——悬停平飞（dir0.y≈0）不误触向下扎，压机头
      // 进入攻击航线时火箭才咬地面目标（符合"压坡度进入射击航线"观感）。
      // v6-g2：低空门限与瞄点都以地面为基准（旧实现用世界 y≤4 与写死 y=0.9，
      // 山地/远征关卡地面抬高后瞄点钻进地下，整巢火箭被拽向地面提前触地）
      const rp = a.root.position;
      // B4：火箭软锁锥角——拟真（默认）12°；仅街机快飞保留原 45° 强吸附。
      const rkArc = !!(typeof HOST !== 'undefined' && HOST.S && HOST.S.arcadeFly);
      if (this.targets && this.targets.enabled
        && (dir0.y < -0.12 || rp.y - this._groundH(rp.x, rp.z) <= 4)) {
        const tgt = this.targets.nearestAhead(rp, dir0, rkArc ? 45 : 12, ['barrel', 'truck']);
        if (tgt) {
          const to = _W_TO.set(tgt.pos.x, (tgt.pos.y || 0) + 0.9, tgt.pos.z).sub(m).normalize();
          dir0 = dir0.lerp(to, 0.6).normalize();
        }
      }
      const dir = dir0;

      r.g.visible = true;
      r.g.position.copy(m);
      r.g.quaternion.setFromUnitVectors(HF_FWD, dir);
      r.dir.copy(dir);
      r.vel = ROCKET.V0 + this._carrierBoost(dir);   // B1：火箭同一来源投影（V0 本身不动）
      r.life = 3.0;
      r.spin = rnd(TAU);
      r.smoke = 0;
      this.rocketAmmo--;
      if (this.onShot) this.onShot('rk');
      if (this.onSfx) this.onSfx('rocket');
      if (this.onAmmo) this.onAmmo('rk');

      // 出巢特效：巢口焰 + 烟
      this._puff(m.x, m.y, m.z, { color: 0xffc27a, s0: 0.22, s1: 0.6, life: 0.22, base: 0.85, add: true });
      this._puff(m.x, m.y, m.z, { color: 0x9aa4ac, s0: 0.25, s1: 1.1, life: 0.55, base: 0.5, rise: 0.15 });
      return true;
    }
    return false;
  }

  // 装填：机炮满弹 + 地狱火全数挂回 + 火箭巢满载
  reload(mountOn) {
    this.gunAmmo = GUN.AMMO;
    this.hfAmmo = 8;
    this.rocketAmmo = ROCKET.AMMO;
    for (const o of this.hfList) { this.launched.delete(o); o.visible = Boolean(mountOn); }
    this._resetFireCycle();   // v8-g2：挂位轮转/正射速计时归零
    if (this.onAmmo) { this.onAmmo('gun'); this.onAmmo('hf'); this.onAmmo('rk'); }
  }

  _resetFireCycle() {
    this._hfIdx = 0; this._rkSide = 0;
    this._gt = Math.min(this._gt || 0, 0); this._rkT = Math.min(this._rkT || 0, 0);
  }

  // P5-C：场地切换时清空全部瞬时武器视觉（对象池置 invisible，不销毁）。
  // 飞行中的火箭/曳光/地狱火/烟尘/破片/炮口焰/冲击波不得横跨进入新场地
  // （湖面下可见上一战场沙尘/弹体 = 验收点 4.2"切换场地后无残留"违反）。
  // 只清表现层：弹药、扳机、挂载可见性、launched 集合都不动——清理不破坏
  // 复用池与装填状态（G3 回归断言：清理后可直接再发射）。
  clearTransient() {
    this._terrainGunOutcomeTimes = null;
    if (HOST.weaponFeedback) HOST.weaponFeedback.clear();
    for (const t of this.tracers) t.m.visible = false;
    for (const r of this.ricochetTracers) r.m.visible = false;
    for (const f of this.flashes) f.m.visible = false;
    for (const p of this.puffs) p.m.visible = false;
    // WP5-A：池化实例随清场立即归零（不等下一帧 update 的 _syncPuffInstances）
    if (this._puffPools) for (const pool of this._puffPools) { pool.im.count = 0; pool.im.visible = false; }
    for (const r of this.rockets) r.g.visible = false;
    for (const f of this.frags) { f.m.visible = false; f.m.scale.setScalar(1); }
    for (const s of this.shocks) s.m.visible = false;
    if (this._shells) for (const sh of this._shells) sh.m.visible = false;
    if (this._mzlLight) this._mzlLight.intensity = 0;
    this._kick = 0;
    if (this.barrel) this.barrel.position.z = 0;
    for (const f of this.flying) { this.scene.remove(f.g); }
    this.flying.length = 0;
  }

  update(dt, cam, time, spinRatio) {
    const a = this.apache;
    this._updateRicochetTracers(dt);
    this._updateImpactFx(dt);
    this._camQuat = cam.quaternion;
    this._cam = cam;   // 锁定轴 = 玩家视线（环绕模式下机头与视线可差 90°）

    // ---- 机炮连发（625 发/分）----
    const mounted = this.barrel && this.barrel.visible;
    const fireBlocked = this.isFireBlocked();
    if (!fireBlocked && this.gunOn && mounted && this.gunAmmo > 0) {
      this._gt -= dt;
      while (this._gt <= 0) {
        this.shoot();
        this._gt += 60 / GUN.RPM;
        if (this.gunAmmo <= 0) break;
      }
      if (this.gunAmmo <= 0 && this.onToast) this.onToast('M230 弹药耗尽，' + (HOST.weaponReloadHint ? HOST.weaponReloadHint() : '按 V 装填'));
    } else if (!fireBlocked && this.gunOn && this.gunAmmo <= 0) {
      this.gunOn = false;
    } else {
      this._gt = Math.min(this._gt, 0);
    }

    // ---- 火箭连发（左右巢交替，齐射间隔 RIPPLE_SEC）----
    const rkMounted = this.pod && this.pod.visible;
    if (!fireBlocked && this.rocketOn && rkMounted && this.rocketAmmo > 0) {
      this._rkT -= dt;
      while (this._rkT <= 0) {
        this.launchRocket();
        this._rkT += ROCKET.RIPPLE_SEC;
        if (this.rocketAmmo <= 0) break;
      }
      if (this.rocketAmmo <= 0 && this.onToast) this.onToast('火箭耗尽，' + (HOST.weaponReloadHint ? HOST.weaponReloadHint() : '按 V 装填'));
    } else if (!fireBlocked && this.rocketOn && this.rocketAmmo <= 0) {
      this.rocketOn = false;
    } else {
      this._rkT = Math.min(this._rkT, 0);
    }

    // ---- 火箭弹体运动：加速 + 轻微弹道下坠 + 尾烟 + 自旋 + 触地起尘 ----
    for (const r of this.rockets) {
      if (!r.g.visible) continue;
      r.life -= dt;
      if (r.life <= 0) { r.g.visible = false; continue; }
      if (r.vel < ROCKET.VMAX) r.vel += ROCKET.ACC * dt;
      // phys1 无控弹道重力下坠：航向每秒下压 g·cosθ/v 弧度（越快越平直，同真实弹道）
      r.dir.y -= G_U * Math.sqrt(Math.max(0, 1 - r.dir.y * r.dir.y)) / Math.max(1, r.vel) * dt;
      r.dir.normalize();
      // phys1 分段推进：提速后单帧位移可达 ~2.7u，按 ≤1.5u 小步走并逐步判定，防止穿过目标
      const _rkLen = r.vel * dt, _rkN = Math.max(1, Math.ceil(_rkLen / 1.5));
      let _rkHit = false;
      for (let _k = 0; _k < _rkN && !_rkHit; _k++) {
      if (this._terrainAdvanceBlocked(r.g.position, r.dir, _rkLen / _rkN)) {
        emitTerrainOutcome.call(this, 'rk', HOST.S ? HOST.S.time : 0);
        this.explosion(r.g.position.x, this._sliceGround(r.g.position) + 0.1, r.g.position.z, 2);
        if (this.targets && this.targets.splash) this.targets.splash(r.g.position.x, r.g.position.z, 4.5, 2, null, true, r.dir);
        if (this.narrative && this.narrative.enabled && this.narrative.hitTest) this.narrative.hitTest(r.g.position, 2);
        r.g.visible = false; _rkHit = true; break;
      }
      // 命中检测：火箭威力中（卡车/油桶一发，装甲车两发）
      if (this.targets && this.targets.hitTest(r.g.position, 2, r.dir)) {
        if (this.onHitMark) this.onHitMark(true);
        this.explosion(r.g.position.x, Math.max(0.4, r.g.position.y), r.g.position.z, 2);
        r.g.visible = false; _rkHit = true; break;
      }
      // 空中目标掠过命中（无控弹道碰上气球/靶机也算，0.5u 判定余量）
      if (this.airTargets && this.airTargets.enabled && this.airTargets.hitTest(r.g.position, 2, 0.5)) {
        if (this.onEffectiveHit) this.onEffectiveHit(2);
        if (this.onHitMark) this.onHitMark();
        this._puff(r.g.position.x, r.g.position.y, r.g.position.z,
          _WP_RK_AIR_HIT);
        r.g.visible = false; _rkHit = true; break;
      }
      // Phase 20-A：敌机掠过命中（无控火箭碰上也算——威力 2 足以重创，0.5u 判定余量）
      if (this.enemyAir && this.enemyAir.enabled && this.enemyAir.hitTest(r.g.position, 2, 0.5)) {
        if (this.onEffectiveHit) this.onEffectiveHit(2);
        if (this.onHitMark) this.onHitMark();
        this._puff(r.g.position.x, r.g.position.y, r.g.position.z,
          _WP_RK_ENEMY_HIT);
        r.g.visible = false; _rkHit = true; break;
      }
      // Phase 21：基地设施命中（雷达/防空车/弹药库；hitTest 内按 radius 限域，只在基地扇区生效）
      if (this.narrative && this.narrative.enabled && this.narrative.hitTest(r.g.position, 2)) {
        if (this.onEffectiveHit) this.onEffectiveHit(2);
        if (this.onHitMark) this.onHitMark();
        this.explosion(r.g.position.x, Math.max(0.4, r.g.position.y), r.g.position.z, 2);
        r.g.visible = false; _rkHit = true; break;
      }
      // 触地：扬起尘土后消失（不用等到 life 耗尽；适配沙丘与峡谷地形高程）
      const gy = this._sliceGround(r.g.position);
      if (r.g.position.y <= gy + 0.03) {
        emitTerrainOutcome.call(this, 'rk', HOST.S ? HOST.S.time : 0);
        const p = r.g.position;
        this._puff(p.x, gy + 0.05, p.z, _WP_RK_GROUND_A);
        this._puff(p.x, gy + 0.05, p.z, _WP_RK_GROUND_B);
        if (this.targets && this.targets.splash) this.targets.splash(p.x, p.z, 4.5, 2, null, true, r.dir);
        if (this.narrative && this.narrative.enabled && this.narrative.hitTest) this.narrative.hitTest(p, 2);
        r.g.visible = false; _rkHit = true; break;
      }
      }
      if (_rkHit) continue;
      r.g.quaternion.setFromUnitVectors(HF_FWD, r.dir);
      // 自旋（Hydra 出巢后高速旋转稳定）
      r.spin += dt * 30;
      r.g.rotateZ(r.spin);
      // 尾烟：白灰烟 + 火焰核心
      // phys1：按飞行距离吐烟——每 1.4u 一团，一帧最多 3 团沿弹道往回补（提速后尾烟不断成虚线）
      r.smoke -= r.vel * dt;
      for (let _s = 0; r.smoke <= 0 && _s < 3; _s++) {
        const back = -r.smoke, p = r.g.position;
        r.smoke += 1.4;
        const px = p.x - r.dir.x * back, py = p.y - r.dir.y * back, pz = p.z - r.dir.z * back;
        this._puff(px, py, pz, _WP_RK_SMOKE);
        if (_s === 0) this._puff(p.x, p.y, p.z, _WP_RK_FLAME);
      }
      if (r.smoke < 0) r.smoke = 0;
    }

    // ---- 炮管后坐恢复 ----
    if (this.barrel) {
      const o = a.origin && a.origin.get(this.barrel), d = a.explodeDir && a.explodeDir.get(this.barrel);
      const z0 = (o ? o.z : 0) + (d ? d.z * (a._explodeT || 0) * 2.4 : 0);
      if (this._kick > 1e-4) this._kick *= Math.exp(-17 * dt);
      else this._kick = 0;
      const z = z0 - this._kick;
      if (this.barrel.position.z !== z) this.barrel.position.z = z;
    }

    // ---- 曳光运动/衰减 + 靶标命中 ----
    for (const t of this.tracers) {
      if (!t.m.visible) continue;
      t.life -= dt;
      if (t.life <= 0) { t.m.visible = false; continue; }
      // 【分段推进（2026-09-15）：vel=260 后单帧位移 ~4.3u，逐帧"点测"会
      // 直接穿过小目标（无人机命中半径 0.85+1 → 直径 3.7u < 单帧步长）。
      // 按 ≤0.8u 切片、逐段判定、命中即止——每帧最多结算一次伤害，与旧语义一致。
      const stepLen = t.vel * dt;
      const segN = Math.min(12, Math.max(1, Math.ceil(stepLen / 0.8)));
      let consumed = false;
      for (let si = 0; si < segN && !consumed; si++) {
        if (this._terrainAdvanceBlocked(t.m.position, t.dir, stepLen / segN)) {
          emitTerrainOutcome.call(this, 'gun', HOST.S ? HOST.S.time : 0);
          t.m.visible = false; consumed = true; break;
        }
        // 空中目标命中（机炮对空：无人机/靶机/气球气球皮，0.5u 容错余量提升命中手感）
        if (this.airTargets && this.airTargets.enabled) {
          const ah = this.airTargets.hitTest(t.m.position, 1, 0.5);
          if (ah) {
            if (this.onEffectiveHit) this.onEffectiveHit(1);
            t.m.visible = false;
            if (this.onHitMark) this.onHitMark();
            this._puff(t.m.position.x, t.m.position.y, t.m.position.z,
              _WP_GUN_AIR_HIT);
            consumed = true;
            break;
          }
        }
        // Phase 20-A：敌机命中（机炮 1/发——HP 8 需 8 发；0.5u 判定余量）
        if (this.enemyAir && this.enemyAir.enabled) {
          const eh = this.enemyAir.hitTest(t.m.position, 1, 0.5);
          if (eh) {
            if (this.onEffectiveHit) this.onEffectiveHit(1);
            t.m.visible = false;
            if (this.onHitMark) this.onHitMark();
            this._puff(t.m.position.x, t.m.position.y, t.m.position.z,
              _WP_GUN_ENEMY_HIT);
            consumed = true;
            break;
          }
        }
        // Phase 21：基地设施命中（机炮 1/发——雷达 hp2/防空车 hp3/弹药库 hp1；
        // hitTest 内按 radius 限域，只在基地扇区生效）
        if (this.narrative && this.narrative.enabled) {
          const nh = this.narrative.hitTest(t.m.position, 1);
          if (nh) {
            if (this.onEffectiveHit) this.onEffectiveHit(1);
            t.m.visible = false;
            if (this.onHitMark) this.onHitMark();
            this._puff(t.m.position.x, t.m.position.y, t.m.position.z,
              _WP_GUN_ENEMY_HIT);
            consumed = true;
            break;
          }
        }
        // 命中检测：按目标材质分型表现 ——
        //   装甲（坦克）:钢芯弹跳飞，火花四溅+尘圈（未穿甲观感）
        //   油桶:每次命中都窜起火光（燃料易燃）
        //   卡车:尘土+金属闪
        if (this.targets && this.targets.enabled) {
          const hitT = this.targets.hitTestDir(t.m.position, 1, t.dir);
          if (hitT) {
            t.m.visible = false;
            // 建筑和岩壁是掩体，不亮有效命中标记。
            if (this.onHitMark && hitT.type !== 'building' && hitT.type !== 'rock' && hitT._effectiveHit !== false) this.onHitMark();
            const p = t.m.position;
            if (hitT._ricochet) {
              this._lastHitKind = 'ricochet';
              if (hitT._reflectedDir) this.ricochet(p, { x: -hitT._reflectedDir.x, y: -hitT._reflectedDir.y, z: -hitT._reflectedDir.z });
              consumed = true;
              break;
            }
            this._lastHitKind = hitT._penetrated ? 'penetration' : 'impact';
            if (hitT.type === 'tank') {
              this._puff(p.x, p.y, p.z, _WP_GUN_TANK_SPARK);
              this._puff(p.x + (rnd() - 0.5) * 0.2, p.y + (rnd() - 0.5) * 0.2, p.z + (rnd() - 0.5) * 0.2,
                _WP_GUN_TANK_EMBER);
              this._puff(p.x, p.y, p.z, _WP_GUN_TANK_SMOKE);
            } else if (hitT.type === 'barrel') {
              this._puff(p.x, p.y, p.z, _WP_GUN_BARREL_HIT);
            } else {
              this._puff(p.x, p.y, p.z, _WP_GUN_SOFT_FLASH);
              this._puff(p.x, p.y, p.z, _WP_GUN_SOFT_DUST);
            }
            consumed = true;
            break;
          }
        }
        // P5-G2 敌方步兵（27-infantry）：30mm 一发倒地
        if (this.onInfantryHit && this.onInfantryHit(t.m.position)) {
          t.m.visible = false;
          if (this.onHitMark) this.onHitMark();
          consumed = true;
          break;
        }
        // 打进远景树林（31-scenery）：飞叶 + 摇晃，挨够子弹倒下
        if (this.onTreeHit && this.onTreeHit(t.m.position, t.dir)) {
          t.m.visible = false;
          consumed = true;
          break;
        }
        // 触地（适配沙丘与峡谷地形高程）
        const gy = this._sliceGround(t.m.position);
        if (t.m.position.y <= gy + 0.05) {
          emitTerrainOutcome.call(this, 'gun', HOST.S ? HOST.S.time : 0);
          this._puff(t.m.position.x, gy + 0.06, t.m.position.z,
            _WP_GUN_GROUND_A);
          this._puff(t.m.position.x + (rnd() - 0.5) * 0.2, gy + 0.04, t.m.position.z + (rnd() - 0.5) * 0.2,
            _WP_GUN_GROUND_B);
          t.m.visible = false;
          consumed = true;
          break;
        }
      }
      // 曳光管全程燃烧（材质为池内共享，不做逐弹淡出）
    }

    // ---- 炮口焰衰减 ----
    for (const f of this.flashes) {
      if (!f.m.visible) continue;
      f.life -= dt;
      if (f.life <= 0) { f.m.visible = false; continue; }
      f.m.material.opacity = f.life / 0.055 * 0.95;
    }

    // ---- 地狱火飞行 ----
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i];
      f.t += dt;
      // 比例导引：激光/雷达持续修正航向（目标存活时每秒收敛 ~90%，
      // 弹道先直飞后弧线追目标——被其他火力击毁的目标自动转入直飞）
      if (f.tgt && f.tgt.alive && this._clearTerrainSight(f.g.position,
        _WP_SIGHT.set(f.tgt.pos.x, f.air ? f.tgt.pos.y : (f.tgt.pos.y || 0) + 0.9, f.tgt.pos.z))) {
        // 地面靶标的 pos.y 是底座（0），要抬到车体中线 0.9；空中目标的 pos
        // 本身就是实时世界坐标，直接用——照抄 0.9 会把导弹一路压向地面。
        const p = f.tgt.pos;
        const to = (f.air ? _HF_TO.set(p.x, p.y, p.z)
                          : _HF_TO.set(p.x, (p.y || 0) + 0.9, p.z)).sub(f.g.position).normalize();
        f.dir.lerp(to, 1 - Math.pow(1 - 4.5 / 60, dt * 60)).normalize();   // phys1 导引加快；v6-g2 帧率无关（60fps 等价旧 dt*4.5）
      }
      // phys1：AGM-114 实弹约 425m/s（1.3 倍音速）≈187u/s；取 150u/s（约 340m/s），
      // 离轨后约 1 秒加到巡航。旧值 34u/s（77m/s）像慢悠悠的无人机
      f.v += (150 - f.v) * (1 - Math.pow(1 - 2.6 / 60, dt * 60));   // v6-g2：帧率无关（60fps 等价旧 dt*2.6）
      const _hfLen = f.v * dt, _hfN = Math.max(1, Math.ceil(_hfLen / 1.5));
      let _hfHit = false;
      for (let _k = 0; _k < _hfN && !_hfHit; _k++) {
      if (this._terrainAdvanceBlocked(f.g.position, f.dir, _hfLen / _hfN)) {
        emitTerrainOutcome.call(this, 'hf', HOST.S ? HOST.S.time : 0);
        this.explosion(f.g.position.x, this._sliceGround(f.g.position) + 0.1, f.g.position.z, 3);
        if (this.targets && this.targets.splash) this.targets.splash(f.g.position.x, f.g.position.z, 5.5, 3, null, true, f.dir);
        if (this.narrative && this.narrative.enabled && this.narrative.hitTest) this.narrative.hitTest(f.g.position, 3);
        this.scene.remove(f.g); this.flying.splice(i, 1); _hfHit = true; break;
      }
      // 命中检测：地狱火威力大（一发毁任何地面靶标）
      if (this.targets && this.targets.hitTest(f.g.position, 3, f.dir)) {
        if (this.onHitMark) this.onHitMark(true);
        this.explosion(f.g.position.x, f.g.position.y, f.g.position.z, 3);
        this.scene.remove(f.g);
        this.flying.splice(i, 1);
        _hfHit = true; break;
      }
      // 空中目标掠过命中（大威力对气球/靶机同样是毁灭性的一击）。
      // 余量 0.6：弹速 34u/s，逐帧步进 ~0.55u，零余量会在两帧间穿过小目标。
      if (this.airTargets && this.airTargets.enabled && this.airTargets.hitTest(f.g.position, 3, 0.6)) {
        if (this.onEffectiveHit) this.onEffectiveHit(3);
        if (this.onHitMark) this.onHitMark();
        this.explosion(f.g.position.x, f.g.position.y, f.g.position.z, 3);
        this.scene.remove(f.g);
        this.flying.splice(i, 1);
        _hfHit = true; break;
      }
      // Phase 20-A：敌机命中（地狱火 3 伤——标准 3 发击落；比例导引对规避
      // 机动敌机同样有效——导引转向率 0.95 远高于敌机机动率）
      if (this.enemyAir && this.enemyAir.enabled && this.enemyAir.hitTest(f.g.position, 3, 0.6)) {
        if (this.onEffectiveHit) this.onEffectiveHit(3);
        if (this.onHitMark) this.onHitMark();
        this.explosion(f.g.position.x, f.g.position.y, f.g.position.z, 3);
        this.scene.remove(f.g);
        this.flying.splice(i, 1);
        _hfHit = true; break;
      }
      // Phase 21：基地设施命中（地狱火 3 伤——雷达/弹药库一发毁、防空车一发毁；
      // hitTest 内按 radius 限域，只在基地扇区生效）
      if (this.narrative && this.narrative.enabled && this.narrative.hitTest(f.g.position, 3)) {
        if (this.onEffectiveHit) this.onEffectiveHit(3);
        if (this.onHitMark) this.onHitMark();
        this.explosion(f.g.position.x, f.g.position.y, f.g.position.z, 3);
        this.scene.remove(f.g);
        this.flying.splice(i, 1);
        _hfHit = true; break;
      }
      // 触地爆炸：未锁定或丢失目标的地狱火撞地时引爆，不钻入地下
      const gy = this._sliceGround(f.g.position);
      if (f.g.position.y <= gy + 0.1) {
        emitTerrainOutcome.call(this, 'hf', HOST.S ? HOST.S.time : 0);
        this.explosion(f.g.position.x, gy + 0.2, f.g.position.z, 3);
        if (this.targets && this.targets.splash) this.targets.splash(f.g.position.x, f.g.position.z, 5.5, 3, null, true, f.dir);
        if (this.narrative && this.narrative.enabled && this.narrative.hitTest) this.narrative.hitTest(f.g.position, 3);
        f.g.visible = false;
        this.scene.remove(f.g);
        this.flying.splice(i, 1);
        _hfHit = true; break;
      }
      }
      if (_hfHit) continue;
      // 弹体朝向逐帧对齐飞行方向（比例导引会让 dir 转向，弹体外观必须跟随）
      f.g.quaternion.setFromUnitVectors(HF_FWD, f.dir);
      f.smoke -= dt * Math.max(1, f.v / 34);   // phys1：按飞行距离吐烟
      if (f.smoke <= 0 && f.t < 2.6) {
        f.smoke = 0.028;
        const r = f.g.position;
        this._puff(r.x, r.y, r.z, _WP_HF_SMOKE);
        this._puff(r.x - f.dir.x * 0.4, r.y - f.dir.y * 0.4, r.z - f.dir.z * 0.4,
          _WP_HF_FLAME);
      }
      if (f.t > 5.2) {                         // 飞出视界后回收（模板复用，只移除不销毁）
        // 【射程修正（2026-09-15）】原上限 3.2s、巡航 34u/s ⇒ 航程 ≈100u，
        // 实测 120u 处的空中目标"锁得上但永远打不到"（导弹半途回收）。
        // 现 5.2s ⇒ 航程 ≈150u，与机炮曳光（156u）同一交战包线。
        // 并发上限由挂载数决定（hfAmmo ≤ 8），不构成性能负担。
        this.scene.remove(f.g);
        this.flying.splice(i, 1);
      }
    }

    // ---- 破片：抛射 + 重力 + 翻滚，落地停留至寿命结束 ----
    for (const f of this.frags) {
      if (!f.m.visible) continue;
      f.t += dt;
      if (f.t >= f.life) { f.m.visible = false; continue; }
      if (!f.rest) {
        f.v.y -= G_U * dt;   // phys1 统一真实重力
        f.m.position.addScaledVector(f.v, dt);
        // phys2 落地：按实际地面高度（沙丘/峡谷不再悬空或埋进地里）；
        //   砸地快的弹一下（保留 25% 竖直速度、水平摩擦掉一半、翻滚减慢），慢了就停住
        const gy = this._groundH(f.m.position.x, f.m.position.z) + 0.05;
        if (f.m.position.y <= gy) {
          f.m.position.y = gy;
          if (f.v.y < -1.6) { f.v.y *= -0.25; f.v.x *= 0.5; f.v.z *= 0.5; f.w.multiplyScalar(0.5); }
          else { f.v.set(0, 0, 0); f.w.multiplyScalar(0.1); f.rest = true; }
        }
      }
      f.m.rotation.x += f.w.x * dt;
      f.m.rotation.y += f.w.y * dt;
      f.m.rotation.z += f.w.z * dt;
      // 寿命尾段缩小消隐
      const tail = f.t / f.life;
      if (tail > 0.75) f.m.scale.setScalar(Math.max(0.01, (1 - tail) / 0.25));
    }

    // ---- 冲击波环：快速扩张 + 淡出 ----
    for (const s of this.shocks) {
      if (!s.m.visible) continue;
      s.t += dt;
      const maxT = (s.tier >= 3 ? 0.65 : 0.45);
      const k = s.t / maxT;
      if (k >= 1) { s.m.visible = false; continue; }
      const maxR = (s.tier >= 3 ? 10.5 : 5.8);
      s.m.scale.setScalar(0.5 + (1 - (1 - k) * (1 - k)) * maxR);   // 先快后慢（气浪减速）
      s.m.material.opacity = (1 - k) * (1 - k) * (s.tier >= 3 ? 0.85 : 0.65);
    }

    // ---- 烟尘 ----
    for (const p of this.puffs) {
      if (!p.m.visible) continue;
      p.life -= dt;
      if (p.life <= 0) { p.m.visible = false; continue; }
      const k = p.life / p.life0;
      p.m.position.y += p.rise * dt;
      const s = p.s0 + (p.s1 - p.s0) * (1 - k);
      p.m.scale.setScalar(s);
      p.alpha = p.base * (p.lin ? k * Math.min(1, (1 - k) * 6) : k * k);   // lin：先快速浮现再线性淡出
      p.m.quaternion.copy(cam.quaternion);
    }
    this._syncPuffInstances(cam);
  }
}
