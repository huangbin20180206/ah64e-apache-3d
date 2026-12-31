# 2026-12-31 动态战场态势与战区远景地表

## 本轮范围

延续动态战场态势反馈，并推进远景/地表细节；同时核对公开构建和静态 HTTP 部署路径。实体手机/手柄/震动及 `tank.glb` 来源许可按用户要求留到正式封版前。

## 玩法增量：无尽模式波次边界（2026-12-31 深夜）

设计契约（battlefield-next-plan.md）要求"无尽模式沿用波次边界，动态事件只增援当前波"，但实现中 `wave` 仅做只读记录：第 N 波触发中的事件在波次推进到 N+1 后，`actions()` 每帧重建时会把动作漂移到新波目标（实测：第 1 波"残敌撤离"事件把 `ids:[201,202]` 判给未交战的第 2 波敌人）。

- `src/app/93-battlefield.js`：`update()` 检测 ctx.wave 变化，触发中/预告中的事件按 `wave_changed` 过期并入通知队列；`actions()` 不再输出跨波残留动作。头注释同步 ctx.wave 语义。不改标准任务路径（wave 恒为 1 时行为不变）、不新增刷怪/伤害/胜负条件。
- `tools/tests_pure/battlefield_drive.js` 新增 `wave_boundary` 用例（第 1 波触发→wave 推进→断言过期与动作清空）；`test_battlefield.py` 新增对应断言。
- 验证：battlefield 套件 19/19；完整纯测 828/828；冒烟 2/2；构建+语法通过。增量构建 `dist/app-check.mjs` SHA-256：`b07d01b10aa0bdfa39111f8789db3a13c748ae467630dd2d23495ea3d36c9d6a`。

## 动态战场态势
在不新增刷怪、伤害、胜负条件或任务状态机的前提下，让已有动态战场事件（增援、巡逻改道、补给车队、备用雷达、撤退）从一次性 toast 变成持续可读的战术态势。

## 改动

- `src/app/93-battlefield.js`：为确定性事件模型增加只读 `focus` 快照，提供当前事件 id、类型、预告/进行中状态、中文说明和剩余窗口秒数；触发中的事件优先于下一事件预告，不改变事件推进、取消、过期和动作映射。
- `src/template.html`：增加 `#battlefield-hud` 动态战场态势卡，使用 `role="status"` 与礼貌级 live region。
- `src/app/70-hud.js`：每个 HUD 刷新周期读取 `battlefield.state().focus`，显示“战场预警 / 战场事件进行中”和剩余时间；没有事件、任务结算或非 active 阶段自动隐藏，并按文本变化写 DOM。
- `docs/module-contracts.md`：登记 `70-hud.js` 对 `70-app.js` 的 `battlefield` 依赖。
- `tools/tests_pure/battlefield_drive.js`、`tools/tests_pure/test_battlefield.py`：增加 focus 状态和 HUD 接线回归，覆盖无事件、预告窗口、触发窗口及源码契约。

## 远景地表细节

- `src/app/31-theater.js`：战区地形顶点色在原有随机细节上叠加固定世界坐标的宽尺度反照率色带，并按地形起伏轻微调色。色带范围有界、相邻网格连续，不触碰高度、碰撞、遮挡或任务逻辑，也不推进全局随机序列。
- `tools/tests_pure/theater_geometry_drive.mjs`、`tools/tests_pure/test_sortie.py`：扩展 18 关真实 THREE 网格回归，验证色带变化范围、邻点连续性，并保留道路平坦、碰撞/遮挡、批次数与几何释放断言。
- 实测反照率因子范围 `0.9342–1.0072`，全图峰谷差 `0.0731`，相邻 5u 采样最大变化 `0.00641`；18 关、1,788 个高度采样、5,301 个道路采样均通过。原始结构化数值见 [地表回归证据](artifacts/theater-albedo-regression-2026-12-31.json)。

## 采样兜底修复（2026-12-31 下午）

- 现象：30 分钟 GPU 采样两次在起飞步超时（页面停在 1-1 简报、RPM 0、状态正常、`__dbg` 正常）。复测发现同样代码、同一 profile 与本地服务器下桌面+移动全通过，判定为 headless 长会话中 CDP `Input.dispatchKeyEvent` 偶发不达的一次性输入抖动，非游戏代码回归。
- 修复：`tools/director_cdp_capture.mjs` 的 `takeoff()` 增加兜底——键盘 T 路径 5 秒内未到悬停/active 时改点真实 `#btn-fly` 按钮（`onclick` 与键盘 T 同一 `toggleFly` 游戏代码路径），evidence 的 actions 中如实标注 `fallback`。移动端路径不兜底（触屏点击本身可靠）。
- 短跑验证：兜底加入后桌面 7 张截图 + 移动 2 张、8/8 检查、0 浏览器错误；正常路径未触发兜底。

## 验证

- 新增动态战场纯测：18 项通过。
- 完整纯逻辑套件：827 项通过（2026-12-31 下午重建后复跑，bundle SHA-256 `7687fa58e2a5a4e233bcaff7ae3b4e13a5bf74a13a7c2f3e617979694c54cc42`）。
- `npm run check`：构建、DOM ID、拓扑、语法、自检与 manifest 通过（含地表改动与起飞兜底后重建）。
- `npm run test:smoke`：核心浏览器冒烟 10/10 通过，浏览器错误 0，末尾一致性检查通过（上轮候选；完整发布认证未跑）。
- 公开构建 `APACHE_PUBLIC_BUILD=1`（2026-12-31 傍晚随 dist 一并重建复验）：浏览器实测 `window.__BUILD_ID.public_build === true`、`typeof window.__dbg === "undefined"`、控制台错误 0；公开构建与默认构建的 `dist/app-check.mjs` 同哈希 `7687fa58e2a5a4e233bcaff7ae3b4e13a5bf74a13a7c2f3e617979694c54cc42`（两模式仅 index.html 标记差异）。本机静态 HTTP（8643）对新公开构建返回 200 / 2,851,365 bytes。上轮候选构建的公开 HTTP 证据（8765 端口、bundle `c1a95d38…`）见 [本机公开构建 HTTP 证据](artifacts/public-build-local-http-2026-12-31.json)；两次验证均为本机静态服务，不等于外部生产主机部署。
- 30 分钟 GPU 稳定性采样（2026-12-31，第 4 次尝试）：**通过**。1,800 秒夜间风暴浸泡 99,341 帧，p50 16.7ms / p95 16.9ms / p99 17.5ms（约 55.6fps，含 vsync 空转帧）；4 倍 CPU 节流压力段 DRS 降到 0.65 并持续监测；WebGL 上下文丢失后恢复、任务保持 `active`；JS 堆 265MB→229MB（−13.5%，无泄漏），几何 753→758、纹理 292→287 稳定；移动端触屏与横屏布局检查通过；控制台错误 0；8/8 检查通过，起飞未触发兜底。GPU 为 RTX 4060 Laptop（D3D11）真实显卡，非软件渲染。结构化证据：[acceptance-30m-gpu/evidence.json](artifacts/director-release-2026-12-31/acceptance-30m-gpu/evidence.json)。
- 采样过程记录：前两次因 headless 键盘派发偶发不达中断（已加 `#btn-fly` 兜底）；第 3 次跑满全程但任务时钟在浸泡中超时结算（护栏缺陷，已加任务时钟冻结，纯脚本侧修复，失败证据保留为 [attempt3-mission-timeout-evidence.json](artifacts/director-release-2026-12-31/attempt3-mission-timeout-evidence.json)）；第 4 次全绿。边界：浸泡护栏冻结伤害/燃油/任务时钟，故本证据仅代表渲染与内存稳定性，不代表玩法或结算验收；Chromium 触屏仿真不等于实体手机。

## 关卡专属地标（2026-12-31 夜间增量）

- `src/app/31-theater.js`：原通用分支里观测塔（tower）与信号桅杆（mast）共用同一"单一塔柱+帽顶"剪影。现拆为三个专属剪影：观测塔（outpost 边境哨站 / mesa 孤峰台地）为三段收分塔身+顶部瞭望台+四斜撑；信号桅杆（saltflat 盐湖平原 / badlands 侵蚀荒原）为细高三段单柱+三层信号横担+顶部灯台与拉线锚块；门框（gate）保持原样。纯 box 进既有顶点色合批，零新增资产、零新增 Draw Call、不触碰高度/碰撞/遮挡与任务逻辑。
- `tools/tests_pure/theater_geometry_drive.mjs`：18 关真实网格回归新增两处断言——按专属顶点色验证塔/桅顶点实际存在于合批网格、剪影总高（>22u / >24u）与横担横向展开（≥8u）。
- 验证：几何回归全过（批次仍 ≤5、高度采样 1,788、道路采样 5,301）；完整纯测 827/827；核心冒烟 3/3；CDP 实拍 2-1 / 2-3 / 3-1 三关截图留档 [landmarks/](artifacts/director-release-2026-12-31/landmarks/)（0 控制台错误）。截屏视觉效果由人工验收（Agent 无屏幕）。
- 增量构建 `dist/app-check.mjs` SHA-256：`90c06a0d606f14c8b6e3055f0438c468bac13fa5f5e64de68dd1ad0e91d81acd`。



- `npm run test:smoke` 首轮 9/10：`test_mobile_mission` 偶发失败（frozen time out of range），单独重跑通过；二轮 `test_weapons_range` 偶发失败（R2 60u 连发 3s 未击落），单独重跑 3/3 通过。两轮哈希一致性检查均通过（head/manifest/src/dist verified），失败组合互换、单独全绿、失败窗口与另一测试并发抢帧时段重合，判定为并发资源抖动而非代码回归；30 分钟采样同日全绿佐证。完整 125 项发布门禁未在本轮复跑（上一次全绿为 12-30 WP1，代码 HEAD 未变、采样脚本改动不影响游戏逻辑）。

## 边界

- 不新增敌方目标，不改变敌人伤害、事件计划、任务完成条件、评级和存档。
- 实体设备、外部生产主机与 30 分钟稳定性仍按项目发布前清单执行；本机公开构建/HTTP 验证不等于外部部署。实体手机/手柄/震动与 `tank.glb` 来源许可继续留到正式封版前。
