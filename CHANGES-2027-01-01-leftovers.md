# 2027-01-01 遗留项收口（A5 / A6 / B1 / B9 / C5 / D1 / D4 / D10）

上一轮「四维审计升级」之后剩余的可做遗留项一次收口。全部改动已过 `npm run check`、`npm run test:pure`（876 passed，含新增 8 项）与相关浏览器回归。

## A5 绿色令牌收口

- `src/template.html`、`src/styles/product.css`：统一为 `--mil:#8ed4bd` / `--mil-rgb:142,212,189`，`--accent:var(--mil)`；四种旧绿（`#5fd0a8` / `#9fd4b8` / `#00e6a8` / `#8ed4bd`）与 5 组 `rgba(...)` 字面量全部换成语义令牌。
- JS 侧（`16-course.js` / `46-fpview.js` / `70-appmode.js` / `70-hud.js` / `71-armory.js` / `73-keycard.js` / `73-wheel.js`）与 favicon 同步为 `#8ed4bd` / `142,212,189`。

## A6 运行时注入样式迁入静态表

- 12 个模块的 `createElement('style')` 全部移除（`70-appmode` / `70-combat` / `70-killcam` / `70-nightops` / `70-radio` / `70-replay` / `71-armory` / `73-keycard` / `73-wheel` / `74-tour` / `78-cinematic` / `82-cutscene`），对应 CSS 原样追加到 `src/styles/product.css` 尾部（「A6 运行时注入样式迁入静态表」段）。
- `70-replay` 保留 `_rpCss()` 钩子（只设 `aria-hidden`）；`70-nightops` 保留 `_flirCss()` 空壳。
- 同步更新 5 处旧断言（`test_sprint4_controls`、`test_ui_upgrade_20261231`、`test_product_runtime`、`test_v5_g2_settle`、`v5_g2_drive.js`）：改为断言 `product.css` 静态表与「不再运行时注入」。

## B1 触屏 FPV 自由瞄准（拖动）

- `46-fpview.js` `_bindTouch()`：画布 `pointerdown`（仅触摸/触控笔，排除 mouse，单指独占）→ `pointermove` 按 `0.004 × S.fpSens` 写 `vYaw`（`-= dx*s`）与 `vPitch`（`+= dy*s`，钳 `-1.05..1.82`）；`pointerup/pointercancel/lostpointercapture` 释放。
- `product.css`：`body.fp-mode #gl{touch-action:none}` 阻止触摸滚动抢事件。

## B9 任务中装填提示

- `template.html`：`<span data-kb-help="reload">V</span>` 后接 `<span id="fp-tip-reload-label"> 装填</span>`（原文本内容不变）。
- `70-hud.js` `_tickHud()` 的 `hudPhase` 变化分支：`mission-active` 时把该 span 写「 返场补给」，否则「 装填」。

## C5 地形贴图空闲预热

- `30-world.js`：抽出 `_terrainMapsFor(key)`（缓存 + farTex/farNormal 解析延拓逻辑原样搬入）；`setTerrain` 改调它；新增 `prewarmTerrains()` 用 `requestIdleCallback`（退化 `setTimeout`）逐个预热其余有 `make()` 的地形；导出 `prewarmTerrains`。
- `70-start.js`：首屏 `loading.done` 后在 `typeof W !== 'undefined' && W && typeof W.prewarmTerrains === 'function'` 时调度预热（纯测试桩无该函数时不挂计时器）。

## D1 每战区 accent

- `31-theater.js`：新增 `accents` 18 条（色相 15°–340° 分散），路线标记 trim 优先取 `accents[profile]`；`live.accent` 与 `state().accent` 暴露（清空时 `accent:null`）。
- 路线标记只改顶点色不改几何，`batches` 不变。

## D4 夜间敌方轮廓光（热成像权重维持不变）

- `88-enemyvis.js`：`_rimMats` 收集机身材质（含 GLB 换壳后遍历到的材质、`attachKamikaze` 的无人机材质）；`update()` 末尾 `_syncNightRim()`：`S.env === 'night'` 且 `HOST.composer.thermal <= 0.5` 时 `emissive=0x2a4a55, emissiveIntensity=0.55`，否则清零；状态切换才写材质，稳态零开销；新材质接入后 `_rimOn=false` 强制重同步。
- 热成像 luma 权重仍是 `0.3/0.59/0.11`（WP1 已核实无需改）。

## D10 地平线天空—雾色接缝

- `20-scene.js`：天空 shader 新增 `uFogCol`；雾霭上限 `clamp(hz, 0.0, 0.85)` → `0.60`，地平线附近（`h→0`）的雾霭色向 `uFogCol` 混 50%（`hzCol`），远离地平线恢复原色。
- `32-envpreset.js` `applyPreset`：`u.uFogCol.value.setHex((P.fog && P.fog[0]) || P.horizon)`。

## 测试与证据

- 新增 `tools/tests_pure/test_leftovers_20270101.py` 8 项；`npm run check` 通过（manifest 126 项 1:1）；`npm run test:pure` **876 passed**；`dist/app-check.mjs` SHA-256 `ff21d2bfff2d9c4039bfa93896a85ebda93406b5cd37473f754a9fd72d066867` 已写入 `artifacts/final-evidence.md`。
- 浏览器回归 16/16 PASS（`tools/run_smoke.ps1` 指定 16 项，证据 `20270101-214238`，`post consistency: True`）；其中 `test_sprint4_controls` F 段由查 `s4-input-css` 改为汇总 `document.styleSheets` 查静态表。
