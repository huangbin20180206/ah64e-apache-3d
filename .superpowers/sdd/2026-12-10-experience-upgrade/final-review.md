# 最终分支复审

【当前步骤】最终分支复审

【本步骤目标】只读核查体验升级分支 12b45e1..451038d，检查跨任务交互、证据与计划项；不运行测试、构建或浏览器。

【已完成内容】

核对基线 `12b45e167b3ae3544ffdd8768d3b644cb0e983f9` 是 `451038d38703a6fdd13763b1abce4eecf48d8064` 的祖先，范围共 9 个提交，分支为 `feat-visuals-aerodynamics`。基线到 HEAD 改动 36 个已跟踪文件；`15085f3..451038d` 的末段只包含服务入口长按键保护、对应专项断言和报告补记。已阅读设计、实施计划、任务报告/复审、变更记录、测试与 benchmark 代码、`scratch/task4-review-package-15085f3.txt` 及末段 diff。未执行测试、构建或浏览器。

## 发现

### Critical

无。静态审阅未发现 Task 1–4 之间已证实的生产代码回归；视觉身份、武器结果回调、天气矩阵预算及机务动作沿各自既有资源/业务入口接入。

### Important

1. **最终机务专项浏览器测试在新增触屏步骤前失败，当前末段功能缺少该轮浏览器验证。** `tools/tests/test_service_actions.py:144-151` 先把面板关闭，再运行 Enter 打开、Space 关闭，随后直接读取隐藏的 `#service-power` 按钮坐标；隐藏元素的 `bounding_box()` 为 `None`，`power_box['x']` 因此触发异常。当前留档 `docs/evidence/task4-service-actions/run-07-final/result.json` 明确为 `FAIL`，reason 为 `TypeError: 'NoneType' object is not subscriptable`，errors 为空。此处指向专项脚本顺序问题，不是已证实的产品故障；在重新打开面板或调整触屏步骤后需重跑专项。此前 run-04 的通过记录没有覆盖新加的入口长按断言。

2. **Task 3 FPS 前后采样不满足设计中的同设备、同产品范围条件，收益只能保持 `INCONCLUSIVE`。** 设计要求同设备、生产构建及相同场景条件（`docs/superpowers/specs/2026-12-10-experience-upgrade-design.md:31`）。baseline 记录在 `.superpowers/sdd/2026-12-10-experience-upgrade/weather-benchmark-report.md:44-50`，HEAD 为 `40c849a`、Intel Iris Xe；候选 `docs/evidence/weather-20261211T-candidate/samples.json` 记录 HEAD `15085f3`、NVIDIA RTX 4060 Laptop GPU。两次提交之间还加入 Task 2 武器/HUD 改动（`git log 40c849a..15085f3`），所以候选结果既有设备差异也有代码范围差异，不能归因于沙尘预算。变更记录目前正确写着 FPS 结论为 `INCONCLUSIVE`，但只提及 GPU 不同（`CHANGES-2026-12-10-experience-upgrade.md:7-10`）；应同时记录代码范围不一致。实例/矩阵工作量减少 45% 有专项依据，不能据此推出帧率提升。

3. **分支提交尚未包含本轮完整变更记录与计划/规格，交付状态不完整。** 当前 `git status --short` 显示 `CHANGES-2026-12-10-experience-upgrade.md` 已修改，设计、计划、Task 2/3/4 证据及 weather benchmark 脚本有未跟踪内容；`git show HEAD:CHANGES-2026-12-10-experience-upgrade.md` 仅包含 Task 1 与 Task 4 项，当前工作树新增的 Task 2/3 记录并未进入 HEAD。实施计划 `docs/superpowers/plans/2026-12-10-experience-upgrade.md:30-63` 中 Task 2–5 仍全为未勾选，Task 5 所列双重独立结论、整合证据与最终交付也未登记完成。提交前需整合并核实这些记录，避免把工作树证据当作分支已交付内容。

### Minor

1. **天气状态说明过期且与新候选样本冲突。** `.superpowers/sdd/2026-12-10-experience-upgrade/weather-benchmark-report.md:3,40` 仍称候选尚未运行；`docs/DEVICE-PERF-BASELINE-2026-12-10.md:21` 仍称候选采样未完成。工作树现已有 2026-12-11 candidate 数据。虽然该数据不能与 baseline 作 FPS 比较，但应更新状态并注明设备与源码范围差异；Task 3 报告 `.superpowers/sdd/2026-12-10-experience-upgrade/task3-report.md:3,26` 也需增补后续采样事实。

2. **部分任务证据仍有限定范围。** Task 2 对 `limited_ammo` 下 HF 离线操作文案的修补仅有纯测覆盖，实施报告明确说明没有修补后的浏览器验收（`.superpowers/sdd/2026-12-10-experience-upgrade/task2-report.md:42-46`）；最新 `run-05-weapon-final` 没有 source-dist binding，且其样本在展示模式下，不覆盖该任务变体。Task 4 独立复审也记录未验证真实任务布局与真实标签页隐藏/恢复（`.superpowers/sdd/2026-12-10-experience-upgrade/task-4-review-final.md:33-34`）。这些是明确的验收边界，不能扩写为已完成全场景验证。

【下一条执行步骤】先修复并重跑 Task 4 专项脚本；随后同步天气 benchmark/性能说明与变更记录，保持 FPS 结论为 `INCONCLUSIVE`；最后补齐计划状态并核实哪些规格、报告和证据需纳入交付提交。

## 当前功能分支整合复核（2026-12-11，HEAD f6f36d5）

本节更新上方对 `451038d` 的历史审查；其 findings 记录当时证据，不覆盖本次新增的运行结果。

- Task 4 旧 `run-07-final` 的脚本失败已由 `docs/evidence/task4-service-actions/run-08-final/` 覆盖；四个模拟视口全 PASS，旧失败原件保留。
- Task 2 `limited_ammo` HUD 提示与三武器真实地形终止已由当前 HEAD 的 `run-11-weapon-limited-hf` PASS，并有 94 项源码/产物/测试 SHA 绑定。
- Task 3 已补 RTX 4060 Laptop GPU 上仅天气预算差异的同场景三次对照。双方约 60 FPS；实例矩阵处理工作量减少 45%，但未测得 FPS、GPU 时间或整帧收益，结论保持 `INCONCLUSIVE`。
- Task 5 输入专项早期的菜单恢复步骤出现失败和超时。诊断表明测试发键时焦点仍在交接过程；对单一 `#btn-pause` 的等待后来也触发 `run-17` 超时，说明返回焦点依调用路径而异。专项现等待任一可接收驾驶按键的焦点目标稳定后再注入方向键，并记录事件路径；`run-19` 至 `run-21` 连续三次 PASS，96 项源码、构建输入、产物和测试哈希前后相同。未改生产输入逻辑。
- 当前复核没有发现新增的 Task 1–4 生产代码回归。完整自然任务/返航归队、真实标签页切换、实体触控/手柄和可量化帧率收益仍是未验证边界；未运行全量门禁。

**交付状态：** 本次定向构建、语法检查、相关纯测、输入专项和差异检查已通过；审查结论与关联证据随提交 `46ab696011250900a45aed03340501f1b3d80106` 保存。该提交已推送并成为 `origin/feat-visuals-aerodynamics` 的历史记录。
