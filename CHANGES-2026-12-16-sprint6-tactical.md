# Sprint 6：三大新任务玩法（2026-12-16）

> 主线仓库：`e:\ai_test\new_apache\apache_web-main`（基于 Sprint 5 本地未提交状态）
> 目标：新增车队护航、多人质协同撤离、低空雷达盲区突防三种任务变体，接入既有任务/战役/战报体系，生命周期全清零。

## 改动

### 1. 纯逻辑状态机 `src/app/10-tactical.js`（新）
- `TACTICAL_CFG` + `TacticalMission` 类，经 `HOST.makeTactical(variant, {offset})` 注册（零 THREE/零 DOM，可纯测）：
  - **convoy_escort 车队护航**：车队沿 110u 路线以 2.2u/s 前进（起点/终点随任务部署偏移平移）；每存活一个敌方目标持续消耗完好度 4/s；抵达终点且完好度 >0 = 成功；完好度归零 `failReason='convoy'`。三星：通关 / 完好度 ≥70% / 完好度 ≥90%。
  - **multi_rescue 多人质撤离**：3 名人质（分散坐标）；`rescueDelivered()` 逐人记数并推进到下一人；全部送抵 = 成功。三星：通关 / 用时 ≤180s / 用时 ≤120s。
  - **low_radar_run 低空雷达盲区突防**：雷达覆盖圈半径 55u；圈内离地 >8u 按 0.42/s 累积暴露、回到安全高度按 0.28/s 衰减；暴露 ≥1.0 `failReason='detected'`；抵达终点圈 = 成功。三星：零暴露通关 / 最大暴露 ≤0.5 / ≤0.2。
  - `reset()` 全量清零；`state()` 只读遥测；`stars()` 返回 `{stars, criteria}` 单一来源。

### 2. 任务/战役/战报接入
- `70-mission.js`：
  - 在 `MISSION_VARIANTS` 字面量块**之后**以属性挂载三个新变体（与既有 `endless` 同模式，避免破坏 `test_single_source`/`levels_drive` 对字面量块的解析）：`convoy_escort`（420s）、`multi_rescue`（420s）、`low_radar_run`（420s，`noAirStart:true, noAir:true`）。
  - `variantGoalMet` 优先读取 `m._tact.goalMet()`（不新增 case 键）；`startMission` / `setMissionVariant` 创建或清除 `tactFx`（`offset` 取部署偏移）；`multi_rescue` 初始把救援点放到第一名人质坐标。
  - 简报 `renderBriefing` 补目标行与玩法说明；结算 `completeMission` 的 `vExtra` 追加玩法特有字段（车队完好度 % / 人质送抵 N / N / 最大雷达暴露）与 **玩法三星** 条件明细；`failMission` 增加 `convoy` / `detected` 失败原因中文文案；`arcade.onMissionDone` 与 `career.recordSortieEnd` 传 `tactStars`。命中率仍走既有 `Math.min(100, Math.round(m.hits / shots * 100))` 钳制。
- `70-missiontick.js`：`_tickMission` 顶部按 `active` 相位推进 `tact.update(dt, env)`（`env` 复用 `_tactEnv` 零分配），`multi_rescue` 在 `rescue.state==='delivered'` 时调用 `tact.rescueDelivered()` 并把救援点移到下一名人质；新玩法失败即 `failMission(failReason)`、达成即 `completeMission()`；通用「全歼结算」与「弹药耗尽判负」分支排除 `_tact` 任务；车队遭攻击时给一次提示 toast。
- `70-app.js`：全局 `tactFx`（契约 provides）；`72-uibind.js`：`resetRange`/切模式清零 `tactFx`，`__dbg.tactical` 只读出口。
- `83-arcade.js`：`onMissionDone` 追加三星奖励 `tactStars × 150`（缺省 0 零变化，旧公式不变）。
- `98-career.js`：`stats` 新增 `tacticalClears` / `tacticalBestStars`（含 `_sanitize` 旧档兼容，缺省 0），`recordSortieEnd` 通关时累计计数与最佳星级。
- 契约块新增 `10-tactical.js`；`70-app.js` 增 `tactFx`、`70-mission.js` 增 `_placeRescue`，相关 depends 补齐，拓扑 0 违规。

### 3. 测试
- 纯测 `tools/tests_pure/test_sprint6_tactical.py`（4 项）：三个玩法状态机 + 三星/失败/重置 + 源码契约。
- 浏览器 E2E `tools/tests/test_sprint6_tactical.py`（已入 manifest，120 项）：三变体 chip/简报、车队护航真实推进至结算、命中率钳制 100%、3 人质依次送抵、盲区高空暴露失败 + 重试清零、切模式清零。

## 验证

| 命令 | 结果 |
|---|---|
| `npm run check` | PASS（拓扑 0 违规 + `check_manifest PASS: 120 entries`） |
| `uv run --offline --with pytest pytest -q tools/tests_pure` | **582/582 PASS**（578 + 新增 4 项） |
| `shard_gate.py --workers 1 --only test_sprint6_tactical --skip-static` | **PASS**（新增 E2E 全链通过） |
| `shard_gate.py --workers 2 --only test_challenge_variants,test_mission,test_career_playability,test_gameplay_integrity,test_hud_recovery,test_ci_smoke,test_sprint4_controls,test_sprint6_tactical --skip-static` | **8/8 PASS**（`certification_valid=false` 子集运行，非全量认证） |

## 未做 / 已知限制
- **未做实机截图/目视验收**（`shot_sprint6_*.jpg` 未生成）；车队/人质/雷达圈仅有状态机与 toast 提示，未新增 3D 车队模型或雷达扇区可视化（车队列沿用文字与战报进度表达，雷达圈用既有盲区规则提示）。
- 新玩法变体挂在 `MISSION_VARIANTS` 块外（仿 `endless`），**未加入 91-levels 关卡表与战役解锁链**（避免改动既有 18 关表与多项关卡计数断言）；入口为任务面板变体 chip，自由局可用、不入战役星级存档（`_tact.stars()` 在战报展示）。
- 多人质撤离复用单一 `rescue` 对象（逐人重新部署），同一时刻仅 1 名地面人质可见；未做多人质同时可见模型。
- 车队完好度仅受"存活敌方目标数"简单线性消耗，未做伏兵位置/距离细分；低空盲区未与既有 `canyon` 雷达暴露系统合并。
