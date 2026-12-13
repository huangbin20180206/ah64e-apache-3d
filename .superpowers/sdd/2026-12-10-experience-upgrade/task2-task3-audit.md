# Task 2 / Task 3 独立审计

审计范围：40c849a..c7165db（当前 HEAD c7165db），对照 brief、报告/复审、CHANGES、源码及现有证据。只读审查；本次未构建、未运行测试或浏览器。

## Verdicts

- **Task 2：代码审查通过；未发现当前 Critical/Important 功能缺陷。** 旧复审提出的 Important 1（limited_ammo 下 HF 离线操作建议不可执行，task2-review.md:11-18）已由 040fa57 修正：src/app/65-weapons.js:27-30 按任务变体显示不同操作建议；纯测覆盖无任务、standard、limited_ammo，并验证就绪查询不改弹药和门控（tools/tests_pure/test_weapon_feedback_contract.py:85-103）。发射就绪门控、节流和原终止分支事件见 src/app/65-weapons.js:7-48, 981-1025, 1064-1068, 1157-1167, 1201-1205, 1245-1256；事件接线见 src/app/70-start.js:260。既有动态证据在 docs/evidence/task2-evidence/run-04-weapon-final/result.json 和 docs/evidence/task2-evidence/run-02-hit-feedback/result.json。
- **Task 3：预算实现和定向功能证据符合 brief。** setQuality 依统一质量表映射、同预算幂等，且仅复制/上传活跃矩阵前缀（src/app/79-weather.js:76-97）；仅沙暴逐帧更新该矩阵（src/app/79-weather.js:136-141, 177-215）。构造及质量切换接线见 src/app/70-start.js:195、src/app/70-app.js:215-221。已有专项证据 docs/evidence/task3-evidence/run-01-budget/weather_quality_budget.json 记录低档154/280、高档280/280、上传2464/4480 floats、资源身份保持及 none/storm 无逐帧矩阵更新；证据仅限所列测项，本次未重跑。
- **Weather FPS：INCONCLUSIVE。** Brief 明确要求同条件前后采样（.superpowers/sdd/2026-12-10-experience-upgrade/task-3-brief.md:13-16）。现有 benchmark 有 baseline 三次样本、无 candidate（.superpowers/sdd/2026-12-10-experience-upgrade/weather-benchmark-report.md:40-52）；Task 3 报告也明确 candidate 性能采样未执行（.superpowers/sdd/2026-12-10-experience-upgrade/task3-report.md:3, 24-26）。当前仅能确认活跃实例数及其矩阵写入/上传工作量下降45%，不能声称 FPS、GPU 时间或整帧改善。

## Critical / Important findings

- **Important — Task 3 同条件性能证据缺失（验收缺口，不是代码缺陷）。** 缺少与 baseline 相同场景、设备、服务和采样脚本的 candidate 样本；因此 brief 第16行要求尚未满足，性能收益须保持 INCONCLUSIVE。现有记录支持的仅是 baseline 数据和实例工作量变化，不能据此做前后 FPS 比较。
- **Critical：0。Task 2 当前代码：无 Important 功能发现。** 但旧复审仍显示“暂不通过”并列出已修复项（.superpowers/sdd/2026-12-10-experience-upgrade/task2-review.md:5-18），需同步复审结论。

## 其他缺口

- limited_ammo 文案修补有纯测，但没有修补后的构建/浏览器验证；Task 2 报告明确注明 run-04 源码绑定是修补前版本（.superpowers/sdd/2026-12-10-experience-upgrade/task2-report.md:42-46；原绑定 docs/evidence/task2-evidence/run-04-weapon-final/source-dist-binding.json）。因此新操作文案尚无与当前 HEAD 绑定的浏览器可见性证据；既有真实发射、地形终止和 HUD 生命周期证据不受此缺项影响。
- 变更记录 CHANGES-2026-12-10-experience-upgrade.md:1-11 目前只有 Task 1 条目，Task 2/3 尚未记入；Task 3 报告第26行也注明待主代理补记。
- 性能基线说明已正确限定结论：只称实例工作量下降，不称 FPS 改善，且标注 candidate 尚未采样（docs/DEVICE-PERF-BASELINE-2026-12-10.md:17-21）。

## 当前整合复核更新（2026-12-11，HEAD f6f36d5）

本节保留上方针对 c7165db 的历史判断，并按新增证据更新其后续事项：

- **Task 2 浏览器证据已补齐。** `docs/evidence/task2-evidence/run-11-weapon-limited-hf/` 在当前完整 HEAD `f6f36d5b4d128224dd7e3a0e1fc03b80008786de` 下 PASS；生产 HUD 展示 `limited_ammo` HF 离线提示，三种武器的地形终止和统计/目标 HP 不变断言通过。94 项源码/产物/测试 SHA 前后相同。此项定向注入任务状态，不代表完整自然任务验收。
- **Task 3 同条件样本已补齐。** `docs/evidence/weather-20261211-samegpu-baseline/` 与 `weather-20261211-samegpu-weather-only-candidate/` 使用 RTX 4060 Laptop GPU、Chromium 151.0.7922.34、同一场景和采样脚本；候选仅叠加天气预算变更。两边各三次约 60 FPS，0.75 档候选活跃粒子 154/280。基线达到该设备下的功能对照要求，但受 60Hz 呈现上限影响没有观测到帧率增益，FPS/GPU/整帧收益仍为 `INCONCLUSIVE`。
- 上方“无 candidate”和“无修补后浏览器证据”只描述旧审计时点，已分别由上述同 GPU/weather-only 样本和 run-11 取代；旧失败/跨设备原件继续保留。
- 本次整合复核未发现需要改写 Task 2/3 生产语义的新问题；完整任务流程、实体设备和可量化 FPS 增益仍未由这些专项证据证明。
