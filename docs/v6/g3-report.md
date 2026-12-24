# v6-g3 报告：src/app/70-*.js（帧循环 / HUD / 任务状态机）

- 分支 / 工作副本：`v6-g3` @ `work/wt-v6-g3`，基于 origin/main 2146744
- 提交：**6aa3b8f**（单个提交，中文消息）
- 补丁：`work/v6/g3.patch`（`git format-patch origin/main..HEAD --stdout`，1056 行；13 文件 +605/−85）
- 审核明细：`work/v6/g3-audit.md`（含证据、方案、风险与任务分解）

## 一、审核发现（17 项）

| P 级 | 数量 | 编号 |
|---|---|---|
| P0 | 2 | F1 任务复位跨局瞬态残留；F2 NaN 兜底不可恢复（相机永久 NaN） |
| P1 | 4 | F3 作战帧每帧闭包/字面量；F4 补给判定每帧展开对象；F5 座舱特效整局逐帧样式写；F9 照明弹钻进山体继续燃烧 |
| P2 | 11 | F6 瞬移假过载；F7 FARP 每帧 classList；F8 航线面板无条件写 + 每帧对象；F10 每帧拼 key；F11 双重 getComputedStyle；F12 屏外标签写坐标；F13–F17（未实施） |

按维度：游戏逻辑/状态 4、执行效率 10、交互体验 2、画质 1（F9 兼）。

## 二、已实施（12 项：F1–F12）

| # | 文件:行（提交后） | 改了什么 | 收益 | 测试 |
|---|---|---|---|---|
| F1 | 70-mission.js:1305 `_resetScenarioThreats`、:1316 `_resetScenarioTransientFx`；70-killcam.js:90 `KC.end` | 复位时清座舱裂纹/红闪/EMI、备用雷达窗口、战场事件、顿帧，经 `HOST.killcam.end()` 收起残留特写；六行威胁/资源复位按原顺序搬出，`resetScenarioState` 体长 1425→**1238**（<1400） | 重试/重置靶场后新局干净（不再裂屏、不再"备用雷达开机"、不带特写进简报） | drive `reset_transients`（真实切片求值，校验清零、调用顺序、体长） |
| F2 | 70-loop.js:133 `_recoverFlightNaN`，:608 调用 | 检测扩到 pitch/roll/userAlt；同步复位 S._alt/_fx/_fz/_lean*/_bankR/_sink，非有限的 orbit.tTarget/target 回到 (0,1.1,0) | NaN 后可恢复，不再永久黑屏 | drive `nan_recover` |
| F3 | 70-combat.js:31 `_swOccluded`、:36 `_swAddSite`、:46 `_dmgCtx`、:47 `_tfIn` | 帧内两个闭包提为模块函数；机务/威胁评估入参改 scratch（已核对 86/97 只读不持有） | 稳态每帧 −4 个短命对象（≈240/s） | drive `combat_scratch`（跨帧同一引用 + 值正确 + SAM 阵位仍收集） |
| F4 | 70-mission.js:508 `missionPreparationAmmoInto`；70-combat.js:25 `_rsAmmo` | `ammo()` 改为调 Into（语义不变）；HOST.missionPreparation 增 `ammoInto`，帧内写 scratch | 战役部署局每帧 −1 对象 | drive `prep_ammo`、`combat_scratch` |
| F5 | 70-hud.js:207 `_ckStyle`/`_ckSet` | 准星 translate 与 #cockpit-fx 6 个样式值缓存，同值不写；EMI 抖动只在干扰期写 | 裂纹常驻期间稳态样式写 → 0 | drive `cockpit_fx`（120 帧零写） |
| F6 | 70-hud.js:222 | 单帧 >3u 视为瞬移，重置过载差分基准 | 复位/落位不再边框跳动、桨拍声误升 | drive `cockpit_fx`（瞬移后 ay=0，真实爬升仍有响应） |
| F7 | 70-hud.js:1155 | `rtb-active` 只在态变化时 add/remove（保留既有测试要求的 `fEl.classList.add('rtb-active')` 写法） | 任务局每帧 −1 次 class 属性重写 | drive `farp_class` |
| F8 | 70-sortie.js:6/9/174 等 | 导航面板 6.7Hz 刷新只写变化值，接通/断开/复位先作废缓存（只会多写不会漏写）；`checkSortieHome(m,out)` 帧内复用；前视数组常量化、地面查询闭包提为模块函数 | 稳态 DOM 写 → 0；每帧 −1~3 对象 | drive `sortie_nav`（含"同窗口接通又断开"文案正确）+ 既有 sortie_drive 14 项 |
| F9 | 70-nightops.js:209 | 照明弹熄灭判据改为"地面高 + 0.5u"（地形查询非有限时退回 0） | 战役山地不再"地下燃烧"到 25s | drive `flare_ground` |
| F10 | 70-hud.js:32 | 武器就绪态分字段比较 | 每帧 −3 次字符串拼接 | 源码断言 + 既有 test_weapon_feedback_contract |
| F11 | 70-sessionui.js:90 | `shown()` 单次 getComputedStyle；sync 内暂停层结果复用 | 会话同步样式查询减半 | 源码断言 |
| F12 | 70-labels.js:81 | 锚点 NDC 超出 ±1.2 视为不可见 | 机位转动时屏外标签零写入 | drive `labels_offscreen` |

反向验证：`v6_g3_drive.js` 的 9 个用例在 2146744 基线源码上**全部失败**，在本提交上全部通过。

## 三、未实施及原因
- F13 FPV 未锁指针时每帧拼模式徽标文案：收益太小。
- F14 `windVec()` 每帧返回新数组：函数在 05-config（其他组文件），留给对应组/合并时处理。
- F15 雷达 12Hz 闭包/数组：频率低、改动面大，收益不值。
- F16 击毁特写结束硬切：需改 50-controls 过渡，跨组且需人工观感验收。
- F17 无线电轮换首句是第 2 条：纯文案顺序，可能有隐性依赖，未动。
- 附带发现（他组文件，未动）：46-fpview.js:906-908 FPV 航向带每帧对 `#sortie-nav` 调 `getBoundingClientRect()`（强制重排），建议对应组缓存/降频。

## 四、门禁结果（最终提交后）
- `node build.mjs` ✅；`node --check dist/app-check.mjs` ✅
- `check_topology_selftest` 8/8 ✅；`check_undefined_selftest` 7/7 ✅，影子基线 **96**（与基线一致；中途曾因 sessionui 解构写法被启发式误报升到 97，已改写消除）
- `check_manifest` 122 项 1:1 ✅（新测试是纯测试，不进浏览器清单）
- `pytest tools/tests_pure`：**682 passed**（基线 670，+12 新增，0 失败）
- 浏览器回归：**未跑成**——沙箱 chromium 缺系统库（libatk-1.0.so.0），playwright 无法启动；已按规矩用 PID 关闭临时 http 服务。

## 五、跨组改动
- 无跨组源码改动（只改 70-*.js）；未改 docs/module-contracts.md、template.html、build.mjs（新接口走 HOST 槽位方法 `HOST.killcam.end`、`HOST.missionPreparation.ammoInto`，不新增跨文件顶层符号）。
- 测试调整 1 处：`tools/tests_pure/test_v5_drone_wiring.py` 把 `"drone: typeof kamikaze … threatView() : null" in s` 字面量断言改为同义正则 `drone\s*[:=]\s*typeof kamikaze …`。理由：威胁评估入参改为 scratch 属性赋值（`I.drone = …`），接线语义与强度不变。
- 新文件：CHANGES-2026-12-24-v6-g3-loop-hud.md、tools/tests_pure/test_v6_g3_loop_hud.py、tools/tests_pure/v6_g3_drive.js。

## 六、需人工 / 真机验收（逐条可操作）
1. **裂屏不跨局**：进任一战役关，FPV（C）里吃几发高炮直到座舱出现裂纹 → 结算或按"重试"→ 新局起飞进 FPV，挡风玻璃应无裂纹、无红闪。
2. **重置靶场同上**：展示/靶场模式受伤出现裂纹后点"重置靶场"，裂纹消失。
3. **特写不带进新局**：设置 `localStorage.ah64_killcam='all'`，击毁一辆车触发特写的同时立刻按重试 → 新简报不应有黑边与慢动作。
4. **照明弹（夜战山地关）**：在有起伏地形的夜间战役关于山坡上方投照明弹，伞降到地面附近应熄灭，不应钻进山体后地面突然变暗/光源消失却仍"燃烧"。
5. **复位无边框跳动**：FPV 高空悬停时按重试，复位瞬间座舱边框不应上下抽动、桨拍声不应突然变大。
6. **航线面板**：战役关接通"航线巡航"→ 按方向键接管 → 按钮文案应立即回到"航线巡航"、aria-pressed=false；返航阶段距离/引导文字仍逐 0.15s 更新。
7. **FARP 补给条**：飞回 FARP 补给时进度条出现并走到 100%，补给结束后进度条隐藏。
8. **展示模式标签**：开启部件标签后转动镜头，标签移出画面再移回时正常出现、引线指向正确。
9. **性能（GPU 机，推断）**：Chrome Performance 录 30s 战役悬停交战，对比 minor GC 次数与 Recalculate Style 次数应不高于基线；SwiftShader 下帧率数字仅作推断。
