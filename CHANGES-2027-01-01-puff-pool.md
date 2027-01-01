# 2027-01-01 WP5-A 烟尘粒子池化（C3）

上一轮性能审计 C3（P1）的收尾。`src/app/65-weapons.js` 的烟尘池原为 **112 个独立 Mesh + 各自一个 `MeshBasicMaterial`**，并在 `_puff()` / 更新循环里逐粒子写 `material.map/color/blending/opacity`，最坏每帧 112 次 draw call。

## 改动

- `_initPuffPool()`（新方法）：4 个 `InstancedMesh`（`glow`/`smoke` 两张贴图 × `NormalBlending`/`AdditiveBlending` 两种混合），每个容量 112。材质为 `MeshBasicMaterial` + `onBeforeCompile` 注入：顶点传入逐实例 `aPuff.x`（不透明度），片元 `diffuseColor.a *= vPuffAlpha`；颜色走 three 内置 `instanceColor`（`setColorAt`）。贴图 uv 用几何自带 `uv`，fog/colorSpace 管线保持 three 原生处理。
- `puffs[i]`：仍是 112 项记录，`m` 是 `THREE.Object3D` façade（保留 `m.visible` 供外部 `16-targets`/`16-town`/`27-life` 与 4 个浏览器测试按可见性计数，`m.position`/`m.scale` 承载位置缩放）。新增 `alpha`/`add`/`cr,cg,cb` 字段。
- `_puff()`：池选取与 `prio` 回收逻辑不变；颜色换算与旧实现逐位等价（`setHex → add&&hdr 乘 → 非 add 乘 SMOKE_TINT[env]`），改写到 `p.cr/cg/cb`（复用模块级 `_SMOKE_C` + `this._puffTint` scratch，零新分配）。
- `update()` 烟尘循环：照旧递减寿命、升 rise、算缩放，透明度写 `p.alpha`，末尾调用 `_syncPuffInstances(cam)` 把活跃槽打包到 4 个池（`count` 只数活跃，`instanceMatrix`/`instanceColor`/`aPuff` 只在有活跃时上传）。
- `clearTransient()`：清 `p.m.visible` 后立即把 4 个池 `count=0, visible=false`，不等下一帧。

## 测试

- 新增 `tools/tests_pure/test_puff_pool_20261231.py`（node vm + 真实 three，5 项）：池为 4 个 InstancedMesh 且无逐粒子 Mesh、`_puff` 池映射与颜色数学（additive+hdr / 日间 tint）、`_syncPuffInstances` 的 count/alpha/instanceColor、`clearTransient` 立即归零、源码无逐粒子材质循环。
- 全量纯测：见下方最终数字；浏览器：`test_ci_smoke`、`test_visual_feedback_cleanup`、`test_battlefield_lifecycle`、`test_narrative_strike`、`test_weapons_air`、`test_weapons_range`、`test_hit_feedback` 全部 PASS（烟尘可见性计数路径）。

## 边界

- 4 个池的 `renderOrder` 均 7（与旧单 Mesh 相同），同日不同混合池间的相对排序由 three 按材质/深度处理；未新增深度写入。
- 未做 InstancedMesh 合池（2 贴图割裂 uv 需图集，收益 4→1 draw 但复杂度高，本轮不做）。
