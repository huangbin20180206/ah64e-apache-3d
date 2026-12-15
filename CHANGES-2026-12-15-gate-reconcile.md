# 2026-12-15 主线合流与 118 项门禁失败项收口

- **主线合流**：将 GitHub `origin/main`（`73a9b83`：顶栏声音开关、375px 窄屏适配、出动接地完成门禁与旧仓归档说明）无冲突合入阶段 0 分支（`652d436`），统一为单一工作目录 `apache_web-main`。
- **产品缺陷修复（靶场重置残留结算态）**：
  - [`src/app/72-uibind.js`](src/app/72-uibind.js) `resetRange()` 在清空任务与靶场时此前仅移除 `.show`，未同步清理 `#mission` 的 `.result` / `.fin` / `.briefing` 类并停止 `readingHint('result')`；若在结算后重置且未立刻重开简报，隐藏态 `#mission.fin` 会残留 `pointer-events:auto`。现已一并清理并停止阅读提示。
- **浏览器测试隔离与断言对齐（不放松业务约束）**：
  - [`tools/tests/pw_harness.py`](tools/tests/pw_harness.py)：为 `test_betty.py`、`test_dive.py` 豁免页面级 `HOST.audio.enabled = false`（浏览器启动参数仍带 `--mute-audio` 保持无声），避免 `47-betty.js` 按静音语义跳过语音告警记录。
  - [`tools/tests/test_edge_cases.py`](tools/tests/test_edge_cases.py)：按 WAI-ARIA roving tabindex 语义校验 `role="radio"` 机位条（恰好 1 个选中项 `tabIndex===0`，其余未选中项 `tabIndex===-1` 由方向键切换），同时保持普通 `.chip` 负 `tabIndex` 严格判错。
  - [`tools/tests/test_orbit_yaw.py`](tools/tests/test_orbit_yaw.py)：在验证偏航对准坦克段临时隔离 `narrative.strikeTargets()` 并在 `finally` 中恢复，避免 SEAD 设施（雷达站等）抢先进入地狱火锁定锥。
  - [`tools/tests/test_mobile_mission.py`](tools/tests/test_mobile_mission.py)：对齐 `25f3320` 窄屏结算保留可见规则（`#panel:not(.hide) ~ #mission:not(.result)`）——第 ④ 步在结算态打开抽屉时验证 `.result` 保留可见与重置按钮可点、重置后确认 `.show`/`.result` 清零，随后重触发活跃任务再验证普通任务面板正常让位与摇杆让位。
  - [`tools/tests/test_gameplay_integrity.py`](tools/tests/test_gameplay_integrity.py)：在 `start_case()` 中设置 `S._qAutoOff = true`（与已有 `S._guide = 0` 同级），防止长跑低帧时自动降画质 toast 覆盖装填拒绝 toast 验证。
- **合并前验证（子集专项 + 全量纯逻辑）**：
  - 10 项专项（含手调/修复前 `test_mobile_mission`）：`run_id: 20261215-192648-9920`，`9/10 PASS`（`test_edge_cases`、`test_orbit_yaw`、`test_dive`、`test_betty`、`test_mobile`、`test_mobile_drive`、`test_audio`、`test_gameplay_integrity`、`test_operations` 均 PASS）。
  - 移动/任务 5 项回归（含 `72-uibind.js` + `test_mobile_mission.py` 修复后）：`run_id: 20261215-193204-8635`，`549/549` 纯逻辑测试 PASS，浏览器 `5/5 PASS`（`test_mission`、`test_mobile`、`test_mobile_drive`、`test_mobile_mission`、`test_mission_loop`）。
- **分级门禁收口（新增一键核心冒烟）**：
  - 新增 [`tools/run_smoke.ps1`](tools/run_smoke.ps1) 与 [`package.json`](package.json) 中的 `npm run test:smoke` 入口：自动读取 `HEAD` SHA，运行构建与静态检查、全部纯逻辑单测以及 10 项核心浏览器链路（支持 `-ExtraTests` 追加专项），用于日常快速迭代；全量 `npm run test:browser` 保留给里程碑或跨分支合流封板。
