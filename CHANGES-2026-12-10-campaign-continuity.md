# 2026-12-10 第三阶段：任务间战役连续性

状态：实现、定向验收与独立终审完成。范围为 `3-1 压制防空 → 3-2 制空作战`。

## 玩家可见变化

- 3-1 中实际摧毁雷达站与防空发射车，并成功稳定归队后，保存已确认的压制结果。目标已清但尚未归队时，不提前保存或解锁。
- 已解锁 3-2 的战役地图预览和任务简报展示同一段接续情报。没有可验证记录时明确显示未知，不由旧星级或演练全解锁推导成功事实。
- 重玩失败与重试保留先前确认的战果；刷新、导出/导入与重新进入地图继续使用同一记录。未解锁 3-2 不读取、不显示情报，也无法从直接入口开始。

## 设计与实现

规格：[阶段三规格](docs/superpowers/specs/2026-12-10-campaign-continuity-decisions.md)。任务书：[实施计划](docs/superpowers/plans/2026-12-10-campaign-continuity.md)。

`92-progress.js` 是唯一持久事实源，沿用 `ah64_progress` 并升至 schema 3，接续情报形状为 `campaignIntel: { '3-1': { version: 1, radarSuppressed: true } }`。schema 2 迁移保留关卡记录和原解锁字段，情报默认未知；真正 v1 和历史无版本旧 campaign 档仍可迁移。重置同时清除情报与进度。

`70-mission.js` 的 `missionContinuityResult()` 仅从真实 narrative 状态核实严格布尔结果，在原成功归队结算中把情报作为末参数交给 `progress.record()`，与本次关卡成绩同一次保存。失败入口不写入进度。`70-play.js` 和 `70-mission.js` 先检查 3-2 解锁，再把快照传给 `70-operationui.js` 的统一文案 helper；`product.css` 提供文字与状态色双重标识。

## 审查中修复的边界

1. 导入未来版本且带数组 `levels` 时，原 fallback 会误按 v1 接受并覆盖有效档。先复现 RED（1 failed / 14 passed），再限制导入版本；非法导入返回 false，内存和持久档不变且写入次数为 0。合法 v1、无版本旧档、v2、v3 往返保持兼容。
2. 无当前进度档时，旧 `ah64_campaign` 的未来版本仍可能经自动加载迁成战果。先复现 RED（1 failed / 17 passed），再在 `migrateV1()` 共享入口增加版本校验；错误版本不授予星级、成绩或解锁，原旧键保留。没有改动 `90-campaign.js`。
3. 纯测直接执行生产情报采集函数的 16 个输入样例，覆盖观察器缺失、抛错、缺 SAM、非法类型与错误任务；直接执行生产 `completeMission()` 对冻结 done/failed 各重复调用两次，确认任务不变且无写档。

## 定向验证

最终候选原件目录：`artifacts/military-player/20261210/campaign-continuity/run-02/`。run-01 是旧键迁移守卫加入前的候选，保留用于审计，不替代最终结果。

```powershell
uv run --with pytest pytest -q tools/tests_pure/test_levels.py tools/tests_pure/test_mission_ammo.py tools/tests_pure/test_failure_mission_debrief.py
node build.mjs
node --check dist/app-check.mjs
git diff --check
uv run --with playwright python tools/tests/test_campaign_continuity.py
```

- 最终关联纯测：43 passed in 2.26s，退出码 0。
- 构建、bundle 语法、差异空白检查：均退出码 0；279 个模板 id、243 个代码引用、0 个死引用。
- 最终单项浏览器结果：7 个分支全部 PASS，退出码 0，`errors=[]`；覆盖未知同源展示、失败/重试、真实 SEAD 稳定归队单次保存、刷新后的确认情报、成功后失败保留、schema 2 迁移、锁定预览与直链门禁。地图预览和简报两张截图已由负责人查看。
- 独立规格与代码质量终审：均通过，无未闭合发现；见 [终审报告](artifacts/military-player/campaign-continuity/final-review.md)。
- 浏览器前后 15 个代码/测试/规格/产物身份一致；HTTP 与本地 `dist/index.html` SHA256 同为 `fe88a619d4ef78290cd176734b76094edc539c10c4dfe2aafed38a5b2324ecae`。构建内部 bundle 标识为 `72a87eb043d52ee37a278dd2f934b063d5f41adc977fcf94125c602589c6004f`，两者口径不同。
- 服务关闭后 8642 监听为 0，Playwright 浏览器进程为 0。随后仅回填交付文档与计划状态，源码、测试和 dist 不再修改。

| 验收点 | 证据 |
|---|---|
| 旧档迁移、非法版本拒绝、情报往返与重置 | `tools/tests_pure/test_levels.py`、run-02/pure.log |
| 缺失/异常观察器不伪造、冻结结算不重复写入 | 生产源码采集与 completeMission 直接执行用例 |
| 成功归队前零写、归队后一笔记录同时含成绩与情报 | run-02/campaign-continuity.json 的 real-sead-return-atomic-save |
| 已知/未知展示同源、失败保留、迁移与门禁 | run-02/browser.log、browser-result.json 与两张截图 |
| 同一候选与执行清理 | run-02/identity-before.json、identity-after.json、verification.json、browser-cleanup.json |

## 证明范围

浏览器专项使用隔离存档、设施命中接口及固定机位输入，经生产 tick、稳定归队门禁和成功结算保存；不把输入夹具当作玩家手飞、实体设备或战术收益证明。本阶段不改变敌方布场、飞行物理、目标、武器、计分、奖励和原解锁规则。

按用户要求未运行全量门禁。根据后续提交授权，本次入库包含阶段三与相关前序阶段已实现的代码、测试和交付文档；原始截图与运行日志保留本地。本文的验收范围仍仅为阶段三增量。
