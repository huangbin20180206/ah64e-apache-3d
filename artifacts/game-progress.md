# EZ-Tree 试验 · trial/ez-tree 分支（2027-01-02）

- 目标：试引入 EZ-Tree（MIT）离线烘焙低模树，提升峡谷（canyon_run）与城镇（urban_strike）植被密度。
- 结果：在 `trial/ez-tree` 分支完成 4 个阶段提交（基线 `45bfdae` → 生成 `d8a0bc1` → 接入 `b240983` → 阴影桶 `dc9777f`）；
  `main` 未触碰（`aec52f5`）。
- 产物：`assets/trees/tree_*.glb` 10 个（5 种 × LOD0/LOD1，≤800 面，顶点色无贴图，meshopt，83KB）；
  `src/app/36-tree-data.js`（峡谷 240 棵 / 城镇 86 棵，固定种子）；`src/app/36-trees.js`（InstancedMesh，3 级 LOD
  + DRS ≤25u 阴影桶 + 偏移）；`tools/gen_trees.mjs`、`tools/gen_tree_planting.mjs`（可复现 --check 通过）。
- 验证：`npm test` 876 passed（check + 纯测）；浏览器 5/5 PASS（test_trees_eztree/test_canyon/test_town/
  test_visual_identity/test_ci_smoke）；A/B 帧率：峡谷 −1.2%（噪声内）、城镇 −3.66%（≤5%）。
- 详见 `CHANGES-2027-01-02-eztree-report.md`；对比截图在本地 `artifacts/upgrade-20270102-eztree/`（不入库）。

# AH-64E 全面升级与重构 · 2026-12-31（进行中）

## 2027-01-01 第三轮：遗留项收口（A5/A6/B1/B9/C5/D1/D4/D10）

- A5 绿色令牌统一 `--mil`/`--mil-rgb`/`--accent:var(--mil)`（template + product.css + 7 个 JS 文件 + favicon）。
- A6 12 个模块运行时 `createElement('style')` 全部迁入 `product.css` 静态表（追加约 19.7 KB），同步 5 处旧断言。
- B1 触屏 FPV 画布单指拖动写 vYaw/vPitch（`0.004 × S.fpSens`）+ `body.fp-mode #gl{touch-action:none}`。
- B9 `#fp-tip-reload-label`：mission-active 显示「返场补给」，否则「装填」。
- C5 `30-world.js` `_terrainMapsFor` + `prewarmTerrains()`；首屏就绪后 `requestIdleCallback` 预热（测试桩无 W.prewarmTerrains 时不挂计时器）。
- D1 18 战区专属 `accent` 用作路线标记 trim，state 暴露 `accent`。
- D4 `88-enemyvis.js` `_syncNightRim()` 夜间敌机弱自发光轮廓（热成像时让位）。
- D10 天空雾霭上限 0.85→0.60 且向 `uFogCol` 混 50% 收窄地平线接缝。
- 门禁：`npm run check` 通过（manifest 126）；`npm run test:pure` **876 passed**（新增 `test_leftovers_20270101.py` 8 项）；浏览器回归 16/16 PASS（`run_smoke.ps1 -Tests ui_upgrade, fpv_touch_layout, sprint4_controls, visual_identity, visual_continuity, cinematic, cutscene, keybindings, product_upgrade, fixes, armory, sprint10, battlefield_next, fpv, mobile_mission, mobile_drive`，`post consistency: True`，证据 `C:\Users\huang\AppData\Local\Temp\apache_pw\20270101-214238\evidence-20270101-214238-7400.json`）；`dist/app-check.mjs` SHA-256 `ff21d2bf…` 已写入 `final-evidence.md`。`CHANGES-2027-01-01-leftovers.md`。**未提交未推送**。
- 仍剩余（本批未做）：C7 首屏资产体量（评估项）、封版前项（实体设备、tank.glb 许可、外部主机部署、首次玩家验证）。

## 2026-12-31 第二轮：遗留项 C3 烟尘池化 + D7 地块法线（已完成）

- WP5-A 烟尘粒子池化（2027-01-01 收尾）：`src/app/65-weapons.js` 112 个独立 Mesh+材质 → 4 个 InstancedMesh 池（glow/smoke × normal/additive），保留 `puffs[i].m.visible` 与 `_puff()` 契约；`clearTransient` 立即归零池；`CHANGES-2027-01-01-puff-pool.md`。实测 6 连爆 112 粒子 2 次 draw call，控制台 0 错误，截图 `artifacts/upgrade-20270101/`。
- WP5-B 地块法线：`src/app/31-theater.js` 用细节灰度画布经 `heightToNormal` 生成 256² 法线贴图，链式注入 `normal_fragment_maps` 后按世界坐标双尺度扰动并随视距淡出；不增批次（batches 4→4）；`CHANGES-2026-12-31-terrain-normal.md`。
- 合流：`npm run check` 通过（manifest 126）；`npm run test:pure` 868 passed；浏览器 10/10 PASS（烟尘可见性 + UI upgrade）；`dist/app-check.mjs` SHA-256 `647d6a96…` 已写入 `final-evidence.md`。**未提交未推送**。
- 剩余遗留（后续 WP5 备选）：C5 地形纹理首切卡顿、C7 首屏资产体量、A5/A6 剩余运行时注入样式约 11 处、D1 每战区 accent、D4 夜景敌方轮廓光、B9 任务中 V 装填提示、B1 自由瞄准。

## 当前意图与约束

- 目标：功能界面、交互手感、运行效率、现代审美四维升级重构；先体检 → 任务计划书 → 分批施工。
- 约束：只操作本工作树；不新增 npm 依赖/CDN；不破坏移动端回归；不提交、不推送（等用户指令）；截图留本地 `artifacts/`。
- 计划书：`artifacts/upgrade-plan-20261231.md`（起草中）。

## 已完成

- 基线：`npm run check` 全绿（125 manifest 对账）、`npm run test:pure` 828/828、dist SHA-256 `b07d01b1…` 与证据链一致。
- 四维审计齐全并核验：界面 A 4/5、手感 B 3.0、效率 C 3.5、画面 D 3.0；全部写入 `artifacts/upgrade-plan-20261231.md`（已定稿：WP1–WP4 + 分工 + 验收 + 不做项）。
- WP1 画面硬伤（D6 4 处反向 smoothstep / D3 点状星 / D8 补光色 / D5 粒子明度 / D2 proxy 提亮）：6 文件，纯测 835 通过；`CHANGES-2026-12-31-visual-fixes.md`。
- WP2 界面缺口（A1 换关确认 / A2 fp-tip 键位 / A3 触屏 44px / A4 无尽再战 / A7 极致档 / A8 简报回地图 / A6 两处样式迁静态 / 图鉴令牌化）：新增纯测 9 项 + 浏览器 `test_ui_upgrade_20261231`（manifest 登记第 126 项）；`CHANGES-2026-12-31-ui-upgrade.md`。
- WP3 手感与输入（B1/B2/B3/B4/B5/B6/B7/B8；B9 跳过）：新增纯测 8 项；浏览器 15 项 PASS；`CHANGES-2026-12-31-handling-fixes.md`。
- 合流：`npm run check` 通过（manifest 126 对账）、`npm run test:pure` **852 passed**、浏览器冒烟 17/17 PASS、post consistency True。
- WP4 性能与渲染（C1 DPR 钳 2 / C2 applyQuality 不清 DRS + session/total 计数 / C4 直读 samwar.missiles 池并修多普勒重复播报 / C6 粗指针默认 0.75 / 5 处遗留反向 smoothstep + 我补翻 `23-washmedia.js:522`）：`CHANGES-2026-12-31-perf-render.md`；新增 `test_perf_upgrade_20261231.py` 8 项。
- 终态：`npm run check` 通过（manifest 126）、`npm run test:pure` **860 passed**、dist SHA-256 `33cfc4c5…` 已写入 `artifacts/final-evidence.md`。WP4 发现多普勒旧实现每帧重复播报（已修）。

## 待办

- ~~全量浏览器门禁~~：2026-12-31 20:35 经 `run_smoke.ps1 -Tests <全 126 项>` 全量通过 **126/126 PASS**（`run_tests.ps1` 要求干净工作树，因未提交被拒，改用同引擎等价的 smoke 通道；证据 `C:\Users\huang\AppData\Local\Temp\apache_pw\20261231-200432\evidence-20261231-200432-2218.json`，漂移 run_id 标注 certification_valid=false）。
- 截图验收已出：`artifacts/upgrade-20261231/`（桌面主菜单、简报、飞行态、画质四档、夜航）已送用户过目。
- 提交与推送**等用户明确指令**（本轮未提交任何改动）。
- 已知遗留（后续 WP5 备选）：C3 烟尘粒子池化（112 材质）、C5 地形纹理首切卡顿、C7 首屏资产体量、A5/A6 剩余运行时注入样式约 11 处、D1 每战区 accent、D7 地表法线、D4 夜景敌方轮廓光、B9 任务中 V 装填提示、B1 自由瞄准。

---

# AH-64E 商业交付差距改造 · 2026-12-28（本机工作完成，发布门禁保留）

## 执行结果

已严格按用户指定的 2 → 3 → 4 → 1 完成 HUD／流程精简、场景画质统一、渐进模块化和本机可执行验收。评估与最终复核见 `docs/DIRECTOR-2026-12-27-release-plan.md`，完整证据见 `artifacts/final-evidence.md`。

- 当前 bundle：`cae590eff4030a9fe5114bb4c493c7697518eaecd19d8bf41f608e7288c83841`；100 个 app 模块，997 个顶层符号无重名，1001 条跨文件边、0 拓扑违规。
- 构建与语法通过；纯逻辑 757 项通过，无线电 Node 定向脚本通过；最终 CDP 8 张截图、8 项检查、0 浏览器错误。
- 桌面 `T`／`G`、触屏 `mf-fly`／`mf-gun`、HUD 收拢、固定任务节点、44px 触控和横屏不裁切均通过。
- 正常夜间风暴 108 秒为 59.84 FPS，p95 16.8 ms、p99 16.9 ms；DRS 缩放 5 次，JS 堆两分钟采样未增长，WebGL 恢复后保持 active。
- 项目内部视觉评分由 1.90／4 提升至 2.44／4；独立 skill 0–3 量表为 1.85，未达到 premium，不作商业成品声明。

## 基线与证据边界

- 基线存于 `artifacts/director-release-2026-12-27/baseline/`，最终证据存于 `acceptance-final/`；旧截图没有重标为当前结果。
- 当前环境 Playwright 临时目录创建和本地 HTTP 端口绑定受限制；CDP 请求拦截提供 `dist/` 同字节资源，不覆盖真实 HTTP 部署或公网性能。
- 触屏结果是 Chromium 仿真；持续性能夹具清零伤害并补油，只用于渲染采样。
- 运行环境产生的 `%SystemDrive%/` 缓存目录和诊断浏览器只用于本轮，不纳入交付源码。

## 仍未完成的发布任务

1. 干净工作树执行完整 125 项浏览器门禁；当前权威入口受无线电 Python 子进程 `mkdtemp EPERM` 阻断。
2. 公开构建和真实静态主机部署验收。
3. 实体 iOS／Android、传感器、后台恢复、热稳定及实体手柄震动／重连。
4. 30 分钟性能内存、bot／自然任务、公平性和首次玩家验证。
5. 远景建筑、地表、矩形任务 HUD 与关卡专属地标的下一轮产品化。
6. 补齐或替换无许可链的 `assets/targets/tank.glb`。

---

# AH-64E 单机体验复核 · 2026-12-14

## 2026-12-17 视线遮挡战术切片（进行中）

- **目标：** 让城镇/峡谷掩体同时影响敌机索敌、接触记忆和开火，形成可理解的“断视线脱战”窗口；不改变伤害、命中率或任务判定。
- **实现：** `src/app/87-enemyair.js` 将 `env.occluded` 接入 patrol/search/attack/evade 的目视判断；遮挡时转入既有 `search` 记忆状态，不刷新玩家实时位置，且不消耗敌机弹药。
- **测试先行：** 新增 `tools/tests_pure/enemyair_drive.js:occluded_los` 与 `test_enemyair.py` 断言；先得到预期红测（18 项中 17 过、1 项因仍处于 attack 失败），实现后 `18 passed`。
- **浏览器相关回归：** `test_realism_next.py` 既有 A1–A4 通过，`ERRORS: none`；该专项未重跑全量门禁。
- **状态：** context-loss 修复已提交为 `f7f3fc3`；本切片的 3 个源/测试文件尚未提交，未推送。下一步可补一项真实城镇遮挡浏览器夹具，再决定是否单独提交。

---

## 2026-12-14 单机体验复核和横屏修复

- 修复存档降级、挑战协议快照、无尽换波和结算排序。空投可收起再展开，波次与得分纪录分别显示。
- 修复 WebGL 恢复后残留的旧句柄，复测两次上下文恢复和六次画质检查。核对触屏横屏 667×375、844×390 画面和控件命中，调整航向带、机务入口、遥测及行动消息。
- 本地构建与静态检查通过，纯逻辑 549 项通过，浏览器专项 21/21 通过。详见[复核结论与验证范围](../CHANGES-2026-12-14-career-review.md)和[回归证据](../docs/evidence/career-fixes-2026-12-13/regression.json)。

---

# AH-64E 单机可玩性总监升级 · 2026-12-13（已交付并验收）

**状态：** 已落地「飞行员生涯与战区改装（`98-career.js`）、可选战术挑战协议、无尽波次主题轮换与战术空投三选一、实时连击动量条与三星差距战报」四大支柱，保持默认无配置零行为漂移，完成构建、纯测试与 14 项浏览器端到端回归。

- **成长与改装（`98-career.js` + `70-play.js`）：** 6 阶军衔体系、6 件星数解锁战区改装（最多 2 槽，支持演练特权试装）、4 项可叠加战术挑战协议（得分加成封顶 `×2.60`）与 10 项永久勋章墙；独立持久化 `ah64_career_v1`。
- **无尽纵深（`70-missiontick.js` + `70-hud.js`）：** 6 套波次主题昼夜/天气/赏金轮换与清波非阻塞 `#endless-drop-bar` 战术空投三选一，持久化个人最高波次/最高分。
- **战斗爽感与战报（`83-arcade.js` + `70-hud.js` + `70-mission.js`）：** `#hud-combo-meter` 实时连击动量条（含 `×5` 保档激活状态）、1★/2★ 结算「距离 3★ 还差」指引与生涯配置总结。
- **验证结果：** `npm test` 全绿（0 拓扑违规、DOM ID `300/258/0`、`546 passed`）；`dist/` 浏览器端到端 `test_career_playability.py` + 13 项核心专项共 **14/14 PASS**（`ERRORS: none`），截图存 [docs/evidence/director-playability-2026-12-13/](../docs/evidence/director-playability-2026-12-13/)，详细见 [CHANGES-2026-12-13-playability-upgrade.md](../CHANGES-2026-12-13-playability-upgrade.md)。

---

# AH-64E 全路线图推进与收尾验收 · 2026-12-12（待提交/合并）

**状态：** 已完成与 `origin/main`（`bc74160`）安全同步、`bc74160` 缺失 P0/P1 修复定向移植、CI 超时加固、路线图 Phase 4（威胁状态与交战反馈可读性）、战役准备与连续性纵深扩展（Ch4/Ch5）、Phase 5 控制与设备验证矩阵及 Stage 4 完整自然任务 E2E 闭环与 21 项浏览器专项回归；工作树修改停留在 `feat-visuals-aerodynamics`，等待用户确认是否提交、推送与合并。

- **分支与上游移植：** 本地 `main` 快进至 `bc74160`；将 `origin/main` 审核修复按文件移植入 `feat-visuals-aerodynamics`（`build.mjs` 安全清理与中文路径、`84/87/88/89/90/83/72/65/70-mission/70-missiontick/70-play` P0/P1 修复 + CI 25 分钟上限保护），零冲突保留五大支柱改造；新增 `test_stage1_hark_port.py`。
- **Phase 4 威胁反馈：** 新增 `97-threatfeedback.js` 6 级威胁裁决引擎，接线 `#hud-threat-cue` 与实帧刷新 `#hud-rwr`、FPV IHADSS 告警框、去重防抖音频/Betty/toast 以及完整生命周期复位；`test_threat_feedback.py`（纯测试与浏览器端到端）均 PASS，证据存 [docs/evidence/stage2-threat-feedback/](../docs/evidence/stage2-threat-feedback/)。
- **战役纵深扩展与 Phase 5 矩阵：** 任务准备试点扩展至 `4-2`/`5-2`/`5-4`，`5-4 → 5-5` 战役连续性情报落地，同步发布控制/设备验证矩阵规格、计划与 600 帧多输入源持续驱动 + 3 轮断连重连纯测试（`test_campaign_expansion.py`、`test_phase5_control_matrix.py`）。
- **Stage 4 自然任务与浏览器门禁：** 新增 `tools/tests/test_natural_mission_e2e.py`，完整跑通 `2-1` 真实选关→准备→`T` 自动起旋起飞→`sortie` 出航→FPV 机炮/火箭/地狱火三武器实弹清空 8 目标→返航归队原子写档→解锁并按 `N` 进 `2-2`，同时验证 `4-2` 准备与 `5-5` 连续性；最终 `npm test` 全部通过（`buildId bundle_sha256=d3f10b4c...`，`544 passed`），受影响 20 项浏览器回归 + `test_natural_mission_e2e` 共 **21/21 PASS**（修复 `test_air_superiority` 逃逸契约、`product.css` 320×568 `#service-actions` 避让、以及 `test_keybindings`/`test_product_upgrade` 既有漂移后全绿）。截图证据见 [docs/evidence/stage4-natural-e2e/](../docs/evidence/stage4-natural-e2e/)，详细变更见 [CHANGES-2026-12-12-full-roadmap.md](../CHANGES-2026-12-12-full-roadmap.md)。
- **验收边界：** 实体 Android/iPhone 与实体 USB/Bluetooth 手柄在本机均**未采实机证据**；所有截图均已落盘供 Windows 侧人工双击目视复核。

---

# AH-64E 体验升级 · 2026-12-11（已交付）

**状态：** Task 1–5 的实现、定向验收和交付复核已完成。测试构建与浏览器证据绑定代码 HEAD `f6f36d5`；证据、报告和测试已提交为 `46ab696011250900a45aed03340501f1b3d80106`，该提交推送时与 `feat-visuals-aerodynamics` 远端 SHA 一致。未修改 `main`。

- **画质与场景变化：** 18 个战区 profile 的稳定视觉身份与路线参照标记经当前构建复验；六类地形连续性逐项一致、不增加绘制批次。正式夜间铁路和黄昏水库任务截图已复看，证据在 `docs/evidence/task1-visual-current/run-01-visual-identity/`。
- **真实交互反馈：** 当前构建下武器就绪、三武器真实地形终止与 `limited_ammo` HF离线提示浏览器专项 PASS；发射统计增加、命中和目标HP保持不变。结果与源码/产物哈希绑定于 `docs/evidence/task2-evidence/run-11-weapon-limited-hf/`。
- **操作体验：** Task 4 四视口机务处置专项 `run-08-final` PASS。输入专项早期曾因模式/焦点交接时序出现失败和超时；当前测试等待任一有效键盘焦点稳定后再注入方向键。最终绑定运行 `run-19` 至 `run-21` 连续三次 PASS，96 项源码、构建输入、产物及测试哈希前后相同：展示模式启动、旋翼就绪、按 `T` 起飞，并按住 `G` 同时用 `ArrowUp` 飞行，弹药由1200降至1196且位置变化。证据在 `docs/evidence/task5-final-validation/run-19-input-focus-stable/` 至 `run-21-input-focus-stable/`。未改生产输入逻辑。
- **运行效率：** 天气质量0.75档由280粒子活跃降到154（实例/矩阵处理工作量减少45%）。同 GPU、weather-only 对照两侧各三次均约60 FPS，没有可测帧率增益；FPS/GPU/整帧收益仍记 `INCONCLUSIVE`。原始样本见 `docs/evidence/weather-20261211-samegpu-baseline/` 和 `weather-20261211-samegpu-weather-only-candidate/`。
- **验收边界：** 未运行全量门禁。完整自然任务、火箭/HF自然任务释放、返航归队、实体设备/手柄、真实任务HUD全流程及真实标签页隐藏恢复仍未验证；本轮不把专项证据扩大成这些结论。历史失败证据保留。

**后续范围：** 完整自然任务、火箭/HF自然任务释放、返航归队、实体设备/手柄、真实任务HUD全流程及真实标签页隐藏恢复仍需后续专项验收；本轮证据不覆盖这些流程。

# 产品体验升级验收中 · 2026-12-07

菜单推荐、18关任务工作台、真实存档状态、共享暂停与焦点、触屏操纵、归队反馈、
结果摘要与折叠战报已落地。统一样式由 `src/styles/product.css` 维护并在构建时内联；
主循环及导览、航线、开场、任务过场四条独立rAF已补齐暂停/后台与恢复时基处理。

最新 `npm test` 为374项通过，9组产品浏览器专项通过；本轮尚未完整认证。
已修复暂停备用瞄准、返回菜单的序列取消、后台首帧和训练Esc；五尺寸画面、性能结论、完整门禁、
独立部署包及GitHub提交身份待主代理收尾。前后性能原始数据已留本地，尚不据此承诺收益。

设计：[产品升级设计](../docs/superpowers/specs/2026-12-07-product-upgrade-design.md)。
计划：[本轮实施与验收状态](../docs/superpowers/plans/2026-12-07-product-upgrade.md)。
变更：[产品升级记录](../CHANGES-2026-12-07-product-upgrade.md)。最终交付报告稍后补齐，
以下内容为历史记录，不代表本轮源码已认证。

---

# 晨星走廊交付完成 · 2026-12-07（历史）

认证代码为445177d61696603bbfb21ea632c29bdafc40d213，已推送至GitHub的
feat-visuals-aerodynamics分支。18关叙事、场景组合、安全出动、巡航与归队
已完成同一提交验收：335项纯测试、104/104浏览器全绿，退出码0，
certification_valid=true，post_consistency_ok=true。

独立部署包144个文件的CRC、SHA、解压及HTTP逐文件回读通过；默认菜单
新档只开放1-1，真实选关、启动、起飞、开火释放和巡航全部通过。
主代理已查看战区、横竖屏、最窄屏和独立包截图；旋转视口补测无重叠。
有效连续任务态样本为60 FPS、P99 16.8ms；初载长帧和峡谷战败采样原样保留。

报告：DELIVERY-2026-12-07-campaign.md；小型JSON证据随报告归档到
docs/evidence/campaign-2026-12-07。交付包：releases/apache-web-campaign-2026-12-07.zip，
SHA256为6a78dfa2d4bce9881f7efaffdae641e798b8f4ed78e95ac247d388393ad26c6d。
包和图片按忽略规则留本地；main未合并，未发GitHub Release或上线站点。

---

# 晨星走廊最终集成 · 2026-12-07（历史）

部署、巡航、返航门控、评级预算、地形遮挡、故事界面和远战区照明已集成。
定向出动浏览器测试已完整通过，覆盖 18 关安全出生、途中返航、携人交付、
高速掠坪不结算、稳定 1.5 秒唯一记档，以及正常/跳过/禁用过场三条入口。

已修复移动端航线/教练提示重叠、操作键裁剪及桌面教练条覆盖雷达。
主代理实际查看桌面及横竖屏新截图；五尺寸的控件命中和消息阅读断言
接入正式出动用例。铁路枕木与双轨坐标不一致、返航接管后导航误指也已修正。
下一步提交干净版本，运行 104 项完整浏览器门禁，再独立解压验证部署包并
推送已授权的 GitHub 分支。完整门禁尚未宣告通过。
本轮集成记录：`CHANGES-2026-12-07-campaign.md`。

---

# 战役改造开发检查点 · 2026-12-07（历史）

本轮源码正在集成，尚未达到交付验收条件。本次按用户指令提交到 GitHub，
以 WIP 标明进度；下文 2026-12-04 的通过记录仅属于旧版本。

- 已落盘：18 关连续战役数据、18 种战区配置、统一部署与空间平移、友军出生、
  实战训练靶物隔离、敌机巡逻边界及峡谷偏移；巡航和返航模块已加入，尚待接线。
- 当前 `npm test` 在构建阶段发现 40 处模块契约违规，未进入后续检查；
  新增模块依赖、导航 DOM/按钮、任务阶段、故事展示与返航流程仍待集成。
- 独立纯测试为 297 项通过、3 项失败；巡航距离常量与两项弹药夹具仍需修复。
  涉及的 18 份 JavaScript 文件语法检查及差异空白检查通过。
- 本轮完整浏览器、实际画面、性能及独立部署包验收均未完成，不能复用旧版结论。
- 继续顺序：补齐契约和导航 → 联调战区与玩法 → 定向及完整回归 → 新包验收。
- 本轮变更记录：`CHANGES-2026-12-07-campaign-wip.md`。

---

# 物理与玩法交付验收 · 2026-12-04

当前阶段已完成：先审查飞行/地形/碰撞/弹道与任务/战斗/补给/救援，再核对输入、
运行效率、横竖屏与真实反馈。接续审查发现峡谷雷达重复扣血、重复计中及第三发
误入车辆销毁崩溃，已以真实源码红绿回归修复，并加强原峡谷浏览器用例。

- 第十轮运行20261204-144802-6799：294项纯测试、103/103浏览器全部通过，
  退出码0、运行后一致性为真，304份源文件前后相同。前九轮失败或中止记录保留。
- 新包145个文件的CRC、逐文件哈希和独立解压核对通过；解压包9项运行检查均PASS，
  包括实际起飞/开火/释放、显示/设键、热目标、物理、任务和峡谷雷达复跑。
- 已实际查看桌面、横竖屏与热模式截图；四场景各20秒真实rAF采样均60FPS、
  P99为16.8ms，实弹场景最长33.3ms。首轮短采样长帧保留在报告中。
- 当前报告：DELIVERY-2026-12-04-physics-gameplay.md；当前包：
  releases/apache-web-2026-12-04-physics-gameplay.zip；最终核验记录：
  artifacts/physics-gameplay-2026-12-04/final-integrity.json。
- 未提交或发布，certification_valid=false；实体设备和Steam发行构建不在本轮验收范围。

## 前批交付加固记录

## 当前执行顺序

1. 基线：读取现有交付证据，运行构建、静态检查与纯逻辑测试。已完成，244项通过。
2. 修复：集中处理已复现的输入源覆盖、重连误操作、图鉴残留与夜视热材质/发现评分问题；保留此前全部改动。已完成，独立复审通过。
3. 验证：254项纯逻辑、101项权威浏览器清单全部通过；运行20261204-090504-7162，退出码0，运行后一致性为真，286份源码前后相同。
4. 交付：已完成。145个ZIP文件的CRC/全部哈希与独立HTTP绑定通过；真实起飞/开火/释放、热目标及桌面/触屏设置交互通过，截图已实际查看。追加三场景各20秒连续采样均60 FPS，首轮短采样长帧原始数据保留。报告为DELIVERY-2026-12-04.md，部署包为releases/apache-web-2026-12-04.zip。

## 本批职责

- 主代理：持续输入合并、菜单/图鉴隔离、浏览器与交付集成。
- runtime_audit：夜视材质生命周期、环境/遮挡评分与纯逻辑回归。
- interaction_audit：手柄复位后重新武装与纯逻辑回归。

## 完成条件

保留既有源码；新增缺陷有可复现回归；构建与相关/全量验证无失败；实际页面起飞、开火、释放与目标显示正常；部署文件绑定本次源码。工作树未提交时明确不属于干净提交认证，不做未经授权的提交或发布。

---

# 下一批体验升级 · 执行计划

日期：2026-11-30

## 当前状态

第六批已完成。纯逻辑 212 项、完整浏览器清单 98 项全部通过，运行后一致性为真。真实游戏入口已采集桌面、夜视和移动端截图与渲染统计，交付记录已更新。

## 用户目标

完成建议 1～6：命中反馈、动态战场、死亡复盘、夜视、战场持续状态、手柄。顺序由助手决定，允许子代理协助。

## 已完成

- 跳弹不计命中率、不扣血；穿透与普通有效命中保持原基础伤害。
- 独立反射曳光池、火花 HUD、金属跳弹音与轻微震动。
- 动态事件固定种子、提前预警、只改现有目标、不复活目标。
- 死亡复盘记录飞行与最后接触快照。
- 夜视四模式、热目标距离/掩体发现、FPV 锁定过滤、材质与贴图恢复。
- 无尽跨波焦痕/残骸保留；新任务统一释放。
- 手柄标准映射、径向死区、曲线、边沿动作、按住连发、断连/失焦清理。
- 修复无手柄每帧覆盖键鼠/触屏输入的问题。
- 操作说明、模块契约、CHANGES 与 DELIVERY 已补齐。

## 最终验证

- 纯逻辑：212/212 PASS。
- 浏览器：98/98 PASS，post consistency=True。
- 证据：`C:\Users\huang\.claude\tmp\apache-sixth-full\evidence-20261130-174222-2272.json`。
- 游戏态：桌面 60.6 FPS、黑热 61.2 FPS、白热 60.4 FPS、844×390 移动端 59.5 FPS；约 204～207 draw calls / 70.3～71.1 万三角形。
- 截图与指标：`tools/tests/sixth_*.jpg`、`tools/tests/sixth_metrics.json`。
- 交付：`DELIVERY-2026-11-30-battlefield-feedback.md`。

## 约束

- 不提交 Git、不改 CI、不删除既有文件。
- 门禁运行期间不修改受控源码与测试，避免 post consistency 失效。
- 不把脏工作树快跑结果称为干净提交的发布认证。
