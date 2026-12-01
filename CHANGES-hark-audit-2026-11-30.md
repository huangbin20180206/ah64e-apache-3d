# CHANGES — Hark 全面审核与修复（2026-11-30 / 12-01，基线 01d4c97）

审核范围：五个维度（代码质量、运行效率、场景画质、互动体验、游戏逻辑），按文件分六组只读审核，共约 120 条（P0 9 / P1 40 / P2 71）。
本批修复约 105 条：**P0 全部 9 条已修**，P1 绝大部分已修，P2 中有把握的已修；需目视/真机确认的画质与手感项列入人工验收。

门禁：`node build.mjs` 通过（拓扑无反向引用、id 契约 195/170、死引用 0）；`node --check dist/app-check.mjs` 通过；
`pytest tools/tests_pure/` **205 passed**（基线 139，新增 66）；`test_ci_smoke.py` 见文末。

## P0（全部已修）
| # | 位置 | 问题 | 修法 |
|---|---|---|---|
| 1 | 16-targets.js AA 曳光 | 命中判定语义反转：预判命中的反而不结算 | 曳光开火时记 `will`，预判命中者弱制导并结算，不中者纯视觉；实际命中率回到设计值 p |
| 2 | 90-campaign.js / 92-progress.js 构造 | try 外读 localStorage，禁用存储时启动崩溃 | 在 try 内取存储，失败降级为内存存档 |
| 3 | 70-play.js N 键 / 70-mission.js | 未通关或演示模式按 N 跳关 | 仅游戏模式且本局 `done` 才进下一关；重开时清残留下一关状态 |
| 4 | 70-mission.js `_tickMission` | 地面目标清空后超时/损伤/弹尽判负不再执行（限时救援失效） | 三条判负移出互斥链，独立执行 |
| 5 | 72-uibind.js | window 级 pointerup 停火，多指操作误停机炮/火箭 | 按钮自身指针捕获，仅本按钮 up/cancel/lostcapture 松扳机 |
| 6 | 72-uibind.js | A 键同时左转与开关成就面板 | 成就面板改 M 键（全仓确认 M 未占用），模板提示同步 |
| 7 | 46-fpview.js + 72-uibind.js | FPV 下 X 同时右侧飞与发火箭 | 保留 Z/X 侧飞（与 #fp-tip、test_hover_translation 一致），FPV 下 X 不再开火箭；73-coach 文案同步 |
| 8 | 65-weapons.js | 破片复用未重置 scale | 复用与隐藏时复位 scale/rotation |
| 9 | 88-enemyvis.js | 坠毁动画接管新一波敌机、横滚残留 | 新机上线强制结束坠毁并补爆炸；live 态与 clearVisual 复位 rotation.z |

## 分组修复摘要
- **g1（00–19）13 条**：AA 曳光朝向；flashHit 卡橙与同型号串闪；远景沙丘外缘断崖（门限 48→49.5）；townSegBox 零分配；标准档倒影滞后；受损烟 sRGB；reset 恢复巡逻；兜底模型资源释放；道具加载失败不永久缓存；音频抖动独立随机源；沙漠下洗 count；峡谷碰撞闭包。
- **g2（20–32）16 条**：草地压痕按时间淡出（与帧率无关）；水面特效以 WATER_Y 为基准；空中靶 reset 复位姿态、湖面坠落高度；接地阴影按距离淡出（新增 `W.updateContact`，70-loop 已接入）；步兵/生活 InstancedMesh 空时隐藏；履带/压痕累计衰减；树火焰高度、树木复原条件、湖岸内缘；bulletHit 上限；多处每帧分配去除；下洗贴花缓存。阴影跟随 `W.followShadow` 已备好但**未启用**（需目视）。
- **g3（40–65）16 条**：破片 scale；地狱火触地判定；尾烟按距离吐、烟池优先级回收；分解态炮管后坐零点；屏外箭头背后取反；桨盘渐变半径；胶片颗粒移到 sRGB 之后；炮口箍挂到炮管节点；Betty 静音门控（新增 HOST.audio 槽，70-start 注册）；火箭/曳光触地用真实地面高度；幸存者挥手限频与远距跳过；锁定音按目标身份；滚轮 deltaMode；`hfReady()`（HUD 改读真实可发射数）。
- **g4（70-*）23 条**：上述 P0 3/4；航电失效读数恢复；变体只在简报阶段可切、开打后焦点移开；峡谷 HUD 脏检查；照明弹点光源预建；切后台挂起音频并重置时钟；补给弹药计入结算基数、命中率钳 100%；制空关敌机撤离提示与凑不满判负 `escaped`；难度系数每帧一次；任务面板脏写；分数脏检查；hitMark 定时器；基地设施毁伤刷新 HUD；击落敌机无线电；终结镜头判定；加载进度无 Content-Length；上下文恢复复原标题；截图失败改 toast（契约表 70-camera 依赖加 toast）。
- **g5（71–82 + template）21 条**：上述 P0 5/6；右摇杆升降按 dt 积分；雷暴二次闪逐帧计时、离开雷暴清状态；配乐胜利态清理、噪声 buffer 缓存、后台不追帧；导览/航线冷启动先落地再启旋、状态判断；过场跳过忽略按键重复与单独修饰键；沙尘统一缓变；受击闪色备份修复；面板按钮 aria 同步；减少动态效果时不自动播开场；Esc 焦点回归；触控目标 ≥44px；热成像键状态同步；航线结束恢复用户扫描设置；图鉴 Tab 焦点陷阱。82-cutscene 的 `HOST.cutsceneState` 增加 `get on()`。
- **g6（83–92 + build.mjs）18 条**：上述 P0 2/9；SAM 规避结算与导弹数无关（原先几乎永不触发）；持久成就不重复 toast；伤害不再取整（难度系数生效）；敌机超出视距不开火、距离衰减方向改正、站位回到 24–30u 设计带；补给期间不耗油、停坪只补一次；最高分补落；build.mjs 中文/空格路径（fileURLToPath）、非 git 目录静默；锁定中发射位被毁回 idle；结算损伤 1 位小数与保档文案；存档分段读取与损坏备份；`hasOwnProperty` 判定评级。

## 跨文件配合（合并时完成）
70-loop 接入 `W.updateContact`；72-uibind FPV 下 X 不开火箭；73-coach 文案；01-host 新增 `audio` 槽 + 70-start 注册；70-hud 地狱火读 `hfReady()`；82-cutscene `get on()`；70-camera 截图失败 toast + docs/module-contracts.md 依赖。g2 契约补充：26-airtargets/31-scenery 依赖 WATER_Y，30-world 依赖 smoothstep。

## 未修（原因）
- 画质需 A/B 截图：heightToNormal 绿通道、停机坪磨损、草地 Path2D 分桶、压痕纹理颜色空间、景深半分辨率、最细一级辉光、DOF 强度 uniform、0.75 档 MSAA。
- 需改其它模块或较大重构：运行中降档整张重传贴图（70-app applyQuality 加 auto）、00-utils 死函数删除（需改契约）、wheels.glb 拆左右轮、AZERTY 物理键位、雷暴加雨、iOS 安全区 viewport-fit、正 tabindex（Phase 11 既定设计，测试断言）。

## 新增测试
`tools/tests_pure/test_hark_2026_11_30_g1..g6.py` 及驱动 `hark_g1..g5_drive.js`、`hark_g6_{storage_throw,crash_respawn,rtb}.js`。
浏览器测试同步：`tools/tests/test_mobile_drive.py`（摇杆积分）、`tools/tests/test_weather.py`（沙尘缓变条件等待）。
