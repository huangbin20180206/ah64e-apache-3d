# CHANGES-2026-11-29 — 触屏战术雷达与操作提示重叠修复

## 问题

用户在任务模式、触屏横屏布局下实测：左下 `#tac-radar` 与底部操作提示 `#guide` 重叠，
提示条被雷达面板遮挡。

根因：`#guide` 在触屏下固定在 `bottom:58px`，而 `#tac-radar` 固定在 `bottom:64px`，
两者垂直区间相同；原触屏提示条避让规则只考虑了虚拟摇杆和机位条，没有考虑后加入的战术雷达。

## 修复

- `src/template.html`：触屏设备下将战术雷达上移到 `bottom:96px`；
  触屏横屏（高度 ≤520px）下压缩机位条为单行，并把提示条调整到 `bottom:270px`，
  与雷达形成明确上下分区，同时保留提示可读性。
- `tools/tests/test_mobile.py`：新增真实布局断言（844×390 横屏触控）：
  - `guide.bottom <= tac-radar.top`
  - 提示文案非空，避免隐藏元素碰巧“不重叠”造成假阳性
- 未改桌面布局、未改雷达逻辑、未改任务逻辑。

## 验证

- `node build.mjs` 与 `node --check dist/app-check.mjs` 通过。
- 定向回归：`test_mobile`、`test_mobile_drive`、`test_mobile_mission`、`test_ci_smoke`。
- 结果以 `C:\Users\huang\.claude\tmp\apache-overlap-fix` 门禁输出为准。
