# Sprint 4：操控全面升级（2026-12-16）

> 主线仓库：`e:\ai_test\new_apache\apache_web-main`（基于 Sprint 3 提交 `6211536`）
> 目标：桌面/移动/手柄三端操控联动升级，默认安全、可开关、可持久化，不破坏既有控制测试断言。

## 改动

### 1. 街机快飞模式（热机一键起飞 + 准星智能吸附）
- `70-app.js`：新增状态 `S.arcadeFly`（默认 `false`）、`S.padRumble`（默认 `true`）、`S.gyroAim`（默认 `false`）、`S.weaponSel`（默认 `'gun'`）。
- `template.html`：面板「飞行」页新增 `#chk-arcade` / `#chk-padrumble` / `#chk-gyro` 三个复选框（沿用既有 `.ck` 样式，不破坏模板 id 契约）。
- `72-uibind.js`：三个开关的初始化与 `localStorage` 持久化（`ah64_arcade_fly` / `ah64_pad_rumble`，默认关闭/开启），切换时 toast 说明；`toggleFly()` 在 `S.arcadeFly` 且冷机时自动启动旋翼并置 `S._autoTO`，转速到 92% 由 `70-loop.js` 自动离地（与既有游戏关卡自动起飞共用同一通道）。
- `44-assist.js`（新）：纯函数 `aimAssist(from, dir, tgt, enabled, out)`——偏转角硬上限 `ASSIST_CFG.MAX_DEG=4.5°`、进入窗 6°、内窗 2.2° 满强度、距离 180u 截止并随距离衰减；`enabled=false` 原样返回（拟真模式零影响）。
- `65-weapons.js`：`_arcadeAimAssist(from, dir)` 接入机炮 `shoot()`、火箭 `launchRocket()`、地狱火 `launchHf()` 三条路径；仅在 `S.arcadeFly && HOST.fp.active` 时生效，优先吸附 HUD 锁定目标，否则取 8° 锥内最近目标；带 `typeof aimAssist === 'function'` 守卫（受限作用域纯测试安全）。

### 2. 战术快捷径向轮盘
- `44-assist.js`：`RADIAL_ITEMS` 9 扇区（武器 3：机炮/火箭/地狱火；夜视 4：关/FLIR/白热/黑热；机位 2：上一/下一）与纯命中函数 `radialPick(dx, dy, n)`。
- `73-wheel.js`（新）：动态挂载 `#radial-wheel` 与触屏 `#radial-btn`（不写 `template.html`，避免触碰 UI id 契约）。
  - 桌面：按住 `` ` ``（`Backquote`，既有键位表空闲键）呼出，方向键/A-D 选扇区，松开或 Enter 提交，Esc 取消；指针移动亦可拾取。
  - 移动端：长按 `#radial-btn` 350ms 呼出，拖动选扇区，松手提交。
  - 轻微慢动作：`S._radialOpen` 由 `70-loop.js` 以 `dt *= 0.55` 实现，`S._reducedMotion` 下不缩放（无障碍合规）；与击毁慢动作互斥不叠加。
  - 主武器选择：`S.weaponSel` 经 `72-uibind.js` 左键触发路由（默认 `gun` 保持原语义；右键恒为火箭）。
- `70-nightops.js`：抽出 `setNightVisionMode(mode)` 并注册 `HOST.setNightVisionMode`，`cycleNightVision()` 改为复用它（行为不变）。

### 3. 移动端拇指热区重构 + 陀螺仪微调瞄准
- `73-wheel.js`：注入 `#s4-input-css`——`@media(pointer:coarse)` 下 `#mstick-l::after/#mstick-r::after { inset:-16px }`、`#fp-touch button::after { inset:-6px }` 扩大命中区；伪元素不改布局矩形，不遮挡 HUD、不破坏既有布局断言。
- `73-wheel.js`：`HOST.requestGyroAim(on, cb)`——必须用户显式勾选 `#chk-gyro`；存在 `DeviceOrientationEvent.requestPermission`（iOS）时先请求授权，拒绝/不支持/异常一律静默降级回关闭并回弹复选框；增量经 `HOST.gyroState.take()` 提供。
- `46-fpview.js`：`updateFlight()` 中读取陀螺仪增量（单帧限幅 ±0.06 rad）叠加到 `vYaw/vPitch`，仅 FPV 生效。

### 4. 手柄 Dual-Rumble
- `95-gamepad.js`：`GAMEPAD_MAP.RUMBLE` 五档倍率（`gun` 弱高频主导、`rocket` 中、`hf` 中强、`hit` 强低频、`explosion` 强低频）；`rumble(strength, durationMs, profile)` 第三参数可选，旧签名（无 profile）强弱同值逐位兼容。
- `65-weapons.js`：爆炸/跳弹调用带 `'explosion'` / `'hit'` 档位。
- `70-start.js`：`rig.onBattlefieldRumble(strength, ms, profile)`、`rig.onShot`（机炮/火箭/地狱火三档）、`targets.onHeliHit`（中弹强低频）统一经 `gamepad.rumble` 出口；`S.padRumble === false` 时全部静默（设置可关）。

### 契约与清单
- `docs/module-contracts.md`：新增 `44-assist.js`（provides 7 符号，depends 空）、`73-wheel.js`（depends：`01-host/44-assist/50-controls/70-camera`）；`65-weapons.js`、`72-uibind.js` 各增 `44-assist.js` 依赖。拓扑检查 0 违规。
- `tools/tests/test-manifest.json`：新增 `test_sprint4_controls`（118 → 119 项），与磁盘 `test_*.py` 1:1。

## 验证

| 命令 | 结果 |
|---|---|
| `npm run check` | PASS（构建 + 语法 + 拓扑 0 违规 + 自测 + `check_manifest PASS: 119 entries`） |
| `uv run --offline --with pytest pytest -q tools/tests_pure` | **575/575 PASS**（原 571 + 新增 `test_sprint4_controls.py` 4 项） |
| `run_smoke.ps1 -ExtraTests test_mobile,test_keybindings,test_input_sources,test_fpv,test_weapon_feedback,test_battlefield_next` | **15/16 PASS**：`test_keybindings` 在并发/串行混合批次中失败一次，随后单独重跑（`shard_gate --only test_keybindings`）**PASS**（`键位重绑/扳机/冲突/持久化/恢复默认通过`），判定为既有偶发不稳定，非本轮改动回归；`certification_valid=false` 子集运行，非全量认证 |
| `shard_gate.py --workers 1 --only test_sprint4_controls --skip-static` | **PASS**（街机快飞开关持久化 + 冷机一键起飞自动离地 + 轮盘呼出/选扇区/提交/取消 + 陀螺仪拒绝降级与授权开启 + Dual-Rumble 档位与总开关 + 拇指热区样式注入） |

## 未做 / 已知限制
- **未做实机截图/目视验收**：轮盘外观、触屏长按手感、拇指热区实际触感均只经自动化断言，待人工验收截图（`shot_sprint4_*.jpg` 未生成）。
- **未在真实 iOS 设备验证** `DeviceOrientationEvent.requestPermission`（仅用 mock 拒绝/授权两条路径测试）；陀螺仪灵敏度为经验系数，未实机调参。
- 轮盘"切换武器"实现为 FPV 左键路由选择（主武器 `S.weaponSel`），不改变 G/X/F 独立扳机键位；未接入 `96-keybindings` 重绑表（沿用固定 `` ` `` 键，避免破坏既有 19 项键位计数断言）。
- Dual-Rumble 档位仅在 mock `playEffect` 上断言强弱频关系，未在实体手柄上试听/试感。
- 街机快飞的"准星吸附"作用在武器发射方向（机炮/火箭/地狱火），不改写准星 HUD 投影；吸附强度为经验参数。
