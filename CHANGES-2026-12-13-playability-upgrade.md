# AH-64E 单机可玩性总监升级记录 · 2026-12-13

## 升级目标与四大支柱

围绕「长线成长驱动、高周目策略深度、无尽模式重做与战斗爽感反馈」四个核心方向推进单机可玩性，同时严格保持未配置/新存档状态下全部既有数值、星级、难度与拓扑/DOM 契约零漂移。

### 1. 飞行员生涯、军衔晋升与战区改装系统
- **新增纯逻辑模块** [98-career.js](src/app/98-career.js)：注册 `HOST.makeCareer` / `HOST.career`，使用独立持久化键 `ah64_career_v1`（不动既有的 `ah64_progress` v3 与 `ah64_campaign` v1），具备完整损坏容错与内存降级路径。
- **6 阶军衔晋升**（`见习飞行员 I` → `守护者传奇 VI`）：由战役累计星数与无尽最高波次共同推进积分。
- **6 件可解锁战区改装件**（随战役星数解锁，开启演练特权时同步开放试装，最多同时装备 2 项）：
  1. `外挂副油箱`（6★）：燃油消耗 -20%
  2. `扩容干扰弹舱`（12★）：干扰弹 +4 发 · 冷却 -20%
  3. `钛合金座舱装甲`（18★）：机体与子系统承伤 -15%
  4. `长弓火控校准`（24★）：武器散布惩罚 -25% · 卡壳风险 -35%
  5. `野战快修套件`（30★）：FARP 补给耗时 1.8s · 额外修复结构 +3
  6. `连击增幅火控`（36★）：连击窗口 +3s · 连击封顶 ×2.05
- **永久战绩与勋章墙**：持久化总出击/通关/击毁/空战击落/雷达摧毁/最高连击/无尽最佳波次与最高分，以及 10 项永久成就勋章并集。

### 2. 可叠加战术挑战协议（高风险换高分）
- 在 `98-career.js` 定义并在战役地图工作台 [70-play.js](src/app/70-play.js) 挂载 4 项可选协议，出击时写入 `S._mission._careerMods` 快照冻结：
  - `铁人协议`：禁中途 FARP 补给，得分 `×1.25`
  - `夜间突防`：强制夜战光照作战，得分 `×1.20`
  - `高压防空`：敌军开火频率 `×1.25`，得分 `×1.30`
  - `高危突击`：受击伤害 `×1.35`，得分 `×1.35`（多项叠加得分上限 `×2.60`）

### 3. 无尽生存模式纵深重做
- **6 套确定性波次主题轮换**（[98-career.js](src/app/98-career.js) + [70-missiontick.js](src/app/70-missiontick.js)）：`前沿侦察` → `装甲突击` → `黄昏猎杀` → `沙暴突袭` → `夜幕雷暴` → `王牌围剿`，自动同步昼夜/天气氛围与击毁赏金倍率，并实时刷新任务进度面板与历史最佳记录。
- **清波非阻塞战术空投三选一**（[70-hud.js](src/app/70-hud.js) `#endless-drop-bar`）：每次清波弹出不打断驾驶与视角的三选一支援卡（`紧急弹油空投` / `野战抢修无人机` / `战区火控超频`），点击即生效。

### 4. 战斗爽感与“再来一局”闭环
- **实时连击动量条**（[83-arcade.js](src/app/83-arcade.js) `comboStatus()` + [70-hud.js](src/app/70-hud.js) `#hud-combo-meter`）：连击 ≥2 时展示实时倍数与 GPU 缩放衰减进度条；连击 ≥5 时切换金色高亮并提示「保档已激活」。
- **三星差距指引与生涯战报**（[70-mission.js](src/app/70-mission.js)）：1★/2★ 通关时在结算卡直接列出距离 3★ 的具体差距（评级门槛 + 未完成附加目标），并总结当前军衔、本局改装/协议配置及新解锁永久勋章。

## 模块与契约变动
- 新增：[98-career.js](src/app/98-career.js)、[test_career_playability.py](tools/tests_pure/test_career_playability.py)、[test_career_playability.py](tools/tests/test_career_playability.py)
- 接线调整：[83-arcade.js](src/app/83-arcade.js)、[84-samwar.js](src/app/84-samwar.js)、[86-damage.js](src/app/86-damage.js)、[89-resources.js](src/app/89-resources.js)、[70-start.js](src/app/70-start.js)、[70-combat.js](src/app/70-combat.js)、[70-mission.js](src/app/70-mission.js)、[70-missiontick.js](src/app/70-missiontick.js)、[70-sortie.js](src/app/70-sortie.js)、[70-hud.js](src/app/70-hud.js)、[70-play.js](src/app/70-play.js)、[72-uibind.js](src/app/72-uibind.js)、[product.css](src/styles/product.css)、[module-contracts.md](docs/module-contracts.md)

## 验证结果
1. **构建与静态契约**（`npm test`）：
   - 拓扑检查 0 违规；DOM ID 契约 300 定义 / 258 引用 / 0 死引用；顶层声明 417 个 / 0 重名；`dist/app-check.mjs` 语法检查与自测（8/8、7/7）全绿。
   - 纯逻辑测试 `uv run --with pytest pytest -q tools/tests_pure`：**546 passed**（44.16s）。
2. **浏览器端到端回归与截图验收**（`http://127.0.0.1:18645`，`dist/` 打包产物）：
   - [test_career_playability.py](tools/tests/test_career_playability.py)：**PASS**（`ERRORS: none`），4 张截图及实测摘要落盘于 [docs/evidence/director-playability-2026-12-13/](docs/evidence/director-playability-2026-12-13/)。
   - 核心及受影响既有浏览器回归（`test_ci_smoke`、`test_arcade`、`test_arcade_hi`、`test_arcade_settle`、`test_product_upgrade`、`test_challenge_variants`、`test_battlefield_next`、`test_damage`、`test_resources`、`test_threat_feedback`、`test_campaign_continuity`、`test_mission_preparation`、`test_natural_mission_e2e`）：**13/13 PASS**（`TOTAL_FAILS=0`、`ERRORS: none`）。
3. **验收边界**：无桌面截图视觉审核权限，所有 `.jpg` 截图已落盘供人工目视复核；未采实体移动端与实体手柄数据。
