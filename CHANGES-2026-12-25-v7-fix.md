# CHANGES 2026-12-25 v7-fix — v6 交接单遗留项（可纯测确证部分）

基线：`v6-postfix-20261225 = fbcae98`。来源：`HANDOFF-2026-12-25-v6-polish.md` §5「未实施（留待下一轮）」。
未改 `src/app/15-terrain.js`（duneFarH 保持与 Kyle 155f88b 一致）。无新增跨文件顶层符号，`docs/module-contracts.md` 不变。

## 已实施

| # | 文件 | 改动 | 收益 | 测试 |
|---|------|------|------|------|
| 1 | 18-audio.js `setMix` / `_scheduleMixSave` / `flushMix` | 滑杆 input 不再同步写 localStorage：250ms 防抖合并一次；`pagehide`、`visibilitychange→hidden` 立即落盘（监听只注册一次，无改动不写） | 拖动 1 秒从约 60 次同步写盘 → 1 次；读回值不变 | `test_v7_fix_runtime::test_audio_mix_debounced_and_flushed_on_hide` |
| 2 | 05-config.js `windVec(t, out?)` | 默认写入并返回共享暂存 `windVec._out`（不再每次新建数组）；需长期保存时传 `out`。调用方（28-washfx、70-loop、79-weather 共 7 处）均当场解构，已审计 | 每帧 3–5 个短命数组 → 0；数值逐位不变 | `test_wind_vec_reuses_scratch_and_callers_read_immediately` |
| 3 | 01-host.js `HOST.dialogs` | 打开时记录 `aria-modal` 与兜底 `tabindex` 原值，关闭（含非栈顶关闭）时还原/移除 | `#hint`/`#arcade`（模板 `aria-modal="false"`）不再在第一次打开后永久变成 true；兜底 tabindex 不残留 | `test_dialogs_restore_aria_modal_and_tabindex` |
| 4 | 70-killcam.js、70-mission.js（1 行） | 击毁特写自然结束/按键跳过后进入 0.35s smoothstep 回切：在 orbit/FPView 写完相机后，从特写末帧位姿插值（位置 lerp、朝向 slerp、fov 插值）到本帧原视角；`killcamEnd()`（复位/重试/结算回放/离开游戏）立即结束含过渡；复位入口改为 `kc.on \|\| kc.blending` 时调用；过渡中再触发新特写沿用原 fov0 | 不再硬切；单帧最大位移 ≈ 硬切距离的 7% | `test_killcam_blends_back_and_reset_ends_immediately` |
| 5 | 40-post.js final 着色器 | sRGB 编码后、输出前加 4×4 Bayer 有序抖动，偏移 ∈ [−15/32, 15/32]/255、4×4 内均值严格为 0，幅度乘 `clamp(510·min(c,1−c),0,1)` 保证不越界截断 → 亮度均值无偏；`uDither` 仅在 ≥1 档且非热成像/夜视时为 1 | 天空渐变 8bit 色带被打散（亚 LSB 渐变 4×4 局部平均误差 0.280 → 0.020 LSB）；0.75 档与夜视输出逐位不变 | `test_v7_fix_post::test_final_output_ordered_dither_unbiased` |
| 6 | 40-post.js `BLUR_W` / `bloomGainComp` | 模糊核按总和 0.910810 归一（核形、采样偏移不变 → 辉光半径不变），每趟能量 = 1；`bloomScale` 乘分档补偿 `bloomGainComp(top)`（4 级 0.7115、2 级 0.7824） | 补偿后 2 级/4 级档“全屏均匀亮部”辉光总量与旧实现严格相等（比值 1±1e-9）；宽级不再逐级衰减（4 级占比 8%→12%，0 级 56%→48%） | `test_bloom_kernel_normalized_and_total_compensated` |
| 7 | 79-weather.js | 雨丝池按 `effects` 缩放（0.75 档 360→198，≥1 档仍 360）：只模拟/上传活跃前缀；雨中升档新雨丝寿命清零、下一帧在相机周围重生后才扩大 count；降档 count 立即收窄 | 低档雨丝 CPU 模拟与上传 −45% | `test_rain_pool_scales_with_quality` |

## 已有测试断言调整（1 处，强度不降）

`tools/tests_pure/test_sprint5_weather_chain.py`：0.75 档 `w.rain.count === 360`（不缩放时的精确值）改为 `=== 198`，并新增
`=== Math.round(360 × qualityPreset(0.75).effects)`、池容量仍为 360、上传范围恰为 198×16 三条断言。理由：第 7 项本意即让该档雨丝缩放；新断言同样是精确值且约束更多。

## 门禁

build ✔、app-check ✔、topology 8/8、undefined 7/7（影子 96 不变）、manifest 122 1:1、pytest **727 passed**（原 719 + 新 8）。
新用例均对基线 fbcae98（`V7_ROOT=../wt-v6 node tools/tests_pure/v7_fix_drive.mjs <用例>`）反向验证失败。

## 需 GPU / 人工验收

1. 黄昏/夜空低空仰视天空渐变：无明显色带，也看不到规则网格纹（Bayer 幅度 <0.5/255，应不可见）；切到 0.75 档、夜视三档画面与改前一致。
2. 辉光：正午看太阳/爆炸/曳光——辉光总亮度应与改前相近，光晕外圈略更宽更柔；如觉偏强/偏弱，只调 `Composer.strength`。
3. `localStorage.ah64_killcam='all'` 连续击毁：特写结束/按任意键跳过时相机约 0.35s 平滑回到原视角，无跳变；特写或回切过程中按重试/复位，新局相机立即在原位、无慢动作、无黑边。
4. 暂停页拖动四个混音滑杆后立即刷新/关标签：重载后数值保持。
5. 暴雨天在 0.75 档：雨丝密度约为原来的 55%，切档无闪烁、无原点闪现。
6. 读屏（NVDA/VoiceOver）：打开再关闭「操作说明」「成就」后，Tab 到页面其它控件可正常朗读（不再被遗留的 aria-modal 限制）。
7. 完整 122 项浏览器门禁（本沙箱缺 libatk 等系统库，无法启动 Chromium）。
