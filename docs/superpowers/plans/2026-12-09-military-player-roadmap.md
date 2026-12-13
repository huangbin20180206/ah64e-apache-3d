# 军事玩家失败任务复盘 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 完成首期失败复盘的限定实现与逐项证据收口，并为第二至第五阶段交付可执行的设计排期；后续编码需另行授权。

**Architecture:** 在 `src/app/70-mission.js` 读取失败时既有状态和只读统计，构造失败摘要，保留原失败完整内容及回调，不复用成功专属 `_appendDebrief()`。规则保持纯函数、样式在 `product.css`；另按负责人窄修授权将 `70-sessionui.js` 的阅读提示 observer 刷新合并到 rAF 并在 destroy 取消，不抑制错误或改变交互语义。

**Tech Stack:** 原生 JavaScript、现有 DOM/Three.js 应用、Node 驱动纯测试、Python pytest、Playwright 单项任务专项。

## Global Constraints

- 不运行全量门禁、完整浏览器套件或认证清单。
- 保留当前工作树中 r9–r13 的所有既有修改与失败原件。
- 不改评级、分数、解锁、任务成功/失败判据、战役存档结构、敌方AI、武器规则或飞行物理。
- 新建议只依赖可验证的本局指标；缺失值显示“—”或省略，不推测。
- DOM文本使用 `textContent`；保留失败原因、死亡分析、重试操作和完整战报。
- 定向测试通过后停止，不因方便扩大验证范围。
- 首期包含 `limited_ammo` 原失败原因补给文案修正及下文阅读提示调度窄修；不扩展成功战报。
- 首期另含已授权 `hasDamageRecord` 分支：有效日志才引导已记录来源，无日志只建议调整路线，不声称缺失方向，不改战斗数据。
- 保留 run-06 失败原件与 run-07 中间回验；最终 run-08 证据已由负责人回填。首期验收复选框仅在最终证据齐备后勾选，中间通过不覆盖后续变更。
- 保留文档落实期间只做静态审阅的历史边界；下文命令用于负责人批准的专项验证波次，不自动扩大范围或提交/推送。
- 第二、第三阶段已于2026-12-10按各自独立计划完成限定交付；第四、第五阶段仍仅设计/排期。不承诺工期或玩家收益。

---

## 文件结构与当前状态

| 文件 | 职责 | 状态口径 |
|---|---|---|
| `src/app/70-mission.js` | 失败建议、遥测、DOM、失败原因变体文案及摘要重组。 | 限定范围验收完成；最终源码身份见 run-08 manifest。 |
| `src/styles/product.css` | 指标层级、折行、窄屏布局。 | 已核对最终身份；本次未修改样式文件。 |
| `tools/tests_pure/failure_mission_debrief_drive.js`、`tools/tests_pure/test_failure_mission_debrief.py` | 抽取生产函数驱动建议/遥测/DOM 边界。 | 最终相关纯测集合共 37 项通过；生命周期另由浏览器专项覆盖。 |
| `tools/tests/test_failure_mission_debrief.py` | 真实任务入口、生产失败、实际展开/滚动/重试、截图/JSON、不变量。 | run-08 真实浏览器专项 PASS、错误为空；按 Python 脚本执行。 |
| `src/app/70-sessionui.js`、`tools/tests_pure/test_product_reading.py` | run-06 阅读提示调度阻断的已批准窄修与回归。 | 最终 run-08 回验通过；run-06 失败原件与 run-07 中间回验保留。 |
| 本计划、路线图、首期设计 | 范围、后续卡、验收口径。 | 首期状态已按最终证据回填；后续阶段仍未获编码授权。 |
| `CHANGES-2026-12-09-military-player-roadmap.md`、`.superpowers/sdd/failure-closeout-20261209/` | 最终命令与逐项收口账目。原始运行证据位于 `artifacts/military-player/20261209/failure-review/`。 | run-08 命令、身份、范围边界及独立审查均已记录。 |

所有命令从 `E:/ai_test/new_apache/apache_web-main` 执行。已有历史红测只能引用保留原件，不为补 TDD 记录伪造或重新制造失败。

## Task 1：首期复盘与建议的最终验收

**Files:** `src/app/70-mission.js`、`src/styles/product.css`、`tools/tests_pure/failure_mission_debrief_drive.js`、`tools/tests_pure/test_failure_mission_debrief.py`。

**Interfaces:** 消费 `missionAmmoUsed(m)`、`m.shotsBy/hitsBy/hitsTaken/_airKills`、`arcade.stats()`、`resources.state()`、`targets/rig`。`_failureMissionAdvice(reason, telemetry)` 接收 `hasDamageRecord` 并输出一句中文或空串；`_appendFailureDebrief(m, reason)` 根据真实日志确定记录存在与否，写 DOM 而不修改输入状态；`_presentMissionResult(m, options)` 仅把失败复盘提升到摘要，保留原节点监听器及原失败内容。接口细节以设计的“数据与建议规则”和最终生产签名为准。

- [x] Step 1：最终纯测与浏览器证据覆盖四类原因、机损有/无记录、受限弹药、空优剩余敌机、低样本/低命中率及缺失和边界遥测；受限弹药文案无返场补给冲突，无记录分支不虚构受击来源/方向。
- [x] Step 2：最终相关纯测集合退出码 0，37 passed in 3.72s；原 RED 与修复后 GREEN 原件均保留。

```powershell
uv run --with pytest pytest -q tools/tests_pure/test_failure_mission_debrief.py tools/tests_pure/test_mission_ammo.py tools/tests_pure/test_mission_resolution.py tools/tests_pure/test_product_reading.py
```

- [x] Step 3：最终独立审查确认遥测只读、玩家文本经 `textContent`、失败路径未进入成功战报、原报告与死亡/飞行快照和重试可访问，超时零/未知目标不推断。
- [x] Step 4：最终命令、原始结果、源码/产物身份及失败→修复→回验链已记录于变更记录与收口账目；本计划引用最终 run-08 结果。

## Task 2：阅读提示 ResizeObserver 窄修的验收

**Files:** `src/app/70-sessionui.js:createReadingHint()`、`tools/tests_pure/test_product_reading.py`。

**Trigger:** run-06 在 390 resize 并展开报告时产生未投递的 ResizeObserver 通知错误，模板错误遮罩拦截交互。同步 observer refresh 测量/写 hint 布局是本次批准修复的边界。

**Interfaces:** observer 通知仅安排一次 rAF；帧回调清挂起标识后调用原 `refresh()`；`destroy()` 标记销毁、disconnect 并取消挂起帧；销毁后的回调/refresh 不读写布局。保留现有 scroll、toggle、点击和提示含义，不屏蔽错误，不修改模板错误遮罩。

- [x] Step 1：调度回归确认 observer 不同步测量、同帧合并、后续帧可重排、destroy 取消且幂等，销毁后迟到通知无副作用。
- [x] Step 2：`test_product_reading.py` 纳入最终纯测集合；run-08 另行记录浏览器 errors 为空及真实点击结果。
- [x] Step 3：run-08 同入口重放 390 resize/展开/滚动/重试，无遮罩阻断且真实点击通过；run-06 与 run-07 原件保留。

## Task 3：构建、真实失败浏览器专项与结算不变量

**Files:** `tools/tests/test_failure_mission_debrief.py`、`tools/tests/pw_harness.py`（只读既有运行契约）、`dist/index.html`、`dist/app-check.mjs`、负责人收口账目。

**Interfaces:** harness 使用 `APACHE_TEST_URL/APACHE_TEST_PORT` 指向服务，`APACHE_TEST_OUT/APACHE_PW_RESULT` 分离运行原件；专项固定遥测但经生产任务/失败入口，JSON 标明夹具性质，截图与 JSON 同次采集。`test_mission.py` 原有成功/重置用例不能替代本失败专项。

- [x] Step 1：最终构建、bundle 语法及差异检查均退出码 0，输出保留于 run-08。

```powershell
node build.mjs
node --check dist/app-check.mjs
git diff --check
Get-FileHash -Algorithm SHA256 -LiteralPath 'dist/index.html','src/app/70-mission.js','src/app/70-sessionui.js','src/styles/product.css','tools/tests/test_failure_mission_debrief.py','tools/tests_pure/test_product_reading.py'
```

- [x] Step 2：run-08 确认专用服务返回本轮 dist；HTTP 响应体与 `dist/index.html` SHA256 相同，服务及监听已回收。

```powershell
python tools/serve_dist.py --port 8642 --root dist
```

- [x] Step 3：真实 Python 专项写入独立 `run-08`；脚本退出码 0、RESULT PASS、ERRORS none。

```powershell
$env:APACHE_TEST_PORT = '8642'
$env:APACHE_TEST_URL = 'http://localhost:8642/?nocine=1&nocut=1'
$env:APACHE_TEST_OUT = Join-Path (Get-Location) 'artifacts/military-player/20261209/failure-review/run-08'
$env:APACHE_PW_RESULT = Join-Path $env:APACHE_TEST_OUT 'last_result.json'
uv run --with playwright python tools/tests/test_failure_mission_debrief.py
```

预期：脚本退出 0，harness PASS，evidence JSON 的 HTTP/hash 与本轮 bundle 一致，所有专项断言成立；不可忽略 pageerror、console error、超时或模板遮罩。源码 identity 至少覆盖本次 mission/sessionui/CSS/测试，专项 JSON 没自动纳入的文件由上一步 hash 补齐。

- [x] Step 4：run-08 对照四类原因、机损无记录分支、受限弹药 fuel/ammo、空优、展开/滚读/重试及成功隔离；390×844、667×375 结论限于 Chromium 模拟视口，并与 run-06 场景回归。
- [x] Step 5：失败计分、成功评级、进度/解锁、存档、回调、只读及成功隔离逐项对照；本轮 score 夹具为 0，非零分保留不声称动态验证。

| 不变量 | 接口/结果 | 通过证据 |
|---|---|---|
| 冻结和重复失败 | `failMission()` 原 phase/done/frozen/failedReason；已冻结返回。 | 生产入口后状态、重复调用计数及无重复摘要。 |
| 失败计分 | `arcade.onMissionFailed()` 保留击毁分、完成奖励 0、原连击重置。 | 调用前后 score/统计；成功钩子未调用；原失败钩子一次。 |
| 成功评级/奖励 | `completeMission()` 的 grade 输入及 `arcade.onMissionDone()` 不变。 | `test_mission_ammo.py` 中成功 grade/progress/campaign 黄金上下文、任务判负专项与窄差异审查；不另跑整文件 campaign 套件。 |
| 解锁/进度 | 失败不调 `campaign.complete()/progress.record()`，原 clears/星级/最佳成绩/解锁不变。 | 真实关卡失败前后内存/序列化及接口计数；重复失败、重试路径。 |
| 存档键 | `ah64_campaign/ah64_progress/ah64_arcade_hi_<difficulty>/ah64_arcade_achv/ah64_arcade_achv_persist` 不新增失败写入或改格式。 | 指定键快照对照；无关 UI 偏好不误算。 |
| 回调/只读 | `operationUI.result(LVf,{failed:true})/onLevelResult(null)` 原顺序和参数；遥测读不改资源。 | 回调计数、状态快照、实际重试；差异审查。 |
| 成功隔离/原报告 | 成功无失败复盘，失败原原因/死亡/飞行快照保留，不调成功战报。 | 实际 DOM/展开/滚动证据、成功专项分支、源码路径。 |
| 阅读提示调度 | observer 合帧、destroy 取消，原交互保留。 | `test_product_reading.py` 和最终 run-08 resize/展开/滚动/点击回验；保留 run-07。 |

- [x] Step 6：最终命令、原始输出、源码/HTTP/bundle 身份、失败→修复→回验链、未执行范围与路线图状态均已回填；未自动进入第二阶段编码。

## 后续设计排期任务（第二阶段已获编码授权）

后续细节以路线图对应执行卡为负责人方案。2026-12-10用户先后授权第二、第三阶段按独立规格与计划编码，两阶段已完成各自限定验收；第四、第五阶段仍只产生设计与排期。不能从排期推断功能或通过结果。

### Task D2：两任务准备方案与实例契约

**Read:** `src/app/91-levels.js`（2-1/3-1）、`src/app/69-operations.js`、`src/app/70-mission.js`、`src/app/70-play.js`、`src/app/70-sortie.js`、`src/app/70-operationui.js`。
**Create:** `docs/superpowers/specs/2026-12-10-mission-preparation-decisions.md`、`docs/superpowers/plans/2026-12-10-mission-preparation.md`。
**Interfaces:** 现有 `HOST.operations.make(level)`、`startMission(variant,levelIdx,levelId)`、`applyVariantAmmo()/retryMission()`；输出方案 ID/参数→实例快照→部署/挂载应用契约，扩展处逐项标识。

- [x] 已核对两任务的目标、坦克数量、默认弹药、航线与补给/评级约束；形成两路线×两挂载方案表，补偿为每辆坦克+2发火箭（2-1为42发、3-1为44发）。
- [x] 已约定重试回默认并可重选、跨任务不继承、仅地面briefing且无过场可改、准备方案不写存档；规格包含两关×两路线×两载荷验收矩阵、武备偏好恢复与旧调用默认契约。
- [x] 独立规格/分任务计划完成最终复核，航路、返航高度、挂载/补给、简报/清理和专项命令已落实，规格/质量PASS，Critical/Important/Minor均0。
- [x] 编码及定向验收完成：48项纯测、run-09七stage PASS，真实地形八段航迹、四次补给及四视口交互通过；[账本](../../../.superpowers/sdd/2026-12-10-mission-preparation/delivery-evidence.md)分列静态估算/实际逻辑时间/夹具边界。

进入：首期收口及设计资料可读。成本 M，驱动配置/初始化/UI/隔离。设计产物：[规格](../specs/2026-12-10-mission-preparation-decisions.md)、[实施计划](2026-12-10-mission-preparation.md)。推荐方案实现、逐任务复审与定向验证均完成；动态路线/补给和UI结果已由独立计划及本期账本回填。第三阶段已另获授权，第四、第五阶段保持排期。

### Task D3：战役情报接续与兼容契约

**Read:** `src/app/91-levels.js`（3-1/3-2）、`src/app/70-mission.js`、`src/app/92-progress.js`、`src/app/90-campaign.js`、`src/app/70-operationui.js`、`src/app/70-play.js`。
**Create:** `docs/superpowers/specs/2026-12-10-campaign-continuity-decisions.md`、`docs/superpowers/plans/2026-12-10-campaign-continuity.md`。
**Interfaces:** `completeMission()/failMission()`、`progress.record()/rec()/isUnlocked()/nextOf()`；输出单一 progress 扩展、结果归约及只读情报消费契约。

- [x] 比较雷达压制后成功归队与未形成成功归队两类结果；列 3-2 已知/未知情报差异及其真实来源，不新增资源经济或解锁奖励。
- [x] 固定默认未知、生成/保存/消费/覆盖/清除、成功后失败不覆盖有效记录、重复结算不写档；旧档迁移、非法版本拒绝和原字段兼容均有用例。
- [x] 输出四类实施任务并按用户第三阶段启动指令编码；最终 43 项纯测、7 个浏览器分支通过，独立规格与质量终审通过。证据在 `artifacts/military-player/20261210/campaign-continuity/run-02/`。

进入：首期收口；如第二阶段扩展快照则复用，否则保持现有入口；设计通过。成本 L，驱动跨局生命周期和兼容。退出：两结果可重放、无未知情报泄露、旧档默认正确、重复/重试不刷取，证据矩阵覆盖解锁前后；不预填动态通过。

### Task D4：SAM/敌机反馈矩阵与优先级

**Read:** `src/app/84-samwar.js`、`src/app/87-enemyair.js`、`src/app/85-samvis.js`、`src/app/88-enemyvis.js`、`src/app/70-hud.js`、`src/app/18-audio.js`、`src/app/72-uibind.js`。
**Create:** `docs/superpowers/specs/2026-12-09-threat-feedback-decisions.md`、`docs/superpowers/plans/2026-12-09-threat-feedback.md`。
**Interfaces:** SAM/敌机只读 `state()` 经 HOST，输出状态→反馈/解除/音频去重/并发顺序表；不改敌方状态机。

- [ ] 为发现、锁定或跟踪、攻击、应对、解除逐条匹配真实状态/事件；敌机无导弹锁定则明确跟踪语义，缺失出口只设计只读扩展。
- [ ] 审查来袭武器→锁定/攻击→搜索优先级和同级稳定顺序，明确真实解除、任务结束/重试清理、音频事件与可听实证区别。
- [ ] 输出状态适配、HUD/音画、并发/解除、夹具/生产专项计划，附完整代码片段与命令；另获授权才实现。

进入：状态与反制事件可定位，矩阵通过；第二/三阶段不是硬前置。成本 M–L，驱动异构威胁/并发/音频/采证。退出：每条转移/解除可核对、无假安全、最高风险不丢、原命中规避基线有对照方案。

### Task D5：真实设备矩阵与控制缺口

**Read:** `src/app/50-controls.js`、`src/app/76-mobile.js`、`src/app/77-mobilefire.js`、`src/app/72-uibind.js`、`src/app/70-hud.js`、`src/styles/product.css`；实际可用设备清单。
**Create:** `docs/superpowers/specs/2026-12-09-control-device-matrix.md`、`docs/superpowers/plans/2026-12-09-control-device-validation.md`。
**Interfaces:** `HOST.keyBindings`、输入阻断及实际设备能力；输出动作→映射→按下/保持/释放/断连、支持/缺口、实机脚本契约。

- [ ] 固定桌面键鼠/一个实体触屏/一个实体标准手柄建议矩阵，记录可取得的型号、系统、浏览器、连接；没有设备的项明列未采证，不预设手柄适配存在。
- [ ] 按路线图动作清单映射输入，缺口形成可复现任务；确定每动作 3 次、连续保持 10 秒并释放、菜单/切换/失焦/断连各 3 次的脚本及输入记录。
- [ ] 输出必要映射、焦点/遮挡修复、实机运行、缺陷回验任务与完整代码/命令；若需新控制器系统先独立评审成本和范围，再申请编码授权。

进入：硬件实际可用、矩阵及修复设计通过；与第二至第四阶段可独立。成本 S–M，驱动映射缺口/浏览器/硬件/持续输入。退出：矩阵每关键动作有验收脚本，3/3 成功、无卡输入/菜单误开火/不可访问遮挡是拟议门槛，真实证据与模拟截图分列；未采证项不得标通过。

## 文档自审与交付口径

三份文档统一排序、成本口径、后续授权和证据状态；路线图承担阶段边界，本计划承担任务/接口/命令，设计承担首期规则和不变量。首期原失败报告保留，不承诺新增成功奖励/个人最佳报表；阅读提示仅按批准调度窄修。

文档落实历史波次仅做静态审阅，未运行测试/构建/浏览器；负责人实施与验证波次的最终证据已回填于路线图、设计及变更记录。实体设备、手柄、性能和玩家收益未专项采证；模拟视口/无新增依赖不能替代实机或性能通过。后续独立计划必须在对应设计输出后写实代码/测试，不将缺少产品规则包装成空占位步骤。
