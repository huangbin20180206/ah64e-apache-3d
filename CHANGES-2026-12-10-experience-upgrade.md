# 体验升级记录 · 2026-12-10

本文件记录首轮场景身份、武器反馈和天气质量预算升级。

## Task 1：战区视觉身份与路线标记

- 18 个战区 profile 提供稳定的 visualIdentity；沿已有进场路线布置门框、立鳍、阶台、横杆或哨柱轮廓，配合深色基座和浅色帽沿形成材质角色。
- 每战区最多 12 对 / 24 个视觉标记，使用既有 parts 合并和 live 资源释放，不增加独立绘制批次，不进入地形、遮挡或碰撞查询。
- state() 新增 visualIdentity 与 routeMarkers，原接口保持兼容；六种 profile 的确定性重建、清理和批次预算专项通过，既有视觉连续性专项通过。
- 已运行 node build.mjs、node --check dist/app-check.mjs、git diff --check；六张标记截图及连续性截图留在本地 Task 1 证据目录。
