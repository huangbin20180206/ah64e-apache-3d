# Sprint 9：战术可读性与视觉反馈（2026-12-16）

## 改动

- `src/template.html`：新增 `#tactical-hud`，提供战术任务标题、主进度和持续提示；窄屏布局与任务卡错开。
- `src/app/70-hud.js`：新增 `_tickTacticalHud()`，每 0.5 秒从既有 `TacticalMission.state()` 读取状态：
  - 车队：完好度、行进百分比、遭袭提示；
  - 多人质：当前序号、已送抵数量、救援/返航阶段；
  - 低空突防：当前/最高暴露值、安全高度提示。
- `src/app/70-hud.js`：在既有 TSD canvas 上绘制低空雷达覆盖圈、暴露警戒色和终点菱形，不新增 WebGL 对象。
- 窄屏时 HUD 嵌入任务卡内容流，长篇任务报告保持原宽度并可滚动访问；HUD 不会作为浮层遮挡战报。
- `tools/tests_pure/test_sprint6_tactical.py`：补 HUD/模板源码契约。

## 验证

- `npm run check`：通过，manifest 与磁盘测试 121/121 对齐。
- `uv run --offline --with pytest pytest -q tools/tests_pure`：585/585 通过。
- `shard_gate.py --only test_sprint9_tactical_hud --skip-static --no-isolated`：1/1 通过（HUD、雷达覆盖圈、窄屏任务卡内显示、截图）。
- 全量并发诊断门禁 `shard_gate.py --workers 3 --no-isolated`：121/121 PASS（包含 HUD E2E）；该脚本的 `certification_valid=false`，不等同正式发布认证。
- `shard_gate.py --only test_sprint9_tactical_hud,test_failure_mission_debrief --skip-static --no-isolated`：2/2 通过，确认任务 HUD 不压缩失败复盘宽度。

## 未做 / 已知限制

- 车队仍复用既有车辆与逻辑状态，未新增专用车队 AI 或同时可见的多人质模型。
- 未在实体手机、实体手柄或真实 iOS 陀螺仪上验收；本 Sprint 的浏览器测试是模拟环境验证。
- 战术任务截图 `shot_sprint9_*.jpg` 已生成；雨雪、穿云、油库烟雾等仍缺独立截图/目视验收。全部截图为自动化捕获，未做人工或真实设备验收。
