# CHANGES 2026-12-24 · v6-g3 帧循环 / HUD / 任务复位：效率与状态修复

范围：仅 `src/app/70-*.js`（另：一条既有测试断言等价放宽，见末尾）。不加玩法、不加关卡、不碰受击方向功能。

## 游戏逻辑 / 状态
- **任务复位清跨局瞬态**（70-mission `_resetScenarioTransientFx`）：重试 / 重置靶场时清座舱裂纹、红闪、EMI、
  备用雷达窗口、战场事件文案、受控顿帧，并经 `HOST.killcam.end()` 收起上一局残留的击毁特写。
  旧实现只在补给/空投抢修时清裂纹，新局 FPV 仍是裂屏；备用雷达按连续的 S.time 计，新局开场仍"开机"。
  同时把 SAM/机务/敌机/叙事/资源六行复位搬进 `_resetScenarioThreats()`（原顺序），`resetScenarioState` 体长 1425→1238。
- **NaN 兜底真正可恢复**（70-loop `_recoverFlightNaN`）：旧兜底只复位 FLY 四个字段，但同帧「跟随高度」已把
  `orbit.tTarget.y` 与 `S._alt` 写成 NaN，下一帧又写回 NaN，相机永久黑屏。现同步复位派生缓存与非有限的相机目标，
  检测扩到 pitch/roll/userAlt。
- **照明弹按地面高度熄灭**（70-nightops）：战役地图有地形，旧判据 `y < 0.5` 让照明弹钻进山体继续燃烧。

## 执行效率（零视觉变化）
- 70-combat：`_tickSamwar` 帧内两个闭包提为模块函数（`_swOccluded` / `_swAddSite`）；`damageSys.update`、
  `threatFeedback.evaluate` 入参改 scratch；`_tickResources` 弹药基准走新 `missionPreparationAmmoInto`（`HOST.missionPreparation.ammoInto`）。
- 70-hud：座舱特效 `_tickCockpitFx` 样式值缓存（裂纹常驻整局不再逐帧写 6 个样式 + 准星 translate）；
  FARP `rtb-active` 变化才切；武器就绪态分字段比较（去掉每帧 3 次字符串拼接）。
- 70-sortie：导航面板 6.7Hz 刷新只写变化值（接通/断开/复位先作废缓存）；`checkSortieHome(m, out)` 帧内复用对象；
  巡航前视数组与地面查询闭包提为常量/模块函数。
- 70-sessionui：`shown()` 每元素一次 `getComputedStyle`，暂停层结果复用。
- 70-labels：锚点投影超出视口 ±1.2 NDC 时隐藏，机位转动时屏外标签零写入。

## 交互
- 70-hud：复位/落位瞬移（单帧 >3u）不再产生假过载（座舱边框跳动、桨拍声误升）。

## 测试
- 新增 `tools/tests_pure/test_v6_g3_loop_hud.py` + `v6_g3_drive.js`（12 项；9 项 node 真实求值，均在基线源码上反向验证为失败）。
- `test_v5_drone_wiring.py`：`drone: typeof kamikaze …threatView()` 字面量断言改为同义正则（兼容 `I.drone = …` scratch 赋值），
  接线语义不变。
