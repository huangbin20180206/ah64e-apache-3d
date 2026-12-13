# 2026-12-10 公开 Preview P0-P3 任务计划

## 目标

把当前 AH-64E Apache 候选版本整理为可供小范围试玩的公开 Preview。首次玩家应能找到入口、理解一次出动的完整流程、提交有效反馈，并了解设备和性能验证边界。准确描述代码许可和素材授权；对应验证完成前，不宣称候选版已部署或已完成全面认证。

## 产品决策

- 保留现有静态构建与 GitHub Pages 部署方式。当前功能分支只是候选版本；Pages 跟随 `main`，合并并部署后才会包含本候选。
- 项目代码采用 ISC，与 `package.json` 一致；第三方素材仍遵循每项资源自己的授权说明。
- 无线电语音再分发条款未核实期间，保留字幕并从当前追踪树和构建产物中移除 MP3。本任务不改写历史，旧提交仍包含这些文件。
- 保留既有任务行为。首访说明只解释现有操作，不推进任务或战役状态。
- 不运行全量门禁，仅执行下列定向构建、语法、纯测、表单解析与浏览器检查。

## 任务拆分

| 优先级 | 工作项 | 负责人 | 验收标准 | 状态 |
|---|---|---|---|---|
| P0 | README 试玩入口、快速开始、操作速查、已知限制、ISC 许可和素材署名 | 主代理 | 本地运行方式与仓库链接准确；清楚区分代码许可和第三方素材授权 | 已实施，文档复核通过 |
| P0 | 无线电资源再分发边界 | P0 子代理 | 当前 Git 索引和 `dist` 均无无线电 MP3；字幕及其他音效保留 | 已实施，构建和无线电测试通过；历史提交仍含 MP3 |
| P1 | 首次出动说明 | P1 子代理 | 覆盖启旋、起飞、瞄准开火、返航、结算；支持触屏、跳过、重绑键位、隐私模式和帮助重看 | 已实施，相关 pytest 27 项通过；四视口首访及 HUD 浏览器检查通过 |
| P2 | 设备与性能基线 | 主代理 | 区分历史桌面数据、模拟视口检查、实体设备认证和 FPS 承诺 | 已实施，静态复核通过 |
| P3 | 反馈模板和发布材料 | 主代理 | Bug 与功能表单可解析；Preview 状态、部署依赖和验证边界明确 | 已实施，YAML 解析通过 |
| 交付 | 最终复核、提交并推送功能分支 | 主代理 | 定向检查通过；提交推送到 `feat-visuals-aerodynamics`；不改动 `main` | 独立复审通过；提交和远端同步状态以 Git 记录为准 |

## 定向验证

- `node build.mjs`
- `node --check dist/app-check.mjs`
- `node tools/tests_pure/keycard_preview_drive.js`
- `node tools/tests_pure/test_radio_preview.mjs`
- `uv run --with pytest pytest -q tools/tests_pure/test_radio_preview.py tools/tests_pure/test_package_keycard.py tools/tests_pure/test_keybindings.py`
- 使用 PyYAML 解析 `.github/ISSUE_TEMPLATE/*.yml`。
- 在 `320x568`、`390x844`、`667x375`、`844x390` 检查首访引导和既有 HUD。
- `git diff --check`；确认无线电目录仅追踪 `assets/audio/radio/NOTE.txt`，且该文件是唯一复制到 `dist` 的无线电资源。

## 本任务之外的发布条件

- 将候选合并到 `main` 并等待现有 Pages 工作流部署后，才把 Pages 链接作为本候选的在线试玩入口。
- 完成真实 Android 与 iPhone 设备检查，并观察一位新玩家完整执行一次出动。
- 单独决定是否改写公开 Git 历史以清除旧无线电 MP3；这需要协调替换历史，本任务不包含此操作。
- 不把定向测试描述成全量发布门禁，也不保证所有设备均有稳定 FPS。

## 最终定向验收记录

- `node build.mjs`、`node --check dist/app-check.mjs` 和 `git diff --check` 均退出 0；YAML 解析通过。
- `uv run --with pytest pytest -q tools/tests_pure/test_radio_preview.py tools/tests_pure/test_package_keycard.py tools/tests_pure/test_keybindings.py`：27 passed in 2.25s。无线电专项通过 pytest wrapper 进入默认纯测收集。
- `uv run --with playwright==1.62.0 python tools/tests/operation_hud.py`：`ERRORS: none`、`RESULT PASS`；覆盖桌面和四个目标触屏视口的 HUD 避让、九个操作按钮与双摇杆尺寸、中心命中以及消息滚读。该脚本主动隐藏首访卡，不作为首访卡验收证据。
- 独立浏览器代理使用临时 stdin Playwright 探针，在四个目标视口模拟真实首访，确认 1-1 自动显示五步说明、触屏按钮文案正确、44px 开始按钮可真实点击，关闭不会启动旋翼或任务。负责人查看了 320x568 与 667x375 的首访截图。
- 武装任务补查：320x568 的 2-1、3-1 卡片为约 300.8x525.8px；667x375 的 3-1 卡片约 627x334.5px。五步均可完整容纳，无需滚动；按钮屏内可命中，关闭后仍为 `briefing`、`running=false`、`spin=0`。未宣称已验证溢出首访卡的真实滑动。
- 当前索引与 `dist/assets/audio/radio/` 仅含 `NOTE.txt`，本地忽略的 MP3 原件保留；Git 历史未改写。
- 浏览器代理结束后确认专项服务监听数与 Playwright 浏览器进程数均为 0。
- 本轮没有执行全量门禁，没有改动或部署 `main`；实体设备、真人完整出动和持续性能验收仍待后续安排。
