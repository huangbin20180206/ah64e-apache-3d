# 2026-12-31 界面缺口与交互保护（WP2）

- 换关确认：`70-sessionui.js` 的 `confirmLeave` 现同时接受元素与 id（`typeof id === 'string' ? UI(id) : id`），两段式待确认态/highlight 复用同一状态机；`70-play.js` 的 `.lm-lv`、`.lm-preview-start`、`.lm-endless-btn` 在任务进行中（active 且未冻结）时先走 `HOST.uiSession.confirmLeave(元素, 标签)`，第一次点击只把按钮改为「确认放弃本局？…（再按一次）」，第二次才切关；简报/结算/无任务直接放行。`product.css` 给 `.session-confirm`（含地图）统一红色警示。
- `#fp-tip` 键位提示：`template.html` 每个键包 `<span data-kb-help="…">`，复用 `72-uibind.js` 既有重绑刷新循环；textContent 与原文逐字一致（`test_fixes.py` 断言不变），鼠标左右键与 Tab 无 keybinding 动作保持纯文本。
- 触屏 44px：`product.css` 在 `pointer:coarse` 下 `#top-right .iconbtn` 统一 44×44，`≤600px` 窄屏让图标排独占一行不挤压任务卡，`≤360px` 收起截图/成就图标；`template.html` 的 26px 规则改为 `(pointer:fine)` 精确指针限定。`71-armory.js` 的 `.arm-x` 在 `pointer:coarse` 下 44×44；图鉴 CSS 的 `#9fd4b8` 全部换 `var(--mil)` 令牌。
- 无尽阵亡「再战无尽 / 战役地图」：`70-play.js` 的 `syncResultActions` 对 `variant==='endless'` 不建条；`70-mission.js` 的 `failMission` 在无尽分支写入 `.mact`（`res-endless` 主按钮 → `retryMission()` 回 briefing；`res-map` → `HOST.appMode.showLevelMap()`），`_presentMissionResult` 会把 `.mact` 留在摘要上方。
- 简报「返回战役地图」：`template.html` `#mission-actions` 增 `#btn-mission-map`，`70-mission.js` 的 `showMissionBriefing` 仅在 play 流程显示、`completeMission`/`failMission`/`resetRange` 隐藏，`70-play.js` 绑定点击回 `showLevelMap()`（无战果可丢，不需确认）。
- 画质「极致」档补齐：`template.html` 可见 chips 增 `data-q="2"`、`#session-quality` 增 `<option value="2">极致</option>`；`72-uibind.js` 的 `qName`/`QHINT`/`_qSync` 支持 2 档（`QUALITY_PRESETS` 与 `#sel-quality` 未改，键集合一致）。
- 运行时注入样式收敛（A6 小步）：`70-mission.js` 的 `p5-deb-css` / `p5-death-css` 两段样式迁入 `product.css`，JS 不再 `createElement('style')`。
- 测试：新增 `tools/tests_pure/test_ui_upgrade_20261231.py`（9 项）与 `tools/tests/test_ui_upgrade_20261231.py`（WP2-1/2/3/4/5/6 浏览器断言，已登记 manifest 第 126 项）。
