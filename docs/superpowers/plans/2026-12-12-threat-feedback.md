# 第四阶段：威胁与交战反馈实施计划

**Goal:** 建立只读威胁反馈聚合层 `97-threatfeedback.js`，把 `84-samwar.js` 与 `87-enemyair.js` 的真实状态链统一映射到 HUD（`#hud-threat-cue` + `#hud-rwr`）、FPV IHADSS 与去重音画通道。

**Spec:** [威胁反馈规格](../specs/2026-12-12-threat-feedback-decisions.md)。

## 文件与职责

| 文件 | 职责 |
|---|---|
| `src/app/84-samwar.js` | 在 `state()` 增加只读 `activeMissiles` 计数（未诱骗且未失锁的在飞导弹数） |
| `src/app/97-threatfeedback.js` | 纯逻辑聚合器 `ThreatFeedbackModule`：优先级、并发排序、去重冷却、失效隔离、复位 |
| `src/app/70-combat.js` | `_tickThreatFeedback()` 喂入真实状态并消费去重音画提示 |
| `src/app/70-hud.js` | 脏检查同步 `#hud-threat-cue` 与 `#hud-rwr` 的 `dataset.threatId`/`threatTier` |
| `src/app/46-fpview.js` | `_drawIhadss()` 底部中央叠加态势等级框 |
| `src/app/70-mission.js`、`70-sessionui.js`、`72-uibind.js` | 任务开始/结算/暂停复位，暴露 `__dbg.threatFeedback` |
| `src/template.html`、`src/styles/product.css` | `#hud-threat-cue` 容器及分级无阻塞样式 |
| `docs/module-contracts.md` | 声明 `97-threatfeedback.js` 契约 |
| `tools/tests_pure/test_threat_feedback.py` | 纯逻辑链路、并发、反制解除、去重与失效隔离回归 |
| `tools/tests/test_threat_feedback.py` | Playwright 浏览器链路、并发优先级、FPV IHADSS 与重试清理专项 |
