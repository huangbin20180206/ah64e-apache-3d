# 第五阶段：控制与设备适配矩阵

日期：2026-12-12。负责人：主代理。说明：严格区分「自动化纯测 / 模拟浏览器已验证」与「实体硬件待测项（本环境无实体 Android/iPhone 手机与实体 USB/蓝牙手柄）」。

## 动作映射与输入来源矩阵

| 动作 | 桌面键鼠（`72-uibind` / `46-fpview` / `96-keybindings`） | 模拟触屏四视口（`76-mobile` / `77-mobilefire`） | 标准 W3C 手柄（`95-gamepad`） | 合并/释放/阻塞机制 |
|---|---|---|---|---|
| 启旋 / 停旋 | `Space` / `#btn-start` | `#mf-start`（tap） | 无直接映射（面板起手） | 模态弹窗/键位捕获期屏蔽；`pause` 阻止执行 |
| 起飞 / 降落 | `T`（可改绑 `takeoff`） / `#btn-fly` | `#mf-fly`（先退 FPV） | `A`（button 0 边沿） | 仅上升沿触发，长按不连跳 |
| 前后 / 左右平移 | 环绕 `Arrow*`；FPV `W/S` & `Z/E` | 左虚拟摇杆 `#mstick-l` | 左摇杆 `axes[0/1]`（死区 0.12、指数 1.5） | `HOST.makeHeldInputs` 多源合并；失焦/暂停全清 |
| 转向 / 俯仰瞄准 | 环绕 `A/D`；FPV `A/D` + 鼠标锁定 | 右虚拟摇杆 `#mstick-r` X 轴 | 右摇杆 `axes[2/3]` | FPV 锁定失焦主动 `exitPointerLock` |
| 升降（Total/Collective） | 环绕 `PageUp/Down`；FPV `R/Q` | 右虚拟摇杆 `#mstick-r` Y 轴 | `LT/RT` (`axes`/`buttons[6/7]`) | 触屏摇杆按 `dt` 积分，断触回零 |
| 机炮连发 | 按住 `G` / FPV 左键 / `#btn-gun` | 按住 `#mf-gun` | 按住 `X` (`button 2`, `held.cannon`) | 面板按钮自身 `setPointerCapture`；`blur`/暂停全清 |
| 火箭连发 | 按住 `X`（非 FPV）/ FPV 右键 / `#btn-rk` | 按住 `#mf-rk` | 按住 `Y` (`button 3`, `held.rocket`) | `HOST.makeHeldInputs` 源隔离，松开一源不误停另一源 |
| 地狱火发射 | `F` / `#btn-hf` | `#mf-hf`（tap） | `RB` (`button 5` 边沿) | 只认边沿；`limited_ammo` 离线走 `weaponReadiness('hf')` |
| 干扰弹 / 绞车 | `J` / `K` | `#mf-chaff` / `#mf-hoist` | `LB` (`button 4` 边沿，干扰弹) | 边沿触发 + 冷却门控 |
| 夜视 / 照明弹 | `O` / `Y` | `#mf-flir`（热成像） | `Start/Menu` (`button 9` 边沿) | 仅边沿切换，不重复触发 |
| 切换第一人称 / 暂停 | `C` / `Esc` | `#btn-fp` / `#btn-pause` | `B` (`button 1` 边沿) | 打开弹窗自动退出 pointer lock 并清空持续输入 |

## 证据边界与硬件状态

| 设备类别 | 自动化/模拟验证范围 | 实机硬件状态 |
|---|---|---|
| 桌面键鼠（Chrome/Chromium） | 键位改绑、10s 持续与失焦释放、FPV 鼠标单次累加、焦点不落入隐藏元素（纯测 + Playwright 已验） | **已覆盖**（本机桌面 Chromium 实测） |
| 移动触屏（4 视口 320×568 / 390×844 / 667×375 / 844×390） | 44px 命中区、虚拟摇杆积分、多指指针捕获隔离、机务面板零遮挡（纯测 + Playwright 模拟触屏已验） | **未采实机证据**（无实体 Android / iPhone 真机） |
| 标准映射手柄（W3C Standard Gamepad） | 600 帧（10 秒 @ 60Hz）持续按住方向/机炮/火箭、释放归零、3 次断连复位后重连防误发（`test_phase5_control_matrix.py` 已验） | **未采实机证据**（无实体 USB/蓝牙 Xbox/PS 手柄连接） |
