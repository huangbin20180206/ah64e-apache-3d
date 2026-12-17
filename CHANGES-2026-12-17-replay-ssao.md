# 摘取移植：任务结算「精彩回放」与最高档 SSAO（2026-12-17）

从 `ah64e-v4-repo-8615117-2026-12-02.zip` 独立支线按需摘取两项独有功能合入 `main`，完整保留当前主线 Sprint 1–10、三档热成像与 `SAFE_HDR_GLSL` 加固。

## 改动清单

1. **任务结算「精彩回放」（`70-replay.js`）**
   - `src/app/70-replay.js`：记录任务进行中击毁快照（上限 24 条），结算时按评分挑选 1~3 段复用 `killcamPose`/`killcamEnd` 播放；`navigator.webdriver` 下不自动开播，支持按钮与 `Esc` 跳过。
   - `src/app/70-killcam.js`：抽出 `killcamPose(o, e)` 供 `70-replay.js` 复用。
   - `src/app/26-airtargets.js`、`70-app.js`、`70-combat.js`、`70-start.js`、`70-mission.js`、`70-loop.js`、`src/template.html`：接入 `replayRecord`、`replayOffer`、`replayClear`、`replayUpdate` 与 `#replay-ov` 遮幅 DOM。
   - `docs/module-contracts.md`：补全 `70-replay.js`、`70-killcam.js` 及调用方契约声明。
   - `tools/tests_pure/test_v4_replay.py`、`v4_replay_drive.js`、`v4_stubs.js`：引入回放纯逻辑仿真与源码契约测试。

2. **最高档屏幕空间 AO（SSAO）与降档引用清理**
   - `src/app/05-config.js`：`QUALITY_PRESETS` 各档位新增 `ssao` 门控（`0.75`/`1` 为 `false`，`1.5`/`2` 为 `true`）。
   - `src/app/40-post.js`：新增半分辨率 `aoPass` + 深度感知双边模糊 `aoBlur` 与 `aoRT`/`aoRT2` 惰性生命周期管理，热成像模式下跳过，线性域接入 `final` 合成；新增 `_dropStaleRefs()` 在降档或重建后清理已释放渲染目标的旧纹理引用。
   - `tools/tests_pure/test_v3_ssao.py`：新增 SSAO 门控与生命周期静态契约测试。

## 验证结果

- `npm run check`：通过（拓扑契约、UI ID 契约、manifest 122 项 1:1 匹配）。
- `node --check dist/app-check.mjs`：通过。
- `uv run --offline --with pytest pytest -q tools/tests_pure`：**598/598 PASS**（51.68s）。
- 分级浏览器冒烟 `tools/run_smoke.ps1 -ExtraTests test_context_restore_quality,test_weather_quality_budget,test_hud_recovery,test_gameplay_integrity`：**12/12 PASS**（`run_id: 20261217-235156-7555`，`certification_valid=false`，非全量认证）。

## 未做 / 已知限制

- 本次尚未生成最高档 SSAO 开启/关闭对比截图与结算精彩回放人工试玩目视验收，需后续确认视觉效果。
