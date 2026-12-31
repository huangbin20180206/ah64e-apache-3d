# 2026-12-31 手感与输入升级（WP3）

四维审计（互动手感 3.0/5）后落地的工作包 WP3。所有改动 TDD：先写 `tools/tests_pure/test_handling_fixes_20261231.py`（8 项）→ 失败 → 最小实现 → 通过。

## 修复清单

| 编号 | 问题 | 文件 | 修复 |
|---|---|---|---|
| B2 | 手柄在 FPV 中按 A（起降）不退出座舱 | `src/app/70-battlefield.js` `_gamepadIntent('takeoff')` | 先 `fp.exit()` 再触发起降，与键盘 T / 触屏 mf-fly 同口径 |
| B3 | 手柄视角轴不乘 dt、不吃灵敏度 | `src/app/70-battlefield.js` `_tickGamepad` / `applyGamepad` | 视角按 `S.time` 差值积分（60Hz 默认等价），并乘 `S.fpSens` |
| B5 | 退出 FPV 后机体侧倾不复位 | `src/app/46-fpview.js` `exit()` | 加 `FLY.roll = 0` |
| B1 | 触屏 FPV 无俯仰/侧飞 | `src/app/46-fpview.js` `_bindTouch` | 动态创建 `fp-touch-pu` / `fp-touch-pd` / `fp-touch-z` / `fp-touch-e` 四键（有 id/aria-label，防重复绑定） |
| B6 | 命中确认音与受击同用 `hit` | `src/app/70-start.js` | 命中确认 80ms 限频（击杀不丢）；受击改用既有音色 `flak`（重击 `explo`+`flak`） |
| B4 | 机炮/火箭自动吸附锥角过大（24°/45°） | `src/app/65-weapons.js` | 拟真 FPV 锥角 8°，火箭 12°；`S.arcadeFly` 保留 24°/45° |
| B7 | 击落任意空中目标强制 0.55s 慢动作 | `src/app/70-combat.js`、`src/app/70-start.js` | 制空最后一击保留 0.55s，其余降为 0.15s |
| B8 | 导弹来袭时「被锁定」语音被吞 | `src/app/97-threatfeedback.js`、`src/app/70-combat.js` | 同帧并发 cue 入队逐条消费；补 `sam_launch` 分支 |

模块契约：`docs/module-contracts.md` 给 `70-combat` / `70-start` 的 `70-mission.js` 依赖补 `AIRSUP_KILLS`（拓扑检查强制）。

## 测试

- 纯测新增 8 项：`tools/tests_pure/test_handling_fixes_20261231.py` + `handling_fixes_drive.js`
- `npm run check` 通过；`npm run test:pure` 852 passed（含 WP1/WP2 新增）
- 浏览器回归 15 项 PASS：`test_fp_aim`、`test_fpv`、`test_input_sources`、`test_mode_transitions`、`test_sprint10_device_simulation`、`test_weapons_air`、`test_weapons_range`、`test_threat_feedback`、`test_air_superiority`、`test_hit_feedback`、`test_fpv_touch_layout`、`test_mobile_drive`、`test_ci_smoke`、`test_camera_owner`、`test_sprint4_controls`

## 未做 / 缩小

- B9（任务中 V 装填提示）需改 `70-mission.js` / `template.html`（属 WP2），未做。
- B1 自由瞄准（画布拖动）未做；俯仰与侧飞键已解决「抬不起头」。
- B4 只收紧锥角，未引入「拟真/街机」新开关（`S.arcadeFly` 既有标志）。
