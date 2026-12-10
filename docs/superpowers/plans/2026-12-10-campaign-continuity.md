# 任务间战役连续性实施计划

> **执行说明：** 按任务顺序实现并逐项跑定向验证；仓库已有其他未提交改动，不提交、不推送、不打包。

**Goal:** 在 `3-1 → 3-2` 之间持久记录经成功归队确认的 SEAD 结果，并在已解锁的 3-2 地图预览与简报中一致呈现已知或未知情报。

**Architecture:** `92-progress.js` 独占战役连续性事实并将旧 schema 2 迁移到 schema 3。`70-mission.js` 只在成功冻结结算时从真实 narrative/SAM 状态取证并与 progress.record 原子记档；`70-play.js` 与 `70-mission.js` 将同一只读快照传给 `70-operationui.js`，由一处文案 helper 生成预览和简报内容。

**Tech Stack:** 原生 JavaScript、当前 localStorage 抽象、Node 源码驱动纯测、Python/Playwright 单项浏览器专项。

**Spec:** [第三阶段规格](../specs/2026-12-10-campaign-continuity-decisions.md)。

## 全局约束

- 仅试点 `3-1 压制防空 → 3-2 制空作战`。
- 仅 `completeMission()` 成功归队且 `narrative.state().radarAlive === false`、SAM 存在且 `alive === false` 时写入 `{ version: 1, radarSuppressed: true }`。
- 未知状态不推断；失败/取消/重试不写或覆盖旧确认。
- 情报只写入现有 `ah64_progress` schema 3；schema 2 升级保留原字段，旧 `ah64_campaign` v1 迁移仍兼容。
- 3-2 情报只读既有进度；未解锁预览不消费、不展示；地图预览和简报复用同一文案 helper。
- 不改 `90-campaign` 评分、任务/解锁规则、敌方、武器、目标、奖励或飞行物理。
- 只跑计划列出的定向检查，不运行 `tools/run_tests.ps1`、全仓 pytest、`npm test`、`npm run check` 或全量浏览器清单。

## 文件与职责

| 文件 | 职责 |
|---|---|
| `src/app/92-progress.js` | schema 3、schema 2/v1 迁移、严格 sanitize、intel getter 与同事务记录 |
| `src/app/70-start.js` | 更新 progress schema 注释 |
| `src/app/72-uibind.js` | 同步既有 progress 调试接口的版本注释 |
| `src/app/70-mission.js` | 成功结算时核验 3-1 真实 SEAD 事实；向 briefing 传已解锁 3-2 情报 |
| `src/app/70-play.js` | 3-2 preview 只在已解锁时读取进度情报 |
| `src/app/70-operationui.js` | 单一情报文案 helper，供 preview/briefing 复用 |
| `src/styles/product.css` | 新情报块的低干扰、可读状态样式 |
| `tools/tests_pure/levels_drive.js`、`test_levels.py` | schema、迁移、sanitize、同事务持久化和往返纯测 |
| `tools/tests/test_campaign_continuity.py` | 真实 3-1→3-2 浏览器流程、失败/重试、锁定与展示一致性 |
| `docs/module-contracts.md` | 更新 `92-progress` 对外接口与 schema 契约 |

## Task 1：progress schema 3 与兼容迁移

**接口：** `campaignIntel(sourceLevelId)` 返回防御性复制的已知记录或 `null`；`record(id, grade, score, ctx, diff, continuityResult)` 只接受 3-1 的确认结果，和本次关卡记录一同调用一次 `_persist()`。

- [x] 在 `tools/tests_pure/levels_drive.js` 添加 schema 2→3 用例：星级、成绩、清除数、解锁覆盖和 `allUnlocked` 保留，情报缺省为 `null`，序列化后为 v3。
- [x] 增加 v3 strict sanitize、情报导出/导入/reload、无效字段变未知、reset 清除、已有 v1 迁移无情报断言。
- [x] 修改 `92-progress.js`：`PROGRESS_SCHEMA=3`；fresh 档含空 `campaignIntel`；仅接受来源为 `3-1`、`version===1`、`radarSuppressed===true` 的值。
- [x] 新增 `migrateV2(raw)`，复用 schema 3 sanitize 并默认空情报；加载 v2 后迁移写回，导入 v2 也升级；未来 schema 仍不能被误当成功档。
- [x] 给 `record()` 增加可选末参数；满足来源和事实校验时，在原有 levels 更新及 `_persist()` 前写入同一 `_mem.campaignIntel`。不满足时保留旧 intel。
- [x] 扩展 `test_levels.py` 对应断言；运行 `uv run --with pytest pytest -q tools/tests_pure/test_levels.py`，预期所有关卡/存档断言通过。

## Task 2：成功归队时采集真实 3-1 结果

**接口：** `70-mission.js` 内部 `missionContinuityResult(m)` 返回 `{ version: 1, radarSuppressed: true }` 或 `null`；不暴露运行时第二事实源。

- [x] 写窄回归用例或扩展浏览器专项，先确认失败路径执行后 `progress.save_data.campaignIntel` 与结算前深相等。
- [x] 在 `70-mission.js` 定义 helper：仅 `m.levelId==='3-1' && m.variant==='sead_strike'` 且 `narrative.state()` 有效，`radarAlive===false` 且 `strikes` 中 `key==='sam' && alive===false` 时返回确认对象。不得用 `_seadObjectiveDone()` 的“无 narrative 即兼容通过”回退作为情报证据。
- [x] 把 helper 输出作为 `progress.record(..., m.difficulty, missionContinuityResult(m))` 的末参数；调用位置保持在成功 `completeMission()`，失败函数不触碰 progress。
- [x] 在失败后、成功后、重复调用 `completeMission()` 的真实任务流断言情报、clears 和存档写入次数。

## Task 3：3-2 预览与简报统一消费情报

**接口：** `operationUI.briefing(..., effectiveAmmo, campaignIntel)` 和 `operationUI.preview(box, level, record, campaignIntel)`；仅 `undefined` 表示“未授权消费/不显示”，`null` 表示“允许消费但记录未知”。

- [x] 在 `70-play.js` 调用预览时仅当 `level.id==='3-2' && unlocked` 读取 `progress.campaignIntel('3-1')`；其他情况传 `undefined`。
- [x] 在 `70-mission.js:renderBriefing()` 使用同一解锁门禁读取情报并传给 `operationUI.briefing()`。
- [x] 在 `70-operationui.js` 新增唯一 helper：3-2 + `undefined` 返回空节点；已知记录显示规格中的已知文案；`null` 或非法记录显示规格中的未知文案。preview 与 briefing 均调用它。
- [x] 在 `product.css` 为确认/未知状态增加紧凑边框和状态色；颜色不作为唯一信息载体，文案明确表达状态。
- [x] 给真实 DOM/browser 专项断言：预览与简报 `textContent` 逐字相等；锁定 3-2 不出现 `.campaign-intel`；成功情报没有“已无威胁”等超出事实的表述。

## Task 4：浏览器闭环与最终窄验证

- [x] 新增 `tools/tests/test_campaign_continuity.py`，使用现有 `pw_harness` 单项入口和 `?launch=1&nocine=1&nocut=1`。
- [x] 分支 A：新档/allUnlocked 下无 intel，显示未知；3-1 摧毁雷达/SAM/全部目标，真实返航成功，确认 schema3 已写档，再通过地图启动 3-2，预览与 briefing 显示同一已知文案。
- [x] 分支 B：清空到无 intel 的新档，实际启动 3-1 后失败，断言 `ah64_progress` 只保留原进度且不出现 intel；在 allUnlocked 演练入口打开 3-2，预览与 briefing 均显示未知。
- [x] 分支 C：先在分支 A 成功归队，再重玩 3-1 并失败，确认旧确认保留；浏览器持续 tick 不重复写档，源码驱动纯测直接调用冻结 mission 的 complete 也保持任务与存档不变。
- [x] 加载一份 schema2 档，确认自动迁移为 schema3，旧星级/解锁不变，3-2 显示未知。
- [x] 执行：`uv run --with pytest pytest -q tools/tests_pure/test_levels.py tools/tests_pure/test_mission_ammo.py tools/tests_pure/test_failure_mission_debrief.py`；`uv run --with playwright python tools/tests/test_campaign_continuity.py`；`node build.mjs`；`node --check dist/app-check.mjs`；`git diff --check`。
- [x] 核对阶段三增量只覆盖所需源码、UI、定向测试、规格/计划/契约与路线图状态；保留工作树原有的其他阶段改动，记录真实输出和未覆盖边界，不宣称全量门禁通过。

## 最终执行结果（2026-12-10）

Task 1–4 均完成。最终证据目录为 `artifacts/military-player/20261210/campaign-continuity/run-02/`，独立终审在 `artifacts/military-player/campaign-continuity/final-review.md`，玩家变化与兼容边界见仓库根目录 `CHANGES-2026-12-10-campaign-continuity.md`。

- 关联纯测 43 passed in 2.26s；构建、bundle 语法、差异检查退出码均为 0。
- 浏览器 7 分支 PASS，errors=[]；已知情报地图预览和简报截图已查看。HTTP 与本地 dist/index.html SHA256 同为 `fe88a619d4ef78290cd176734b76094edc539c10c4dfe2aafed38a5b2324ecae`。
- 验收期间 15 个文件身份一致，独立规格与代码质量终审通过，无未闭合发现；服务关闭后端口监听与 Playwright 浏览器进程均为 0。
- 两处未来版本漏洞分别在手动导入和旧键自动迁移入口复现并修复，均以生产源码回归用例保护；有效 v1/无版本/v2/v3 兼容保持。采集函数 16 个严格输入边界及冻结 completeMission 直接重复调用均通过。
- 浏览器输入是隔离存档、设施命中与固定机位夹具；成功判定、稳定归队及持久化走生产路径。本次不证明玩家实飞、实体设备、性能或战术收益。
- run-01 保留为最后迁移守卫加入前的候选；最终以 run-02 为准。收尾只回填文档与任务账本，不改源码、测试或 dist，不运行全量门禁，不提交、推送或打包。
