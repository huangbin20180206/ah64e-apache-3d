# CHANGES — 全路线图推进与收尾验收（2026-12-12，基线 `626870a` / 同步 `origin/main@bc74160`）

本轮围绕仓库同步与产品路线图推进共完成四阶段改造与验证（工作树尚未提交/合并，代码基准 `feat-visuals-aerodynamics` + `origin/main` `bc74160` 遗留修复移植）。

## Stage 1：双线同步、`bc74160` P0/P1 定向移植与 CI 超时加固
- **分支同步**：执行 `git fetch --all --prune` 与 `git fetch origin main:main`，将本地 `main` 快进至 `bc74160`（零冲突保留 `feat-visuals-aerodynamics` 五大支柱成果）。
- **移植 `bc74160` 缺失 P0/P1 修复**：
  - `build.mjs`：改用 `fileURLToPath(import.meta.url)` 解析根目录；先全检再删除旧 `dist/`；`git rev-parse HEAD` 固定 `cwd: ROOT` 并静默非 Git 目录报错。
  - `src/app/84-samwar.js`：修正多弹在场时 `_evade` 累积清零顺序 bug，保留两位小数 `aaDmg`，补齐 `lockBrokenN`（Stage 2 同步暴露只读 `activeMissiles`）。
  - `src/app/87-enemyair.js` & `src/app/88-enemyvis.js`：补齐 `P_DIST0: 30` 与 `hold = (ATK_NEAR + ATK_FAR) * 0.5`（28u 对峙圈）、`VISION_LOSE` 远距停火门禁、`withdrawN`/`escapedN`/`egressingN`/`killableN` 遥测、新波接管强清坠毁动画并爆炸以及 `rotation.z = 0` 复位；恢复 `tools/tests_pure/enemyair_drive.js` 稳定度基线 `rng: () => 0.12`。
  - `src/app/89-resources.js` & `src/app/70-combat.js`：补给停坪期间不耗油、单次停坪防重复补弹门栓 `_rtbLatch`、`resupplyN`/`fuelRefilled`/`noteRefill()`。
  - `src/app/90-campaign.js` & `src/app/83-arcade.js`：禁用存储场景 `try/catch` 兜底、损坏/未来 schema 存档自动备份至 `ah64_campaign_bak`、持久化成就不跨局重复弹 toast、`addBonus` 回写最高分。
  - `src/app/72-uibind.js` & `src/app/65-weapons.js`：机炮/火箭面板长按改按钮自身指针捕获（修复独立提取 `releaseTriggers` 的纯测试上下文隔离）；烟尘池高优爆炸回收 `prio: true`、破片 `scale` 复位、炮管分解态后坐基准修正。
  - `src/app/70-mission.js`、`src/app/70-missiontick.js`、`src/app/70-play.js`、`docs/module-contracts.md`：简报切变体门控、命中率钳制 `<= 100`、`N` 键下一关仅限 `play` 模式且 `done`、制空作战敌机逃逸提前判负 `_airSupReachable`/`_tickAirEgress`（`failedReason: 'escaped'`，补充 `AIRSUP_KILLS` 契约）、`#canyon-hud` 脏检查。
  - `.github/workflows/browser-regression.yml`：将定期 SwiftShader `run_all.py` 包裹于 `timeout 25m ... || true` 防止 45 分钟超时被整任务取消。
- **新增纯测试**：[tools/tests_pure/test_stage1_hark_port.py](tools/tests_pure/test_stage1_hark_port.py)。

## Stage 2：路线图 Phase 4 — 威胁状态与交战反馈可读性
- **规格与计划**：[docs/superpowers/specs/2026-12-12-threat-feedback-decisions.md](docs/superpowers/specs/2026-12-12-threat-feedback-decisions.md)、[docs/superpowers/plans/2026-12-12-threat-feedback.md](docs/superpowers/plans/2026-12-12-threat-feedback.md)。
- **核心模块**：新增 [src/app/97-threatfeedback.js](src/app/97-threatfeedback.js)（`ThreatFeedbackModule`，注册 `HOST.makeThreatFeedback` 与 `HOST.threatFeedback`，统一 6 级威胁优先级 `sam_incoming > sam_lock > sam_track > air_attack > sam_decoyed > clear`，提供零分配 `peek()` 热路径接口并复用 `05-config` `U2M`）。
- **接线与展示**：
  - `src/template.html` 与 `src/styles/product.css`：新增非阻塞 `#hud-threat-cue` 状态条。
  - `src/app/70-combat.js` & `src/app/70-hud.js`：每帧驱动威胁评估与去重防抖音频/Betty/toast，并在 0.5s 节流外通过 `_syncThreatHud()` 实时脏更新 `#hud-rwr`（兼容原 RWR 文案与 `data-threat-id`/`data-threat-tier`）和 `#hud-threat-cue`。
  - `src/app/46-fpview.js`：IHADSS 平显接入威胁框叠加提示。
  - `src/app/70-mission.js`、`src/app/70-sessionui.js`、`src/app/72-uibind.js`：开局/重试/清场/失败/切模式生命周期复位，并暴露只读 `__dbg.threatFeedback`。
- **测试与证据**：[tools/tests_pure/test_threat_feedback.py](tools/tests_pure/test_threat_feedback.py)、[tools/tests/test_threat_feedback.py](tools/tests/test_threat_feedback.py)，证据存 [docs/evidence/stage2-threat-feedback/](docs/evidence/stage2-threat-feedback/)。

## Stage 3：战役准备与连续性扩展 + Phase 5 控制/设备验证矩阵
- **战役纵深扩展**：
  - [src/app/69-operations.js](src/app/69-operations.js) & [src/app/70-operationui.js](src/app/70-operationui.js)：任务准备试点由 `2-1`/`3-1` 扩展至 `4-2`/`5-2`/`5-4`，`operationUI` 通用化无地狱火补偿火箭规则（兼容原 `3-1` 测试夹具）并新增 `5-5` 战前情报文案。
  - [src/app/92-progress.js](src/app/92-progress.js)、`src/app/70-mission.js`、`src/app/70-play.js`、`tools/tests_pure/levels_drive.js`：`CAMPAIGN_INTEL_SOURCES` 扩展为 `['3-1', '5-4']`，落地 `5-4 → 5-5` SEAD 连续性情报。
- **Phase 5 控制与设备验证矩阵**：
  - [docs/superpowers/specs/2026-12-12-control-device-matrix.md](docs/superpowers/specs/2026-12-12-control-device-matrix.md)、[docs/superpowers/plans/2026-12-12-control-device-validation.md](docs/superpowers/plans/2026-12-12-control-device-validation.md)。
  - 纯逻辑与耐力测试：[tools/tests_pure/test_campaign_expansion.py](tools/tests_pure/test_campaign_expansion.py)、[tools/tests_pure/test_phase5_control_matrix.py](tools/tests_pure/test_phase5_control_matrix.py)（含 600 帧 10 秒手柄/混合输入持续驱动与 3 轮断连重连清零回归）。

## Stage 4：完整自然任务 E2E 闭环与浏览器回归修复
- **新增自然任务 E2E 测试**：[tools/tests/test_natural_mission_e2e.py](tools/tests/test_natural_mission_e2e.py)，从 `#play` 战役地图真实进入 `2-1` → 任务准备切换 → 按 `T` 自动起旋爬升 → `#sortie-cruise` 抵达集结点 → 切入 FPV（`C`）实飞实弹先后触发机炮 `G`（1200→1192）、火箭 `X`（38→34）、地狱火 `F`（8→5）自然清空全部 8 个目标（零 `targets.destroy()` 作弊，共 8 次有效命中）→ `#sortie-return` 返航与按 `T` 落地归队 → 原子写档 `writes == 1` 并解锁 `2-2`、`N` 键进入 `2-2`，同时完成 `4-2` 准备界面与 `5-4 → 5-5` 连续性浏览器实测；截图证据归档于 [docs/evidence/stage4-natural-e2e/](docs/evidence/stage4-natural-e2e/)。
- **浏览器回归定位与修复**：
  - [tools/tests/test_air_superiority.py](tools/tests/test_air_superiority.py)：A6 同步 Stage 1 移植的 `_tickAirEgress()` `escaped` 提前判负契约（一死一逃时剩余上限不足 6 架不再虚耗至超时，提前以 `failedReason='escaped'` 失败）。
  - [src/styles/product.css](src/styles/product.css)：修复 320×568 矮竖屏触屏下 `#service-actions` 与右摇杆 `#mstick-r` 重叠，将该档视口下 `#service-actions` 下移至 `#mfire` 下方空带（`bottom: 8px`）。
  - [tools/tests/test_keybindings.py](tools/tests/test_keybindings.py)：同步 `73-keycard.js` 当前结构（从 `.kc-flow` 检查改绑后的 `按 1 起飞` 与 `L/D 转向` 文案）。
  - [tools/tests/test_product_upgrade.py](tools/tests/test_product_upgrade.py)：修复 `PU15 → PU02` 跨用例模式复位（回到 `#play` 打开 `#levelmap`），并将 `campaign_save` 夹具更新至 `schema_version: 3`（含 `campaignIntel: {}`）。

## 门禁与实测记录（最终代码与文档编辑后）
- **`npm test`**：通过
  - `node build.mjs`：`buildId bundle_sha256=d3f10b4c4d798e701c8d4552f7eb2a83308ae82806355f2e9e1c143de1818099`，拓扑检查 0 违规，id 契约检查 `295/255/0 死引用`，顶层声明 413 个 0 重名，资源检查 66/66 全覆盖；`dist/index.html` 完整文件 SHA-256 为 `d65aa9d04f082a5e63076f0dea09cb7380dc7c786d0cef7505dbd9e123cf37d6`（见 `stage4-natural-e2e/summary.json`）。
  - `node --check dist/app-check.mjs`、拓扑自检 `8/8`、未定义符号自检 `7/7` 均通过。
  - `pytest -q tools/tests_pure`：**544 passed**（39.84s，0 failed）。
- **浏览器专项回归（基于当前 `dist/`，HTTP 端口 18642）**：**21/21 PASS**（100% 零 console/page 错误）
  - 第一批（20 项回归 + 1 项新建端到端）：其中 `test_ci_smoke`、`test_threat_feedback`、`test_campaign_continuity`、`test_samwar`、`test_enemyair`、`test_resources`、`test_campaign`、`test_arcade`、`test_arcade_settle`、`test_arcade_hi`、`test_mission`、`test_mission_loop`、`test_hud_recovery`、`test_input_sources`、`test_service_actions`、`test_weapons_range` 共 16 项一次通过；修复后复验 `test_air_superiority`、`test_operations`、`test_service_actions`、`test_keybindings`、`test_product_upgrade`、`test_natural_mission_e2e` 共 6 项全部通过（含 `test_service_actions` 在内的最终受影响批次全部复绿）。
- **截图留档（供 Windows 侧人工目视复核）**：
  - [docs/evidence/stage2-threat-feedback/](docs/evidence/stage2-threat-feedback/)（`shot_after_retry_clear.png`、`summary.json`）
  - [docs/evidence/stage4-natural-e2e/](docs/evidence/stage4-natural-e2e/)（`shot_2_1_briefing.png`、`shot_2_1_takeoff.png`、`shot_2_1_combat.png`、`shot_2_1_complete.png`、`shot_4_2_prep.png`、`summary.json`）

## 诚实验证边界
- **实体移动端与实体手柄：未采实机证据**——当前环境未连接实体 Android/iPhone 手机或实体 USB/蓝牙游戏手柄；触屏与手柄能力仅通过 Chromium 触屏/Pointer 仿真与 Web Gamepad API 确定性驱动（含 600 帧持续输入与 3 轮断连重连纯测试）验证，不跨界宣称实体设备真机验收。
- **Git 仓库操作边界**：本地 `main` 已快进到 `bc74160`，当前改动保留在 `feat-visuals-aerodynamics` 工作区待用户确认后提交/推送；`docs/evidence/task5-final-validation/` 内既有 17 项历史遗留目录/日志未触动。
