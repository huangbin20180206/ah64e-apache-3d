# AH-64E 总监改造最终证据（2026-12-28）

> 2026-12-29 复核注记：下方原 CDP 验收截图及性能采样属于旧构建（`cae590eff4030a9fe5114bb4c493c7697518eaecd19d8bf41f608e7288c83841`），不代表当前工作树。当前版本的复测结果见下节；本次没有重采截图。

## 结论

按用户指定的 **2 → 3 → 4 → 1** 顺序，HUD／流程、场景一致性、渐进模块化和本机可执行的桌面验收均已完成。当前构建可作为公开 Beta／小型 Web 作品的后续验证候选，但不能据此宣称达到市面平均商业独立单机成品或已通过发布认证。

截至 2026-12-31，实体 iOS／Android、实体手柄与震动未验证（用户指示延后至正式封版前）；30 分钟热稳定采样已于 2026-12-31 通过；外部生产静态主机部署尚未验证；`assets/targets/tank.glb` 来源与许可仍未确认（延后至正式封版前）。公开构建与本机静态 HTTP 已完成一次验证，证据见下方本轮候选记录。

## 构建身份与范围

- Git HEAD：`0a35ee29fd9423d4325041cab7b6e80098d5afbd`。工作树含本轮未提交修改，HEAD 只用于门禁定位，不代表修改已提交。
- 预览 bundle SHA-256：`cae590eff4030a9fe5114bb4c493c7697518eaecd19d8bf41f608e7288c83841`。
- `dist/index.html` 2727 KB；gzip 816 KB，Brotli 617 KB。预览构建保留 `window.__dbg`，不是玩家公开发布包。
- 100 个 app 模块由同一清单驱动；997 个顶层符号无重名，1001 条跨文件符号边、0 条拓扑违规。
- 存档键与 schema、`HOST.makeCampaign/baseGrade/makeGamepad` 公共入口、单 HTML 加外部资源的部署形态均未改变。

## 本次复核结果（2026-12-29，本地当前工作树）

- 当前预览 bundle SHA-256：`d3925e86dd435808035b430004c64221654b2084e753318dab354c00149dc8e2`（`dist/app-check.mjs`，2026-12-29 应用 v8+v9 补丁后重建）。
- 构建、`node --check dist/app-check.mjs`、manifest、拓扑与未定义检查通过；应用 v8+v9 补丁后纯逻辑测试 **811 项通过**（补丁前为 776 项通过 + 补丁新增 31 项 + 架构断言更新；命令排除 Python 无线电包装），Node 无线电专项单独通过。
- 上一轮核心浏览器冒烟 **10/10 通过**、视觉连续性 **1/1 通过**；第二轮任务与击毁特写局部回归 **2/2**；第三轮天气核心冒烟与任务回归 **2/2**；第四轮天气、任务与准备简报回归 **3/3**；五视口 `visual-r27` **30/30 主场景通过**，另有 12 张补充证据，浏览器错误 0。
- 五视口原始证据：[geometry.json](quality-baseline-2026-12-29/visual-r27/geometry.json)，目录内有五种视口的菜单／地图／简报／飞行／暂停／结果截图及滚动补充截图。该 JSON 绑定的 `dist/index.html` SHA-256 为 `f332090d2470899d2eef78e2a9b8f866a3eec4ca6a05918722b6bca82da4a842`，与采集时实际文件一致。
- 旧版无线电 Python 测试的临时目录错误，本次单独运行 Node 正文通过；纯逻辑总数统计明确排除了该 Python 包装。
- 下文既有 CDP 性能／截图仍绑定旧 bundle `cae590…`，只作历史记录；当前界面视觉以 `visual-r27` 为准。这里的旧截图属于**历史截图**，不冒充当前版本证据。
- 完整 125 项浏览器发布门禁已于 2026-12-30 在干净工作树通过（125/125；HEAD `0fbefe19286b01acdce6ee8ba2ccaf2ad39f3c3f`；run_id `20261230-223954-2414`），逐项记录见 [WP1 验证证据](wp1-verification-2026-12-30/evidence.json)。实体设备与外部生产主机仍不在该门禁证据范围；五视口为 Chromium 仿真，不替代实体设备验收。
- WP1 验证构建 `dist/app-check.mjs` SHA-256：`bd87c78e66a3740fff91f63b082ac3835747059990be37f17ffaf3e2638f4c9b`；完整门禁绑定代码 HEAD `0fbefe19286b01acdce6ee8ba2ccaf2ad39f3c3f`（run_id `20261230-223954-2414`）。
- 2026-12-31 动态战场态势候选构建 `dist/app-check.mjs` SHA-256：`c1a95d38d34fcb3d80227c94d3c48b0e4049d775d9abad436bf4751e897172c5`；公开构建标记成立、浏览器中 `window.__dbg` 不存在；本机静态 HTTP 返回 200，公开构建根页面与外置 GLB/纹理请求均成功，浏览器控制台错误 0。结构化记录见 [本机公开构建 HTTP 证据](public-build-local-http-2026-12-31.json)。该结果不是外部生产主机部署认证。
- 2026-12-31 重建（纳入远景地表宽尺度反照率与起飞兜底；纯逻辑 827/827 全绿）；公开构建同日傍晚一并重建复验：`public_build === true`、`__dbg` 不存在、控制台错误 0；公开与默认构建的 `dist/app-check.mjs` 同哈希（两模式仅 index.html 标记差异）。
- 2026-12-31 重建后 `dist/app-check.mjs` SHA-256：`7687fa58e2a5a4e233bcaff7ae3b4e13a5bf74a13a7c2f3e617979694c54cc42`；起飞兜底（headless 长会话中 CDP 键盘派发偶发不达时改点 `#btn-fly`，与键盘 T 同一 toggleFly 代码路径）在 evidence 的 actions 中如实标注，本次采样未触发兜底。
- 2026-12-31 晚间 30 分钟 GPU 稳定性采样**通过**（第 4 次尝试；前三次失败原因与证据见 CHANGES-2026-12-31）：RTX 4060 Laptop（D3D11）真实 GPU，1,800 秒夜间风暴浸泡 99,341 帧、p95 16.9ms / p99 17.5ms，JS 堆 −13.5% 无泄漏，几何/纹理稳定，WebGL 上下文丢失后恢复且任务保持 active，移动端触屏仿真通过，控制台错误 0，8/8 检查通过。结构化证据：[acceptance-30m-gpu/evidence.json](director-release-2026-12-31/acceptance-30m-gpu/evidence.json)。边界：浸泡护栏冻结伤害/燃油/任务时钟，仅代表渲染与内存稳定性，不代表玩法/结算验收，也不替代实体手机测试。
- 2026-12-31 夜间地标打磨增量构建 `dist/app-check.mjs` SHA-256：`90c06a0d606f14c8b6e3055f0438c468bac13fa5f5e64de68dd1ad0e91d81acd`；观测塔（outpost/mesa）与信号桅杆（saltflat/badlands）专属剪影进入合批网格（18 关几何回归 + 826/827 纯测通过，唯一失败为本行哈希契约更新前置项，更新后复测）。截屏留档：[landmarks/](director-release-2026-12-31/landmarks/)。
- 2026-12-31 深夜玩法增量：无尽模式波次边界契约补齐（93-battlefield 波次推进时触发中/预告中事件按 `wave_changed` 过期，动作不再漂移到新波目标；新增 wave_boundary 纯测用例，battlefield 套件 19/19）。当前 `dist/app-check.mjs` SHA-256：`b07d01b10aa0bdfa39111f8789db3a13c748ae467630dd2d23495ea3d36c9d6a`。
- 2026-12-31 WP1 画面硬伤 + 快赢子批（4 处反向 smoothstep 翻转、格内偏移点状星、补光色随预设、天气粒子按环境明度缩放、远景地标 proxy 提亮；新增 `test_visual_fixes_20261231.py` 7 项纯测）：当前 `dist/app-check.mjs` SHA-256：`f78df2ff0483e6764e9e229850b31c908b77a53ae797541fa0b3a7c4f08d3c22`；纯逻辑 835 项通过（详见 `CHANGES-2026-12-31-visual-fixes.md`）。D4 热成像权重经核实无误、D1 accent 主色留待后续。
- 2026-12-31 WP2 界面缺口（地图换关二次确认、`#fp-tip` 键位 span 绑定、触屏顶栏 44px、无尽阵亡再战、画质极致档补齐、简报返回地图、70-mission 两处运行时样式迁入 product.css、图鉴令牌化）+ WP3 手感与输入（手柄 FPV 退出/视角乘 dt 接灵敏度、触屏 FPV 俯仰与侧飞键、退出 FPV 复位 roll、命中音限频与受击独立音色、软锁锥角 24°/45°→拟真 8°/12°、慢放 0.55→0.15、威胁 cue 队列）：`npm run check` 通过（manifest 126 项）；新增 `test_ui_upgrade_20261231.py`（纯测 9 项）+ `test_handling_fixes_20261231.py`（纯测 8 项）。详见 `CHANGES-2026-12-31-ui-upgrade.md` 与 `CHANGES-2026-12-31-handling-fixes.md`。
- 2026-12-31 WP4 性能与渲染（DPR 上限钳到 2、`applyQuality` 不再重置 DRS 并拆分 session/total 计数、多普勒与雷达直读 `samwar.missiles` 池且修「每帧重复播报」、粗指针默认 0.75 档、剩余 5 处反向 smoothstep 翻正含 `23-washmedia.js:522`）：`npm run check` 通过；`npm run test:pure` 859 passed；新增 `test_perf_upgrade_20261231.py`（8 项）。详见 `CHANGES-2026-12-31-perf-render.md`。
- 2027-01-01 WP5-A 烟尘粒子池化（112 个独立 Mesh+MeshBasicMaterial → 4 个 InstancedMesh 池：glow/smoke × normal/additive，保留 `puffs[i].m.visible` 与 `_puff()` 契约、颜色/hdr/SMOKE_TINT 逐位等价、`clearTransient` 立即归零池 count）：纯测新增 `test_puff_pool_20261231.py` 5 项；当前 `dist/app-check.mjs` SHA-256：`647d6a96d730e18a0d6c9bd57dcf1a74eedecda347afbabee3f517d824831558`。详见 `CHANGES-2027-01-01-puff-pool.md`。
- 2026-12-31 D7 战区地形细节法线（复用细节灰度画布经 `heightToNormal` 生成 256² 法线贴图，链式注入 `normal_fragment_maps` 之后按世界坐标双尺度扰动法线并随视距淡出；新增 `test_terrain_normal_20261231.py` 3 项纯测 + `test_visual_identity.py` 追加法线贴图只读断言）：当前 `dist/app-check.mjs` SHA-256：`3b534d4598ac8011b44b2d635e3b155351e2be1e2bafa550912aefb9233ec2e6`。详见 `CHANGES-2026-12-31-terrain-normal.md`。
- 2027-01-01 遗留项收口（A5 绿色令牌统一 `--mil`/`--mil-rgb`·`--accent:var(--mil)`；A6 12 个模块运行时 `createElement('style')` 全部迁入 `product.css` 静态表；B1 触屏 FPV 画布单指拖动写 vYaw/vPitch 并加 `body.fp-mode #gl{touch-action:none}`；B9 任务 active 时 `#fp-tip-reload-label` 改显「返场补给」；C5 地形贴图抽出 `_terrainMapsFor` + 首屏就绪后空闲 `prewarmTerrains`；D1 18 战区专属 `accent` 用于路线标记饰边并暴露 state；D4 夜间敌机材质弱自发光轮廓 `_syncNightRim`（热成像时让位）；D10 天空地平线雾霭向 `uFogCol` 混 50% 且上限 0.85→0.60）。新增 `tools/tests_pure/test_leftovers_20270101.py` 8 项；当前 `dist/app-check.mjs` SHA-256：`ff21d2bfff2d9c4039bfa93896a85ebda93406b5cd37473f754a9fd72d066867`。状态：未提交未推送。
- 2027-01-02 trial/ez-tree 阶段3：树阴影桶实现（TREE_SHADOW_D=25u；<25u LOD0+castShadow / 25~55u LOD0 无阴影 / 55~120u LOD1 / ≥120u 剔除）；A/B 复测 canyon -1.2%（噪声内）、town -3.66%（≤5%）。当前 `dist/app-check.mjs` SHA-256：`c4f1bfcff81a07b82cff5ab39eaee311221e9c36ad73c4a15f85bad070c810a4`。
- 2027-01-02 trial/ez-tree 阶段1 离线生成：tools/gen_trees.mjs（EZ-Tree MIT 固定快照 tools/ez-tree/lib）生成 5 种低模树 × LOD0/LOD1 共 10 个 GLB（assets/trees/，单棵 166~786 三角面 ≤800、纯顶点色无贴图、gltfpack meshopt 压缩、固定种子可复现）；tools/gen_tree_planting.mjs 生成种植表 src/app/36-tree-data.js（峡谷 240 / 城镇 86，固定种子）。当前 `dist/app-check.mjs` SHA-256：`7cd25766d23dc2e6688852cd976bc9a3cf97284a726ee53ddd15a72328bdb7a7`。
- 2027-01-02 trial/ez-tree 阶段2 接入：新增 src/app/36-trees.js（TreeForest：InstancedMesh 10 池/zone，3 级 LOD 55/120u + DRS 阈值收缩 0.65+0.35·drs，激活/撤场随 targets.canyon/town.active，偏移随 applyOperationSpace）；70-start 构造 + updateSceneLOD 钩子；70-missiontick setActive；70-sortie setOffsets；build.mjs 复制 assets/trees（10 glb + txt + manifest）；CREDITS.md 列 10 glb 与 trees-LICENSE.txt；新增 Playwright 测试 test_trees_eztree（manifest 127 项）。改后 `dist/app-check.mjs` SHA-256：`8a7382c40657a5b05bce52414fb48f3efa4391ff671789f9a1fed56edfeb346d`。
- 2027-01-02 C7 首屏资源体量（trial/ez-tree 分支）：27-infantry / 27-life / 88-enemyvis 的角色与敌机换壳 GLB 改为首次进入任务时懒加载（`_loadModels()` / `_loadShells()`，`_modelsStarted` 防重入），首屏请求 237→166 条、首屏 GLB 56→40 个（22.5MB→13.4MB，少下约 9.1MB）；展示/训练/任务行为与外观兜底不变。当前 `dist/app-check.mjs` SHA-256：`9a8870c7fc34d1214499af0ec90289f1fca0575afd70af04e78616d147cc6443`。

## 历史采集结果（旧 bundle）

| 检查 | 结果 | 边界 |
|---|---|---|
| `node build.mjs` | 通过 | DOM ID 338／279／0，资源引用 65 项全覆盖 |
| `node --check dist/app-check.mjs` | 通过 | 当前 bundle 语法有效 |
| 纯逻辑套件（排除无线电 Python 包装） | **757 passed** | 50.33 秒 |
| `node tools/tests_pure/test_radio_preview.mjs` | 通过 | 字幕、门控、优先级、冷却、轮换、淡出、SAM、零音频请求均通过 |
| 全量 `npm run test:browser` 开发通道 | 未进入浏览器阶段 | 首次运行 755 passed／3 failed；两处模块化旧契约已修复并复测，剩余无线电 Python 子进程 `mkdtemp EPERM` |
| 直接 `pytest tools/tests` 复核 | 未执行测试体 | 该通道未带 Playwright 依赖，收集阶段 `ModuleNotFoundError`；不替代权威门禁 |
| 最终 CDP 验收 | **8 项检查通过，8 张截图，0 浏览器错误** | 本地请求拦截提供 `dist/` 同字节资源 |
| 官方 canvas inspector | 未运行 | 既有 Playwright 临时目录权限问题；采用自定义 CDP 适配报告和独立像素计算，二者不冒充官方报告 |

以上结论只描述 2026-12-29 旧 bundle 采集阶段：当时全量 125 项浏览器测试未执行完成，不能把旧记录写成通过。后来 WP1 的 2026-12-30 全量门禁已在代码 HEAD `0fbefe19286b01acdce6ee8ba2ccaf2ad39f3c3f` 通过（125/125）；逐项证据见 [WP1 验证证据](wp1-verification-2026-12-30/evidence.json)。

## 当前运行证据

最终命令：

```powershell
node tools/director_cdp_capture.mjs --url http://apache.local --out artifacts/director-release-2026-12-27/acceptance-final --acceptance --soak-seconds 120
```

原始记录：[evidence.json](director-release-2026-12-27/acceptance-final/evidence.json)。声明式覆盖清单：[../artifacts/evidence.json](evidence.json)。

| 场景 | 视口 | 证据 |
|---|---:|---|
| 菜单 | 1440×900 | [desktop-menu.png](director-release-2026-12-27/acceptance-final/desktop-menu.png) |
| 首关简报 | 1440×900 | [desktop-briefing.png](director-release-2026-12-27/acceptance-final/desktop-briefing.png) |
| 首关起飞／active | 1440×900 | [desktop-takeoff.png](director-release-2026-12-27/acceptance-final/desktop-takeoff.png) |
| 城镇 3-3／机炮 | 1440×900 | [desktop-urban-active.png](director-release-2026-12-27/acceptance-final/desktop-urban-active.png) |
| 夜间风暴 5-5 | 1440×900 | [desktop-night-active.png](director-release-2026-12-27/acceptance-final/desktop-night-active.png) |
| WebGL 恢复后 active | 1440×900 | [desktop-context-restored.png](director-release-2026-12-27/acceptance-final/desktop-context-restored.png) |
| 触屏竖屏 | 390×844 | [mobile-portrait-active.png](director-release-2026-12-27/acceptance-final/mobile-portrait-active.png) |
| 触屏横屏 | 844×390 | [mobile-landscape-active.png](director-release-2026-12-27/acceptance-final/mobile-landscape-active.png) |

真实浏览器输入结果：桌面 `T` 进入 1-1 hover/active；`G` 使机炮 1200 → 1197；触屏 `mf-fly` 进入 hover/active；`mf-gun` 使机炮 1200 → 1199。HUD 自动收拢、战斗信息隐藏、任务卡固定节点、44px 触控目标和横屏不裁切五项检查均通过。

战斗机位、关卡解锁、持续场景位置由诊断接口固定；菜单、简报和开火由真实输入驱动。触屏为 Chromium 仿真。

## 性能、内存与恢复

采样 GPU 为 RTX 4060 Laptop GPU／ANGLE D3D11。冷启动就绪 3654 ms，仅代表禁用缓存的本地字节拦截环境，不含公网传输。

持续场景总计 120 秒：标准 2-1 经既有 UI 入口切为夜间风暴，前 108 秒正常负载，后 12 秒四倍 CPU 限速。为保持渲染交战场景，夹具每 2 秒清零伤害累计并补满燃油；该操作只服务性能采样，不用于玩法、任务平衡或结算结论。

| 指标 | 正常负载 | 四倍 CPU 限速 |
|---|---:|---:|
| 时长 | 108 秒 | 12 秒 |
| 平均 FPS | **59.84** | 34.87 |
| p50 | 16.7 ms | 33.1 ms |
| p95 | **16.8 ms** | 50.0 ms |
| p99 | **16.9 ms** | 83.3 ms |

DRS 采样有效，限速段及恢复段共发生 5 次缩放，最终 scale 0.8，处于 0.65–1.0 合法范围。JS 堆由 254,267,383 B 降至 223,831,175 B，采样差为 −11.97%；几何 808 → 815，纹理 292 → 293。两分钟未观察到堆增长，但不能替代 30 分钟热稳定门禁。

`WEBGL_lose_context` 真实触发丢失和恢复；恢复后任务保持 active、加载完成，后续 72 帧约 60 FPS，画面非空。恢复后资源计数属于新上下文已重新上传的资源，不与旧上下文计数直接作泄漏比较。

渲染诊断：城镇 3-3 的 `composerCalls=359`、几何 698、纹理 282；夜间 5-5 为 249／811／292；手机横屏首关为 227／360／132。`renderer.info.render.calls=1` 是最终合成 pass，不能误报为整场只有一次世界绘制。

## 像素与视觉复评

独立像素计算见 [pixel-metrics.json](director-release-2026-12-27/acceptance-final/pixel-metrics.json)。方法为最长边 480px 采样、Rec.709 亮度、64 桶熵、0.07 相邻亮度差和 4bit／通道主色量化；不是官方 inspector 指标。

| 场景 | 亮度熵 bit | 边缘密度 | 主色占比 | P95−P5 亮度差（0–255） |
|---|---:|---:|---:|---:|
| 桌面城镇 | 4.452 | 0.0607 | 0.3063 | 153.50 |
| 桌面夜间风暴 | 4.425 | **0.0409** | 0.1686 | 85.75 |
| 手机横屏 | 5.169 | 0.0914 | 0.1484 | 145.42 |

### 项目内部 0–4 量表

| 维度 | 基线 | 当前 | 依据 |
|---|---:|---:|---|
| 主体造型与轮廓 | 3 | 3.0 | 阿帕奇主体、旋翼和挂载保持清晰 |
| 材质与表面 | 2 | 2.3 | 道路路肩、车辙、修补和材质角色统一 |
| 灯光、曝光与色彩 | 2 | 2.3 | 夜间曝光与 Bloom 调整后可读性提高 |
| 场景空间与纵深 | 1 | 2.1 | 中景轮廓增加，远处盒状建筑仍明显 |
| authored detail | 1 | 2.1 | 路障、油桶、碎石与修补加入，地表仍偏匀质 |
| 特效与反馈克制 | 2 | 2.2 | 颗粒、色差、暗角和路线自发光降低 |
| HUD 与信息层级 | 1 | 2.4 | active 收拢面板，固定任务节点，横屏不裁切 |
| 镜头与构图 | 2 | 2.3 | 当前机位同时保留机体、目标和道路参照 |
| 动态表现 | 3 | 3.0 | 飞行、天气、敌机和任务状态联动保留 |
| 一致性与完成度 | 2 | 2.7 | 实战与菜单差距缩小，资产精细度仍不均 |
| **平均** | **1.90** | **2.44** | 各项 ≥2，达到本轮内部一致性门槛 |

### 技能校准 0–3 量表

该量表使用独立锚点，不能与上表直接换算。

| 维度 | 分数 | 判断 |
|---|---:|---|
| Art direction | 2.0 | 军事题材贯穿场景、反馈和 UI |
| Hero/player | 2.0 | 进口主体有明确轮廓与状态灯 |
| Obstacles/enemies | 2.0 | 车辆、防空、敌机和目标角色可辨 |
| Rewards/interactables | 2.0 | 补给、返航和目标反馈具有状态表现 |
| World/environment | **1.5** | 前中景可读，远景盒状体和空地仍显著 |
| Materials/textures | **1.5** | 道路改善明显，地表和建筑表面仍缺少统一高精度细节 |
| Lighting/render | 2.0 | 日夜可读，夜间边缘密度接近下限 |
| VFX/motion | 2.0 | 事件驱动效果保留；本轮没有新增骨骼／剪辑动画验收 |
| UI/HUD | **1.5** | 层级改善，但任务区仍以矩形统计卡为主 |
| Performance evidence | 2.0 | 有当前渲染、帧时间、内存、DRS 和恢复证据；WP1 对应代码于 2026-12-30 通过 125/125 浏览器门禁，但实体设备和发布环境性能验证仍未完成 |
| **平均** | **1.85** | 未达到平均 ≥2.3 且各项 ≥2 的 premium 门槛 |

矩形统计卡主导 HUD 触发该量表的自动失败条件；远景资产与中景 authored detail 仍是下一轮视觉投入重点。当前不声明 premium 或 showcase。

## 视觉回归与玩法验证决策

保留可重复的 CDP 场景、真实输入、DOM 几何断言、渲染诊断和当前 bundle 绑定，作为本轮视觉测试 harness。未建立逐像素基线：实时天气、粒子和后处理尚未通过统一暂停钩子完全冻结，直接图像 diff 会产生不稳定结果。未运行 bot playtest，因此不作 release-ready 的难度、公平性或完整任务自然通关声明。

## 部署与剩余门禁

部署单元为 `dist/index.html` 加 `dist/assets/`。2026-12-31 本机 `tools/serve_dist.py` 对公开构建实测根路径 200，首页与外置资产成功加载；仍未覆盖外部生产主机、子路径、缓存更新、真实压缩头和公网冷启动。

WP1 对应代码的完整 125 项浏览器门禁已于 2026-12-30 在干净工作树通过（125/125；证据见 [WP1 验证证据](wp1-verification-2026-12-30/evidence.json)）。这不替代下列剩余发布验收：

1. 在指定的外部生产静态主机完成公开构建部署，核验根路径/子路径、缓存更新、压缩响应头和公网冷启动。
2. 在实体 iOS／Android 完成触控、传感器、后台恢复与热稳定；在实体手柄完成震动、断连重连和完整任务。（用户指示：延后至正式封版前实施。）
3. ~~完成当前 30 分钟性能／内存采样~~ 已于 2026-12-31 通过（证据见上方采样记录）；首次玩家和公平性测试待做。
4. 继续对远景建筑、地表、任务 HUD 和关卡专属地标做定向资产与 UI 打磨。
5. 补齐 `assets/targets/tank.glb` 原始来源、作者、许可和修改记录；当前 GLB 只有 `glTF-Transform v4.5.1` 生成器元数据，目录中无对应许可文件。（用户指示：延后至正式封版前实施。）
