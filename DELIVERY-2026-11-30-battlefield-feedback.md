# 战场真实感第六批 · 交付记录

日期：2026-11-30

## 范围

1. 跳弹/穿透/有效命中分类与可见反馈。
2. 固定种子动态战场事件。
3. 死亡复盘与飞行快照。
4. FLIR/白热/黑热专业夜视传感器。
5. 跨无尽波次战斗痕迹及新任务清理。
6. 标准手柄输入、灵敏度与震动。

## 玩家操作

- `O`：循环 FLIR → 白热 → 黑热 → 关闭。
- 手柄左杆平移，右杆视角/转向，LT/RT 下降/上升。
- 手柄 X/Y 按住机炮/火箭，RB 地狱火，LB 干扰弹，A 起降，B 退出第一人称，Menu 夜视。
- 火花放射标记表示跳弹且不计命中率；竖线表示穿透；叉号表示有效命中或击毁。
- 实战任务会出现提前预警的增援、改道、车队、备用雷达或撤退事件。

## 设计边界

- 动态事件只改变现有目标路径或警戒叙事，不新建/复活目标，不提高伤害与射速。
- 夜视是确定性游戏传感器，不是真实红外设备仿真。
- 战斗痕迹跨无尽波次保留，新任务和重置完整清理。
- 手柄震动取决于硬件与浏览器支持；未做实体手柄验收。

## 修改文件

- 新增：`src/app/70-battlefield.js`、`93-battlefield.js`、`94-nightvision.js`、`95-gamepad.js`。
- 命中与反馈：`16-targets.js`、`65-weapons.js`、`70-app.js`、`70-start.js`、`18-audio.js`、`src/template.html`。
- 生命周期与输入：`70-loop.js`、`70-mission.js`、`70-missiontick.js`、`70-nightops.js`、`70-combat.js`、`46-fpview.js`、`72-uibind.js`、`77-mobilefire.js`、`81-narrative.js`、`40-post.js`。
- 文档与契约：`docs/module-contracts.md`、`CHANGES-2026-11-30-battlefield-feedback.md`。
- 测试：`test_hit_feedback.py`、`test_battlefield_next.py`、`test_battlefield_lifecycle.py`及对应纯逻辑驱动。

## 验证结果

- 纯逻辑：**212/212 PASS**。
- 定向浏览器：命中反馈、动态事件/夜视/手柄/复盘、生命周期三组均通过。
- 完整浏览器清单：**98/98 PASS**，运行后一致性为真。
- 门禁证据：`C:\Users\huang\.claude\tmp\apache-sixth-full\evidence-20261130-174222-2272.json`。
- 因工作树未提交，完整回归采用快跑通道；`certification_valid=false` 不等于测试失败，但不能作为干净提交的发布认证。
- 构建、模块拓扑、DOM ID、资源引用、重名与语法检查通过。
- 真实游戏入口采样（RTX 4060 Laptop，D3D11）：桌面 **60.6 FPS**、黑热 **61.2 FPS**、白热 **60.4 FPS**、844×390 移动端 **59.5 FPS**。
- 游戏态渲染统计：约 **204～207 draw calls / 70.3～71.1 万三角形**；移动端视口不等于真实手机 GPU，仍需真机验收。
- 截图与采样：`tools/tests/sixth_orbit_day.jpg`、`sixth_night_blackhot.jpg`、`sixth_night_whitehot.jpg`、`sixth_mobile_landscape.jpg`、`sixth_metrics.json`。

## 独立审查修复

- 修复机炮对卡车/油桶延迟结算漏伤。
- 修复无尽清波先 reset 后开保留导致残骸被提前销毁。
- 修复夜视多目标热表单例别名复用。
- 修复夜视旧全场景扫描覆盖传感器结果、关闭后材质与贴图残留。
- 修复无手柄每帧清键/扳机，重连按住武器误发。
- 修复跨波熄灭残骸无限冒烟、`_chain` 跨局残留与事件目标字典序选择。

## 未完成/未宣称

- 未提交 Git、未改 CI、未删除既有文件。
- 未做真人耳机听感、实体手柄、真机飞行手感与多显卡验收。
