// ============================================================
// 16-targets.js — 演示攻击靶标系统
// 3 类靶标 + 环形布阵 + 命中接口 + 摧毁动画（爆炸/烟/碎片/残骸）+ 重生
// 批 E（2026-10-12）拆分：建模/换壳/合批 → 16-targetmodels.js；阵地布景 → 16-targetscenery.js
// ============================================================

// ---------- 靶场管理 ----------
// Phase 19 性能审计 A5：nearestAhead 每次调用复用模块级 scratch（被机炮每发
// 与火箭/地狱火发射路径调用，连发时 ~10 次/s）——单线程同步顺序使用无重入
const _naTo = new THREE.Vector3();
// v5-g1：update() 曳光/RPG 逐帧推进复用的 scratch（原先每发每帧 clone/new，连发时 GC 抖动）
const _tgPrev = new THREE.Vector3(), _tgA = new THREE.Vector3(), _tgB = new THREE.Vector3();
const _tgZ = new THREE.Vector3(0, 0, 1);

class TargetRange {
  constructor(scene) {
    this.scene = scene;
    this.targets = [];        // { group, type, hp, hp0, radius, pos, alive, dead }
    this._operationOffset = { x: 0, z: 0 };
    this.onHit = null;        // 击毁回调（app 注入，刷 HUD）
    this.onHitFx = null;      // 有效命中回调（跳弹不计入命中率）
    this.onRicochet = null;    // 跳弹回调（武器层显示反射曳光与火花）
    this.onSfx = null;        // 音效回调（命中叮）
    this.enabled = true;
    this._debris = [];        // 摧毁动画中的碎片
    this._fx = [];            // 残留特效计时
    // 敌方反击（P2-1）：基地轻武器曳光池 + 机体受损烟 + 命中计数
    this._aaTracers = [];
    for (let i = 0; i < 36; i++) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.06, 2.2),
        new THREE.MeshBasicMaterial({ color: 0xff8838, transparent: true, opacity: 0.95,
          blending: THREE.AdditiveBlending, depthWrite: false }));
      m.visible = false;
      scene.add(m);
      this._aaTracers.push({ m, dir: new THREE.Vector3(), v: 54, t: 0, life: 0, hit: false, flyby: false });
    }
    // 敌方 RPG / 便携地空火箭威胁池（4 枚）
    this._rpgs = [];
    for (let i = 0; i < 4; i++) {
      const group = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.08, 0.85, 6),
        new THREE.MeshStandardMaterial({ color: 0x485244, roughness: 0.6 }));
      body.rotation.x = Math.PI / 2;
      group.add(body);
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.14, 0.4, 6),
        new THREE.MeshBasicMaterial({ color: 0xffaa30, transparent: true, opacity: 0.9 }));
      flame.rotation.x = -Math.PI / 2;
      flame.position.z = -0.55;
      group.add(flame);
      group.visible = false;
      scene.add(group);
      this._rpgs.push({ group, dir: new THREE.Vector3(), v: 32, t: 0, life: 0, hit: false, smokeT: 0 });
    }
    this._rpgCool = 6.0;
    this._burstN = 0; this._burstT = 0; this._burstFrom = new THREE.Vector3();
    this._burstDir = new THREE.Vector3(); this._burstDist = 0; this._burstHitP = 0;
    this.onFlyby = null;
    this.onFlak = null;
    this.onRpg = null;
    this.onRpgSmoke = null;
    this.onRpgExplode = null;
    this.activeFlarePos = null;
    // 玩法批 B1（2026-10-09）：连锁殉爆队列（旧单槽 _fuelBoom 同帧多桶会互相覆盖，
    // 改数组）+ 基地警报（任务进行中基地首次受创 → 1.6s 后拉响警报、车辆疏散）
    this._fuelBooms = [];
    this._alert = false;
    this._alertT = null;
    this.onAlert = null;      // 警报回调（app 注入：toast/HUD）
    // 玩法批 C（2026-10-12）：城镇地图（16-town TownDistrict，由 70-app 构造注入；
    // null/未激活时以下所有 town 分支短路——非城镇局逐位不变）
    this.town = null;
    // 玩法批 D（2026-10-12）：峡谷地图（16-valley CanyonRun，同样由 70-app 注入；
    // null/未激活时所有 canyon 分支短路）
    this.canyon = null;
    // P3 训练关（2026-10-13）：passive=靶场不还击（AA/警报关闭）；benched 目标=本局不上场
    //（alive=false+隐藏，不计入 totalCount）。reset() 一律复原——非训练局逐位不变。
    this.passive = false;
    // P3c 关卡布场：_layout=本局按关卡重排了目标（AA 按射手距离、不走基地警报）；aaRateMul=关卡威胁倍率
    this._layout = false; this.aaRateMul = 1;
    this._aaCool = 3;         // 首发冷却（起飞爬升后再开火）
    this._heliDmg = 0;        // 机体累积损伤（受损分级用）
    // P8：威胁状态（0-3：无/低/中/高）——由敌方反击开火/命中派生，供 HUD 与受损后果
    this._threat = 0;
    this._threatSrc = null;   // 最近威胁来源目标（direction 指示用）
    this._threatHitFlash = 0; // 受击闪白计时（HUD/音效反馈）
    // 受损烟（损伤 ≥4 后从机体尾部冒出，随损伤加深变浓变大）
    const dmgCv = document.createElement('canvas');
    dmgCv.width = dmgCv.height = 64;
    const dctx = dmgCv.getContext('2d');
    const dg = dctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    dg.addColorStop(0, 'rgba(40,38,36,0.9)');
    dg.addColorStop(1, 'rgba(40,38,36,0)');
    dctx.fillStyle = dg; dctx.fillRect(0, 0, 64, 64);
    this._dmgSmoke = new THREE.Sprite(new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(dmgCv), transparent: true, depthWrite: false, opacity: 0 }));
    this._dmgSmoke.scale.set(1.5, 1.5, 1);
    scene.add(this._dmgSmoke);
    this.build();
    // AI 高模渐进替换（GLB 就位后换壳；程序化模型作为加载期兜底）
    loadTargetModels(this.scene, this.targets.map(targetModelKey)).then(models => {
      for (const t of this.targets) {
        if (models[targetModelKey(t)]) applyModelToTarget(t, models[targetModelKey(t)]);
      }
    });
  }

  // 军事基地布阵（2026-09-02 用户需求）：靶标从环形阵列改为远处一座（位置见 05-config BASE_C，2026-10-15 由 42u 挪到 75u）
  // 有组织的基地——装甲排迎敌弧、车辆停放线、油料区各自成区；直升机
  // "起飞→搜索→接近→锁定→攻击→摧毁"的叙事由此展开。
  // 基地扇区（|方位角|<~25°）在 duneFarH 中保持平地（远景沙丘环让位）。
  build() {
    // 清场
    for (const t of this.targets) this.scene.remove(t.group);
    this.targets.length = 0;
    const BC = { x: BASE_C.x, z: BASE_C.z };            // 基地中心（机头 +Z 正前方，05-config BASE_C）
    const layout = {
      tank:   [[0, -7], [-6.5, -4], [6.5, -4]],        // 装甲排：迎敌弧形
      truck:  [[-3, 5], [2, 5.5], [7, 5], [12, 4.5]],  // 车辆停放线
      barrel: [[-9, -3], [-7, 1], [-11, 0]],           // 油料区
    };
    for (const [type, def] of Object.entries(TARGET_TYPES)) {
      const spots = layout[type];
      spots.forEach(([ox, oz], si) => {
        const { group, hp, radius, label } = def.make();
        const jx = (rnd() - 0.5) * 1.2, jz = (rnd() - 0.5) * 1.2;   // 有机散布
        group.position.set(BC.x + ox + jx, 0, BC.z + oz + jz);
        // 朝向来袭方向（原点）。P31-C2 戒备姿态：±0.25rad 有机偏转收紧为
        // ±0.12rad 小扇形——炮向统一压向来袭走廊，弧形列阵更有"整队待命"感
        group.rotation.y = Math.atan2(-group.position.x, -group.position.z) + (rnd() - 0.5) * 0.24;
        group.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        this.scene.add(group);
        // 动目标：卡车首车绕圈巡逻、坦克首车射线折返（用户需求"搞几个动的"）
        let mov = null;
        if (type === 'truck' && si === 0) {
          mov = { kind: 'circle', cx: group.position.x, cz: group.position.z, r: 2.6, w: 0.55, ph: rnd(TAU) };
        } else if (type === 'tank' && si === 0) {
          mov = { kind: 'line', cx: group.position.x, cz: group.position.z, a: group.rotation.y, half: 2.4, v: 1.4, s: 0 };
        }
        // 2026-10-18：同类按序号轮换变体壳（16-targetmodels TARGET_VARIANTS；只换外观与名称）
        const mdl = pickVariant(type, si);
        // B2 警报疏散：home 是初始位姿快照（reset 时疏散车辆归位）
        this.targets.push(makeTargetRecord(group, {
          type, mdl, hp, radius, label: mdl ? VARIANT_LABEL[mdl] : label, mov,
        }));
      });
    }
    // PERF-AUDIT C2：程序化兜底态同样合批（GLB 就位换壳时会清空重建再合并，
    // 两次合并幂等）；barrel 无 GLB，合批后常驻 ~4 mesh/个
    for (const t of this.targets) mergeTargetStatics(t);
    this.baseCenter = new THREE.Vector3(BC.x, 0, BC.z);
    // B2 疏散环路（BC 相对坐标，顺时针 B→C→D→A）：后方停放线背后 z=+8.5 起步，
    // 东侧 x=+17 让开防空车(12,-6)/探照灯(14,8)，前沿 z=-13 让开折返坦克
    //（扫掠到 BC-11.4），西侧 x=-3 让开坦克(-6.5,-4) 与油料区。全程在
    // duneFarH 平地走廊（方位角 <0.62）内，车轮恒贴 y=0。
    this._evacLoop = [[17, 8.5], [17, -13], [-3, -13], [-3, 8.5]]
      .map(([x, z]) => [BC.x + x, BC.z + z]);
    this._evacRoadZ = BC.z + 8.5;
    // P31-B 军事场景真实化：工事/沙袋/围堰/车辙/警戒线（布阵坐标联动，
    // 全 merge 仅 +2 draw；显隐随 enabled 每帧派生——湖面自动隐藏）
    this.buildScenery(BC, layout);
    // P31-C1 地面渐进损伤：每目标一枚损伤烟 Sprite（未损 visible=false 保 0
    // draw；hp 唯一真源纯派生——reset 自动熄灭）。贴图复用机体受损烟画布。
    this._tgtSmokes = [];
    const dmgAnchors = { tank: 2.05, truck: 1.55, barrel: 0.75 };
    const dmgScales = { tank: 3.0, truck: 2.4, barrel: 1.6 };
    for (const t of this.targets) {
      this._tgtSmokes.push(makeDamageSmoke(this.scene, this._dmgSmoke.material.map,
        t, dmgAnchors[t.type], dmgScales[t.type]));
    }
  }

  // 阵地布景：实现见 16-targetscenery.js（批 E 拆分）
  buildScenery(BC, layout) { buildRangeScenery(this, BC, layout); }

  // 找机头方向锥角内最近的存活靶标（供武器瞄准）
  // heliPos: 直升机世界坐标；nose: 机头方向单位向量；coneDeg: 锥角
  // prefer: 优先瞄准的靶标类型数组（武器-目标匹配，无匹配再退回任意）
  nearestAhead(heliPos, nose, coneDeg = 40, prefer = null) {
    if (!this.enabled) return null;      // 靶场关闭（如湖面场地）时不提供瞄准
    let best = null, bestD = 1e9;
    let bestPref = null, bestPrefD = 1e9;
    const to = _naTo;
    for (const t of this.targets) {
      if (!t.alive || t.hidden || t.benched || (t.group && !t.group.visible)) continue;
      const ty = (t.pos.y || 0) + 0.9;
      to.set(t.pos.x, ty, t.pos.z).sub(heliPos);
      const d = to.length();
      to.normalize();
      if (to.dot(nose) <= Math.cos(coneDeg * DEG)) continue;
      // 玩法批 C：楼后目标拿不到视线（锁定框/半自动瞄准/地狱火锁定一致）
      if (this.town && this.town.active &&
        this.town.occluded(heliPos.x, heliPos.y, heliPos.z, t.pos.x, ty, t.pos.z)) continue;
      // 玩法批 D：岩壁/台地后的目标同样拿不到视线
      if (this.canyon && this.canyon.active &&
        this.canyon.occluded(heliPos.x, heliPos.y, heliPos.z, t.pos.x, ty, t.pos.z)) continue;
      if (HOST.theater && HOST.theater.occluded(heliPos.x, heliPos.y, heliPos.z, t.pos.x, ty, t.pos.z)) continue;
      const isPref = prefer && prefer.includes(t.type);
      if (isPref ? d < bestPrefD : d < bestD) {
        if (isPref) { bestPref = t; bestPrefD = d; }
        else { best = t; bestD = d; }
      }
    }
    return bestPref || best;
  }

  // 先判定装甲与跳弹，再结算基础伤害和有效命中统计。
  hitTestDir(worldPos, power, dir) {
    const hit = this.hitTest(worldPos, power, dir, true);
    // 峡谷雷达已由 hitStruct 完成伤害与命中回调，不能再套用车辆结算。
    if (!hit || hit.type === 'building' || hit.type === 'rock' || hit.type === 'radar_site') {
      if (hit) { hit._ricochet = false; hit._penetrated = false; hit._reflectedDir = null; hit._effectiveHit = true; }
      return hit;
    }
    if (power !== 1 || hit.type !== 'tank') {
      hit._ricochet = false; hit._penetrated = false;
      hit._reflectedDir = null; hit._effectiveHit = true;
      this._applyHitDamage(hit, power, this._impactDirection(dir), worldPos);
      return hit;
    }
    const armor = armorDamageFactor(hit, dir);
    if (armor >= 0.999) {
      hit._ricochet = false; hit._penetrated = false;
      hit._reflectedDir = null; hit._effectiveHit = true;
      this._applyHitDamage(hit, power, this._impactDirection(dir), worldPos);
      return hit;
    }
    const dx = worldPos.x - hit.pos.x, dz = worldPos.z - hit.pos.z;
    const dist = Math.hypot(dx, dz);
    const side = dir && Number.isFinite(dir.x) && Number.isFinite(dir.z) ? Math.abs(dir.x) + Math.abs(dir.z) : 0;
    const oblique = dist > 1e-4 && side > 1e-4
      ? Math.abs(dx * dir.x + dz * dir.z) / (dist * side) : 0;
    // 正面需要更近、更正的入射；侧面/后部逐步放宽。
    const range = 20 + armor * 36;
    const angle = 0.55 + armor * 1.2;
    hit._ricochet = !(dist < range && oblique < angle);
    hit._penetrated = !hit._ricochet;
    hit._reflectedDir = hit._ricochet && dir ? { x: -dir.x, y: -dir.y, z: -dir.z } : null;
    if (hit._ricochet) {
      hit._effectiveHit = false;
      if (this.onRicochet) this.onRicochet(hit, worldPos, hit._reflectedDir);
    } else {
      hit._effectiveHit = true;
      this._applyHitDamage(hit, power, this._impactDirection(dir), worldPos);
    }
    return hit;
  }

  // 命中检测：武器世界坐标 -> 距离最近存活靶标
  // 返回被打中的 target（或 null）；威力分级（机炮 1 / 火箭 2 / 地狱火 3）
  // 会传给 destroy 以匹配对应毁伤特效。
  // defer=true 时只定位目标，由 hitTestDir 先判装甲再结算，避免跳弹被计入命中。
  // 判定余量 +0.9：30mm HEI 为高爆近炸弹，近失破片也有杀伤——
  // 旧值 +0.4 配合半瞄准散布导致机炮对地几乎打不中（实测调优）
  hitTest(worldPos, power, impactDir = null, defer = false) {
    if (!this.enabled) return null;
    // 玩法批 C：建筑是实体掩体——弹丸进入楼体即被吃掉（不计命中率、不触发
    // 命中叮），火箭/地狱火在墙面爆炸并溅射周边（楼后伏兵被波及）
    if (this.town && this.town.active) {
      const b = this.town.hitBuilding(worldPos, power);
      if (b) {
        if (power >= 2) {
          const R = power >= 3 ? 2.8 : 1.6, pw = power >= 3 ? 1.2 : 0.6;
          this.splash(worldPos.x, worldPos.z, R, pw, null, true, impactDir);
          this.town.splash(worldPos.x, worldPos.z, R, pw, b);
        }
        return b;
      }
    }
    // 玩法批 D：崖顶雷达站被直接命中 / 弹丸钻进岩体被吃掉
    if (this.canyon && this.canyon.active) {
      const c = this.canyon.hitStruct(worldPos, power);
      if (c) {
        if (power >= 2) {
          const R = power >= 3 ? 2.8 : 1.6, pw = power >= 3 ? 1.2 : 0.6;
          this.splash(worldPos.x, worldPos.z, R, pw, null, true, impactDir);
          if (c.type !== 'radar_site') this.canyon.splash(worldPos.x, worldPos.z, R, pw);
        }
        if (c.type === 'radar_site') {
          this._hitPow = power;                   // P5-G4 战报：命中来自哪种武器（1 机炮 / 2 火箭 / 3 地狱火）
          if (this.onHitFx) this.onHitFx();
          if (this.onSfx) this.onSfx('hit');
        }
        return c;
      }
    }
    let best = null, bestD = 1e9;
    for (const t of this.targets) {
      if (!t.alive) continue;
      const d = Math.hypot(worldPos.x - t.pos.x, (worldPos.y - (t.pos.y || 0) - 1.0) * 0.6, worldPos.z - t.pos.z);
      if (d < t.radius + 0.9 && d < bestD) { best = t; bestD = d; }
    }
    if (!best) return null;
    best._lastHitPos = worldPos ? { x: worldPos.x, y: worldPos.y, z: worldPos.z } : null;
    if (!defer) this._applyHitDamage(best, power, impactDir, worldPos);
    return best;
  }

  // 延迟结算时把单位入射方向原样交给爆炸掩体，不把 THREE 向量语义带进纯几何层。
  _impactDirection(dir) {
    return dir ? { x: dir.x, y: dir.y, z: dir.z } : null;
  }

  // 有效命中只走一次伤害、反馈和击毁结算；direct 保留建筑/岩壁提前返回语义。
  _applyHitDamage(best, power, impactDir, worldPos = null) {
    best._ricochet = false; best._penetrated = false;
    best._reflectedDir = null; best._effectiveHit = true;
    best._lastHitPos = worldPos ? { x: worldPos.x, y: worldPos.y, z: worldPos.z } : null;
    best.hp -= this._effDamage(power);
    this._hitPow = power;                        // P5-G4 战报：武器分类命中
    const isKill = best.hp <= 0;
    if (this.onHitFx) this.onHitFx(isKill, power === 1 && best.type === 'tank' ? 'penetration' : '');
    if (this.onSfx) this.onSfx('hit', isKill ? 1.5 : 1.0);           // 命中叮与击杀升调
    if (isKill) this.destroy(best, power);
    else this.flashHit(best);
    // B1 溅射：地狱火（威力 3）近炸破片波及周边——紧密停放的车辆会被连带
    if (power >= 3) {
      const wp = best._lastHitPos || worldPos;
      this.splash(wp.x, wp.z, 2.8, 1.5, best, false, impactDir);
    }
    return best;
  }

  // B1 溅射/殉爆伤害：半径 R 内存活目标按距离衰减扣血（边缘保底 40%）。
  // 不触发 onHitFx（不计命中率——那是玩家射击精度，不是连锁收益）；
  // 击毁的目标打 _chain 标记供 HUD 播报"连锁殉爆"。返回连带击毁数。
  // coverFrom 是单位入射方向；直接命中建筑时，把爆心略移到入射侧，
  // 再逐目标判断爆心→目标是否被建筑/岩壁遮挡，避免同侧目标被误降伤。
  splash(x, z, R, power, exclude = null, noBuild = false, coverFrom = null) {
    if (!this.enabled) return 0;
    const hasCover = !!(coverFrom && Number.isFinite(coverFrom.x)
      && Number.isFinite(coverFrom.y) && Number.isFinite(coverFrom.z));
    const ox = hasCover ? x - coverFrom.x * 0.08 : x;
    const oy = hasCover ? 0.8 - coverFrom.y * 0.08 : 0.8;
    const oz = hasCover ? z - coverFrom.z * 0.08 : z;
    // 玩法批 C：爆炸/殉爆同样波及城镇建筑（noBuild：调用方已单独结算建筑）
    if (!noBuild && this.town && this.town.active) this.town.splash(x, z, R, power);
    if (!noBuild && this.canyon && this.canyon.active) this.canyon.splash(x, z, R, power);
    let n = 0;
    for (const t of this.targets) {
      if (!t.alive || t === exclude) continue;
      const d = Math.max(0, Math.hypot(t.pos.x - x, t.pos.z - z) - t.radius * 0.5);
      if (d > R) continue;
      let targetCover = 1;
      if (this.town && this.town.active) {
        targetCover = this.town.occluded(ox, oy, oz, t.pos.x, 0.8, t.pos.z) ? 0.18 : 1;
      } else if (this.canyon && this.canyon.active) {
        targetCover = this.canyon.occluded(ox, oy, oz, t.pos.x, 0.8, t.pos.z) ? 0.18 : 1;
      }
      if (HOST.theater && HOST.theater.occluded(ox, Math.max(oy, this._groundAt(x, z) + 0.8), oz, t.pos.x, (t.pos.y || 0) + 0.8, t.pos.z)) targetCover = Math.min(targetCover, 0.18);
      t.hp -= this._effDamage(power * (1 - 0.6 * d / R)) * targetCover;
      if (t.hp <= 1e-9) { t._chain = true; this.destroy(t, 2); n++; }
      else this.flashHit(t);
    }
    return n;
  }

  // S1 目标抗打击：有效损伤 = 武器威力 / 难度抗打击系数（veteran 更耐打、rookie 更脆）。
  // 只作用于本环节对目标 HP 的扣减；explosion 特效仍按原始 power 分档（不改弹道/伤害数值
  // ——规格 §四边界）。系数经 HOST.arcade 读任务快照难度；无任务时回退 standard ×1（零变化）。
  _effDamage(power) {
    const arcMod = HOST.arcade;
    const res = (arcMod && arcMod.targetResMul()) || 1;
    return power / res;
  }

  // 受击闪一下（未击毁）
  flashHit(t) {
    t.group.traverse(o => {
      if (o.isMesh && o.material && o.material.emissive) {
        const m = o.material;
        if (m.userData._bk === undefined) {
          m.userData._bk = m.emissive.getHex();
          m.userData._bkInt = m.emissiveIntensity;
        }
        m.emissive.setHex(0x442200);
        m.emissiveIntensity = 1;
        setTimeout(() => {
          m.emissive.setHex(m.userData._bk);
          m.emissiveIntensity = m.userData._bkInt ?? 1;
          m.needsUpdate = true;
        }, 110);
      }
    });
  }

  // 击毁：原体隐藏 + 按武器威力分档爆炸 + 焦黑残骸 + 残骸燃烧
  // 油桶特殊：燃料蒸气延迟 0.5s 二次殉爆（大威力），残骸燃烧最久
  destroy(t, power = 2) {
    t.alive = false;
    t.group.visible = false;
    const p = t.pos;
    // 爆炸粒子交给 WeaponRig 的 puff 池（通过全局 rig 引用），威力分档
    if (window.__rigFx) window.__rigFx.explosion(p.x, 0.8, p.z, power);
    // 油桶：延迟殉爆（燃料蒸气二次爆炸）
    // B1：入队而非覆盖——连锁中多个油桶各自殉爆，每次殉爆再波及半径 4.2u
    if (t.type === 'barrel') {
      this._fuelBooms.push({ t: 0.5, x: p.x, y: 0.8, z: p.z });
    }
    // 残骸燃烧时长：油桶（燃料）最久 > 卡车 > 装甲车
    // E3（2026-10-19）：燃烧拉长到半分钟上下（原 5~16s 太快熄），前 60% 明火黑烟、后段灰烟阴燃
    t.burn = t.type === 'barrel' ? 30 : t.type === 'truck' ? 26 : 22;
    t._smk = 0;
    // P5-G1 真实残骸：原车烧焦壳 + 碎片 + 焦痕（16-targetmodels makeWreck）
    const wreck = makeWreck(t);
    t.burn0 = t.burn;
    this.scene.add(wreck);
    t.wreck = wreck;
    if (this.onHit) this.onHit(t);
  }

  // 仅转换基础阵地；城镇和峡谷各自维护几何/遮挡与伏兵的世界坐标。
  setOffset(offset) {
    const x = offset ? offset.x : 0, z = offset ? offset.z : 0;
    const dx = x - this._operationOffset.x, dz = z - this._operationOffset.z;
    if (!dx && !dz) return;
    for (const t of this.targets) if (!t.town && !t.canyon) HOST.operations.shiftTarget(t, dx, dz);
    this.baseCenter.x += dx; this.baseCenter.z += dz;
    if (this.scenery) { this.scenery.position.x += dx; this.scenery.position.z += dz; }
    this._operationOffset.x = x; this._operationOffset.z = z;
  }

  // 全部重生
  reset({ keepDamage = false } = {}) {
    this._fuelBooms.length = 0;
    if (!this.retainWrecks && this._retiredWrecks) {
      for (const w of this._retiredWrecks) { this.scene.remove(w); disposeObject3D(w); }
      this._retiredWrecks.length = 0;
    }
    // B2：解除警报，疏散车辆回到原车位（原巡逻目标保留各自巡逻定义）
    this._alert = false; this._alertT = null;
    for (const t of this.targets) {
      if (t.turret) t.turret.rotation.y = t.turret.userData.r0 ? t.turret.userData.r0.y : 0;   // ASSETS3 炮塔回正
      if (t.gunP && t.gunP.userData.r0) t.gunP.rotation.x = t.gunP.userData.r0.x;   // ASSETS6 炮管回平
      if (!t.home) continue;
      t.mov = t.home.mov ? { ...t.home.mov } : null;
      t.group.position.set(t.home.x, 0, t.home.z);
      t.group.rotation.set(0, t.home.ry, 0);
      t.pos.copy(t.group.position);
    }
    // 敌方反击状态复位（P2-1 + P8 威胁）
    this.passive = false; this._layout = false; this.aaRateMul = 1;
    // 无尽换波只重建目标，机体损伤留给补给或抢修处理。
    if (!keepDamage) { this._heliDmg = 0; this._prevHeliDmg = 0; }
    this._lastHitFrom = null;
    this._aaCool = 3; this._aaDmgMul = 1;
    this._threat = 0; this._threatSrc = null; this._threatHitFlash = 0;
    if (!keepDamage && this._dmgSmoke) this._dmgSmoke.visible = false;
    for (const tr of this._aaTracers) tr.m.visible = false;
    for (const r of this._rpgs) r.group.visible = false;
    this._burstN = 0; this._burstShooter = null; this._rpgCool = 6.0;
    for (const t of this.targets) {
      if (t.wreck) {
        if (this.retainWrecks) {
          // 跨波保留的残骸已脱离目标数组生命周期，交给持久层管理，reset 不重复释放。
          (this._retiredWrecks || (this._retiredWrecks = [])).push(t.wreck);
        } else {
          this.scene.remove(t.wreck);
          disposeObject3D(t.wreck);
        }
        t.wreck = null;
      }
      t.hp = t.hp0;
      t.alive = true;
      t.benched = false;
      t._ricochet = false;
      t._penetrated = false;
      t._reflectedDir = null;
      t._chain = false;
      t.armor = 0;
      t.burn = 0;
      t._smk = 0;
      t.hidden = false;
      t._peekOut = false;
      t.group.visible = true;
      t.group.traverse(o => {
        if (o.isMesh && o.material && o.material.emissive && o.material.userData._bk !== undefined) {
          o.material.emissive.setHex(o.material.userData._bk);
          o.material.emissiveIntensity = o.material.userData._bkInt ?? 1;
          o.material.needsUpdate = true;
        }
      });
    }
    // 玩法批 C：城镇建筑复原 + 伏兵回藏身点
    if (this.town && this.town.active) this.town.reset();
    // 玩法批 D：峡谷伏兵/雷达站复原，直升机待放回南端
    if (this.canyon && this.canyon.active) this.canyon.reset();
    if (this.onHit) this.onHit(null);
  }

  get aliveCount() { return this.targets.reduce((n, t) => n + (t.alive ? 1 : 0), 0); }
  get totalCount() { return this.targets.reduce((n, t) => n + (t.benched ? 0 : 1), 0); }

  // P3 训练关布场（reset 之后调用）：kind = 'none'（全部下场）| 'static6'（4 卡车 + 2 油桶，
  // 全静止）| 'tanks3'（只留 3 辆坦克，全部折返巡逻）。一律 passive（不还击）。
  applyTraining(kind) {
    this.passive = true;
    let barrels = 0;
    for (const t of this.targets) {
      let keep = false;
      if (kind === 'static6') keep = t.type === 'truck' || (t.type === 'barrel' && barrels++ < 2);
      else if (kind === 'tanks3') keep = t.type === 'tank';
      if (!keep) { t.benched = true; t.alive = false; t.group.visible = false; continue; }
      if (kind === 'static6') {
        t.mov = null;
        t.group.position.set(t.home.x, 0, t.home.z); t.group.rotation.y = t.home.ry; t.pos.copy(t.group.position);
      } else if (kind === 'tanks3') {
        const i = this.targets.filter(x => x.type === 'tank').indexOf(t);
        t.mov = { kind: 'line', cx: t.home.x, cz: t.home.z, a: t.home.ry + (i - 1) * 0.6, half: 4.2, v: 1.5 + i * 0.25, s: i * 1.7 };
      }
    }
    if (this.onHit) this.onHit(null);
  }

  // P3c：关卡布场——units=[{type,x,z,ry?,mov?}] 按类型顺序认领现有目标（坦克 3/卡车 4/油桶 3），
  // 没认领到的本局下场（benched）。mov：circle{r,w,ph,cx?,cz?} / line{a,half,v} / path{loop,vmax,wait}。
  // 只改本局位姿与巡逻，不改 home——reset() 照旧归位到基地布阵。
  applyLayout(units) {
    const used = new Set();
    for (const u of units) {
      const t = this.targets.find(x => x.type === u.type && !used.has(x));
      if (!t) continue;
      used.add(t);
      t.group.position.set(u.x, 0, u.z);
      t.group.rotation.y = u.ry != null ? u.ry : Math.atan2(-u.x, -u.z);
      t.pos.copy(t.group.position);
      const m = u.mov;
      if (!m) t.mov = null;
      else if (m.kind === 'circle') t.mov = { kind: 'circle', cx: m.cx != null ? m.cx : u.x, cz: m.cz != null ? m.cz : u.z, r: m.r, w: m.w, ph: m.ph || 0 };
      else if (m.kind === 'line') t.mov = { kind: 'line', cx: u.x, cz: u.z, a: m.a, half: m.half, v: m.v, s: m.s || 0 };
      else if (m.kind === 'path') t.mov = { kind: 'path', entry: [u.x, u.z], loop: m.loop, i: -1, v: 0, vmax: m.vmax || 2.2, dust: rnd(0.14), wait: m.wait || 0 };
    }
    for (const t of this.targets) {
      if (used.has(t)) continue;
      t.benched = true; t.alive = false; t.group.visible = false;
    }
    this._layout = true;
    // game5：关卡里不少敌人离停机坪只有 10~25u，旧的 3s 首发冷却让你刚离地就挨打。
    // 关卡模式给 7s"敌军发现你"的反应时间（只在进入射程后倒计时；旧版 all 模式不走这里）
    this._aaCool = 7;
    if (this.onHit) this.onHit(null);
  }

  canEngageTarget(t, heliPos, maxRange = Infinity) {
    if (!t.alive || t.hidden || t.benched || t.type === 'barrel' || (t.group && !t.group.visible)) return false;
    const p = t.pos, y = (p.y || 0) + 1;
    if (Math.hypot(p.x - heliPos.x, p.z - heliPos.z) >= maxRange) return false;
    for (const cover of [this.town, this.canyon, HOST.theater]) {
      if (cover && cover.active !== false && cover.occluded && cover.occluded(p.x, y, p.z, heliPos.x, heliPos.y, heliPos.z)) return false;
    }
    return true;
  }

  _groundAt(x, z) { return HOST.groundHeightAt ? HOST.groundHeightAt(x, z) : 0; }

  _terrainSegmentBlocked(a, b) {
    return !!(HOST.theater && HOST.theater.occluded(a.x, a.y, a.z, b.x, b.y, b.z));
  }

  // 每帧：油桶延迟殉爆 + 残骸燃烧（烟柱 + 火舌闪烁，按类型持续秒数）
  update(dt, heliPos, m = null) {
    // 敌方反击（P2-1）：基地轻武器间歇还击（曳光+散布），命中累积机体损伤。
    // 开火条件：靶场启用 + 机体离地（alt>2，地面停放不交战）+ 距基地 8~55u。
    const inCut = !!(HOST.cutsceneState && HOST.cutsceneState.isOn && HOST.cutsceneState.isOn());
    const aaActive = this.enabled && !this.passive && !inCut && heliPos
      && heliPos.y - this._groundAt(heliPos.x, heliPos.z) > 2 && this.baseCenter;
    // 2026-10-18 ASSETS3：炮塔跟踪直升机（16-targetmodels aimTurret；无 rnd，不影响种子序列）
    for (const t of this.targets) if (t.turret && t.group.visible) aimTurret(t, heliPos, dt);
    const bd = aaActive ? Math.hypot(heliPos.x - this.baseCenter.x, heliPos.z - this.baseCenter.z) : 0;
    // 玩法批 D：峡谷里离基地远（>55u），改由峡谷伏兵开火——只有 30u 内看得见你的车
    const inCanyon = aaActive && this.canyon && this.canyon.active && this.canyon.inZone(heliPos);
    // P3c：关卡布场时按"最近射手"判定交战（目标不一定在基地）
    let lsd = 0;
    if (aaActive && this._layout) {
      lsd = Infinity;
      for (const t of this.targets) if (this.canEngageTarget(t, heliPos, 42)) lsd = Math.min(lsd, Math.hypot(t.pos.x - heliPos.x, t.pos.z - heliPos.z));
    }
    if (aaActive && (this._layout ? (lsd < 42 && lsd > 5) : ((bd < 55 && bd > 8) || inCanyon))) {
      this._aaCool -= dt;
      if (this._aaCool <= 0) {
        // 玩法批 C：楼后被遮挡的伏兵不开火；正在街口探头的伏兵优先开火
        const shooters = this.targets.filter(t => this.canEngageTarget(t, heliPos) &&
          (!this._layout || Math.hypot(t.pos.x - heliPos.x, t.pos.z - heliPos.z) < 42) &&
          (!inCanyon || (t.canyon && Math.hypot(t.pos.x - heliPos.x, t.pos.z - heliPos.z) < 30)));
        const peekers = shooters.filter(t => t._peekOut);
        if (shooters.length) {
          const pool = (peekers.length && rnd() < 0.7) ? peekers : shooters;
          const sh = pool[(rnd() * pool.length) | 0];
          this._burstShooter = sh;
          const from = sh.group.position.clone(); from.y += 1.0;
          const dist = heliPos.distanceTo(from);
          const dir = heliPos.clone().sub(from).normalize();
          dir.x += (rnd() - 0.5) * 0.05; dir.y += (rnd() - 0.5) * 0.04; dir.z += (rnd() - 0.5) * 0.05;
          dir.normalize();
          const arcMod = HOST.arcade;
          const d = arcMod ? arcMod.coeffs(m) : null;
          const damageMul = d ? d.aaDmg : 1;
          const rateMul = d ? d.aaRate : 1;
          this._aaDmgMul = damageMul;
          // 防空高炮 3~4 连发点射（Burst Fire）机制
          this._burstN = 3 + (rnd() < 0.45 ? 1 : 0);
          this._burstT = 0;
          this._burstFrom.copy(from);
          this._burstDir.copy(dir);
          this._burstDist = dist;
          this._burstHitP = inCanyon ? 0.22 : this._layout ? Math.max(0.10, Math.min(0.35, 0.40 - dist * 0.006)) : Math.max(0.10, Math.min(0.35, 0.40 - bd * 0.005));
          this._aaCool = (1.6 + rnd() * 1.4) / (rateMul * this.aaRateMul);
        }
      }
      // P8：威胁状态更新（0-3）——由反击活跃度与最近命中派生：
      //   aaActive=0 → 无威胁；开火中 → 低；命中等候 → 中；最近被击中 → 高（3s 衰减）
      this._threat = aaActive ? (this._threatHitFlash > 0 ? 3 : 2) : (this._threatHitFlash > 0 ? 1 : 0);
    } else {
      this._threat = this._threatHitFlash > 0 ? 1 : 0;
    }
    // P8：AA 曳光飞行/命中结算（P2-1 断点补全——此前发射后冻结无更新，tr.hit 无消费方，
    // _heliDmg 恒 0，受损烟/分级/后果全链失效）。命中后累加损伤、升级威胁、受击闪白。
    if (heliPos) {
      // 受损烟：损伤 ≥4 后从机体尾部冒出，随损伤加深变浓变大。
      // v5-g1：原先只在"高炮交战距离内"分支更新——飞出射程后烟团冻结在
      // 最后位置悬空不动，抢修/补给把损伤降到 4 以下也不熄灭。改为只要有机位就逐帧跟随。
      this._syncDamageSmoke(heliPos);
      // 连发点射弹丸逐发推进
      if (this._burstN > 0) {
        if (this._burstShooter && !this.canEngageTarget(this._burstShooter, heliPos)) this._burstN = 0;
        if (HOST.theater && HOST.theater.occluded(this._burstFrom.x, this._burstFrom.y, this._burstFrom.z, heliPos.x, heliPos.y, heliPos.z)) this._burstN = 0;
        this._burstT -= dt;
        if (this._burstN > 0 && this._burstT <= 0) {
          this._burstT = 0.088;
          this._burstN--;
          const tr = this._aaTracers.find(t => !t.m.visible);
          if (tr && heliPos) {
            const d = _tgA.copy(this._burstDir);
            d.x += (rnd() - 0.5) * 0.04; d.y += (rnd() - 0.5) * 0.035; d.z += (rnd() - 0.5) * 0.04;
            d.normalize();
            tr.m.visible = true;
            tr.m.position.copy(this._burstFrom);
            tr.dir.copy(d);
            tr.t = 0; tr.life = (this._burstDist + 16) / tr.v;
            tr.flyby = false;
            tr.willHit = rnd() < this._burstHitP;
            tr.hitDone = false;
          }
        }
      }
      for (const tr of this._aaTracers) {
        if (!tr.m.visible) continue;
        tr.t += dt;
        const prev = _tgPrev.copy(tr.m.position);
        tr.m.position.addScaledVector(tr.dir, tr.v * dt);
        if (this._terrainSegmentBlocked(prev, tr.m.position) || tr.m.position.y <= this._groundAt(tr.m.position.x, tr.m.position.z) + 0.03) { tr.m.visible = false; continue; }
        const curDist = tr.m.position.distanceTo(heliPos);
        // 近失弹呼啸判定（仅非命中弹在距离直升机 1.0~4.2u 触发）
        if (!tr.willHit && !tr.flyby && curDist < 4.2 && curDist > 1.0 && tr.t > 0.08) {
          tr.flyby = true;
          if (this.onFlyby) this.onFlyby(tr.m.position);
        }
        // 命中判定：预判定命中且曳光到达机体 1.0u 内
        if (tr.willHit && !tr.hitDone && curDist < 1.0) {
          tr.hitDone = true;
          tr.m.visible = false;
          const aaD = (this._aaDmgMul || 1);
          this._heliDmg += aaD;
          this._threatHitFlash = 3;
          this._lastHitFrom = this._burstFrom ? this._burstFrom.clone() : tr.m.position.clone().addScaledVector(tr.dir, -12);
          this._hitSrc = 'aa';   // 死因分析：伤害来源标签（onHeliHit 消费后清空）
          // 传本次真实增量（旧代码固定传 1，难度放大的高炮伤害未进入机务分区）
          if (this.onHeliHit) this.onHeliHit(this._heliDmg, tr.m.position, aaD);
        } else if (tr.t >= tr.life) {
          tr.m.visible = false;
          // 高空 Flak 空爆：在机身高度 ±8m 范围内自毁爆散
          if (Math.abs(tr.m.position.y - heliPos.y) < 8.0 && curDist < 52) {
            if (this.onFlak) this.onFlak(tr.m.position);
          }
        }
      }
      // 步兵掩体 RPG / 便携地空火箭发射判定（低空 alt < 28m，距基地 15~48u，冷却 8~14s）
      if (aaActive && heliPos.y - this._groundAt(heliPos.x, heliPos.z) < 28 && (this._layout || (bd > 14 && bd < 48))) {
        this._rpgCool -= dt;
        if (this._rpgCool <= 0) {
          this._rpgCool = 8.5 + rnd() * 6.0;
          const rpg = this._rpgs.find(r => !r.group.visible);
          const shooter = this.targets.find(t => this.canEngageTarget(t, heliPos, 46));
          if (rpg && shooter) {
            const from = shooter.group.position.clone(); from.y += 1.2;
            const dir = heliPos.clone().sub(from).normalize();
            rpg.group.position.copy(from);
            rpg.dir.copy(dir);
            rpg.group.quaternion.setFromUnitVectors(_tgZ, dir);
            rpg.group.visible = true;
            rpg.t = 0; rpg.life = 4.2; rpg.hit = false; rpg.smokeT = 0;
            rpg.from = from;   // 发射点：受击来向弧与死因分析用（而非爆点）
            if (this.onRpg) this.onRpg(from);
          }
        }
      }
      for (const rpg of this._rpgs) {
        if (!rpg.group.visible) continue;
        rpg.t += dt; rpg.smokeT += dt;
        // 导引追踪（干扰弹起效时被诱骗）
        const toHeli = _tgA.copy(heliPos).sub(rpg.group.position).normalize();
        if (this.activeFlarePos) {
          const toFlare = _tgB.copy(this.activeFlarePos).sub(rpg.group.position).normalize();
          if (toFlare.dot(rpg.dir) > 0.5) rpg.dir.lerp(toFlare, dt * 3.8).normalize();
        } else {
          rpg.dir.lerp(toHeli, dt * 1.6).normalize();
        }
        rpg.group.quaternion.setFromUnitVectors(_tgZ, rpg.dir);
        const previous = _tgPrev.copy(rpg.group.position);
        rpg.group.position.addScaledVector(rpg.dir, rpg.v * dt);
        if (this._terrainSegmentBlocked(previous, rpg.group.position) || rpg.group.position.y <= this._groundAt(rpg.group.position.x, rpg.group.position.z) + 0.05) {
          rpg.group.visible = false;
          if (this.onRpgExplode) this.onRpgExplode(rpg.group.position);
          continue;
        }
        if (rpg.smokeT > 0.05 && this.onRpgSmoke) {
          rpg.smokeT = 0;
          const tail = _tgB.copy(rpg.group.position).addScaledVector(rpg.dir, -0.6);
          this.onRpgSmoke(tail.x, tail.y, tail.z);
        }
        const d = rpg.group.position.distanceTo(heliPos);
        if (!rpg.hit && d < 1.4) {
          rpg.hit = true; rpg.group.visible = false;
          this._heliDmg += 3; this._threatHitFlash = 3;
          if (rpg.from) this._lastHitFrom = rpg.from.clone();
          this._hitSrc = 'rpg';
          if (this.onHeliHit) this.onHeliHit(this._heliDmg, rpg.group.position, 3);
          if (this.onRpgExplode) this.onRpgExplode(rpg.group.position);
        } else if (rpg.t >= rpg.life || rpg.group.position.y < 0.2) {
          rpg.group.visible = false;
          if (this.onRpgExplode) this.onRpgExplode(rpg.group.position);
        }
      }
      if (this._threatHitFlash > 0) this._threatHitFlash -= dt;
    }
    // B2 基地警报：只在任务进行中触发（展示/训练模式靶场保持静态，既有
    // 用例零变化）。首次受创后 1.6s 拉响——给"打响第一枪→敌方反应"留节拍。
    if (!this._alert && this.enabled && !this.passive && !this._layout && m && m.phase === 'active') {
      if (this._alertT == null) {
        if (this.targets.some(t => !t.alive || t.hp < t.hp0 - 1e-9)) this._alertT = 1.6;
      } else if ((this._alertT -= dt) <= 0) {
        this._raiseAlert();
      }
    }
    // 动目标（2026-09-02）：巡逻移动 + 朝向随路径；pos 快照同步供命中检测
    //（必须在 fx 早退之前——没有武器特效时目标也不能冻结）
    for (const t of this.targets) {
      if (!t.alive || !t.mov) continue;
      const mv = t.mov;
      if (mv.kind === 'path') { this._drivePath(t, mv, dt); t.pos.copy(t.group.position); continue; }
      if (mv.kind === 'circle') {
        mv.ph += mv.w * dt;
        t.group.position.set(mv.cx + Math.cos(mv.ph) * mv.r, 0, mv.cz + Math.sin(mv.ph) * mv.r);
        t.group.rotation.y = -mv.ph;              // 车头沿切线方向
      } else if (mv.kind === 'line') {
        mv.s += mv.v * dt;
        if (mv.s > mv.half) { mv.s = mv.half; mv.v = -Math.abs(mv.v); }
        else if (mv.s < -mv.half) { mv.s = -mv.half; mv.v = Math.abs(mv.v); }
        t.group.position.set(mv.cx + Math.sin(mv.a) * mv.s, 0, mv.cz + Math.cos(mv.a) * mv.s);
        t.group.rotation.y = mv.a + (mv.v > 0 ? 0 : Math.PI);
      }
      t.pos.copy(t.group.position);
    }
    // 玩法批 C：城镇伏兵探头状态机 + 视线派生 + 建筑塌方/冒烟
    if (this.town && this.town.active) this.town.update(dt, heliPos);
    if (this.canyon && this.canyon.active) this.canyon.update(dt, heliPos);
    // —— P31-B/C 布景与战斗状态派生（hp 唯一真源，零状态机）——
    // 布景显隐随 enabled 每帧派生（湖面/靶场复选框全状态自动跟随，不动 72-uibind）；
    // 损伤烟/车体微倾按 d=1-hp/hp0 纯派生：未损 visible=false（0 draw），
    // reset 复位 hp → d=0 自动熄灭归位，摧毁 → alive=false 走残骸燃烧链。
    if (this.scenery) this.scenery.visible = this.enabled;
    if (this._tgtSmokes) {
      this._fxT = (this._fxT || 0) + dt;
      for (const ds of this._tgtSmokes) {
        const t = ds.t;
        const d = (this.enabled && t.alive && t.hp < t.hp0 - 1e-9)
          ? Math.min(1, 1 - t.hp / t.hp0) : 0;
        ds.sp.visible = d > 0;
        if (d > 0) {
          // P31 像素实证调参：旧 (0.15+0.38d) 在沙地上有效暗化仅 ~25%，
          // 渲染链正常（红块实验 1658px 定案）但截图/肉眼不可辨——拉到
          // "半毁可辨"档：d=0.5 时 op≈0.53、烟团 s0×1.5
          const br = 0.75 + 0.25 * Math.sin(this._fxT * 1.3 + ds.ph);
          ds.sp.material.opacity = (0.28 + 0.5 * d) * br;
          const sc = ds.s0 * (1.1 + 0.8 * d) * (0.9 + 0.12 * br);
          ds.sp.scale.set(sc, sc, 1);
          ds.sp.position.set(t.pos.x, ds.y, t.pos.z);
        }
        t.group.rotation.z = d * 0.045;          // 受创车体轻微侧倾（纯 transform）
      }
    }
    const fx = window.__rigFx;
    if (!fx) return;
    // P5-C：靶场禁用时（如湖面场地）殉爆/残骸燃烧一律不执行——syncTargetsVis
    // 只关 group.visible，若这里继续冒烟会在水面上看到上一战场的残骸烟柱
    // （验收点 4.2/4.3"切换场地后无残留"违反）。动目标巡逻在 fx 段之前
    // 照常推进（位置快照是命中检测依赖，禁用时不可见但更新无害）。
    if (!this.enabled) return;
    // 油桶燃料蒸气二次殉爆（B1：队列化 + 殉爆波及半径 4.2u——油料区连锁）
    for (let i = this._fuelBooms.length - 1; i >= 0; i--) {
      const b = this._fuelBooms[i];
      if ((b.t -= dt) > 0) continue;
      this._fuelBooms.splice(i, 1);
      fx.explosion(b.x, b.y, b.z, 3);
      this.splash(b.x, b.z, 4.2, 2.5, null);
    }
    // B2 疏散车辆扬尘：车尾低矮沙尘团（速度过半才起尘，0.22s 一团）。
    // 与爆炸共用 48 格 puff 池（tier3 爆炸一次占 21 格）——空闲 <24 格时
    // 让路，扬尘永远不和爆炸抢粒子
    if (this._alert) {
      let free = -1;
      for (const t of this.targets) {
        const mv = t.mov;
        if (!t.alive || !mv || mv.kind !== 'path' || mv.v < 1.0) continue;
        if ((mv.dust -= dt) > 0) continue;
        mv.dust = 0.22;
        if (free < 0) free = fx.puffs.reduce((k, q) => k + (q.m.visible ? 0 : 1), 0);
        if (free < 24) continue;
        free--;
        const ry = t.group.rotation.y;
        fx._puff(t.pos.x - Math.sin(ry) * 1.7 + (rnd() - 0.5) * 0.6, 0.2,
          t.pos.z - Math.cos(ry) * 1.7 + (rnd() - 0.5) * 0.6,
          { color: 0xb59c78, s0: 0.35, s1: 1.5, life: 0.8, base: 0.32, rise: 0.25 });
      }
    }
    // 残骸燃烧
    for (const t of this.targets) {
      if (t.alive || !(t.burn > 0) || !t.wreck) continue;
      t.burn -= dt;
      wreckPop(t.wreck, dt);   // Q3 炮塔掀飞（无炮塔弹出的残骸直接返回）
      // P5-G1 余烬发光随燃烧衰减（熄灭时归零）
      wreckEmber(t.wreck, t.burn > 0 ? t.burn / (t.burn0 || 5) : 0, 0.8 + rnd() * 0.4);
      t._smk -= dt;
      if (t._smk > 0) continue;
      const wp = t.wreck.position;
      const flaming = t.burn > (t.burn0 || 22) * 0.4;
      t._smk = flaming ? 0.26 : 0.5;
      // E3 烟柱：明火期浓黑、粗、升得高（约 8~10 米）；阴燃期灰白、细、淡
      if (flaming) {
        fx._puff(wp.x + (rnd() - 0.5) * 0.6, 0.6, wp.z + (rnd() - 0.5) * 0.6,
          { color: 0x221e1a, s0: 0.8, s1: 4.6, life: 3.0, base: 0.85, rise: 1.5, lin: true });
      } else {
        fx._puff(wp.x + (rnd() - 0.5) * 0.5, 0.4, wp.z + (rnd() - 0.5) * 0.5,
          { color: 0x5a554e, s0: 0.5, s1: 3.2, life: 2.6, base: 0.45, rise: 1.1, lin: true });
      }
      // 火舌（明火期随机窜出）
      if (flaming && rnd() < 0.7) {
        fx._puff(wp.x + (rnd() - 0.5) * 0.9, 0.3, wp.z + (rnd() - 0.5) * 0.9,
          { color: 0xff8a3c, s0: 0.14, s1: 0.55, life: 0.22, base: 0.6, add: true });
      }
    }
  }

  // B2 拉响警报：静止卡车驶上疏散环路（先垂直开到后方道路，再顺时针绕基地）；
  // 静止坦克不移位（U 形掩体内），由 update 外的炮口指向保持既有姿态。
  _raiseAlert() {
    this._alert = true;
    // 发车顺序：最靠东（离环路首段终点最近）的先走，后车依次延迟 1.1s——
    // 车长 ~3.1u，同时发车实测拐角处车距会压到 0.3u（追尾观感）
    const evac = this.targets
      .filter(t => t.alive && !t.mov && t.type === 'truck')
      .sort((a, b) => b.pos.x - a.pos.x);
    evac.forEach((t, k) => {
      t.mov = { kind: 'path', entry: [t.pos.x, this._evacRoadZ], loop: this._evacLoop,
        i: -1, v: 0, vmax: 2.4, dust: rnd(0.14), wait: k * 1.1 };
    });
    const n = evac.length;
    if (this.onAlert) this.onAlert(n);
  }

  // B2 沿路径行驶：起步加速（1.2u/s²）→ 匀速；拐点处位置走折线、车头阻尼
  // 转向（3/s），视觉上是平滑打方向而不是瞬间掉头
  _drivePath(t, mv, dt) {
    if (mv.wait > 0) { mv.wait -= dt; return; }
    mv.v = Math.min(mv.vmax, mv.v + 1.2 * dt);
    const g = t.group.position;
    let step = mv.v * dt, guard = 4;
    while (step > 1e-6 && guard--) {
      const tg = mv.i < 0 ? mv.entry : mv.loop[mv.i];
      const dx = tg[0] - g.x, dz = tg[1] - g.z, d = Math.hypot(dx, dz);
      if (d <= step) {
        g.x = tg[0]; g.z = tg[1]; step -= d;
        mv.i = (mv.i + 1) % mv.loop.length;
      } else {
        g.x += dx / d * step; g.z += dz / d * step; step = 0;
        mv.head = Math.atan2(dx, dz);
      }
    }
    if (mv.head != null) {
      let da = mv.head - t.group.rotation.y;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      t.group.rotation.y += da * Math.min(1, dt * 3);
    }
  }

  // 机体受损烟：位置/浓度纯由 _heliDmg 派生（hp 唯一真源，无独立状态）
  _syncDamageSmoke(heliPos) {
    const sm = this._dmgSmoke;
    if (!sm) return;
    if (this._heliDmg >= 4 && heliPos) {
      sm.visible = true;
      sm.position.set(heliPos.x, heliPos.y + 1.4, heliPos.z);
      const dv = this._heliDmg - 3;
      sm.material.opacity = Math.min(0.55, 0.12 + dv * 0.06);
      const sc = 1.2 + dv * 0.18;
      sm.scale.set(sc, sc, 1);
    } else {
      sm.visible = false;
    }
  }

  // 油桶的延迟殉爆仍可能清场，不能在爆炸队列消耗前宣判弹药耗尽。
  hasPendingDamage() { return this._fuelBooms.length > 0; }

  // 2026-12-15 Sprint 1：基地道具与远距靶标阴影 LOD（>75u 关投影，<70u 开投影）
  updateLOD(camPos) {
    if (!camPos) return;
    if (this.scenery && this.scenery.userData && this.scenery.userData.updatePropsLOD) {
      this.scenery.userData.updatePropsLOD(camPos);
    }
    for (const t of this.targets) {
      if (!t.alive || !t.group || !t.group.visible) continue;
      const d = Math.hypot(camPos.x - t.pos.x, camPos.z - t.pos.z);
      const cur = t._shLod == null ? 0 : t._shLod;
      const next = cur === 0 ? (d > 75 ? 1 : 0) : (d < 70 ? 0 : 1);
      if (next === cur) continue;
      t._shLod = next;
      const sh = next === 0;
      t.group.traverse(o => { if (o.isMesh) o.castShadow = sh; });
    }
  }

  get alerted() { return this._alert; }

  // 场地切换时残骸贴片可能穿模——保留（焦痕在任何地面都合理）
}
