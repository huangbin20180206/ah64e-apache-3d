# Sprint 3：打击沉浸与座舱声学（2026-12-15）

## 改动
- **延迟爆轰**（`18-audio.js`）：爆炸距离 ≥60 米时，在原声速延迟的脆响之后，再追一声更闷的低频隆隆（`rumble`，低通 ≤420Hz，额外延迟 0.3~0.8s）。
- **后坐力**（`70-hud.js` `_recoilKick`，`70-start.js` 接入 `rig.onShot`）：机炮 5px、火箭 11px、地狱火 16px 准星上跳后回落；火箭/地狱火附带轻微震屏。
- **座舱损伤**（`_cockpitHit`，`70-start.js` 受击接入）：风挡裂纹按受击累积、红灯 ~6Hz 频闪、电子干扰条纹；补给/重置时清零。
- **座舱过载惯性**（`_tickCockpitFx`）：垂直加速度驱动座舱边框位移。
- **动态空气声学**：Blade Slap（`18-audio.js` `_bladeSlap`，强度 `S._slap` 由空速与过载算出，经 `70-loop.js` 传入 `cockpit.slap`）；导弹多普勒呼啸 `doppler`（SAM 进入 60 单位、高炮近失弹飞掠时触发）。
- **无障碍**：`S._reducedMotion` 下后坐力 ×0.25，惯性位移/干扰条纹关闭，红闪改恒定低透明度。
- **契约**：`docs/module-contracts.md` 补充 `70-hud.js` provides `_cockpitHit/_recoilKick`、`70-start.js` depends、`70-hud.js` depends `audio`。

## 验证
- `npm run check` 通过；纯测试 571/571 PASS（含新增 `tools/tests_pure/test_sprint3_immersion.py`）。
- 分级冒烟 `run_smoke.ps1 -ExtraTests test_audio,test_weapons_air,test_weapons_range,test_hud_recovery,test_gameplay_integrity,test_betty`：11/11 PASS（`certification_valid=false`，非全量认证）。

## 未做 / 已知限制
- **未做页面截图验证**：裂纹/红闪/干扰条纹/准星后坐的实际视觉效果只靠静态断言与冒烟，尚未目视确认。
- 音频效果（Blade Slap、多普勒、延迟隆隆）未做听感评估，参数为经验值。
- 惯性位移仅做垂直方向；友军电台情境呼号未做。
