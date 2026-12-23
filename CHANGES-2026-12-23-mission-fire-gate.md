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

## 范围

没有修改无人机状态机、射击行为本身、输入释放协议或 Browser Preview 发行目标；没有执行 P1 真人试玩。
