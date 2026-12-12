# 变更记录：复核建议修复与制作人级五大支柱全面升级（2026-12-11）

- **所在分支**：`feat-visuals-aerodynamics`
- **基线提交**：`d9be6804e0d90a449fac34bd0c286f2dab470f20`（首版提交 `2f8b8e1ced2b96c947e5fe42ac69bcf2a6933664`，含后续收尾修补）
- **最终构建哈希**：`bundle_sha256=5475eb5b169dfd8ea7a1bb04c78223fc594ca1d3f580ccbefe4e5f85dc25d9c6`

---

## 第一部分：针对独立复核报告与预存回归的修复清单

1. **修复 4 项基线 `tools/tests_pure` 预存回归**
   - `src/app/70-hud.js`：补充 `typeof HOST !== 'undefined'` 守卫，消除脱离宿主环境的 HUD/runtime 单测崩溃（恢复 `test_product_hud_context.py`、`test_product_runtime.py`）。
   - `tools/tests_pure/theater_threat_drive.mjs`：补全 `emitTerrainOutcome` 切片与 `HOST` 形参注入（恢复 `test_theater_threat.py`）。
   - `tools/tests_pure/test_product_workspace.py`：对齐 `92-progress.js` 的 `schema == 3`（原校验硬编码 `2`）。
2. **机务处置面板跨端布局与视口零遮挡（复核 I-1、M-1 + 复测新发现）**
   - `src/styles/product.css`：在 `play` 模式下按桌面端（`right:282px; bottom:56px` 避让右侧 `#panel` 与左上 `#mission`）、横屏触屏（右上雷达旁）和竖屏窄屏（`top: calc(var(--hud-guide-bottom, 270px) + 8px)` 彻底避让 `#mission` / `#guide` / `#tac-radar`）分别定位；修复横屏 `max-height: 420px` 下 `.app-show #toast` 漏写 `top: auto` 导致的竖向满屏拉伸；补充 `#tac-radar .tr-head` / `#tac-radar-cnt` 单行不换行。
   - `src/app/70-appmode.js`：将触屏进入 `play` 自动收起 `#panel` 的条件从 `window.innerWidth <= 600` 扩至 `(window.innerWidth <= 600 || touchPlay)`，根治 `667x375` 触屏横屏下因 `#panel` 未收起触发 `template.html` `@media(max-width:820px)` 隐藏 `#mission` 的缺陷。
   - `tools/tests/test_service_actions.py`：新增四视口展开态截图留档（`shot_service_actions_open_*`）与 `#mission` / `#guide` 零重叠断言。
3. **关闭弹窗/地图后的焦点恢复与防阻塞（复核 I-2）**
   - `src/app/01-host.js`：为 `HOST.dialogs.close()` 新增 `focusable(el)` 判定（排除不可聚焦的 `BODY`/`HTML`），不可聚焦时回退 `returnFocus`，并对仍陷于不可见对话框内的残余焦点调用 `blur()`。
   - `src/app/70-sessionui.js`：移除 `HOST.appMode.set('play')` 后因 `mapOpen` 已为真而重复触发 `showLevelMap()` 的多余调用。
   - `tools/tests/test_input_sources.py`：新增同步切回 `show` 态后焦点未落入 `0×0` 隐藏元素且 `inputBlocked === false` 的断言。
4. **`limited_ammo` 下地狱火离线文案统一与快捷键即时同步（复核 I-3、M-5）**
   - `src/app/65-weapons.js`：`weaponReadiness('hf')` 在 `show` 模式下给出「使用机务面板检修或切换可用武器」，同时保持既有 `limited_ammo`（「本任务无法维修，切换可用武器」）与 `HOST.S === undefined` 契约。
   - `src/app/72-uibind.js`、`src/app/77-mobilefire.js`：所有 `!rig.launchHf()` 提示统一路由至 `rig.weaponReadiness('hf')`，消除离线提示「已打完或未挂载」的矛盾；按 `V/U/N/I` 后立即调用 `HOST.serviceActions.sync()` 同步角标与按钮态。
5. **战区路牌几何/位置、水库轮廓与天气打包校验修复（复核 M-2、M-3）**
   - `src/app/31-theater.js`：路牌改为正反双面不镜像单批次合并几何；前沿集结区路牌由 `+9` 外移至 `+12` 以留足峡谷净空；为 `reservoir` 新增专属大坝形态（保持每标预算与既有批次不变）。
   - `tools/tests/measure_weather_budget.py`：修正 `weatherSourceEmbeddedInDist` 静态检查为识别注释剥离后的真实符号 `'class WeatherFX'` 与 `'this._dustN'`。

---

## 第二部分：资深游戏项目开发与设计经理视角的"绝对不能容忍清单"及五大支柱全面升级

### 不可容忍的系统级问题诊断
1. **后处理管线伪全分辨率 + `godCol` 跨类型拷贝致全屏黑屏噪点**：旧链将全屏 sceneRT 直接塞进半分辨率 `dofRT` 使对焦区损失 75% 锐度、清屏废弃 `mips[0].b` 损失半分辨率辉光、且 `70-hud.js:186` 用 `THREE.Vector3.copy(THREE.Color)` 把 `uGodCol` 写成 `[NaN, NaN, NaN]`——玩家只要面向太阳（尤其黄昏 5-2）整屏即变纯黑噪点；同时水面法线误用视图空间 `normalMatrix`、旋翼盘按方形 UV 渐变、阴影与天空未随直升机移动、WebGL 上下文丢失未重建 FBO。
2. **第一人称座舱缺少真 IHADSS 平显与俯冲视差严重**：仅有简化 CSS 线框，无航向罗盘带/人工地平线/俯仰梯/扭矩/VRS/AGL/前置引导环；且弹道从机鼻射出而相机额外下倾 15°，近距离俯冲越瞄越偏。
3. **战斗数值、锁定与雷达多处脱节与损坏**：FPV 切航线巡航调用 `exitNormalized()` 把空中机体拍回地面归零；高炮借用单一 `tr.hit` 字段致判定反转；实景碰撞伤害比定额测试低 `6.5×` 导致擦山几乎不掉血；战术雷达对空优敌机/SEAD 建筑/FARP 偏移坐标读空；FARP 进度条缺 `.rtb-active` 样式切换长期不可见；`hitMark()` 无限追加 `<i>` 且每发触发强制同步重排。
4. **音频与语音频道结构性断链**：武器/爆炸/电台走 `master` 被停机静音误杀；`_spatialPan` 航向符号及相机 `-Z` 前向反置；`bpf` 多乘 4 倍；每次发射重复分配噪声缓冲；暂停切后台未冻结背景音乐节拍导致恢复爆拍；语音未门控取消。
5. **操控、AI 掩体穿透与构建隐患**：`pointerlockchange` 异步释放竞态在 FPV 切出巡航时误杀 `HOST.sortie`；敌机开火未接地形遮挡可穿山射击；每次击毁非终点目标强制抢镜特写打断手感；`build.mjs` 字典序与拓扑检查数字前缀序不一致。

### 五大支柱改造落地明细
- **支柱 1 — 次世代后处理与着色器管线重构**（`src/app/40-post.js`、`30-world.js`、`32-envpreset.js`、`60-model.js`、`70-app.js`、`70-hud.js`、`70-loop.js`）
  - `dofRT.a` 写入 CoC 权重，在 `final` 中以全分辨率 `sceneRT` 为基底按 CoC 混合散焦；动态同步 `camera.near`/`camera.far`；保留 `mips[0].b` 高频辉光；增加 `safeHdr()` 有限值保护；修复 `70-hud.js:186` 为 `composer.godCol.set(W.sun.color.r, W.sun.color.g, W.sun.color.b)`；修复水面世界法线、旋翼径向 `vR` 渐隐、texel 对齐随动阴影与天空球跟随、`webglcontextrestored` FBO/环境贴图全恢复。
- **支柱 2 — 正统 AH-64E IHADSS / TADS 座舱平显系统**（`src/template.html`、`src/app/46-fpview.js`、`src/styles/product.css`）
  - 新增高分屏 `<canvas id="fp-ihadss">` 平显：动态避让 `#sortie-nav` 的顶部航向带与 FARP/目标方位游标、实时 `pitch/roll` 人工地平线与俯仰梯、左侧空速/`TRQ%`/`IGE`/`VRS PULL UP`、右侧 `AGL`/`VSI`/`LASER ON` 与运动空中目标前置提前量环；配合样式下移 `#fp-capture` 与 `#fp-tip` / 桌面 FPV `#toast`，完全让出航向带视野。
- **支柱 3 — 统一弹道、目标锁定、战术雷达与战损闭环**（`src/app/46-fpview.js`、`65-weapons.js`、`81-narrative.js`、`70-hud.js`、`16-targets.js`、`70-start.js`、`70-app.js`、`70-sortie.js`、`72-uibind.js`）
  - 统一 `fp.aimDir` 视线发射消除 15° 俯冲视差；修复后方屏外目标箭头 `v.z > 1` 倒反；新增 `Tab` 手切目标（`fp.cycleTarget()`）与 `shoot()`/`launchHf()` 一致锁定优先级（并以 `hudLocked` 守卫防止 `enemyAir`/无人机/地面车反超覆盖手动锁定）；地狱火扩充锁定 `tank/sam/radar/truck` 及 SEAD 建筑设施（`narrative.strikeTargets()`）；火箭/地狱火落地溅射接入 `targets.splash()` 与 `narrative.hitTest()`；拆分高炮 `tr.willHit`/`tr.hitDone`；恢复实景撞击伤害 `6.5×` 缩放并守卫既有 `2-arg` 契约；修复战术雷达圆环连线毛刺、随桅旋转扇区、FARP 与敌机/SEAD/救援点接入及 `#farp-hud.rtb-active`；`hitMark()` 节点封顶 6 个并消除强制重排（取消未完成的上一帧 `rAF`）；修复 `70-sortie.js` FPV→巡航空中坠地及 `72-uibind.js` `pointerlockchange` 异步误停巡航竞态。
- **支柱 4 — 空间声场、电台静噪与音乐/语音生命周期**（`src/app/18-audio.js`、`70-start.js`、`70-radio.js`、`80-music.js`、`47-betty.js`）
  - 新增不随旋翼静音归零的 `sfxBus`/`sfxDry`/`sfxWet` 独立总线，并为 `sfxWet` 接通同步场地 IR 的 `sfxConvolver` 卷积混响，停机亦可清晰听见带真实空间混响的武器、爆炸、锁定与电台静噪（`'squelch'`）；修复 `_spatialPan` 航向符号与相机 `-Z` 前向；修正 `bpf = 19.3 * spin` 与共池噪声缓冲；暂停/后台停止音乐与语音调度并在恢复后对齐下一拍，防止积压爆音。
- **支柱 5 — 飞行手感、AI 视线遮挡、特写克制与构建一致**（`src/app/46-fpview.js`、`70-combat.js`、`87-enemyair.js`、`70-killcam.js`、`build.mjs`）
  - 帧率无关 VRS 抖动积分与低俯冲死区阻尼；IHADSS 航向带按 `#sortie-nav` 水平重叠矩形动态避让并适配短横屏宽度；清理 `46-fpview.js` 退出 FPV 后残留的 `2600ms` 敌方基地方位定时器；修复 `test_service_actions.py` 航电失效周期性 `t % 8` 相位竞态（补 `d.t = 0`）；敌机接通地形/建筑遮挡防止穿山开火并增加撤离预警；自动特写镜头收敛至最终目标避免打断连续空地交战；`build.mjs` 对齐数字前缀排序。

---

## 第三部分：实测验证记录与截图留档

### 最终编辑后的校验命令与实测结果
1. **构建与契约门禁**：`node build.mjs`（**PASS**，`bundle_sha256=5475eb5b169dfd8ea7a1bb04c78223fc594ca1d3f580ccbefe4e5f85dc25d9c6`，0 拓扑/ID/重名/资源错误）+ `node --check dist/app-check.mjs`（**PASS**）。
2. **全量纯测回归**：`uv run --offline --with pytest pytest -q tools/tests_pure` → **539 passed in 61.62s（0 failed）**，含新建 `tools/tests_pure/test_director_upgrade.py`。
3. **Playwright 浏览器回归（`playwright==1.62.0` + `http.server.ThreadingHTTPServer` 托管真实 `dist/`）**：
   - 在最终源码 `bundle_sha256=5475eb5b...` 上完成 15 项回归（14 项首次即通过，`test_service_actions.py` 暴露预存 `d.t % 8` 相位竞态，补充 `d.t=0` 后**连续复跑 2 次均四视口全绿**，15/15 全覆盖通过）。

### 截图留档目录与双轮只读视觉核对
- 截图归档目录：`docs/evidence/director-upgrade-20261211/`（独立留档，未修改/删除任何历史 `task*` 或 `weather-*` 证据目录）。
- 关键留档截图（供 Windows 侧直接双击验收）：
  - `docs/evidence/director-upgrade-20261211/test_director_upgrade/shot_water_and_rotor.png`（湖面波纹、太阳高光、下洗白沫与高速旋翼残影）
  - `docs/evidence/director-upgrade-20261211/test_director_upgrade/shot_play_service_open.png`（桌面 `play` 态机务展开面板与左右侧 HUD 零重叠）
  - `docs/evidence/director-upgrade-20261211/test_director_upgrade/shot_radar_populated.png`（3-2 敌机/威胁雷达真实显示 `7 威胁`）
  - `docs/evidence/director-upgrade-20261211/test_director_upgrade/shot_fpv_ihadss_hd.png`（FPV 高清全分辨率 IHADSS 平显、航向数字框 `350` 与刻度带完整露出、俯仰梯清晰无遮挡）
  - `docs/evidence/director-upgrade-20261211/test_director_upgrade/shot_farp_and_hf_offline.png`（FARP 补给进度条 `.rtb-active`、`limited_ammo` 离线一致提示及单行雷达标题）
  - `docs/evidence/director-upgrade-20261211/test_director_upgrade/shot_mission_4-2.png`、`shot_mission_5-2.png`、`shot_mission_3-1.png`（5-2 黄昏水库彻底恢复正常黄昏剪影与雾霭亮度）
  - `docs/evidence/director-upgrade-20261211/test_service_actions/shot_service_actions_open_*.png`（四视口展开态，667×375 横屏 `#toast` 恢复紧凑单行）

---

## 第四部分：验证边界与后续建议
- **已由自动化 + 截图巡检证实**：构建与契约门禁、539 项纯逻辑测试、15 项浏览器专项（含 IHADSS 平显、0 视差、FPV→巡航、FARP 进度条、四视口机务面板、`NaN` 黑屏消除、音频通路/空间声像等）。
- **尚未覆盖（需实机或人工通玩验收）**：真机移动设备物理触控手感、物理 USB/蓝牙手柄长程联动、非 VSync 帧率锁定的纯 GPU 性能对比基准，以及无注入条件下的完整战役多章节自然通玩；网页最终视觉感官仍请用户在 Windows 侧打开 `docs/evidence/director-upgrade-20261211/` 截图或实机页面复核。
