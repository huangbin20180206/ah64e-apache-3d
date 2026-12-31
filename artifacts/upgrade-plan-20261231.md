# AH-64E 全面升级与重构 · 任务计划书（2026-12-31）

> 状态：**已定稿**（四维审计齐全：界面 4/5、手感 3.0、效率 3.5、画面 3.0）
> 负责：主会话（任务负责人）；执行：分派 subagent 施工，主会话验收与合流
> 约束：只操作 `E:/ai_test/new_apache/apache_web-main` 工作树；不新增 npm 依赖/CDN；不破坏移动端回归；不提交、不推送（等用户明确指令）；截图留本地 `artifacts/`

## 一、体检结论（四维）

### 1.1 功能界面（审计 A，已完成，总评 4/5）

**强项**：状态覆盖（加载/错误/空态/锁定/禁用）、无障碍工程（role/aria-pressed/焦点/focus-visible/reduced-motion）、移动端 ResizeObserver 布局。
**短板**：标准定了但没执行到底 + 4 种绿并存 + 运行时注入样式（实查 14 处 `createElement('style')`）。

| # | 严重度 | 问题 | 证据（已核验） | 最小修复 |
|---|--------|------|------|----------|
| A1 | P1 | 任务进行中在战役地图点别的关卡，当前局被无声丢弃、无二次确认 | `70-play.js:370-377`（对比 `70-sessionui.js:210-219 confirmLeave`、`70-play.js:649-652 _missionBusy`） | 用 `HOST.uiSession.confirmLeave` 两段式确认（4 秒 disarm） |
| A2 | P1 | 键位重绑后 FPV 顶部提示条仍显示旧键位 | `template.html:1691` 静态文本；`72-uibind.js:808` 只刷新 `[data-kb-help]` | 各键包 `<span data-kb-help="...">`；**textContent 不能多出空格/换行**（`test_fixes.py:66` 断言 `W/S`、`A/D`、`R/Q`、`Z/E`、`左键`、`右键`、`F 地狱火`、`C 退出`） |
| A3 | P1 | 触屏顶栏图标 26–30px 低于自家 44px 标准 | `template.html:48-50`、`:56-60`；`product.css:452` 只给 `#btn-pause`；`71-armory.js:37` `.arm-x` 36px | `@media(pointer:coarse)` 44px；`.arm-x` 同步 |
| A4 | P2 | 无尽/自由局阵亡结算卡无「再战一局」 | `70-play.js:620-626`（`.mact` 仅给有 levelId 的局）；`70-mission.js:1310-1340 failMission` | 无尽阵亡分支追加「再战无尽 / 战役地图」按钮 |
| A5 | P2 | 四种绿色并存（`#5fd0a8`/`#8ed4bd`/`#00e6a8`/`#9fd4b8`） | `template.html:12-16` 等处；`product.css:2-7`；`70-appmode.js:98-100,130`；`71-armory.js:28` | 先 `#00e6a8`→`var(--mil)`，再分批换 token |
| A6 | P2 | 运行时注入 `<style>` 共 14 处 | `70-combat.js:80`、`70-killcam.js:50`、`70-mission.js:1249,1297`、`70-nightops.js:17`、`70-radio.js:35`、`70-replay.js:116`、`70-appmode.js:96`、`71-armory.js:112`、`73-keycard.js:67`、`73-wheel.js:19`、`74-tour.js:125`、`78-cinematic.js:33`、`82-cutscene.js:64` | 静态样式串迁入 `product.css`；一次一个文件分批验收 |
| A7 | P2 | 画质档口径不一：`QUALITY_PRESETS` 4 档，可见 chips 只有 auto/0.75/1/1.5；`qName`/`QHINT`/`_qSync` 三处封顶 1.5；`#session-quality` 只有 4 项 | `template.html:1529-1545,1597`；`05-config.js:86-92`；`72-uibind.js:660-675` | 补齐「极致」档到 chips / `#session-quality` / `qName` / `QHINT` / `_qSync`，或统一删掉 2 档；加集合一致性断言 |
| A8 | P2 | 简报阶段无直接「返回地图」入口 | `70-mission.js:595-648 showMissionBriefing` | briefing 态在 `#mission-actions` 加「返回战役地图」chip |

### 1.2 互动手感（审计 B，已完成，总评 3.0/5）

**强项**：IHADSS、后坐、震屏、Dual-Rumble、履带式分层音效、第三人称↔FPV 缓动。

| # | 严重度 | 问题 | 证据（已核验） | 最小修复 |
|---|--------|------|------|----------|
| B1 | P0 | 触屏进座舱（FPV）后无俯仰、侧飞和自由瞄准，近处地面目标打不到 | `46-fpview.js:228-230`（只绑 w/a/s/d/r/q）；`46-fpview.js:507-518`（俯仰仅键盘/鼠标/陀螺仪） | `#fp-touch` 补俯仰键写 `fp.pitchKeys`、补 Z/E，画布拖动写 vYaw/vPitch |
| B2 | P0 | 手柄在 FPV 中按 A（起降）不退出座舱 | `70-battlefield.js:186`（直接 `btn-fly.click()`）；键盘 `72-uibind.js:940` 与触屏 `77-mobilefire.js:81` 都先 `fp.exit()` | `_gamepadIntent('takeoff')` 前加 `if (fp && fp.active) fp.exit();` |
| B3 | P0 | 手柄视角轴随帧率变快慢，且不吃灵敏度设置 | `70-battlefield.js:241-242`（每帧固定 0.045/0.04，不乘 dt）；`95-gamepad.js:52` `setSensitivity` 无调用方 | 乘 dt、接 `S.fpSens` |
| B4 | P1 | 机炮/火箭自动吸附 24°/45° 且无法关 | `65-weapons.js:955-964`（FPV 24° 锥）；`:1183-1186`（火箭 45° 内 0.6 偏转） | 软锁只在 arcadeFly/flightAssist 开；拟合降到 ≤6° |
| B5 | P1 | 退出 FPV 后机体侧倾不复位（推断） | `46-fpview.js:381-400 exit()` 不清 `FLY.roll`；`45-flight.js:56` 只在触地清 | `exit()` 加 `FLY.roll = 0;` |
| B6 | P1 | 命中确认音与「我被击中」同用 1300Hz 音（推断） | `70-start.js:414` 命中播 `hit`；`:460` 受击也播 `hit`；`18-audio.js:818-826` | 受击换独立低频金属撞击音；命中 80ms 限频 |
| B7 | P2 | 击落任意空中目标都强制 0.55s 慢动作 | `70-combat.js:505` 无条件 `_slowmo=0.55`；`70-loop.js:173` dt×0.25 | 仅最后一击或连杀时慢放 |
| B8 | P2 | 导弹来袭时「被锁定」语音被吞（推断） | `97-threatfeedback.js:244-250` 只取 `top.cue`；`70-combat.js:539-554` 无 `sam_launch` 分支 | 消费端补分支或逐条发 cue |
| B9 | P2 | 任务中按 V 装填永远无效，但常驻提示仍写「V 装填」 | `70-mission.js:430-433`；`template.html:1691` | 任务 active 时 `#fp-tip` 改显「返场低空悬停补给」或 V 呼出指引 |

### 1.3 运行效率（审计 C，已完成，总评 3.5/5）

**强项**：30 分钟证据 p95 16.9ms、堆 −13.5%、无泄漏；热路径大量 scratch/对象池/脏检查。
**主要风险**：DRS 与自动画质互相重置、高端档（1.5/2 + SSAO）无实测、OVERSHOOT

| # | 严重度 | 问题 | 证据（已核验） | 最小修复 |
|---|--------|------|------|----------|
| C1 | P0 | 高画质 DPR 叠乘（2 档 = 1.5×2×DPR 可达 3×DPR）+ 1.5/2 档未实测 | `70-app.js:229` `min(DPR,2)*preset.scale*drsScale`；`05-config.js:86-92`；evidence 全记录 quality=1 | 最终 DPR 封顶 2 或总像素预算；补 1.5/2 档采样 |
| C2 | P0 | DRS 与自动画质互相重置，每次改档重建整个后处理链 | `70-app.js:246` `applyQuality` 把 `_drsScale` 重置 1；`70-hud.js:438-449` 阈值/步进；evidence `resizes=311` | `applyQuality` 不清 DRS（仅手动 `pickQ` 时清）；自动降档仅在 DRS 触底后触发；拆会话/累计计数 |
| C3 | P1 | 武器特效池每粒子独立 Mesh/材质，draw call 高 | `65-weapons.js:143-156`（20 曳光×3 Mesh）；`:175-183`（112 烟尘各建材质）；`:162-167`（6 炮口焰）；evidence 362 calls | 烟尘/闪光/曳光改 InstancedMesh 或共享材质/降上限 |
| C4 | P1 | 每帧/高频对象分配（威胁反馈、SAM state、HUD 字符串） | `70-combat.js:536`→`97-threatfeedback.js:105,274`；`70-hud.js:236-237`、`:1087`、`:535,:623` | 复用 `_active/_state`；key 仅变化时拼接 |
| C5 | P1 | 首次切地形主线程同步生成 1024² 纹理 | `15-terrain.js:28-102`、`:114-189`；`30-world.js:588-616` | 空闲预生成或先 256 占位 |
| C6 | P1 | 移动/低端机无独立降档 | `70-app.js:83` 默认 quality=1；`05-config.js:87-88` | `pointer:coarse`/deviceMemory 默认 0.75 + 降草/粒子上限 |
| C7 | P1 | 首屏/资源体积偏大（dist 2.85MB；assets 33MB） | `build.mjs:193-199`；evidence coldStart 3864ms | 懒加载 target GLB/裁剪（评估项，非本批必须） |
| C8 | P2 | 地形/遮挡/武器每帧重复计算 | `70-loop.js:334,585`；`70-combat.js:42`；`65-weapons.js:909,872-884`；`70-hud.js:148-172` | 限频/复用本帧结果 |
| C9 | P2 | 草地顶点负担与远景纹理双份上传 | `23-washmedia.js:28-31,96-98`；`30-world.js:595-604` | 草叶 5→3 段、远/近共享源纹理 |
| C10 | P2 | DRS/恢复证据口径不可追溯 | `70-hud.js:395,399-402`；`40-post.js:637-652` | 拆 totalResizes/sessionResizes |

### 1.4 画面审美（审计 D，已完成，总评 3.0/5）

**强项**：ACES、多级 Bloom、DOF、SSAO、体积光、热成像、天气。

| # | 严重度 | 问题 | 证据（已核验） | 最小修复 |
|---|--------|------|------|----------|
| D1 | P1 | 18 战区色板趋同 | `31-theater.js:5-22`（13 个色相 23–55°，饱和度≤0.32）；`:113-120`（共用同一张灰度细节图） | 每战区 `accent` + 按地形族 detail 尺度 |
| D2 | P1 | 地标超距（>145u）退化成与地面同色方盒 | `31-theater.js:448-460` proxy 色=`spec[4]`；`:616` LOD 切换 | proxy 向 0xe2dccb lerp 35%，保留轮廓对比 |
| D3 | P1 | 夜空星星是方块（格内恒定 hash，约 20px 见方） | `20-scene.js:115-121` | 格内随机偏移点：`vec2 c=floor(sp),f=fract(sp); …smoothstep(0.09,0.02,length(f-0.2-0.6*r))` |
| D4 | P1 | 夜间敌我对比弱 + 热成像在 ACES 之后取亮度（权重 0.3/0.59/0.11） | `20-scene.js:179-186`；`40-post.js:457-475`；`88-enemyvis.js:35` | 夜间敌方弱轮廓光；热成像亮度提前或加 `uThermalPre`，权重 0.299/0.587/0.114 |
| D5 | P1 | 夜雨/夜沙暴粒子比背景还亮（不自发光） | `79-weather.js:34-41`（dust 0xd8a24a×0.72，`fog:false`）；`:63-66` rain | `WeatherFX.update` 按环境明度 `k=clamp(sun.intensity/3.3+hemi.intensity*0.3,0.18,1.2)` 缩放 |
| D6 | P1 | 反向 `smoothstep`（edge0 ≥ edge1，GLSL 未定义行为）4 处 | `40-post.js:478`、`20-scene.js:85`、`31-theater.js:234`、`30-world.js:285` | `1.0 - smoothstep(low, high, x)` |
| D7 | P2 | 低空地形平涂感（无 normalMap） | `31-theater.js:276`、`:113-120` | 由 theaterDetail 画布生成 256² 法线贴图挂 `terrainMat.normalMap` |
| D8 | P2 | 补光颜色不随预设（固定 0xbcd0e8） | `32-envpreset.js:40-50` 未设 `W.fill.color`；`30-world.js:163` | `W.fill.color.setHex(P.horizon).lerp(W.sun.color,0.35)` |
| D9 | P2 | 曝光在 Bloom 之后相乘 | `40-post.js:431-438` | 曝光提前到 Bloom 提取前或 `uThresh/uExposure` |
| D10 | P2 | 地平线天空—雾色接缝 | `20-scene.js:94-95,173,176`；`15-terrain.js:320-329` | 雾色 50/50 混地平线色，hz 上限 0.85→0.6 |

> 口径纠正：`88-gradecore.js` 是「战役评级 S/A/B/C」不是调色核心，真正调色在 `40-post.js`。

## 二、路线与取舍原则

1. **先止血再抛光**：P0（触屏 FPV、手柄 FPV、DPR/DRS 互打）与「一行级」硬伤（反向 smoothstep、方块星、手柄视角乘 dt）先修。
2. **不碰热路径大改**：C3 InstancedMesh 重写风险高、收益需实测，列为 WP5 备选；本批先用「共享材质/降上限」快赢。
3. **改契约表才能跨模块**：任何依赖变化先更新 `docs/module-contracts.md` 的 json-contracts 块（否则构建失败）。
4. **每个功能点 TDD**：先写失败断言（纯测 drive 或 Playwright）→ 最小实现 → 全绿 → `npm run check` + `npm run test:pure` → 相关浏览器回归。
5. **并行不重叠**：多个 subagent 同时施工时按文件归属切分，合流后由主会话统一跑门禁。

## 三、工作包（WP）

### WP1 · 视觉令牌与画面硬伤（负责人：subagent-画面，文件：`40-post.js`、`20-scene.js`、`31-theater.js`、`30-world.js`、`32-envpreset.js`、`79-weather.js`、`88-enemyvis.js`）
- D6 反向 smoothstep 4 处翻转（一行式）。
- D3 星点改格内随机偏移点（3 行）。
- D8 `W.fill.color` 跟随预设（一行）。
- D2 proxy 颜色向 0xe2dccb lerp 35%（一行）。
- D5 粒子色乘环境明度（2 行）。
- D4 热成像权重 0.299/0.587/0.114 + `uThermalPre`（或提前取亮度）；夜间敌方轮廓光（弱）。
- D1 每战区 `accent` 主色（18 条数据，谨慎：着色器/截图回归）。
- D7/D9/D10 视回归风险决定是否进本批。
- 验收：`node build.mjs` + `npm run check` + `npm run test:pure` + 相关浏览器回归（`test_weather_quality_budget`、`test_visual_identity`、`test_director_upgrade`、`test_battlefield_next` 等）+ 截图对比。

### WP2 · 界面与交互缺口（负责人：subagent-界面，文件：`70-play.js`、`70-sessionui.js`、`70-mission.js`、`72-uibind.js`、`template.html`、`product.css`、`71-armory.js`）
- A1 地图换关二次确认（复用 `confirmLeave` 两段式）。
- A2 `#fp-tip` 包 `data-kb-help` span（textContent 不得多空格）。
- A3 触屏顶栏 44px + `.arm-x` 44px。
- A4 无尽阵亡结算卡「再战无尽 / 战役地图」。
- A7 画质「极致」档补齐（chips / `#session-quality` / `qName` / `QHINT` / `_qSync`）或统一删 2 档 + 集合断言。
- A8 简报态「返回战役地图」chip。
- A5 `#00e6a8`→`var(--mil)`（最小收敛，其余 token 化分批）。
- A6 运行时注入样式（挑 1–2 个低风险文件先迁，其余留 WP5）。
- 验收：Playwright 断言（换关不丢局、fp-tip 重绑、触屏 44px、无尽阵亡按钮、简报回地图）+ `test_fixes`、`test_mobile`、`test_battlefield_next`、`test_keybindings`、`test_product_upgrade`。

### WP3 · 手感与输入（负责人：subagent-手感，文件：`46-fpview.js`、`70-battlefield.js`、`65-weapons.js`、`70-start.js`、`97-threatfeedback.js`、`70-combat.js`、`95-gamepad.js`）
- B2 手柄 takeoff 先 `fp.exit()`（1 行）。
- B3 手柄视角乘 dt + 接 `S.fpSens`（2 行）。
- B5 `exit()` 加 `FLY.roll = 0`（1 行）。
- B1 触屏 FPV 补俯仰键/侧飞（~10 行，先解「抬不起头」）。
- B6 受击音独立音色 + 命中 80ms 限频。
- B4 软锁分级（arcade/assist 才生效，拟真 ≤6°）。
- B7 慢放仅最后一击/连杀；B8 `sam_launch` 分支持；B9 任务中 `#fp-tip` 文案。
- 验收：`test_fp_aim`、`test_fpv`、`test_input_sources`、`test_sprint10_device_simulation`、`test_mode_transitions`、`test_fixes`。

### WP4 · 性能与渲染（负责人：subagent-性能，文件：`70-app.js`、`70-hud.js`、`05-config.js`、`65-weapons.js`（与 WP3 协调）、`97-threatfeedback.js`（与 WP3 协调））
- C1 最终 DPR 封顶 2（或总像素预算）；补 1.5/2 档采样脚本。
- C2 `applyQuality` 不提 `_drsScale`（仅手动 pickQ 时清）；自动降档依赖 DRS 触底；拆 `totalResizes/sessionResizes`。
- C4 威胁反馈/evaluate 复用对象；`70-hud.js` 改读 `threatView()`；字符串 key 变化时才拼。
- C3 烟尘/曳光共享材质或降上限（不做 InstancedMesh 大改）。
- C6 `pointer:coarse` 默认 0.75 评估（不破坏现有手机测试）。
- 验收：`test_sprint1_perf`、`test_weather_quality_budget`、`test_context_restore_quality`、`test_hud_recovery`、`test_battlefield_next`、`test_drc` 相关。

> 文件冲突：`65-weapons.js`（WP3 的 B4 与 WP4 的 C3）、`97-threatfeedback.js`（WP3 的 B8 与 WP4 的 C4）——WP4 先只做 HUD 侧读取改造，`97` 的对象池由 WP3 负责。

## 四、施工顺序与门禁

1. **第一波（并行）**：WP1（画面）+ WP2（界面）+ WP3（手感）+ WP4（性能）。每个 subagent 只拿自己的文件集合，先写失败测试 → 实现 → 本地 `npm run check` + `npm run test:pure` + 相关 Playwright。
2. **合流**：主会话审 diff、跑 `npm run check` → `npm run test:pure`（目标 828+ 全绿）→ `npm run test:smoke` → 全量 `npm run test:browser`（125 项）。
3. **证据**：更新 `artifacts/final-evidence.md` 的 dist SHA-256；新增 `CHANGES-2026-12-31-upgrade.md`；截图存 `artifacts/upgrade-20261231/`，用 SendUserFile 送用户验收。
4. **收口**：列出未完成/遗留项；提交推送等用户明确指令。

## 五、明确不做 / 延期

- 实体手机/手柄/震动测试、`tank.glb` 许可：仍留到正式封版前。
- C7 首屏资源懒加载（涉及资产管线，单列评估）。
- 运行时注入样式全量迁移（WP5 备选）。
- 不改 CI/CD，不删文件/分支，不 force git。
