# 2027-01-02 EZ-Tree 试验 · 阶段 0/1（trial/ez-tree 分支）

## 授权（先行核实）

- EZ-Tree：https://github.com/dgreenheck/ez-tree，commit `dcf309bd86bd521083d9c70f01f2de45fdc7c457`。
- LICENSE 原文：**MIT License**，Copyright (c) 2024 Daniel Greenheck。
  “Permission is hereby granted, free of charge, to any person obtaining a copy of this software … to
  use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software …”
  → 可商用、可再分发、可修改；唯一义务是保留版权与许可声明。固定快照 `tools/ez-tree/LICENSE` 原样保留，
  `assets/trees/trees-LICENSE.txt` 写明来源/作者/许可/修改记录。
- （EZ-Tree 上游自带的树皮贴图为 ambientCG CC0，叶片贴图为其项目自身许可；本批**未使用**任何上游贴图——
  产物为纯顶点色，故不引入额外资源许可风险。）

## 阶段 0 基线（提交 `45bfdae`）

| 项 | 基线值 |
|---|---|
| dist/index.html | 2,876,404 bytes（2.81 MB） |
| dist/assets GLB | 64 个合计 30,958,276 bytes（29.52 MB） |
| bench_perf q=1（pad/grass/desert/water） | 38.2 / 52.2 / 51.3 / 59.8 fps |
| bench_perf q=0.75 | 60.2 / 59.9 / 59.5 / 60.0 fps |
| npm test | 876 passed |

原始输出 `artifacts/bench-perf-baseline-20270101.txt`；`docs/perf.json` 已记录该基线。

## 阶段 1 离线生成（本提交）

- **许可固定**：`tools/ez-tree/lib/`（EZ-Tree `src/lib` 快照，仅把 `from 'three'` 指向本仓
  `src/three.module.min.js`、预设 JSON 内联为常量、补 `.js` 扩展名；无行为修改）+ `tools/ez-tree/LICENSE`。
  运行时零依赖：不进 `src/app/`，不进 `dist/index.html`，无 npm 包，无 CDN。
- **生成脚本** `tools/gen_trees.mjs`：
  - 5 种树型（EZ-Tree 预设 + 低模 detail）：aspen_small 246 面 / oak_small 658 面 / ash_small 786 面 /
    pine_small 686 面 / pine_medium 668 面（均 ≤800）；每种另出 LOD1（166/516/382/616/580 面）。
  - 颜色：树皮/树叶各一色写 `COLOR_0`（线性空间，sRGB→线性只转一次），无贴图、无每棵独立贴图。
  - 压缩：`gltfpack@0.21 -cc -kn -km -vpf -vnf`（EXT_meshopt_compression；位置/法线浮点，无整数法线）。
  - 产物 `assets/trees/tree_<id>.glb` ×10 + `trees-manifest.json`（三角面/字节数/SHA-256），合计约 83 KB。
  - 可复现：`node tools/gen_trees.mjs --check` 逐字节比对通过（重跑后一致）。
- **种植数据表** `tools/gen_tree_planting.mjs` → `src/app/36-tree-data.js`（固定 LCG 种子，无 Math.random）：
  - 峡谷 240 棵：台地顶面（canyonHeight ≥9.0u、坡度 <0.25），距峡谷中线 ≥13.5u，避开两座崖顶雷达 ≥8u，间距 ≥4.2u。
  - 城镇 86 棵：以城镇中心 r 16~36 外环，避开建筑、主/横街、北巷、南口、外环路、西郊村落、东郊抽油机、
    全部城镇道具（清真寺/铺面/集市摊/棕榈/废墟/集装箱/残骸/高炮）与基地围墙，间距 ≥3.8u。
  - `node tools/gen_tree_planting.mjs --check` 通过（哈希 18dc8e0554f33631）。
- manifest/契约：`36-tree-data.js` 登记进 `src/app/manifest.json`（101 项）与 `docs/module-contracts.md`；
  同步把过时的“100 个模块”计数断言改为 101（仅数字更新，语义不变）。
