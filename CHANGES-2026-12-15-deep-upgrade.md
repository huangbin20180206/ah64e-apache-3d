# 变更记录：AH-64E 五维深度升级与优化（2026-12-15）

> 基准提交：`39b6aee`
> 方案文档：[PLAN-2026-12-15-深度升级与优化方案.md](file:///e:/ai_test/new_apache/apache_web-main/PLAN-2026-12-15-深度升级与优化方案.md)

---

## 一、五维升级核心内容

### 1. 执行效率优化
- **零稳态布局重排（`src/app/70-loop.js`）**：为 `_panelShift` 增加 `ResizeObserver`、`MutationObserver`（监听 `#panel`/`#label-info`/`body` 的 `class` 与 `style` 变更）与 `resize` 事件驱动的脏标机制（无 Observer 环境自动回退 0.1s 节流），消除展示模式稳态下周期性 `getBoundingClientRect()` 强制同步排版。
- **跨件静态道具与城镇楼宇合批（`src/app/16-targetprops.js`）**：`placeProps` 将静态背景道具收口进同一 `props-static-batch` 容器并在加载完成后按共享材质跨件合批（并为 `opaque` 修正材质增加 `userData.opaqueMat` 缓存避免破坏合批），`skinTownBuilding` 先合批单栋建筑内部共享材质子网再克隆受损材质。实机采样城镇正向视图 `composer.drawCalls = 305`（较基线报告 `448–449` 下降约 32%）。
- **着色器注入守卫（`src/app/31-scenery.js`）**：双面树面片 `normal_fragment_begin` 替换增加锚点检查与告警。

### 2. 画质与热成像系统修复
- **远景地面防平铺与空气透视（`src/app/30-world.js`, `src/app/32-envpreset.js`）**：为 `farMat` 与 `duneFarMat` 挂载 `ground_atmo_v1` 着色器注入（世界空间双频宏观防平铺调制 + 远距太阳方向 Mie 前向散射暖光薄雾），并在预设切换时同步参数（`dusk` / `dawn` 强化金色空气透视，`studio` / `night` 自动归零）。
- **四段式复合爆炸（`src/app/65-weapons.js`）**：复用现有零分配粒子/破片/冲击波池，补齐亮黄高温火星飞溅、偏心翻滚橙红火球、`tier >= 3` 顶部蘑菇烟冠及双层贴地/凝结冲击波环，并新增 `onExplosionImpact` 回调。
- **FLIR 全目标热源闭环与三档区分（`src/app/70-battlefield.js`, `src/app/70-start.js`, `src/app/40-post.js`）**：修复 `94-nightvision` 接管后仅扫描主靶标的缺陷，通过 `HOST.nvSources` 补齐步兵、空中靶机、敌方武装直升机、SEAD 设施及燃烧中残骸（随 `burn` 自然降温归暗）热源；`40-post.js` 扩展 `uThermalMode`，从色域、对比曲线与动态热噪点上明确区分白热（`whitehot`）、黑热（`blackhot`）与军用绿磷前视红外（`flir`）。

### 3. 交互爽感与打击反馈
- **分级武器震屏与受控微顿帧（`src/app/70-app.js`, `70-loop.js`, `70-start.js`）**：`rig.onExplosionImpact` 根据武器威力注入分层震屏、微闪白及距机 45u 内近爆衰减气浪，并为高能地狱火命中提供 ≤45ms 受控微顿帧 `S._hitstop`（`webdriver` 与 `prefers-reduced-motion` 下自动禁用并衰减震屏）。

### 4. 动态气象与 TSD 战术雷达升级
- **气象呼吸与闪电照明联动（`src/app/79-weather.js`）**：沙暴风速加入低频阵风呼吸节奏；雷暴闪电同步向 `W.hemi`/`W.fill` 叠加瞬时冷白补光（灭闪或切换天气时精准还原基准值，不修改粒子容量预算与 `weatherFogMul` 遥测）。
- **TSD 全向雷达增强（`src/app/70-hud.js`, `72-uibind.js`, `src/template.html`）**：新增 `182m (80u) / 272m (120u 默认) / 499m (220u)` 三档量程切换（`M` 键或点击 `#tac-radar-range`）；新增 SAM/雷达虚线防空包线红圈、在空来袭防空导弹预警标绘与飞向引导线、FPV 当前锁定目标高亮菱形外框，全程保持零每帧堆分配。

### 5. 操作体验优化
- **双模式飞控「稳飞辅助」（`src/app/46-fpview.js`, `70-app.js`, `70-loop.js`, `72-uibind.js`, `src/template.html`）**：飞行控制区新增默认关闭的 `#chk-assist`（持久化键 `ah64_assist`）；开启后启用松杆快速悬停刹停、下沉率限幅抑制 VRS 涡环失速、75% 侧风漂移补偿与平飞俯仰保高死区放宽。

---

## 二、测试与实机采样验证

1. **构建与静态契约**：
   - `node build.mjs` & `node --check dist/app-check.mjs`：通过（拓扑 0 违规、模板 DOM ID 303 定义 / 261 引用 / 0 死引用、顶层 419 声明 0 重名、静态拓扑自测 8/8、manifest 118 项 1:1 匹配）。
2. **全量纯逻辑测试**：
   - `uv run --with pytest pytest -q tools/tests_pure`：**556 passed**（含新增 `tools/tests_pure/test_upgrade_2026_12_15.py` 7 项及修复后的 `test_nightvision_runtime.py` 5 项）。
3. **分层浏览器门禁（核心 10 项冒烟 + 7 项相关专项，非 118 项全量认证）**：
   - 执行命令：`powershell -NoProfile -ExecutionPolicy Bypass -File tools/run_smoke.ps1 -ExtraTests test_town,test_fpv,test_fp_aim,test_weather,test_weather_quality_budget,test_weapon_feedback,test_threat_feedback`
   - 运行 ID：`20261215-215941-3282`，结果：**17/17 PASS**，`post consistency: True`，`certification_valid=false`（子集门禁说明同 `AGENTS.md`）。
4. **实机 WebGL 采样与验收截图**：
   - 无头 D3D11 Chromium 采集控制台 `PAGE_ERRORS: []`、`CONSOLE_ERRORS: []`，新增着色器无编译错误或告警；
   - 城镇场景 `props-static-batch` 合并至 26 个网格，`composer.drawCalls = 305`；
   - 验收截图已保留于根目录：[shot_upgrade_terrain.jpg](file:///e:/ai_test/new_apache/apache_web-main/shot_upgrade_terrain.jpg)、[shot_upgrade_combat.jpg](file:///e:/ai_test/new_apache/apache_web-main/shot_upgrade_combat.jpg)、[shot_upgrade_flir.jpg](file:///e:/ai_test/new_apache/apache_web-main/shot_upgrade_flir.jpg)。
