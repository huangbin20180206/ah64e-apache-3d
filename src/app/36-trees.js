// ============================================================
// 36-trees.js — EZ-Tree 离线烘焙低模树的实例化植被层（trial/ez-tree 阶段 2）
// ============================================================
// 设计（对齐现有 3 级距离 LOD / DRS / 偏移契约）：
//   · 数据来源：36-tree-data.js 的 TREE_PLANTING（固定种子离线烘焙，运行时不随机）。
//     每棵 [x, z, y, type, scale, rotY]；峡谷数据为 canyonHeight 本地坐标
//     （世界 = 本地 + targets.canyon.offset），城镇数据已含 TOWN_CENTER 基准
//     （世界 = 数据 + targets.town._operationOffset）。
//   · 几何：assets/trees/tree_<type>.glb（LOD0）与 tree_<type>_lod1.glb（LOD1），
//     纯顶点色、无贴图（每棵 ≤800 三角面，GLB 已 meshopt 压缩）。运行时只加载
//     这两类外部 GLB，不引入任何 npm 包或 EZ-Tree 代码。
//   · 批量：每种树型 × LOD 一个 InstancedMesh（最多 5×2=10 个 draw/zone），
//     不新增非实例化 Mesh。
//   · 3 级 LOD（4Hz，经 70-start 的 HOST.updateSceneLOD 统一推进）：
//       档 0 近距（< 55u）  → LOD0 几何；其中 < 25u 的再进阴影桶（castShadow）
//       档 1 中距（55~120u）→ LOD1 几何、不投影
//       档 2 远距（≥ 120u） → 整批剔除（不写入实例，count 不含）
//     阴影桶（_treeShadowD=25u）只覆盖相机旁极近的树：全量 LOD0 投影实测
//     城镇帧率降 8~12%，限定近距后 ≤5% 且近景仍有树影。
//     DRS 生效时（HOST.S._drsScale < 1）两档阈值按 0.65+0.35·drsScale 收缩，
//     先淘汰远景；DRS 恢复 1 时阈值恢复原值。
//   · 激活：只在 canyon_run（峡谷）与 urban_strike（城镇）场景激活（70-missiontick
//     纯派生调用 setActive），其它场景 group.visible=false 零 draw。
// 拓扑：只读 00-utils（clamp）、01-host（HOST）、36-tree-data（TREE_TYPES / TREE_PLANTING）、
//       05-config（qualityPreset 不在本模块使用）。70-start 构造并挂 HOST.makeTreeForest。
// ============================================================

const TREE_LOD_NEAR = 55;     // 近距阈值（u）：LOD0 几何
const TREE_LOD_MID = 120;     // 中距阈值（u）：LOD1 几何；超过即整批剔除
const TREE_SHADOW_D = 25;     // 阴影桶阈值（u）：只用 LOD0 且 castShadow
const TREE_MAX_LOD = 2;       // 档位数（0/1/2）

class TreeForest {
  constructor(scene) {
    this.scene = scene;
    this.zones = {};
    this._cam = { x: 0, z: 0 };
    this._ready = false;
    this._loading = null;
    this._pending = new Set();
    for (const zone of ['canyon', 'town']) {
      this.zones[zone] = { key: zone, group: null, active: false,
        offset: { x: 0, z: 0 }, types: [], total: 0, shown: 0, built: false };
    }
    this._buildZone('canyon');
    this._buildZone('town');
    this._load();
  }

  // 按 zone 的种植表构建每种类型的实例组（几何在 GLB 到位后回填）
  _buildZone(zone) {
    const Z = this.zones[zone];
    const data = TREE_PLANTING[zone] || [];
    const group = new THREE.Group();
    group.name = 'trees-' + zone;
    group.visible = false;
    this.scene.add(group);
    Z.group = group;
    Z.total = data.length;
    // 每种类型列表（保留原始顺序，矩阵在 updateLOD 里分桶写）
    const byType = TREE_TYPES.map(() => []);
    for (const it of data) {
      const [x, z, y, type, scale, rot] = it;
      if (type < 0 || type >= TREE_TYPES.length) continue;
      byType[type].push({ x, z, y, scale, rot });
    }
    Z.types = TREE_TYPES.map((id, ti) => {
      const entries = byType[ti];
      const m0 = entries.length ? new THREE.InstancedMesh(new THREE.BufferGeometry(), TreeForest._mat(), entries.length) : null;
      const m1 = entries.length ? new THREE.InstancedMesh(new THREE.BufferGeometry(), TreeForest._mat(), entries.length) : null;
      const mS = entries.length ? new THREE.InstancedMesh(new THREE.BufferGeometry(), TreeForest._mat(), entries.length) : null;
      for (const m of [m0, m1, mS]) {
        if (!m) continue;
        m.name = 'trees-' + zone + '-' + id + (m === m1 ? '-lod1' : m === mS ? '-shadow' : '-lod0');
        m.frustumCulled = false;           // 实例分布广，包围球按整区处理会误剔；由 LOD 档位显式剔除
        m.count = 0;                        // 未分配任何实例前不占 draw
        m.visible = false;
        m.receiveShadow = true;
        m.castShadow = m === mS;            // 只有近距阴影桶投影（成本控制）
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        group.add(m);
      }
      return { id, entries, m0, m1, mS, counts: [0, 0, 0] };
    });
  }

  static _mat() {
    // 一个共享材质（顶点色，双面（叶片单面片）），无贴图 —— 所有树型共用
    if (!TreeForest._material) {
      TreeForest._material = new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide,
      });
    }
    return TreeForest._material;
  }

  // 异步加载 5 种 × 2 LOD 的 GLB 几何（只在首次构造时一次）
  _load() {
    const pending = [];
    const L = new THREE.GLTFLoader();
    this._loading = TREE_TYPES.map((id, ti) => ['', '_lod1'].map(suf => new Promise(resolve => {
      L.load('assets/trees/tree_' + id + suf + '.glb', gltf => {
        let geo = null;
        gltf.scene.traverse(o => { if (o.isMesh && o.geometry && !geo) geo = o.geometry; });
        if (!geo) { resolve(false); return; }
        // 只取几何：材质统一用 TreeForest._mat()（GLB 只作离线几何容器，不重复建材质）
        if (!geo.attributes.color) { resolve(false); return; }
        geo.computeBoundingSphere();
        for (const zone of ['canyon', 'town']) {
          const T = this.zones[zone].types[ti];
          const m = suf === '' ? T.m0 : T.m1;
          if (m && T.entries.length) { m.geometry = geo; m.visible = this.zones[zone].active; }
          if (suf === '' && T.mS && T.entries.length) T.mS.geometry = geo;
        }
        resolve(true);
      }, undefined, () => resolve(false));
    })));
    this._loading = Promise.all(this._loading.flat()).then(ok => {
      this._ready = ok.some(Boolean);
      if (this._ready) for (const z of ['canyon', 'town']) this.zones[z].built = true;
      this._applyZoneVisibility();
      this._dirty = true;
    });
    return this._loading;
  }

  // 关卡部署偏移：峡谷与城镇各有自己的 offset（由 70-sortie.applyOperationSpace 下发）
  setOffsets(offset) {
    const ox = offset && Number.isFinite(offset.x) ? offset.x : 0;
    const oz = offset && Number.isFinite(offset.z) ? offset.z : 0;
    let changed = false;
    for (const zone of ['canyon', 'town']) {
      const Z = this.zones[zone];
      if (Z.offset.x !== ox || Z.offset.z !== oz) {
        Z.offset.x = ox; Z.offset.z = oz; changed = true;
      }
    }
    if (changed) this._dirty = true;
  }

  // 场景激活/撤场（70-missiontick 纯派生调用）
  setActive(zone, on) {
    const Z = this.zones[zone];
    if (!Z) return;
    on = !!on;
    if (Z.active === on) return;
    Z.active = on;
    if (!on) this._clearZone(Z);     // 撤场即释放实例计数（不占下一帧 draw），重新激活由 updateLOD 重建
    this._applyZoneVisibility();
    this._dirty = true;
  }

  _clearZone(Z) {
    for (const T of Z.types) {
      if (!T.m0) continue;
      T.counts[0] = 0; T.counts[1] = 0; T.counts[2] = 0;
      T.m0.count = 0; T.m1.count = 0; if (T.mS) { T.mS.count = 0; T.mS.visible = false; }
      T.m0.visible = false; T.m1.visible = false;
    }
    Z.shown = 0;
  }

  _applyZoneVisibility() {
    for (const zone of ['canyon', 'town']) {
      const Z = this.zones[zone];
      Z.group.visible = !!(Z.active && Z.built);
    }
  }

  // 4Hz 距离 LOD（camPos 来自 70-loop → HOST.updateSceneLOD）
  updateLOD(camPos) {
    if (!camPos) return;
    this._cam.x = camPos.x; this._cam.z = camPos.z;
    const S = HOST.S || null;
    const drs = S && Number.isFinite(S._drsScale) ? Math.max(0.65, Math.min(1, S._drsScale)) : 1;
    // DRS 生效时阈值收缩（0.65→0.8775x … 1→1x）：先淘汰远景，维持近景密度
    const k = 0.65 + 0.35 * drs;
    const near = TREE_LOD_NEAR * k, mid = TREE_LOD_MID * k, sh = TREE_SHADOW_D * k;
    let changed = false;
    for (const zone of ['canyon', 'town']) {
      const Z = this.zones[zone];
      if (!Z.active || !Z.built) continue;
      const gx = Z.offset.x, gz = Z.offset.z;
      const cx = this._cam.x - gx, cz = this._cam.z - gz;
      for (const T of Z.types) {
        if (!T.m0 || !T.m1 || !T.entries.length) continue;
        const n = T.entries.length;
        const a0 = T.m0.instanceMatrix.array, a1 = T.m1.instanceMatrix.array;
        const aS = T.mS ? T.mS.instanceMatrix.array : null;
        let c0 = 0, c1 = 0, cS = 0;
        for (let i = 0; i < n; i++) {
          const e = T.entries[i];
          const dx = e.x - cx, dz = e.z - cz;
          const d2 = dx * dx + dz * dz;
          if (d2 < sh * sh && aS) {
            this._writeMatrix(aS, cS++, e);          // 极近：LOD0 + 阴影
          } else if (d2 < near * near) {
            this._writeMatrix(a0, c0++, e);          // 近距：LOD0 无阴影
          } else if (d2 < mid * mid) {
            this._writeMatrix(a1, c1++, e);          // 中距：LOD1
          }
        }
        if (T.counts[0] !== c0 || T.counts[1] !== c1 || T.counts[2] !== cS) {
          T.counts[0] = c0; T.counts[1] = c1; T.counts[2] = cS;
          T.m0.count = c0; T.m1.count = c1;
          T.m0.visible = c0 > 0; T.m1.visible = c1 > 0;
          T.m0.instanceMatrix.needsUpdate = true; T.m1.instanceMatrix.needsUpdate = true;
          if (T.mS) { T.mS.count = cS; T.mS.visible = cS > 0; T.mS.instanceMatrix.needsUpdate = true; }
          changed = true;
        }
      }
    }
    if (changed) this._dirty = false;
  }

  // 写一实例矩阵（列主序：位置 + 绕 Y 旋转 + 缩放）
  _writeMatrix(arr, i, e) {
    const c = Math.cos(e.rot), s = Math.sin(e.rot), k = e.scale;
    const o = i * 16;
    arr[o] = c * k; arr[o + 1] = 0; arr[o + 2] = -s * k; arr[o + 3] = 0;
    arr[o + 4] = 0; arr[o + 5] = k; arr[o + 6] = 0; arr[o + 7] = 0;
    arr[o + 8] = s * k; arr[o + 9] = 0; arr[o + 10] = c * k; arr[o + 11] = 0;
    arr[o + 12] = e.x; arr[o + 13] = e.y; arr[o + 14] = e.z; arr[o + 15] = 1;
  }

  // 调试/测试出口：当前各 zone / 类型 的实例分配
  state() {
    const out = { ready: this._ready, zones: {} };
    for (const zone of ['canyon', 'town']) {
      const Z = this.zones[zone];
      const rows = [];
      let shown = 0;
      for (const T of Z.types) {
        if (!T.m0) continue;
        rows.push({ id: T.id, total: T.entries.length, lod0: T.counts[0], lod1: T.counts[1], shadow: T.counts[2] });
        shown += T.counts[0] + T.counts[1] + T.counts[2];
      }
      out.zones[zone] = { active: Z.active, visible: Z.group.visible, total: Z.total, shown,
        offset: { x: Z.offset.x, z: Z.offset.z }, types: rows };
    }
    return out;
  }
}

HOST.TreeForest = TreeForest;
HOST.makeTreeForest = scene => new TreeForest(scene);
