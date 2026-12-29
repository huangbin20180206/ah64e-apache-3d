# 2026-12-29 v10：v8 + v9 变基到 340f3a1

把 v8（g1–g4、followup）和 v9（review、design、HUD ⌂ 确认）共 9 个提交，从 0a35ee2 变基到上游 340f3a1。

## 冲突处理
- build.mjs、tools/check_topology.mjs：保留上游 manifest 清单装配（loadAppManifest）。v8-g4 的版本注入、dist 自检照旧接入。
- tools/app_manifest.mjs：同名前缀的排序由 localeCompare 改为码点比较，保留 v8-g4“产物顺序不随区域设置变化”的意图。test_director_upgrade 增加对应断言。
- 70-mission.js updateMissionPanel：保留上游固定节点面板（_missionActiveShell / _missionPanelText，已按变化写入）。v8-followup 的 _setMissionPanelHtml 改动与它目的相同，故不再引入。v8-g3 的改动并入上游写法：剩余时间向上取整（fmtMissionLeft），悬停计时单位用“秒”。
- v8_g3_drive.js、v8_next_batch_drive.mjs：断言改为针对上游新结构，语义不变：剩余时间走向上取整；数值不变时不改写 DOM。

## 已知
- test_director_architecture::test_final_evidence_identifies_latest_build_and_retests 在上游 340f3a1 原样就失败（证据文档里的构建哈希与当前构建不一致），与本补丁无关。
