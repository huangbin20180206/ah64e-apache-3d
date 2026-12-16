# Sprint 5：新气象与可破坏连锁（2026-12-16）

> 主线仓库：`e:\ai_test\new_apache\apache_web-main`（基于 Sprint 4 本地未提交状态）
> 目标：扩展天气/预设置换体系（暴雨/雪原/穿云/照明弹/局内渐变），并加入三处环境可破坏设施与战术连锁，全部状态可在任务重置路径清零。

## 改动

### 一、新气象与演出
- `src/app/79-weather.js`：
  - 新增 **rain（暴雨）** 模式：固定 360 实例雨丝池 `this.rain`（`InstancedMesh` 单 draw，确定性初始化**不推进全局 rnd 序列**，守住 `test_weather_quality_budget` 的 280×8 随机调用断言）；雨丝竖直下落 24u/s + 风向斜移，出界回卷；雾乘数 ×2.2；`setQuality` 路径保持原样。
  - 新增 **snow（雪原）** 模式：雾乘数 ×1.8，`uSnow` 缓变 0→1（天空冷灰白压暗去饱和）。
  - 新增 `beginTransition(toKey, dur, onDone)` 局内天气渐变状态 `S5_WX_TRANS`：按 `dt/dur` 推进，完成自动调 `setWeather(to)` 并回调（晴→沙暴渐变用）。
  - `state()` 追加只读字段：`rainVisible / rainActive / fogMul / weatherT / transTarget / snow`（不改旧字段）。
- `src/app/20-scene.js`：天空 shader 增加 `uSnow` uniform 与雪原着色分支（冷灰白压暗）；新增 `uSnow: {value:0}` 默认值，既有预设字段未动。
- `src/app/15-terrain.js`：新增 `makeSnowGround()` 程序化雪原贴图（雪面 + 蓝灰阴影斑 + 风纹 + 冰晶闪点 + 法线），`TERRAINS.snow`（label 雪原、farTint、雾色、wash:'dust'）。
- `template.html`：天气行新增 `暴雨`（data-weather="rain"）与 `雪原`（data-weather="snow"）chip；地形行新增 `雪原`（data-terrain="snow"）chip（文案与 `TERRAINS.snow.label` 一致）。
- `src/app/72-uibind.js`：`HOST.beginWeatherTransition(fromKey, toKey, secs)` 天气渐变入口；`HOST._beginEnvTrend(to, secs)` / `HOST._tickEnvTrend(dt)` 局内时段渐变调度（黄昏→入夜 90s，完成后切 `night` 并 toast）。
- `src/app/70-loop.js`：每帧调用 `_tickEnvTrend(dt)`；新增 **穿云层** 演出 `S._cloudPass`——机体高度进入 28~38u 云带时按天气强弱临时加浓 `W.weatherFogMul`（至多 ×2.4），出带归零。
- `src/app/70-mission.js`：`_applyMissionTheme` 在 `env==='dusk'` 的关卡开局登记 90 秒后入夜渐变（非训练关）。
- **夜战缓降照明弹**：沿用既有 `70-nightops.js` 照明弹实现（挂伞 0.55u/s 缓降、25s 寿命、每局 4 发、`resetNightOps` 补满），本轮未改参数；已纳入 `70-start.js` 预热（`weather.rain` 本就在 `_warmupHiddenShaders` 列表）。
- 粒子复用与预算：雨丝 `InstancedMesh` 固定 360 容量、零每帧分配（只写预分配 `_rd`）；`test_weather_quality_budget` 仍通过（原 280 活跃实例逻辑未变）。

### 二、环境可破坏与战术连锁
- `src/app/99-chain.js`（新）：纯逻辑 `ChainModule` + `CHAIN_CFG`（HOST 工厂槽 `HOST.makeChain`）：
  - **供电站 power**（hp2，BASE_C 偏移 -28/-10 + 部署 offset 平移）：摧毁后 `samPowerMul()=0.45`，`70-combat.js:_tickSamwar` 将 `E.aaRate *= chainFx.samPowerMul()` → SAM 建锁/再装填响应变慢（削弱）。
  - **油库 oil**（hp1，偏移 +26/+6）：摧毁后 `_smokeT = 30` 秒浓烟遮蔽带；`smokeSunOcc(cam, sunDir)` 按与 `_smokeSunOcc` 同口径输出 0..0.8 遮蔽贡献，接入 `70-hud.js:_smokeSunOcc`（浓烟期间遮日/光晕/光柱/阳光按既有公式衰减）。
  - **桥梁 bridge**（hp2，偏移 +8/+30）：摧毁后 `convoyCut()=true`，`70-battlefield.js:_applyBattlefieldAction` 拦截 `targets.convoy` 动作并提示"桥梁已断——敌方增援车队无法通过"。
  - 命中入口：`rig.onBlast`（爆炸波及）调用 `chainFx.hitTest({x,y,z}, tier)`；`hitTest` 扣血/摧毁并排队 `killEvent`；`70-loop.js` 每帧 `chainFx.update(dt)` 并消费事件 toast（供电站毁 → Betty `ENEMY POWER DOWN`）。
  - **可重置**：`reset()` 恢复三设施 hp/alive、清浓烟计时与事件队列；已接入 `70-mission.js:resetScenarioState()`（startMission / retry / resetRange / 切模式共用清理路径）。`setOffset` 随任务部署偏移平移。
- `src/app/70-app.js`：新增全局 `chainFx`（契约 provides）。
- `src/app/70-start.js`：装配 `chainFx = HOST.makeChain({ baseCenter: BASE_C, offset })` 并暴露 `HOST.chain`；`rig.onBlast` 接入命中。
- `src/app/72-uibind.js`：`__dbg.chain` 只读遥测出口。
- 契约块：新增 `49-assist.js`（修正文件名）、`73-wheel.js`、`99-chain.js`；`70-app.js` provides 追加 `chainFx`，相关 70-* 与 `72-uibind.js` 的 depends 补齐；拓扑 0 违规。

## 验证

| 命令 | 结果 |
|---|---|
| `npm run check` | PASS（构建 + 语法 + 拓扑 0 违规 + 自测 + `check_manifest PASS: 119 entries`） |
| `uv run --offline --with pytest pytest -q tools/tests_pure` | **578/578 PASS**（原 575 + 新增 `test_sprint5_weather_chain.py` 3 项） |
| `shard_gate.py --workers 2 --only test_weather,test_weather_quality_budget,test_sprint4_controls,test_town,test_context_restore_quality,test_narrative_strike --skip-static` | **6/6 PASS**（含 `test_weather` 全链沙暴/雷暴、`test_weather_quality_budget` 预算 154↔280 活跃上传、`test_town`、`test_context_restore_quality`、`test_narrative_strike` 既有三设施打击链回归） |
| `shard_gate.py --workers 2 --only test_battlefield_lifecycle,test_battlefield_next,test_mission,test_mobile_mission,test_ci_smoke,test_gameplay_integrity,test_hud_recovery,test_mobile_drive --skip-static` | **7/8 PASS + 1 单跑 PASS**：`test_mobile_mission` 并发下失败，分片门自动单跑（isolated）**PASS**，判定为既有弱不稳定（与 `HANDOFF-2026-12-15-browser-gate.md` 记录一致），非本轮改动回归；`certification_valid=false` 子集运行，非全量认证 |

## 复审修正

- 天气 `none↔sand` 渐变现在按指定时长逐帧插值沙暴强度、雾、天空着色与沙尘透明度；直接切换会取消未完成渐变，避免旧目标覆盖。渐变 API 对不支持的跨天气类型返回 `false`。
- 黄昏→夜间趋势现在逐帧插值天空、光照、雾和曝光，结束时再完整应用夜间预设；用户手动切换环境会取消趋势。
- 每次任务开始时将供电站、油库和桥梁按部署偏移重置；桥梁损毁会同时拦截增援收拢与车队转移事件。

## 未做 / 已知限制
- **未做实机截图/目视验收**：雨丝/雪原/穿云/浓烟遮蔽/供电站与桥梁的视觉表现只经自动化数值断言，尚未生成 `shot_sprint5_*.jpg`。
- **浓烟烟柱视觉**：油库浓烟目前仅接入遮日光学遮蔽与 toast 播报，未额外新建独立烟柱粒子模型（复用既有残骸烟柱口径）。
- 雪原地形未纳入既有 `test_ci_smoke` 逐地形断言范围（新增 chip 不影响原四地形），未对其独立截图回归。
- 暗角/时段渐变仅覆盖 `dusk→night` 任务场景；"晴→沙暴"渐变已提供 `HOST.beginWeatherTransition` 接口与纯逻辑，但尚未在关卡脚本中自动触发。
- 穿云层为按高度的雾乘数演出（非体积云渲染）。
