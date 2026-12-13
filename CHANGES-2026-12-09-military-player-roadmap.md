# 2026-12-09 军事玩家路线图首期

## 路线决策

- 按玩家价值/实现成本/验收清晰度排序五个方向：失败任务复盘、任务准备战术取舍、任务间战役连续性、威胁交战反馈可读性、控制器与实体设备适配。完整差距与验收见 `docs/product-roadmap-military-player-2026-12-09.md`。
- 首期实现失败任务行动复盘。依据失败原因与现有运行时遥测呈现逐武器发射/命中、击毁类别、剩余目标、燃油、机体损伤、受击次数，并给出一条有证据的下一次建议。
- 只读展示；未改任务判定、评级、分数、战役进度、存档、敌方、武器或飞行逻辑。成功结算内容保留。

## 实现与验证

- 实现文件：`src/app/70-mission.js`、`src/styles/product.css`；纯测 driver/test 为 `tools/tests_pure/failure_mission_debrief_drive.js` 与 `tools/tests_pure/test_failure_mission_debrief.py`。
- 最终专项纯测集合及真实失败浏览器入口已完成；37 项纯测、run-08 真实页面证据和身份记录见下方最终回填。
- 本轮按用户要求不运行全量门禁；未提交、推送或打包。

## 最终负责人回填：首期限定范围完成

最终权威专项目录为 `artifacts/military-player/20261209/failure-review/run-08/`；保留 run-06 的 ResizeObserver 点击阻断失败原件及 run-07 中间版本。run-08 已在机损无有效记录边界合入后从同一专项入口重新执行，避免用中间版本结果代表最终代码。

| 检查 | 命令 | 最终结果 | 原始证据 |
|---|---|---|---|
| 定向纯测 | `uv run --with pytest pytest -q tools/tests_pure/test_failure_mission_debrief.py tools/tests_pure/test_product_reading.py tools/tests_pure/test_mission_ammo.py tools/tests_pure/test_mission_resolution.py` | 退出码 0；37 passed in 3.72s | `run-08/pure.log` |
| 构建 | `node build.mjs` | 退出码 0 | `run-08/build.log` |
| bundle 语法 | `node --check dist/app-check.mjs` | 退出码 0 | `run-08/commands.json` |
| 差异空白 | `git diff --check` | 退出码 0 | `run-08/diff-check.log` |
| 真实浏览器专项 | `uv run --with playwright python tools/tests/test_failure_mission_debrief.py` | 退出码 0；`RESULT PASS`；`ERRORS: none` | `run-08/browser.log`、`last_result.json`、`evidence.json` |

run-08 覆盖 fuel/ammo/timeout/damage 生产失败入口、机损无记录建议、limited-ammo 补给禁令、空优剩余敌机、完整报告展开与滚动、真实重玩点击、重试清理、成功结果隔离及冻结/存档/计分相关不变量。固定遥测是专项夹具，只用于核对显示与结算路径，不代表真实玩家战绩。失败场景 score 夹具为 0；本轮未动态展示非零击毁分保留，相关结论由失败路径未改动、既有钩子源码和调用/状态证据支持。

最终身份依据 `run-08/verification-manifest.json` 与 `commands.json`：9 个源码/构建对象身份核对匹配，27 张截图 SHA256 逐张匹配；`dist/index.html` 与 HTTP 响应体 SHA256 均为 `4e92f8db2e382c72b88ce02694725d999ff6cf7e29bbb3a26893aa8f464929f9`，`dist/app-check.mjs` bundle SHA256 为 `636f1104023ddec28986b152504eb7dcd8b82c49be75c79ae232a877a6002af1`。专项服务 PID 13288 与 8642 监听已停止。

独立最终审查 `.superpowers/sdd/failure-closeout-20261209/final-review.md` 的规格符合与代码质量结论均为 PASS，无 Critical/Important/Minor 发现。首期完成范围仅限本计划的定向验收；未运行全量门禁、完整浏览器套件、campaign 套件，也未做实体触屏/手柄、性能或玩家收益验证。第二至第五阶段仍是路线图与设计排期，不因首期完成自动启动编码；工作树保留原有 r9–r13 未提交改动，不提交、推送或打包。
