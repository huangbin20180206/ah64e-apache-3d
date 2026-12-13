# 第五阶段：控制与设备适配验证计划

**Spec:** [控制与设备矩阵](../specs/2026-12-12-control-device-matrix.md)。

## 验证包

1. **手柄与多源输入纯逻辑长程验证（`tools/tests_pure/test_phase5_control_matrix.py`）**：
   - `GamepadModel` 连续 600 帧（10s @ 60Hz）持续斜向推杆 + 按住 `X/Y`：轴值稳定、仅首帧发边沿意图、`held` 连续 600 帧保持为真。
   - 第 601 帧全释放：立即归零与解除扳机，无卡输入。
   - 连续 3 轮「按住断连 → 按住重连」：未松手重连期保持锁定（`armed === false`, `held === false`, `axes === 0`），全部松手回中后重新武装。
   - `HOST.makeHeldInputs` 多源并发：模拟 `keyboard`、`gamepad`、`touch`、`panel` 四路并发与单源释放，以及 `blur`/暂停 `clear()` 统一清场。
2. **四视口模拟触屏与焦点交接验证（既有浏览器专项）**：
   - `tools/tests/test_service_actions.py`、`tools/tests/test_input_sources.py`、`tools/tests/test_mobile_drive.py`。
3. **实体设备诚实声明**：
   - 实体 Android/iPhone 触控与实体 USB/蓝牙手柄未在本机硬件连接测试，继续标为「未采实机证据」，不以模拟视口或对象快照冒充真机通过。
