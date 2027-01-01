# CHANGES 2026-12-31 · D7 战区地形细节法线

## 改动

- `src/app/31-theater.js:92-108`：`theaterDetail()` 用现有的 256² 灰度细节画布（历史细节/碎石/短草划同源）经 `heightToNormal(cv, 2.6)` 生成切空间法线贴图（`nrmTex`），与细节图同生命周期：跨战区共享、`clear()` 不释放；法线生成包在独立 `try` 中并先 `typeof heightToNormal === 'function'` 守卫，失败/宿主缺符号时只退回细节明暗，不拖累既有顶点色与细节注入。
- `src/app/31-theater.js:138-174`：新增 `attachTerrainNormal(mat)` 链式注入（在 `attachTerrainDetail` 之后调用，保存前一个 `onBeforeCompile` / `customProgramCacheKey` 再包一层，缓存键追加 `|theater-normal-v1`，`mat.userData.theaterNormal = true`）：
  - 顶点侧：`vThNrmP = 世界 xz`、`vThNrmW = 世界法线`（`normalize(mat3(modelMatrix) * objectNormal)`）。
  - 片元侧：紧跟 `#include <normal_fragment_maps>` 之后（`normal` 已声明、光照之前）按世界坐标双尺度采样法线贴图——细尺度 `vThNrmP / 4.5`（与细节明暗同坐标，碎石/草划同时起凹凸），粗尺度 `mat2(0.8,-0.6,0.6,0.8) * vThNrmP / 17.0 + 0.37`、斜率经转置矩阵 `mat2(0.8,0.6,-0.6,0.8)` 转回世界 XZ；地形世界法线扰动后 `normal = normalize((viewMatrix * vec4(thNw, 0.0)).xyz)` 归到视空间；`uThNrmAmt = 1.15`，距离 28→150 淡出（与细节 25→150 同段）。
  - 锚点（`#include <begin_vertex>` / `#include <normal_fragment_maps>` / `vViewPosition`）未命中时 `console.warn('[theater] 地形法线着色器锚点未命中，保留几何法线')` 并保持原样。
- `src/app/31-theater.js:328`：`attachTerrainNormal(terrainMat)` 接在 `attachGroundEnhancement(terrainMat, { theater: true })` → `attachTerrainDetail(terrainMat)` 之后；不新增网格/材质，批次数量不变（1 地形 draw，`A.batches` 不变）。
- `docs/module-contracts.md:763`：`31-theater.js` 对 `00-utils.js` 的 depends 增加 `heightToNormal`（拓扑契约）。
- 方案取舍：选方案 2（在既有 `attachTerrainDetail` 的世界坐标注入链里追加法线扰动）而非 three 的 `normalMap`——地形几何 uv 只覆 0..1 一张，`normalMap` 需 repeat≈111 且与现有世界坐标细节不同源；方案 2 复用 `vThDetW` 同一世界坐标体系，与细节明暗同源同坐标，且无需改几何/材质构造参数、天然兼容既有链式注入。

## 测试

- 新增 `tools/tests_pure/test_terrain_normal_20261231.py`（TDD，先红后绿）：3 项——源码静态断言（法线注入、顺序、两处 `baseCompile` 链式包装、契约依赖、无 `Math.random`）；真实 THREE r160 `ShaderLib.standard` 着色器链回归（`ground_atmo_v1_theater|theater-detail-v1|theater-normal-v1`、三层注入保留、uniform、注入位置、共享贴图只生成一次、`clear()` 不释放、锚点缺失告警且不注入）；`heightToNormal` 64² 性质（R/G 围绕 128 起伏、B>170、无 NaN、平面→(128,128,255)）。
- `tools/tests/test_visual_identity.py` 末尾追加只读断言（不改既有断言）：战区地形材质挂上 `theaterNormal`、缓存键含 `|theater-normal-v1`、着色器注入、批次仍为 4、法线画布 256² 且 R/G 起伏 >30、B 均值 >200。
- `artifacts/final-evidence.md` 追加当前构建 SHA-256（仓库既有哈希契约要求）。

## 说明

- 本批未改 `src/app/65-weapons.js`、`src/app/30-world.js`、`src/app/00-utils.js`。
- 法线贴图沿用细节图的共享生命周期（`clear()` 不释放），因为它与细节图同属跨战区复用的一份贴图；如需按战区释放可后续统一调整。
