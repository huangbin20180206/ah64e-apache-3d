# v6-g4 只读审核：src/app/71–99 + template.html（2026-12-24）

基线：origin/main 2146744（工作副本 `work/wt-v6-g4`，分支 v6-g4）。基线门禁全绿（pytest 670 passed）。
行号均指基线文件。P 级口径见 BRIEF：P0 崩溃/卡死/残留/泄漏；P1 明显错误逻辑/手感可读性/确定的每帧分配或强制重排；P2 有把握的优化。
帧率相关只做“推断”，证据为代码路径 + node 计数。

## 一、发现清单

### A. 游戏逻辑（敌方 AI / SAM / 无人机 / 伤害 / 天气 / 存档）

| # | 位置 | P | 问题与证据 | 预期收益 | 方案 | 风险 |
|---|---|---|---|---|---|---|
| L1 | 84-samwar.js:140-148, 180-185, 173-177 | P1 | `requireSiteValidation` 下，导弹在飞（phase=launch）期间锁定我的发射位被摧毁 → 只把 `site=null`，phase 仍是 launch；导弹结束后 `live===0 && engage` 直接 `phase='track'` 沿用空 site；lock 到期 `_fireFrom(null)` 返回 `false`（不是 `'los'`）→ 又进 launch → 下帧再回 track……玩家持续收到“雷达跟踪/导弹锁定”告警却永远不会出弹，也不计 lockBrokenN（幽灵锁定循环）。 | 摧毁发射位后告警即时消失，RWR 与实际威胁一致 | launch→track 时若 site 已失效则重新从合法发射位抽取（无合法位则回 idle）；lock 到期 site 为空时回 idle 并计 lockBrokenN | 低：仅影响 site=null 的分支；纯模块可 vm 驱动 |
| L2 | 80-music.js:47-67, 78-83 | P1 | `setMode('battle'/'ambient'/'idle')` 不清 `_victory`；胜利旋律后 1.6s 内重开任务（或 failMission→ambient 后再 battle）时，`update()` 仍看到 `_victory=1` → 强制 `setMode('ambient')`，新任务战斗配乐被掐掉，整局无鼓点。AudioContext 未就绪时 setMode('victory') 的 `_victory` 永不复位，同样会在之后吞掉 battle。 | 任务配乐状态机一致 | 非 victory 模式切换时清 `_victory`（已足以消除吞 battle；“ctx 缺失时不挂起”未做，避免改变浏览器测试 test_music 读到的 victory===1 口径） | 低 |
| L3 | 88-enemyvis.js:389-414 | P1 | 敌武装直升机坠毁动画的触地判定是绝对高度 `position.y <= 0.4`，不看地形（同文件无人机坠落已用 `HOST.groundHeightAt`）。山地/峡谷/雪原地形高于 0 时残骸穿入山体继续下落到 y=0.4 才爆炸；峡谷底低于 0 时在半空爆炸。 | 坠毁爆点贴地，视觉正确 | 触地改为 `groundHeightAt(x,z)+0.4`，爆点 `gy+0.5` | 低 |
| L4 | 88-enemyvis.js:340-345, 307（Euler 顺序） | P1（画质/可读性） | 敌机与无人机 group 用默认 Euler 'XYZ'，代码却按“先偏航后俯仰”写 `rotation.y=atan2(hx,hz)`、`rotation.x=-asin(hy)`。XYZ 顺序下俯仰绕世界 X 轴：航向沿 ±X 时机头俯仰为 0，航向 −Z 时俯仰反号——俯冲的沙赫德朝 −Z 飞时机头上扬。项目其它处（16-targetmodels:554、70-loop:310）均用 'YXZ'。 | 机头始终指向真实飞行方向（俯冲/爬升可读） | 构造期 `g.rotation.order='YXZ'`（敌机 ×2、无人机 ×3） | 低：只改朝向合成顺序 |
| L5 | 92-progress.js:117-131 | P1（存档一致性） | 读到损坏 JSON 或**未来版本**存档时 `_mem=fresh`，首次结算 `_persist()` 即把原档覆盖，用户切回新版本后进度永久丢失；状态文案虽提示“旧存档无法读取”，但没有任何备份。 | 不可读存档不被静默销毁 | 覆盖前把原字符串一次性备份到 `ah64_progress_unreadable`（已有备份不覆盖），状态文案说明 | 低：只多一次 setItem |
| L6 | 86-damage.js:213-218 | P2 | `weaponsCycle()` 在未卡壳时也能启动，失败分支保持 `jammed=true` 会把好枪卡死。UI 层（72-uibind:109）已拦“未卡壳无需上膛”，故当前不可达。 | — | 记录不改（入口已守卫） | — |
| L7 | 87-enemyair.js:493-505 / 84-samwar.js:282 | P2 | 单槽 `hitPending` 同帧两发命中后者覆盖前者（伤害丢失），注释已声明可忽略 | 极小 | 不改 | — |
| L8 | 97-threatfeedback.js:83-258 | P2 | evaluate 每帧新建 active 数组与条目、state 对象（无威胁时也建） | 每帧少 2 个对象 | 未实施：消费方语义“本帧新建快照”，收益小于回归风险 | — |

### B. 交互体验 / 可访问性

| # | 位置 | P | 问题与证据 | 预期收益 | 方案 | 风险 |
|---|---|---|---|---|---|---|
| U1 | 71-armory.js:499-511 | P1 | 图鉴为 `role=dialog aria-modal=true` 全屏层，但捕获监听对 Tab 只 `stopImmediatePropagation` 不 `preventDefault`，焦点会 Tab 出图鉴，落到被遮住的面板按钮上（读屏与键盘用户迷失）。 | 焦点圈定在图鉴内 | Tab/Shift+Tab 在「图鉴容器 ↔ 关闭按钮」间循环 | 低 |
| U2 | 72-uibind.js:658-712 | P1 | 成就抽屉打开时焦点移到「关闭」，关闭（按钮/Esc/A 键）后焦点留在已隐藏按钮上→丢到 body；操作说明抽屉中「再看 30 秒出动说明」等按钮同理。注释称“焦点恢复同 P11 模式”但未实现。 | 关闭后焦点回到顶栏触发按钮 | close 时若焦点在抽屉内，回焦 `btn-arcade`/`btn-help` | 低 |
| U3 | 73-keycard.js:154-163 | P1 | 30 秒出动说明（aria-modal）关闭后 0.26s 删除节点，焦点随节点消失落到 body，未回到打开前元素（如帮助抽屉里的「再看」按钮）。 | 焦点连续 | 打开时记 opener，关闭时若仍可聚焦则回焦 | 低 |
| U4 | 76-mobile.js:150 | P1（手感） | 右摇杆 `_altIntent = -dy/R` 无死区：横推转向时手指的微小纵向分量持续改变悬停高度（例：横推 dy=±4px→±0.12 意图，≈1u/s 漂移）。左摇杆有 35% 阈值，右摇杆偏航也有，唯独升降没有。 | 转向不再“顺带”掉高/爬高 | 15% 径向死区 + 线性重标定（满偏仍为 ±1） | 低：满偏行为与既有断言一致 |
| U5 | 76-mobile.js:116-117 | P1（效率） | 每个 pointermove（触屏 60–120Hz）都 `getBoundingClientRect()`，且紧接上一次 move 写了 `knob.style.transform` → 强制同步样式/布局（确定的逐事件强制重排）。底座在拖动期间不移动。 | 拖动期间零强制重排 | pointerdown 时缓存底座矩形，move 复用；释放时清缓存 | 低 |
| U6 | 72-uibind.js:126-134 | P2 | 机务面板 `sync()`（70-hud 2Hz）无条件重写 4 个按钮 textContent 与 title，无变化也产生 DOM 变更与样式失效 | 消除空写 | 文本比较后再写 | 极低 |
| U7 | 77-mobilefire.js:95 | P2 | 「热成像」键 `.lit` 仅在触屏点按时同步，键盘 O / 手柄切换夜视后状态过期 | 小 | 未实施（需 70 层回调，跨组） | — |
| U8 | 18-audio.js:311（跨组 g1） | P2 | `setMix` 每次 input 事件写 localStorage（拖动滑杆每秒数十次同步写盘） | 小 | 未实施：属 g1，建议 g1 做 250ms 防抖 + pagehide 落盘 | — |

### C. 执行效率 / 画质（天气、音频、敌方单位）

| # | 位置 | P | 问题与证据 | 预期收益 | 方案 | 风险 |
|---|---|---|---|---|---|---|
| E1 | 79-weather.js:313-325 | P1（画质缺陷） | 雨丝实例矩阵列向量写反：第 0 列（局部 X，宽 0.03）写成 (0,1.35·cosθ,0)，第 1 列（局部 Y，长 1.35）写成 (sinθ,0,0)。结果世界竖直高度 = 0.03×1.35≈0.04u，水平长度 = 1.35×sinθ（θ≈0.12 rad 时≈0.17u）——暴雨的 360 根“雨丝”实际是几乎看不见的水平小屑。node 实测矩阵可证。 | 暴雨真正呈现斜落雨丝 | 局部 Y→沿下落速度方向的单位轴（长 1.35），局部 X→水平且垂直于相机视线的宽度轴（柱面公告板，零分配标量计算） | 低：同池、同 count、同材质 |
| E2 | 79-weather.js:294,338,358 | P2 | `windVec()` 每次返回新数组；沙暴每帧调 2 次（_updateDust + _writeDust）、暴雨 1 次 | 每帧少 1–2 个数组分配 | update 内取一次，经参数下传 | 极低 |
| E3 | 88-enemyvis.js:398-399 | P2 | 坠毁火焰 puff 参数对象字面量每 0.04s 新建 | 少量分配 | 提为模块常量 `_EV_PUFF_FIRE` | 极低 |
| E4 | 88-enemyvis.js:378-385 | P2 | 命中曳光每帧发一个 puff（帧率相关：144Hz 下 0.45s ≈65 个，60Hz ≈27 个） | 高刷屏粒子池压力减半以上（推断） | 未实施：会改变视觉密度，需人工比对 | — |
| E5 | 80-music.js | — | 已核：节点均 start/stop 自动释放，噪声缓冲共享，无泄漏；setInterval 100ms 空转成本可忽略 | — | 无需改 | — |
| E6 | 79-weather.js:57 | P2 | 雨池不随画质档缩放（沙尘按 effects 缩放） | 低档省 ~40% 雨丝上传（推断） | 未实施：test_sprint5_weather_chain 锁定 0.75 档 count=360，需改断言 | — |

### D. 计数

| 维度 | P0 | P1 | P2 |
|---|---|---|---|
| 物理与游戏逻辑 | 0 | 4（L1 L2 L3 L5） | 3（L6 L7 L8） |
| 交互体验 | 0 | 4（U1 U2 U3 U4） | 3（U6 U7 U8） |
| 执行效率 | 0 | 1（U5） | 4（E2 E3 E4 E6） |
| 画质 | 0 | 2（L4 E1） | 0 |
| 合计 | 0 | 11 | 10 |

## 二、任务分解（准备实施项）

1. **L1 SAM 幽灵锁定**：① launch 分支 `live===0` 时若 `!this.site` → 有合法位则重抽，否则 idle；② lock 到期 `!this.site` → idle + lockBrokenN++；③ vm 测试：建锁→发射→requireSiteValidation 下移除发射位→导弹自毁后 10s 内不应再出现 lock 且不出弹；对照组（发射位仍在）仍能二次发射。
2. **L2 配乐状态**：① setMode 非 victory 分支清 `_victory`；②（取消：会改变 test_music 口径）；③ vm 测试 victory→battle→update(2s) 仍为 battle。
3. **L3/E3 坠毁触地**：① crash 循环读 `HOST.groundHeightAt`；② 常量化火焰 puff；③ vm+THREE 测试：地形高 10 时残骸在 y≈10.4 处爆炸、不穿到 0.4。
4. **L4 Euler 顺序**：① 敌机/无人机 group `rotation.order='YXZ'`；② THREE 测试：任意 (hx,hy,hz) 经 update 后 group 的 +Z 世界方向与机头向量点积 >0.999。
5. **L5 存档备份**：① `_load` 不可读分支备份原串；② vm 测试：未来版本档 → record 后备份键保留原串，主键为 v3。
6. **E1/E2 雨丝矩阵 + windVec**：① 重写 `_updateRain` 矩阵为柱面公告板；② update 内单次 windVec 下传 `_updateDust/_writeDust/_updateRain`；③ 测试：雨丝长轴长度≈1.35 且与竖直夹角 <30°，宽轴水平且 ⟂ 视线，全部有限；既有天气预算/渐变测试保持通过。
7. **U1 图鉴 Tab 圈定**：Tab 在容器与关闭按钮间循环；源码 vm 测试（DOM 桩）。
8. **U2 抽屉回焦**：closeHint/closeArcade 回焦触发按钮；源码契约测试。
9. **U3 keycard 回焦**：记录 opener、关闭回焦；源码契约测试。
10. **U4/U5 右摇杆死区 + 矩形缓存**：vm 测试：横推 dy=4px 时 altitudeIntent=0；满偏仍 =1；拖动 20 次 move 只取 1 次矩形。
11. **U6 机务面板空写**：比较后写；源码契约测试。
