# 2026-12-31 性能与渲染升级（WP4）

四维审计（运行效率 3.5/5、画面 3.0/5）后的收尾工作包 WP4。

## 修复清单

| 编号 | 问题 | 文件 | 修复 |
|---|---|---|---|
| C1 | 高画质 DPR 叠乘（2 档 ×DPR2 达 3×，9 倍像素） | `src/app/70-app.js` `resize()` | 先把「设备 DPR × 画质倍率」钳到 2，再叠 DRS |
| C2 | `applyQuality` 重置 `_drsScale`，自动降档与 DRS 互相重置 | `src/app/70-app.js` `applyQuality`；`src/app/70-hud.js` `_DRS` | 不再在改档时清 DRS；`sessionResizes`/`totalResizes` 分开计数 |
| C4 | 每帧采样 `samwar.state()` 产生临时对象/数组；多普勒每帧重复播报 | `src/app/70-hud.js` 多普勒与雷达标绘；`src/app/97-threatfeedback.js` 活跃 id 双缓冲 | 直读 `samwar.missiles` 池（零分配）；`_dop` 标记落到池对象并在回收时清；活跃 id 复用对象 |
| C6 | 触屏/粗指针默认满画质 | `src/app/70-app.js` 初始 `S.quality` | `pointer:coarse` 设备默认 0.75 档；桌面保持 1 |
| C3 | 烟尘粒子 112 个独立材质 | — | **跳过**：逐粒子写 `map/color/opacity`，共享材质会互相覆盖，需重写为粒子池方案，留待后续 |
| D-遗留 | 反向 `smoothstep`（edge0 ≥ edge1） | `30-world.js:115,277`、`40-post.js:452`、`23-washmedia.js:130,522`、`16-valley.js:79` | `1 - smoothstep(low, high, x)` 等价翻正，共 6 处 |

## 测试

- 新增 `tools/tests_pure/test_perf_upgrade_20261231.py`（8 项）；`test_visual_fixes_20261231.py` 白名单清空，断言无任何反向字面量。
- `npm run check` 通过；`npm run test:pure` 859 passed。
- 浏览器回归：`test_ui_upgrade_20261231`、`test_mobile*`、`test_service_actions`、`test_context_restore_quality`、`test_hud_recovery`、`test_weather_quality_budget`、`test_ci_smoke`、`test_weapons_air`、`test_weapons_range`、`test_threat_feedback`、`test_battlefield_next`、`test_samwar`、`test_edge_cases`、`test_appmode`、`test_fpv_touch_layout`、`test_sprint10_device_simulation`、`test_cross_platform`、`test_product_upgrade` 全部 PASS。

## 发现

- 多普勒旧实现把 `_dop` 写在 `state()` 的临时副本上 → 同一枚导弹在 60u 内每帧重复播报；本次顺带修复。
- 反向 smoothstep 实际不止审计指出的 4 处，WP4 共翻正 9 处（WP1 4 + 本批 5）。
