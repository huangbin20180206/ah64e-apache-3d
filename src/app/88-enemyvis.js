// ============================================================
// 88-enemyvis.js — 敌方武装直升机渲染薄层（Phase 20-A）
// ============================================================
// 85-samvis 同款纪律：只读 87-enemyair 纯逻辑状态做视觉镜像，零每帧分配
// （scratch/池全构造期建立）。程序化建机（26-airtargets 先例风格）——
// **零新增 mesh 类别**：仅程序化 MeshStandardMaterial（顶点色）/Box/Cylinder/Sphere 几何，
// 静态体 mergeGeos 合并 → 每机 2 mesh（合并体+旋翼盘），2 机 4 draws，
// 且仅任务局 spawn（默认场景 visible=false——基线 tri/draws 逐位不变）。
//
//   接口（65-weapons 对空链 / 46-fpview 锁定框经此桥接）：
//     enabled   —— 任务局且仍有活机（缓存，getter 零分配）
//     nearest(from, dir, coneDeg) —— 锥内最近敌机 {t, d}（t=包装对象，
//                   持久 pos:Vector3 供 65/46 直接用）
//     hitTest(pos, dmg, margin)   —— 转发 87（击落同步启动坠毁动画）
//     update(time) / clearVisual()
//     attachKamikaze(km) / kamikazeBoom(x,y,z) —— v5-drone 自杀无人机视觉与命中桥接
//                   （nearest/hitTest/enabled 一并覆盖无人机）
//   事件消费：fireEvent（曳光视觉：从敌机沿机头方向飞行的亮橙短段，命中
//   版飞抵后 puff 爆闪）；killEvent 由 70-app 消费计分（88 只做动画）。
// ============================================================

const _evV = new THREE.Vector3();   // 求解 scratch
const _evF = new THREE.Vector3();   // 曳光朝向 scratch（与 _evV 分开——同对象两用会互相覆盖）
const _EV_PUFF_HIT = { color: 0xffd28a, s0: 0.15, s1: 0.5, life: 0.18, base: 0.9, add: true };
const _EV_PUFF_SMK = { color: 0x2f2f2f, s0: 0.14, s1: 0.6, life: 0.5, base: 0.5 };
// v6-g4：坠毁尾梁火焰 puff 参数常量化（原每 0.04s 新建对象字面量）
const _EV_PUFF_FIRE = { color: 0xff5511, s0: 0.25, s1: 0.9, life: 0.28, base: 0.95, add: true, hdr: 2.2 };

// 程序化敌机部件 → 合并几何（2026-10-15 真实化，参照"雌鹿"系列重型武装直升机）
// 真实尺寸 1u≈2.27m：机身长 17.5m≈7.7u、旋翼直径 17.3m≈7.6u（旧版旋翼 4.6u，比阿帕奇
// 6.46u 还小，比例失调）。纵列双座气泡座舱、机背双发、下反短翼挂火箭巢、机头炮塔、
// 尾梁+垂尾+右侧尾桨。顶点色合批：机身 1 mesh + 旋翼 1 mesh（每机 2 draw 不变）。
function _evPartsBody() {
  const k = vcKit();
  const OL = 0x4d5838, TN = 0x86784f, DK = 0x1c201b, GL = 0x22363f, MG = 0x3a4230;
  const HP = Math.PI / 2;
  k.box(0.86, 0.92, 3.30, OL, 0, 0, 0.25);                   // 主机身
  k.box(0.70, 0.30, 2.60, OL, 0, -0.55, 0.35);               // 机腹
  k.cyl(0.26, 0.44, 1.05, 12, OL, 0, -0.08, 2.40, HP, 0, 0); // 机头收尖
  k.sph(0.34, GL, 0, 0.28, 2.25, 0.95, 0.80, 1.55);          // 前座（射手）气泡座舱
  k.sph(0.36, GL, 0, 0.55, 1.45, 0.95, 0.85, 1.45);          // 后座（驾驶）气泡座舱
  k.sph(0.15, DK, 0, -0.42, 2.80);                           // 机头炮塔
  k.box(0.04, 0.04, 0.45, DK, 0, -0.48, 3.02);               // 炮管
  for (const sx of [-0.30, 0.30]) {
    k.cyl(0.22, 0.24, 1.70, 12, MG, sx, 0.62, 0.20, HP, 0, 0);   // 机背双发
    k.cyl(0.18, 0.18, 0.06, 12, DK, sx, 0.62, 1.07, HP, 0, 0);   // 进气口
    k.cyl(0.15, 0.20, 0.35, 10, DK, sx * 1.35, 0.55, -0.75, HP, 0, sx > 0 ? -0.5 : 0.5);   // 排气口
  }
  k.box(0.50, 0.32, 0.90, OL, 0, 0.78, -0.15);               // 主减速器整流罩
  // 短翼（下反 ~11°）+ 4 个挂点火箭巢 + 翼尖导弹挂架
  for (const sx of [-1, 1]) {
    k.box(1.55, 0.09, 0.62, OL, sx * 1.15, -0.02, 0.05, 0, 0, -sx * 0.19);
    for (const r of [0.75, 1.35]) {
      const y = -0.05 - Math.sin(0.19) * r - 0.22;
      k.box(0.06, 0.18, 0.30, DK, sx * r, y + 0.13, 0.05);
      k.cyl(0.13, 0.13, 0.80, 10, MG, sx * r, y, 0.10, HP, 0, 0);
      k.cyl(0.10, 0.10, 0.02, 10, DK, sx * r, y, 0.51, HP, 0, 0);
    }
    k.box(0.10, 0.10, 0.85, DK, sx * 1.95, -0.30, 0.05);
    k.box(0.02, 0.30, 0.60, TN, sx * 0.44, 0.05, 0.6);       // 侧面迷彩块
    k.box(0.02, 0.24, 0.50, TN, sx * 0.44, -0.22, -0.7);
  }
  // 尾梁、垂尾、平尾、尾桨（右侧）
  k.cyl(0.14, 0.30, 3.30, 10, OL, 0, 0.22, -3.00, -HP, 0, 0);
  k.box(0.09, 1.10, 0.72, OL, 0, 0.75, -4.55, -0.32, 0, 0);
  k.box(1.40, 0.05, 0.36, OL, 0, 0.28, -4.15);
  k.box(0.02, 1.25, 0.10, DK, 0.13, 0.95, -4.65);
  k.box(0.02, 0.10, 1.25, DK, 0.13, 0.95, -4.65);
  // 起落架（收放式，放下态示意）
  for (const sx of [-0.46, 0.46]) {
    k.box(0.05, 0.35, 0.05, DK, sx, -0.75, 0.05);
    k.cyl(0.15, 0.15, 0.10, 10, DK, sx, -0.92, 0.05, 0, 0, HP);
  }
  k.cyl(0.11, 0.11, 0.18, 10, DK, 0, -0.85, 2.00, 0, 0, HP);
  return k.build();
}
// v5-drone：沙赫德-136 自杀无人机程序化兜底机体（机头 +Z；GLB 就位后换壳）
// 细长机身 + 大后掠三角翼 + 翼尖立尾 + 尾部推进桨，顶点色合批为 1 mesh。
function _evPartsDrone() {
  const k = vcKit();
  const GR = 0x5d6368, DK = 0x22262a, RD = 0x7a2b22;
  const HP = Math.PI / 2;
  k.cyl(0.11, 0.15, 1.55, 10, GR, 0, 0, 0, HP, 0, 0);          // 机身
  k.cyl(0.0, 0.11, 0.32, 10, RD, 0, 0, 0.93, HP, 0, 0);        // 战斗部鼻锥
  for (const sx of [-1, 1]) {
    k.box(1.05, 0.04, 0.62, GR, sx * 0.52, 0, -0.22, 0, sx * 0.62, 0);   // 后掠三角翼
    k.box(0.04, 0.30, 0.34, DK, sx * 0.98, 0.12, -0.52);                 // 翼尖立尾
  }
  k.cyl(0.05, 0.05, 0.12, 8, DK, 0, 0, -0.84, HP, 0, 0);       // 尾部发动机
  k.box(0.62, 0.03, 0.06, DK, 0, 0, -0.92);                    // 推进桨（静态示意）
  return k.build();
}
const _EV_PUFF_KZ = { color: 0x2a2a2a, s0: 0.14, s1: 0.7, life: 0.45, base: 0.6 };      // 俯冲尾烟
const _EV_PUFF_KZF = { color: 0xff6a22, s0: 0.12, s1: 0.5, life: 0.25, base: 0.9, add: true };   // 坠落火焰
function _evPartsRotor() {
  const k = vcKit();
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 2 / 5;
    k.box(0.20, 0.03, 3.65, 0x1a1d1a, Math.sin(a) * 1.95, 0, Math.cos(a) * 1.95, 0, a, 0);
  }
  k.cyl(0.22, 0.22, 0.20, 10, 0x2a2e29, 0, 0, 0);
  return k.build();
}

class EnemyVis {
  constructor(scene, enemyAir, fx) {
    this.scene = scene;
    this.enemyAir = enemyAir;
    this.fx = fx || null;          // WeaponRig（爆炸/烟尘池复用；击落触地爆）
    this._live = 0;                // enabled 缓存（update 刷新——getter 零分配）
    // 共享材质（程序化先例：MeshStandardMaterial 两枚，零新增类别）
    const bodyMat = vcMat(0.70, 0.28);
    const rotorMat = vcMat(0.55, 0.40);
    // D4：夜间敌方弱轮廓光——对敌机材质（含 GLB 换壳后的材质）做极弱冷色自发光，
    // 让夜色下的暗色敌机机影与天空/地面保持轮廓对比；昼间/热成像不生效（见 _syncNightRim）。
    this._rimMats = new Set([bodyMat, rotorMat]);
    this._rimOn = false;
    const bodyGeo = _evPartsBody(), rotorGeo = _evPartsRotor();
    this.units = [];
    for (let i = 0; i < 2; i++) {
      const g = new THREE.Group();
      // v6-g4：先偏航后俯仰（与 70-loop 机体、16-targetmodels 同为 YXZ）——默认 XYZ 会让
      // 俯仰绕世界 X 轴，航向沿 ±X 时机头不俯仰、朝 −Z 时俯仰反号
      g.rotation.order = 'YXZ';
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      const rotor = new THREE.Mesh(rotorGeo, rotorMat);
      rotor.position.set(0, 1.0, -0.15);
      g.add(body, rotor);
      g.visible = false;
      g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
      scene.add(g);
      this.units.push({ g, rotor, tail: null, spin: i * 1.7 });
    }
    // 2026-10-18：真实 Mi-24 模型换壳（Sketchfab "Mi-24 Hind" by duanesmind，CC BY 4.0，
    // 见 assets/targets/mi24-LICENSE.txt）。加载完成前/失败时保留上面的程序化机体兜底。
    // 机头 = 模型 +Z（与本文件朝向约定一致）；主旋翼 Top_Rotor、尾桨 Tail_Rotor 为独立节点。
    // 2026-10-18 ASSETS2：2 号机换 Mi-8 运输/武装直升机（Sketchfab "Russian Transport Heli" by
    // jeandiz，CC BY 4.0，见 CREDITS.md）——两架敌机外形不同更好认。Mi-8 内部节点带 -90°X 父旋转，
    // 主旋翼 Rotor_Hub 绕自身 Z 转（spinAxis 'z'），尾桨 rotor_q 绕 X 转；机身长 18.2m≈8.0u。
    // C7：敌机换壳 GLB 改到首次进入任务（enemyAir.active）时才加载——首屏展示态
    // 不再下载 mi24/mi8（≈1.5MB）。程序化机体在加载完成前/失败时兜底，外观不变。
    this._shellsStarted = false;
    this._shellDefs = [
      { url: 'assets/targets/mi24.glb', body: 'Body_lambert1_0', len: 7.7, rotor: 'Top_Rotor', tail: 'Tail_Rotor', axis: 'y', units: [0] },
      { url: 'assets/targets/mi8.glb', body: 'body', len: 8.0, rotor: 'Rotor_Hub', tail: 'rotor_q', axis: 'z', units: [1] },
    ];
    // nearest/hitTest 桥接包装（持久对象——65/46 拿到 t.pos 直接可用）
    this.wraps = [0, 1].map(i => ({
      i, type: 'enemy', label: '敌方武装直升机',
      pos: new THREE.Vector3(), alive: true, hp: 0,
    }));
    // 敌机曳光池（8 条亮橙拉长段，MeshBasic 加色——65 曳光同观感）
    const trGeo = new THREE.BoxGeometry(0.07, 0.07, 1.1);
    const trMat = new THREE.MeshBasicMaterial({ color: 0xffb04e, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.95 });
    this.tracers = [];
    for (let k = 0; k < 8; k++) {
      const m = new THREE.Mesh(trGeo, trMat);
      m.visible = false; m.renderOrder = 8;
      scene.add(m);
      this.tracers.push({ m, t: 0, hit: false });
    }
    // 坠毁动画槽 ×2（击落位置起螺旋下坠，触地 fx.explosion）
    this.crashes = [0, 1].map(() => ({ on: false, t: 0, x: 0, y: 0, z: 0, vy: 0, g: null }));
    this.kamikaze = null;          // v5-drone：自杀无人机纯逻辑（attachKamikaze 注入）
    this.kzUnits = null; this.kzWraps = null;
  }

  get enabled() { return this._live > 0; }

  // 锥内最近敌机（65-weapons 软锁/地狱火竞争、46-fpview 锁定框共用）
  nearest(from, dir, coneDeg) {
    if (!this.enabled) return null;
    let best = null, bestD = 1e9;
    for (const u of this.enemyAir.units) {
      if (!u.on || u.phase === 'down') continue;
      _evV.set(u.x, u.y, u.z).sub(from);
      const d = _evV.length();
      _evV.normalize();
      if (_evV.dot(dir) <= Math.cos(coneDeg * DEG)) continue;
      if (d < bestD) { best = u; bestD = d; }
    }
    const kz = this.kamikaze;
    let bestKz = null;
    if (kz && kz.active) {
      for (let k = 0; k < kz.n; k++) {
        const u = kz.units[k];
        if (!u.on) continue;
        _evV.set(u.x, u.y, u.z).sub(from);
        const d = _evV.length();
        _evV.normalize();
        if (_evV.dot(dir) <= Math.cos(coneDeg * DEG)) continue;
        if (d < bestD) { bestKz = u; bestD = d; }
      }
    }
    if (bestKz) {
      const w = this.kzWraps[bestKz.i];
      w.pos.set(bestKz.x, bestKz.y, bestKz.z);
      w.hp = bestKz.hp; w.alive = true;
      return { t: w, d: bestD };
    }
    if (!best) return null;
    const w = this.wraps[best.i];
    w.pos.set(best.x, best.y, best.z);
    w.hp = best.hp; w.alive = true;
    return { t: w, d: bestD };
  }

  // 玩家武器命中入口（曳光/火箭/地狱火转发 87；击落同步启动坠毁动画）
  hitTest(pos, dmg, margin = 0) {
    const u = this.enemyAir.hitTest(pos, dmg, margin);
    if (u && u.phase === 'down') this._startCrash(u);
    if (u || !this.kamikaze) return u;
    // v5-drone：自杀无人机同链命中（机炮/火箭/地狱火）；击落同步启动坠落动画
    const k = this.kamikaze.hitTest(pos, dmg, margin);
    if (k && k.phase === 'down') this._kzStartFall(k);
    return k;
  }

  // ---------- v5-drone：自杀无人机视觉池（attachKamikaze 后启用） ----------
  // 每机 1 个合并机体 mesh + 1 个告警灯（预警/俯冲闪烁），全部构造期建好、默认隐藏。
  attachKamikaze(km) {
    if (!km || this.kamikaze === km) return;
    this.kamikaze = km;
    const geo = _evPartsDrone(), mat = vcMat(0.62, 0.30);
    if (this._rimMats) this._rimMats.add(mat);
    this._rimOn = false;   // 新材质接入后强制下一帧重新同步夜间轮廓光
    const lampGeo = new THREE.SphereGeometry(0.07, 6, 5);
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xff3020 });
    this.kzUnits = [];
    this.kzWraps = [];
    for (let i = 0; i < km.units.length; i++) {
      const g = new THREE.Group();
      g.rotation.order = 'YXZ';   // v6-g4：同上，俯冲无人机机头须真实下压
      const body = new THREE.Mesh(geo, mat);
      const lamp = new THREE.Mesh(lampGeo, lampMat);
      lamp.position.set(0, 0.16, 0.2);
      g.add(body, lamp);
      g.visible = false;
      g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
      this.scene.add(g);
      this.kzUnits.push({ g, lamp, smokeT: 0, fall: false, vx: 0, vy: 0, vz: 0 });
      this.kzWraps.push({ i, type: 'drone', label: '沙赫德-136 自杀无人机', pos: new THREE.Vector3(), alive: true, hp: 0, radius: 1.3 });
    }
    // 真实沙赫德-136 模型换壳（与 26-airtargets 训练靶机同一资源；失败保留程序化机体）。
    // 原模型机头朝 +Z，与本层朝向约定一致，按机身长 1.9u 等比缩放并几何中心归零。
    new THREE.GLTFLoader().load('assets/targets/shahed.glb', (gltf) => {
      const src = gltf.scene;
      const box = new THREE.Box3().setFromObject(src, true), sz = box.getSize(new THREE.Vector3());
      const k = 1.9 / Math.max(sz.z, 1e-4), c = box.getCenter(new THREE.Vector3());
      for (const ud of this.kzUnits) {
        const m = src.clone(true);
        m.scale.setScalar(k);
        m.position.set(-c.x * k, -c.y * k, -c.z * k);
        m.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
        ud.g.children[0].visible = false;   // 藏程序化机体（告警灯保留）
        ud.g.add(m);
      }
    }, undefined, () => {});
  }
  _kzStartFall(u) {
    const ud = this.kzUnits && this.kzUnits[u.i];
    if (!ud) return;
    ud.fall = true; ud.smokeT = 0;
    ud.vx = u.hx * u.spd * 0.6; ud.vy = u.hy * u.spd * 0.6 + 1.5; ud.vz = u.hz * u.spd * 0.6;
    ud.g.visible = true;
    ud.g.position.set(u.x, u.y, u.z);
    ud.lamp.visible = false;
  }
  // 起爆视觉（70-combat 消费 blastEvent 时调用；伤害/音效在 70 层）
  kamikazeBoom(x, y, z) {
    if (this.fx) this.fx.explosion(x, y, z, 2);
  }
  _kzUpdate(dt, time) {
    const km = this.kamikaze;
    if (!km || !this.kzUnits) return;
    for (let i = 0; i < this.kzUnits.length; i++) {
      const u = km.units[i], ud = this.kzUnits[i];
      if (ud.fall) {
        // 击落坠落：继承速度 + 重力 + 翻滚拖火，触地小爆
        ud.vy -= G_U * dt;
        ud.g.position.x += ud.vx * dt; ud.g.position.y += ud.vy * dt; ud.g.position.z += ud.vz * dt;
        ud.g.rotation.z += dt * 6; ud.g.rotation.x += dt * 2.5;
        ud.smokeT += dt;
        if (this.fx && ud.smokeT >= 0.05) {
          ud.smokeT = 0;
          this.fx._puff(ud.g.position.x, ud.g.position.y, ud.g.position.z, _EV_PUFF_KZF);
          this.fx._puff(ud.g.position.x, ud.g.position.y + 0.2, ud.g.position.z, _EV_PUFF_KZ);
        }
        const gy = HOST.groundHeightAt ? (HOST.groundHeightAt(ud.g.position.x, ud.g.position.z) || 0) : 0;
        if (ud.g.position.y <= gy + 0.3) {
          ud.fall = false; ud.g.visible = false;
          if (this.fx) this.fx.explosion(ud.g.position.x, gy + 0.5, ud.g.position.z, 1);
        }
        continue;
      }
      if (!u || !u.on || !km.active) { ud.g.visible = false; continue; }
      this._live++;
      ud.g.visible = true;
      ud.g.position.set(u.x, u.y, u.z);
      ud.g.rotation.set(-Math.asin(Math.max(-1, Math.min(1, u.hy))), Math.atan2(u.hx, u.hz), 0);
      // 告警灯：巡航熄灭；预警慢闪（4Hz），俯冲常亮
      ud.lamp.visible = u.phase === 'dive' || u.phase === 'miss' || (u.phase === 'warn' && ((time * 8) | 0) % 2 === 0);
      if ((u.phase === 'dive' || u.phase === 'miss') && this.fx) {
        ud.smokeT += dt;
        if (ud.smokeT >= 0.05) { ud.smokeT = 0; this.fx._puff(u.x - u.hx * 1.0, u.y - u.hy * 1.0, u.z - u.hz * 1.0, _EV_PUFF_KZ); }
      }
    }
  }
  _startCrash(u) {
    const c = this.crashes[u.i];
    c.on = true; c.t = 0;
    c.x = u.x; c.y = u.y; c.z = u.z;
    c.vy = 2.0;                      // 初始被击中向上震颤
    c.vx = (u.hx || 0) * 6.0;        // 继承前向与侧滑速度
    c.vz = (u.hz || 0) * 6.0;
    c.spinRate = (u.i === 0 ? 1 : -1) * (14.0 + rnd() * 4.0); // 尾桨损毁疯狂反扭矩自旋
    c.smokeT = 0;
    if (c.g) { c.g.visible = true; c.g.position.set(u.x, u.y, u.z); }
    else {
      const ud = this.units[u.i];
      c.g = ud.g;
      c.g.visible = true;
    }
  }

  // C7：敌机换壳 GLB 懒加载（首次进任务时触发一次；失败/未到保留程序化机体兜底）
  _loadShells() {
    if (this._shellsStarted) return;
    this._shellsStarted = true;
    for (const sh of this._shellDefs) new THREE.GLTFLoader().load(sh.url, (gltf) => {
      const src = gltf.scene;
      src.updateMatrixWorld(true);
      const bodyNode = src.getObjectByName(sh.body) || src;
      const bb = new THREE.Box3().setFromObject(bodyNode, true);
      const sz = bb.getSize(new THREE.Vector3());
      const k = sh.len / Math.max(sz.z, 1e-3);
      const cx = (bb.min.x + bb.max.x) / 2, cy = (bb.min.y + bb.max.y) / 2, cz = (bb.min.z + bb.max.z) / 2;
      for (const ui of sh.units) {
        const ud = this.units[ui];
        if (!ud) continue;
        const m = src.clone(true);
        m.scale.setScalar(k);
        m.position.set(-cx * k, -cy * k, -cz * k);    // 机身中心对齐 group 原点（与程序化机体一致）
        m.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
        for (const c of ud.g.children) c.visible = false;   // 藏程序化机体+旋翼
        ud.g.add(m);
        ud.rotor = m.getObjectByName(sh.rotor) || ud.rotor;
        ud.tail = m.getObjectByName(sh.tail);
        ud.axis = sh.axis;
        m.traverse(o => { if (o.isMesh && o.material) for (const mm of (Array.isArray(o.material) ? o.material : [o.material])) if (mm && mm.emissive) this._rimMats.add(mm); });
        this._rimOn = false;   // 新材质接入后强制下一帧重新同步夜间轮廓光
      }
    }, undefined, () => {});
  }

  // 每帧：镜像 87 状态 → mesh 位置/朝向/旋翼转速；曳光推进；坠毁动画
  update(dt) {
    const E = this.enemyAir;
    if (E.active) this._loadShells();
    this._live = 0;
    for (const u of E.units) {
      const ud = this.units[u.i];
      const c = this.crashes[u.i];
      if (u.on && c.on) {
        c.on = false;
        if (this.fx) this.fx.explosion(c.g.position.x, Math.max(0.6, c.g.position.y), c.g.position.z, 2);
      }
      const crashing = c.on;
      if (u.on) {
        this._live++;
        ud.g.visible = true;
        ud.g.position.set(u.x, u.y, u.z);
        ud.g.rotation.z = 0;
        ud.g.rotation.y = Math.atan2(u.hx, u.hz);
        ud.g.rotation.x = -Math.asin(Math.max(-1, Math.min(1, u.hy)));
        ud.spin += dt * 26;
        if (ud.axis === 'z') ud.rotor.rotation.z = ud.spin; else ud.rotor.rotation.y = ud.spin;
        if (ud.tail) ud.tail.rotation.x = ud.spin * 1.6;
      } else if (!crashing) {
        ud.g.visible = false;
      }
    }
    // fireEvent 消费 → 敌机曳光（沿机头方向飞；命中版更亮更长）
    if (E.fireEvent) {
      const e = E.fireEvent;
      E.fireEvent = null;
      const u = E.units[e.i];
      if (u) {
        for (const tr of this.tracers) {
          if (tr.m.visible) continue;
          tr.m.visible = true;
          tr.t = 0; tr.hit = !!e.hit;
          tr.m.position.set(e.x + u.hx * 1.4, e.y + u.hy * 1.4, e.z + u.hz * 1.4);
          tr.m.scale.set(e.big ? 2.2 : 1, e.big ? 2.2 : 1, e.big ? 3.0 : 1.6);
          _evF.set(u.hx, u.hy, u.hz).normalize();
          tr.m.quaternion.setFromUnitVectors(_evV.set(0, 0, 1), _evF);
          break;
        }
      }
    }
    // 曳光推进（0.45s 飞行；命中版飞抵即 puff 爆闪，脱靶版中途消散）
    for (const tr of this.tracers) {
      if (!tr.m.visible) continue;
      tr.t += dt;
      tr.m.translateZ(46 * dt);
      if (tr.hit && this.fx) {
        this.fx._puff(tr.m.position.x, tr.m.position.y, tr.m.position.z, _EV_PUFF_HIT);
      }
      if (tr.t >= (tr.hit ? 0.45 : 0.3)) tr.m.visible = false;
    }
    // 电影级战损特写：尾桨失效反扭矩超高速自旋 + 尾梁起火爆燃 + 坠地殉爆
    for (const c of this.crashes) {
      if (!c.on) continue;
      c.t += dt;
      c.vy -= G_U * dt * 1.15;
      c.g.position.y += c.vy * dt;
      c.g.position.x += (c.vx || 0) * dt;
      c.g.position.z += (c.vz || 0) * dt;
      c.g.rotation.y += (c.spinRate || 14.0) * dt;
      c.g.rotation.x = Math.min(c.g.rotation.x + dt * 1.6, 1.3);
      c.g.rotation.z += dt * 2.5;

      c.smokeT = (c.smokeT || 0) + dt;
      if (this.fx && c.smokeT >= 0.04) {
        c.smokeT = 0;
        const rx = (rnd() - 0.5) * 0.5, rz = (rnd() - 0.5) * 0.5;
        this.fx._puff(c.g.position.x + rx, c.g.position.y + 0.3, c.g.position.z + rz, _EV_PUFF_FIRE);
        this.fx._puff(c.g.position.x + rx * 1.5, c.g.position.y + 0.5, c.g.position.z + rz * 1.5,
          _EV_PUFF_SMK);
      }
      // v6-g4：触地按真实地形高度判定（山地/峡谷不再穿山或半空爆炸；与无人机坠落同口径）
      const gh = HOST.groundHeightAt ? HOST.groundHeightAt(c.g.position.x, c.g.position.z) : 0;
      const gy = Number.isFinite(gh) ? gh : 0;
      if (c.g.position.y <= gy + 0.4) {
        c.on = false;
        c.g.visible = false;
        if (this.fx) this.fx.explosion(c.g.position.x, gy + 0.5, c.g.position.z, 3);
      }
    }
    this._kzTime = (this._kzTime || 0) + dt;
    this._kzUpdate(dt, this._kzTime);
    this._syncNightRim();
  }

  // D4：夜间敌方弱轮廓光同步（只在环境/热成像状态切换时写材质，稳态零开销）
  _syncNightRim() {
    const S = HOST.S;
    const night = !!(S && S.env === 'night');
    if (night === this._rimOn) return;
    const comp = (typeof HOST !== 'undefined' && HOST.composer) || null;
    if (comp && comp.thermal > 0.5) { this._rimOn = false; return; }   // FLIR 接管发光时让位
    this._rimOn = night;
    if (!this._rimMats) return;
    for (const m of this._rimMats) {
      if (!m || !m.emissive) continue;
      if (night) { m.emissive.setHex(0x2a4a55); m.emissiveIntensity = 0.55; }
      else { m.emissive.setHex(0x000000); m.emissiveIntensity = 1; }
    }
  }

  // resetRange 兜底：87.reset 由 72-uibind 调，这里只清视觉（mesh/曳光/动画）
  clearVisual() {
    this._live = 0;
    for (const ud of this.units) { ud.g.visible = false; ud.g.rotation.z = 0; }
    for (const tr of this.tracers) tr.m.visible = false;
    for (const c of this.crashes) { c.on = false; }
    if (this.kzUnits) for (const ud of this.kzUnits) { ud.g.visible = false; ud.fall = false; ud.lamp.visible = false; }
  }

  state() {
    let tr = 0;
    for (const t of this.tracers) if (t.m.visible) tr++;
    let kzVis = 0, kzFall = 0;
    if (this.kzUnits) for (const ud of this.kzUnits) { if (ud.g.visible) kzVis++; if (ud.fall) kzFall++; }
    return { live: this._live, tracers: tr,
      crashes: this.crashes.filter(c => c.on).length, kzVis, kzFall };
  }
}

// 经 HOST 注册工厂——70-app（低编号）不得反向引用 88 的构造器（拓扑硬规则）。
HOST.makeEnemyVis = (scene, enemyAir, fx) => new EnemyVis(scene, enemyAir, fx);
