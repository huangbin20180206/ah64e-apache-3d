# EZ-Tree 试验报告 · trial/ez-tree 分支（2027-01-02）

## 1. 授权结论

- **EZ-Tree**：https://github.com/dgreenheck/ez-tree，commit `dcf309bd86bd521083d9c70f01f2de45fdc7c457`。
- LICENSE 原文（`gh api repos/dgreenheck/ez-tree/license` 取回）：**MIT License，Copyright (c) 2024 Daniel Greenheck**。
  “Permission is hereby granted, free of charge, to any person obtaining a copy of this software … to
  use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software …”
- 结论：**可商用、可再分发、可修改**；唯一义务是保留版权与许可声明。快照原文见 `tools/ez-tree/LICENSE`；
  产物侧 `assets/trees/trees-LICENSE.txt` 写明来源/作者/许可/修改记录，`CREDITS.md` 列出 10 个 GLB。
- 本批**未使用** EZ-Tree 上游自带的树皮/叶片贴图（上游 bark 为 ambientCG CC0，leaves 为项目自身许可）——
  产物是纯顶点色，无贴图，不引入额外资源许可风险。

## 2. 离线烘焙 / 运行时零依赖

- 源文件只是 `tools/ez-tree/lib/` 的固定快照（仅把 `from 'three'` 指向本仓 `src/three.module.min.js`、
  预设 JSON 内联、补 `.js` 扩展名，无行为修改）。不进 `src/app/`，不进 `dist/index.html`。
- 生成：`node tools/gen_trees.mjs` → 5 种树 × LOD0/LOD1 = 10 个 GLB（`assets/trees/`）；
  种植：`node tools/gen_tree_planting.mjs` → `src/app/36-tree-data.js`。
- 运行时只做一件事：`36-trees.js` 用 `THREE.GLTFLoader` 读取已烘焙的外部 GLB，实例化渲染；
  无 npm 依赖、无 CDN、无运行时 EZ-Tree 代码、无 Math.random。
- 复现：`node tools/gen_trees.mjs --check` 与 `node tools/gen_tree_planting.mjs --check` 均逐字节通过
  （重跑后哈希一致）。

## 3. 体积与帧率对照

| 项 | 阶段 0 基线 | 改后 | 增量 |
|---|---|---|---|
| dist/index.html | 2,876,404 B（2.81 MB） | 2,896,033 B（2.81 MB） | +19,629 B（36-trees.js + 数据表 + 文档/契约） |
| GLB 总数 | 64 个 / 30,958,276 B（29.52 MB） | 74 个 / 31,043,656 B（29.61 MB） | +10 个 / +85,380 B（trees 10 个 GLB） |
| dist 合计 | 39,591,448 B | 39,720,092 B | +128,644 B |

- 单棵面数：aspen_small 246 / oak_small 658 / ash_small 786 / pine_small 686 / pine_medium 668（≤800）；
  LOD1 对应 166 / 516 / 382 / 616 / 580。无每棵独立贴图（全顶点色）。
- 性能对照（同机位、同画质 `quality=1`、同构建内与无树 group 对比，3 轮中位）：

| 场景 | 有树 fps | 无树 fps | 下降 |
|---|---|---|---|
| 峡谷（台地上空 cam） | 57.8 | 57.1 | −1.2%（噪声内） |
| 城镇（外环 cam） | 44.8 | 46.5 | −3.66%（≤5%） |

  修正过程：全量 LOD0 投影时城镇 A/B 为 43.2 vs 47.0（−8.1%），诊断（去阴影 58.25 vs 无树 57.75）定位
  到阴影成本，改为**阴影桶 ≤25u**（<25u：LOD0+castShadow；25~55u：LOD0 无阴影；55~120u：LOD1；≥120u 剔除）
  后降到 −3.66%。未改任何现有画质参数。

## 4. 种植数量与分布

| 场景 | 总数 | 分布 |
|---|---|---|
| 峡谷 canyon_run | 240 | 台地顶面（canyonHeight ≥9.0u、坡度 <0.25）；距峡谷中线 ≥13.5u；避开两座崖顶雷达 ≥8u；间距 ≥4.2u。类型：oak 75 / ash 84 / pine_small 51 / pine_medium 30 |
| 城镇 urban_strike | 86 | 以城镇中心 r 16~36 外环；避开建筑、主/横街、北巷、南口、外环路、西郊村落、东郊抽油机、全部城镇道具（清真寺/铺面/集市摊/棕榈/废墟/集装箱/残骸/高炮）与基地围墙；间距 ≥3.8u。类型：aspen 27 / oak 13 / ash 18 / pine_medium 28 |

- 目标高度 6.6~10.2u（与 31-scenery 树线 4~12.5u 同量级）；缩放 = 目标高度 / 模型实测高度 × 随机系数（0.78~1.14）。
- 3 级 LOD（4Hz，接 `HOST.updateSceneLOD`）；DRS 生效时阈值按 `0.65+0.35·drsScale` 收缩（先淘汰远景）；
  偏移随 `applyOperationSpace` 下发（峡谷/城镇各自 offset）。

## 5. 验证

- `npm test`：`npm run check` 通过（manifest 127 项、拓扑 0 违规），纯测 **876 passed**。
- 浏览器回归：`run_smoke.ps1 -Tests "test_trees_eztree,test_canyon,test_town,test_visual_identity,test_ci_smoke"` → **5/5 PASS**
  （新增 `tools/tests/test_trees_eztree.py`：T0 就绪/10 GLB 加载成功、T1 峡谷激活+LOD/远距剔除、
  T2 城镇激活/撤场、T3 DRS 收缩、T4 偏移，`ERRORS: none`）。
- 移动端 390×844 仿真：`artifacts/upgrade-20270102-eztree/mobile-390x844-{canyon,town}.png`（HUD 与改前
  元素集相同，无新增 DOM，无遮挡回归——树是 3D 场景层，在 HUD 之下）。
- 改前/改后同机位对比截图（各 2 机位，`artifacts/upgrade-20270102-eztree/`，仅本地不入库）：
  `compare-canyon-cam1-{before,after}.png`、`compare-canyon-cam2-{before,after}.png`、
  `compare-town-cam1-{before,after}.png`、`compare-town-cam2-{before,after}.png`。

## 6. 已知问题

- 树冠由 EZ-Tree 低模叶片四边形组成，近距离（<20u）有低多边形纸片感；远景（LOD1 后）轮廓可接受。
- 阴影仅在 ≤25u 的树上有（为控制阴影成本）；更远的树无投影。
- 只接入 canyon_run / urban_strike 两个场景，其它战区不种树。
- 树为静态实例（无摇曳/爆炸倾倒），不参与碰撞/击中/视线遮挡判定。
- `src/app/36-tree-data.js` 为固定种子生成的数据表（240+86 条），随构建内联体积 +~19 KB。

## 7. 回滚方法

- 分支即回滚：**`main` 未触碰**（`git rev-parse main` = `aec52f5633de08e6d4e1af252bb73681a24962cb`，
  与操作前一致）。`trial/ez-tree` 只存在于本地分支。
- 删除本地分支即可回滚：`git branch -D trial/ez-tree`（未推送、未合并 main）。
- 分支上的提交（自底向上）：`45bfdae`（阶段0 基线）→ `d8a0bc1`（阶段1 离线生成）→ `b240983`（阶段2 接入）
  → `dc9777f`（阶段3 阴影桶）。

## 8. 分支提交说明

| commit | 阶段 | 内容 | 验证 |
|---|---|---|---|
| `45bfdae` | 0 基线 | dist 2.81MB / GLB 64 个 29.52MB / bench_perf 8 档 / npm test 876 | — |
| `d8a0bc1` | 1 生成 | 5 种低模树 × LOD0/LOD1（10 GLB，83KB）+ 种植数据表（240/86） | --check 复现；纯测 875 passed |
| `b240983` | 2 接入 | 36-trees.js InstancedMesh，3 级 LOD/DRS/偏移，build 复制，CREDITS，test_trees_eztree | 浏览器 5/5 PASS；纯测 876 passed |
| `dc9777f` | 3 验证 | 阴影桶 ≤25u（城镇 −8.1% → −3.66%） | A/B 复测；5/5 PASS；npm test 876 |
