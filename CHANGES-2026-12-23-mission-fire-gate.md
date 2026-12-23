# 2026-12-23：任务开始火控闩锁与 GPU 回归复测

## 修复

- `beginMission()` 将任务从 `briefing` 转为 `active` 后，立即清除上一帧运行循环留下的 `rig._fireBlocked`。
- `isFireBlocked()` 仍直接检查当前任务阶段和冻结状态，因此简报/结算期间仍不可发射；真实 held-input 不被清除。
- `test_campaign` 与 `test_weapon_feedback` 改为经过真实 `beginMission()` 入口启动任务。部署任务测试夹具先将飞行状态置为 `hover`，满足该入口的起飞门槛，不再先伪造 `phase='active'` 令入口提前返回。

## 根因

v5 增加的运行循环火控闩锁会在简报期间设为 `true`。两项浏览器测试先手动把 phase 改为 `active`，然后调用 `beginMission()`；后者因 phase 不再是 `briefing` 而直接返回，闩锁没有同步解除。机炮/火箭继续受闩锁阻挡，而地狱火走既有的任务阶段门控，所以表现为仅地狱火发射。

## 验证

- 首轮定向复测在只改测试夹具、尚未修复闩锁时，复现两项失败；据此确认生命周期根因。
- 修复后定向 GPU 浏览器回归：`test_campaign`、`test_weapon_feedback`，`2/2 PASS`；门禁内纯逻辑测试 `663 passed`。
- 定向运行仅用于诊断，`certification_valid=false`，不能代替最终干净 SHA 上的 122 项正式全量门禁。
- 最终全量 GPU 门禁与 4-3、5-5 无人机复测结果，以 `HANDOFF-2026-12-22-v5-merge-gpu.md` 更新记录和最终回复为准。

## 门禁回归稳定性

- `44e0c7d` 上一次正式 122 项 GPU 门禁为 `119/122 PASS`：`test_navlights`、`test_music_bus`、`test_battlefield_lifecycle` 失败；其中 `test_navlights` 失败点是截图像素差分 `d_red >= 0`，但测试注释已说明截图差分不稳定且只作参考。
- 在同一 SHA 上随后串行重跑这三个测试，结果 `3/3 PASS`；`test_music_bus` 的 brass RMS 与 `test_battlefield_lifecycle` 的熄灭残骸清理均通过。
- 移除 `test_navlights` 与自身注释矛盾的截图差分硬断言。beacon/strobe 的峰值遥测断言保留为稳定验收依据，截图差分继续打印并落图供诊断/人工复核。
- 该测试修正尚需在提交后的新 SHA 上完成正式 `122/122` 全量 GPU 门禁；子集结果不构成发布认证。

## 范围

没有修改无人机状态机、射击行为本身、输入释放协议或 Browser Preview 发行目标；没有执行 P1 真人试玩。
