# v6-g3 审核：src/app/70-*.js（19 个文件）

基线：origin/main 2146744；工作副本 work/wt-v6-g3（分支 v6-g3）。只读审核，行号以基线为准。
范围：70-app / appmode / battlefield / camera / combat / hud / killcam / labels / loop / mission /
missiontick / nightops / operationui / play / radio / replay / sessionui / sortie / start。
（仓库内无 70-hitdir；70-combat `_hitFeedback` 的受击弧属既有 P5-G1 功能，按要求不碰。）

已修过、本轮不重复的：`_panelShift` 强制重排（已改 Observer 脏标）、modeState 每帧分配（A1）、
标签 B1 量化脏检查、雷达 0.08s 节流 + scratch、FARP 文本/宽度缓存、RWR/威胁 dataset 缓存、
`_tickModeChip` isOn 标量通道、`resetScenarioState` 清 `_fireBlocked`。

## 发现清单

| # | 维度 | P | 位置 | 证据 | 预期收益 | 方案 | 风险 |
|---|---|---|---|---|---|---|---|
| F1 | 逻辑/状态残留 | P0 | 70-mission.js:1298-1331 `resetScenarioState` | 座舱裂纹 `S._crack` 只在补给(70-combat:589)/空投抢修(70-hud:1241)清零；重试/重置靶场不清——上一局受伤后新局 FPV 仍是裂屏。`S._backupRadarUntil`(70-battlefield:74) 按 S.time 30s 窗口，S.time 跨局连续，新局开场仍"备用雷达开机"；击毁特写 KC.on 跨局不结束（遮幅+慢动作带进简报，最多 2.4s）；`S._battlefieldEvent` 文案残留 | 新局干净 | 拆 `_resetScenarioThreats()`（搬移 samwar/damage/enemyAir/narrative/enemyVis/resources 六行，原顺序）+ 新 `_resetScenarioTransientFx()`（裂纹/红闪/EMI/备用雷达/战场事件/killcamEnd/hitstop）；函数体从 1425 降到 1400 以内 | 低：只清瞬态 |
| F2 | 逻辑/NaN | P0 | 70-loop.js:326 + 588-593 | NaN 兜底只复位 FLY.x/z/alt/yaw；但同帧 326 行 `orbit.tTarget.y += (FLY.alt - S._alt)*0.92` 已把相机目标写成 NaN，且 `S._alt=NaN`；复位后下一帧 `0 !== NaN` 再次写 NaN → 相机永久 NaN、黑屏，兜底形同虚设。pitch/roll/userAlt 为 NaN 时也不触发 | 兜底真正可恢复 | 提 `_recoverFlightNaN()`：检测扩到 pitch/roll/userAlt；同步复位 S._alt/_fx/_fz/_leanP/_leanR/_bankR/_sink，orbit.tTarget/target 非有限时回到机体 | 低：仅异常路径 |
| F3 | 效率/每帧分配 | P1 | 70-combat.js:230-256、320、507 | `_tickSamwar` 每帧新建 `E.occluded`、`addSite` 两个闭包（E.occluded 还被敌机/无人机共用）；`_tickDamage` 每帧 `damageSys.update({…})` 字面量；`_tickThreatFeedback` 每帧 `evaluate({…})` 8 字段字面量 | 稳态每帧 −4 个短命对象（~240/s） | 模块级 `_swOccluded`/`_swAddSite` 函数 + `_dmgCtx`/`_tfIn` scratch；evaluate/update 均不持有入参（已核对 97/86 源码） | 低 |
| F4 | 效率/每帧分配 | P1 | 70-combat.js:557 → 70-mission.js:504 | `_tickResources` 每帧调 `HOST.missionPreparation.ammo(m)`，内部 `{ ...m.preparation.ammo }` 展开——所有战役部署局每帧 1 对象 | −60 对象/s | 新增 `missionPreparationAmmoInto(m,out)`，`ammo()` 改为调用它（语义不变）；HOST.missionPreparation 增 `ammoInto`，帧内用 scratch | 低 |
| F5 | 效率/DOM | P1 | 70-hud.js:204-251 `_tickCockpitFx` | 每帧无条件写 `#fp-reticle.style.translate`（无后坐时也写 ''）；裂纹持久（F1）期间 `#cockpit-fx` 6 个 style 每帧写 + 5 次 toFixed 字符串，整局不停 | 稳态写入 → 0 | 每个 style 走值缓存（同值不写）；EMI 抖动只在 emi>0 时写 | 低：视觉等价 |
| F6 | 交互/反馈 | P2 | 70-hud.js:211-219 | 机体被复位/瞬移（重试、峡谷落位）时 y 突变→`vy/ay` 尖峰（钳 ±60）→座舱边框惯性跳动 + Blade Slap 强度误升 | 去掉复位瞬间假"过载" | 单帧位移 >3u 视为瞬移，重置差分基准 | 低 |
| F7 | 效率/DOM | P2 | 70-hud.js:1143/1148 `updateFarpHud` | 任务局每帧 `classList.add/remove('rtb-active')`；按 DOM 规范 add 已有 token 仍执行 update steps（重写 class 属性、排 MutationRecord） | 每帧 −1 次属性写 | 缓存 rtb 态，变化才 toggle | 低 |
| F8 | 效率/DOM+分配 | P2 | 70-sortie.js:185-219 `updateSortieNav`；52-60、129 | 6.7Hz 无条件写按钮 textContent（替换文本节点、使布局失效）/aria-pressed/disabled/hidden；每帧 `checkSortieHome` 新建 6 字段对象；巡航每帧 `[12,36,72]` 数组与 `groundAt` 闭包 | 稳态 DOM 写 → 0；每帧 −1~3 对象 | 值比较后写；`checkSortieHome(m,out)` 可选 scratch；常量数组/模块函数 | 低：sortie_drive 回归 |
| F9 | 逻辑/画质 | P1 | 70-nightops.js:183-215 照明弹 | 熄灭判据 `F.p.y < 0.5` 是世界绝对高度；战役地图有地形高度（HOST.groundHeightAt），伞降照明弹会钻进山体继续燃烧到 25s（光源/精灵在地下，地面突然变暗） | 落地即熄 | 改为 `F.p.y < 地面高 + 0.5` | 低 |
| F10 | 效率/每帧分配 | P2 | 70-hud.js:31-33 `_tickWeaponFeedback` | 每帧 3 次 `state+'|'+reason+'|'+action` 拼接并参与 === 比较（触发扁平化分配） | −3 字符串/帧 | 分字段缓存比较 | 低：契约测试已覆盖写入次数 |
| F11 | 效率/重排 | P2 | 70-sessionui.js:90-91 `shown()`；112-125 | 每个根元素调 2 次 getComputedStyle，sync() 内对 pause-dialog 再算 2 次；sync 由 body class 变化（击毁特写/回放/航线可见）触发 | 少一半样式查询 | 单次 getComputedStyle；pause 结果复用 | 低 |
| F12 | 效率/DOM | P2 | 70-labels.js:81 | 可见判据只看 z；锚点投影在视口外（x/y 超界）时仍逐帧写 left/top/width/transform | 机位移动时屏外标签零写入 | 加 x/y 视口外边距（±1.2 NDC）判隐 | 低：屏外本就不可见 |
| F13 | 效率/分配 | P2 | 70-hud.js:347 | FPV 指针未锁定时每帧 `label += ' · 指针未锁定'` 拼接 | 小 | 预拼常量 | 未实施（收益小） |
| F14 | 效率/分配 | P2 | 70-loop.js:200 `windVec()`（05-config） | 每帧返回新数组 | −1 数组/帧 | 需改 05-config（跨组） | 未实施：跨组文件 |
| F15 | 效率 | P2 | 70-hud.js:796、760 雷达 | 12Hz 每次新建 `toRadar` 闭包与环半径数组 | 小（12Hz） | 提模块函数 | 未实施：收益小、改动面大 |
| F16 | 交互 | P2 | 70-killcam.js:83-89 | 特写结束硬切回原机位（无过渡） | 观感 | 需动 50-controls orbit 过渡 | 未实施：跨组、需人工验收 |
| F17 | 逻辑 | P2 | 70-radio.js:174 | 轮换计数先 +1 再取模，首句总是第 2 条 | 文案 | 改先取后加 | 未实施：纯文案顺序，可能有测试依赖 |

计数：P0 2（F1、F2）；P1 4（F3、F4、F5、F9）；P2 11。
按维度：逻辑/状态 4（F1 F2 F9 F17）、效率 10（F3 F4 F5 F7 F8 F10 F11 F12 F13 F14/F15 合计）、交互 2（F6 F16）、画质 1（F9 兼）。

## 任务分解（拟实施 F1–F12）

1. F1：① 计量 resetScenarioState 正则体长度；② 新增 `_resetScenarioThreats` 搬移六行并在原位置调用；③ 新增 `_resetScenarioTransientFx` 并调用；④ vm 真实求值：S._crack 等被清、KC.on 被结束、函数体 ≤1400 且既有断言子串仍在。
2. F2：① 提 `_recoverFlightNaN()`；② vm：注入 FLY.alt=NaN + orbit.tTarget.y=NaN，调用后 FLY/S/orbit 全部有限，再跑一遍不再写 NaN。
3. F3：① 三处 scratch/模块函数；② vm 加载 70-combat 片段，两次 `_tickSamwar` 后 `_swEnv.occluded` 同一引用；`_tickDamage`/`_tickThreatFeedback` 两次调用入参同一对象且值正确。
4. F4：① `missionPreparationAmmoInto`；② vm：Into 与原 ammo 结果一致（standard/limited_ammo/无 preparation）。
5. F5+F6：① style 值缓存；② vm 假 DOM 计数：稳态 100 帧零写；裂纹常驻 100 帧零写；瞬移不触发边框位移。
6. F7：vm 计数 classList 调用。
7. F8：sortie_drive 既有回归 + 新 vm：稳态 nav 刷新零写；`checkSortieHome(m,out)` 复用对象。
8. F9：vm：地面高 10 的地形上照明弹在 y<10.5 熄灭。
9. F10：既有契约测试 + 新断言源码不再拼接 key。
10. F11/F12：源码断言 + vm（labels 屏外隐藏）。
