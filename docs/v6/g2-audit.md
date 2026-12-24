# v6-g2 审核报告（组号 N=2，2026-12-24）

范围：`src/app/` 40–69（40-post、45-flight、46-fpview、47-betty、48-rescue、49-assist、50-controls、60-model、62-detailparts、64-weapontex、65-weapons、69-operations）。
基线：origin/main 2146744；工作副本 `$P/work/wt-v6-g2`（分支 v6-g2）。行号均为基线行号。
重点维度：物理逻辑 > 后处理画质 > 执行效率 > 操控手感。已对照 PERF-AUDIT（A1–A7 已做）、CHANGES-12-2x、HANDOFF-12-2x，下列项均为未修过的新发现。

P 级口径：P0 崩溃/卡死/NaN/泄漏；P1 明显错误逻辑/手感可读性问题/确定的每帧分配或强制重排；P2 有把握的优化。
帧率相关收益在本环境（无 GPU）只能标"推断"，证据用 node 计数。

## 一、发现清单

### A. 物理与游戏逻辑

| # | 位置 | P | 问题与证据 | 预期收益 | 方案 | 风险 |
|---|---|---|---|---|---|---|
| L1 | 47-betty.js:95-99 | **P1** | AMMO 低弹药告警在"任务准备"关卡永不触发：`HOST.missionPreparation.ammo(m)` 返回 `{gun, rocket, hellfire}`（70-mission.js:504/69-operations.js:13），Betty 却读 `cap.hf` → `undefined` → `totalMax = NaN`，`NaN > 0` 为假，整段判据静默失效。 | 准备型关卡恢复 AMMO 语音告警 | 读 `cap.hellfire`（兼容 `cap.hf`），非有限数一律按 0 | 低：只改求和字段 |
| L2 | 47-betty.js:80-84 | **P1** | ALTITUDE 告警用世界高度 `FLY.alt < 4`，而非离地高度。远征/山地关卡地面抬高（`HOST.groundHeightAt` 取地形/战区/峡谷最大值 ≥0），高地上低空下降不报警；判据与 IHADSS 雷达高度（46:1024 用 AGL）不一致。 | 告警与平显雷达高度同源，高地有效 | `agl = alt - groundHeightAt(x,z)` | 低：平地 ground=0 行为逐位不变 |
| L3 | 47-betty.js:72-76 | P1 | 静音/暂停/页面隐藏时直接 return，`_prevAlt` 不更新；恢复后首帧用陈旧高度算下降率 → 误报 ALTITUDE。另：静音期间**每帧**调用 `speechSynthesis.cancel()`。 | 去掉误报；静音期零语音 API 调用 | 静音分支同步 `_prevAlt`；仅在 `speaking/pending` 时 cancel | 低 |
| L4 | 46-fpview.js:1040 | **P1** | IHADSS 提前量环用弹速 260 u/s，机炮曳光实际 355 u/s（65-weapons.js:356 phys1 已改）。提前量被放大 355/260 ≈ 1.37 倍，按环瞄准会系统性打在目标前方。 | 空中目标提前量正确 | WeaponRig 暴露 `gunVel`（曳光同源），46 读 `rig.gunVel` | 低 |
| L5 | 65-weapons.js:1132-1135 | **P1** | 火箭对地半瞄准：①门限 `a.root.position.y <= 4` 是世界高度；②瞄点 `set(tgt.pos.x, 0.9, tgt.pos.z)` 写死世界 y=0.9。地形抬高时瞄点钻进地下（同文件 shoot/launchHf 都用 `(pos.y||0)+0.9`），火箭被拽向地面提前触地。 | 高地火箭对地命中恢复 | 门限改 AGL；瞄点改 `(tgt.pos.y||0)+0.9` | 低：平地逐位不变 |
| L6 | 65-weapons.js:742 | P1 | 爆炸飞溅尘 `_puff(..., 0.15, ...)` 写死世界 y=0.15，高地爆炸飞溅尘生成在地面以下看不见。 | 高地爆炸飞溅尘可见 | 改 `_groundH(x,z)+0.15` | 低 |
| L7 | 50-controls.js:175 | P1 | 环绕相机防钻地只钳世界 y≥0.35，地形抬高（山地/战区）时低俯角或拉远会钻进山体。 | 环绕机位不再穿山 | 钳到 `groundHeightAt(cam.x,cam.z)+0.35`（groundHeightAt≥0，平地不变） | 低 |
| L8 | 46-fpview.js:322-324 | P2 | 进入 FPV 的基地方位播报：夹角 90°–155° 仍写"右/左前方"，实为后方。 | 方位提示可读性 | 抽纯函数 `fpBaseBearingText`，>90° 写"后方" | 低 |
| L9 | 46-fpview.js:518/540/544/557 | P2 | FPV 姿态/速度收敛用 `Math.min(1, dt*k)` 线性近似，帧率越低响应越"冲"（20fps 时比 60fps 多约 13%）。 | 帧率无关手感（推断） | 换 00-utils 的 `damp(k/60, dt)`：60fps 逐位一致，其他帧率按指数等效 | 低：60fps 零变化 |
| L10 | 65-weapons.js:633 | P2 | 炮口火光衰减 `*= max(0,1-dt*26)`：30fps 时一帧衰减 87%，60fps 43%，枪口闪光亮度随帧率变。 | 帧率无关（推断） | `*= Math.pow(1-26/60, dt*60)`，60fps 逐位一致 | 低 |
| L11 | 65-weapons.js:1332 | P2 | 曳光分段上限 12：dt=0.05 时 17.75u/12≈1.48u 一段，接近小目标直径。 | 低帧率防穿透（推断） | 本轮不改，记录（命中半径另有 0.5 余量） | — |
| L12 | 48-rescue.js:305/438 | P2 | 幸存者生成 y=0 与挂接后 `Math.max(...,0)` 用世界 0；当前出生点 (26,-14)/(22,-10) 实测地面高 0，无实害。 | — | 不改，记录 | — |

### B. 后处理画质（40-post）

| # | 位置 | P | 问题与证据 | 预期收益 | 方案 | 风险 |
|---|---|---|---|---|---|---|
| Q1 | 40-post.js:714 + 着色器 385/448/461 | P2 | `uTime = S.time` 单调增长，颗粒/震屏/热噪 `hash(sin(dot(...)))` 的自变量随时间变大，fp32 下 `sin` 大自变量精度崩坏，长时间游玩后颗粒出现条纹/块状图案（移动 GPU 更明显）。 | 长局颗粒保持均匀噪声 | JS 侧 `time % 1000` 再上传（只喂噪声，无连续动画依赖） | 极低 |
| Q2 | 40-post.js:5/278-282 | P2 | 模糊核权重错位：中心用 0.316、±1 用 0.227（标准线性采样核应为中心 0.227、偏移 1.385/3.231 用 0.316/0.070），总能量 0.911/趟、0.83/级，级联到第 4 级只剩约 47%。 | 更宽更平滑的辉光 | **本轮不改**：改核会同时改变辉光半径与亮度，需 GPU 目视调参；列为人工验收后项 | 中 |
| Q3 | 40-post.js:68-75/571-576 | P2 | 低画质档 activeLevels<4 时未用 mip 仍按尺寸分配。显存约 1/64+1/256 帧缓冲，量小。 | 小 | 不改，记录 | — |

### C. 执行效率

| # | 位置 | P | 问题与证据 | 预期收益 | 方案 | 风险 |
|---|---|---|---|---|---|---|
| E1 | 46-fpview.js:906-912 | **P1** | `_drawIhadss` 每帧对 `#sortie-nav` 调 `getBoundingClientRect()`，短横屏再加 `getComputedStyle(brand)`+`getBoundingClientRect()`。同帧 `updateLockHud` 刚写过 `style.left/top` → 强制同步布局（布局抖动）。 | FPV 每帧去掉 1–3 次强制重排 | 布局读数按 0.25s 节流缓存（尺寸变化立即失效） | 低：航向带位置最多滞后 0.25s |
| E2 | 46-fpview.js:660-697 | **P1** | `_collectLockCandidates` 每帧（FPV 与第三人称火控均调用）新建数组 + 每候选 1 对象 + 3 个闭包；战场 30+ 目标时每帧 30+ 短命对象。 | 稳态零分配 | 候选对象池 + 复用数组；闭包改方法 | 低：返回结构不变，仅同帧有效（调用方均同帧消费） |
| E3 | 47-betty.js:94-99 | **P1** | AMMO 判据每帧调 `missionPreparation.ammo(m)`，其内部 `{...m.preparation.ammo}` 每帧分配。 | 每帧 -1 对象 | 按 (mission, preparation, variant) 引用缓存上限 | 低 |
| E4 | 48-rescue.js:452 | **P1** | 幸存者挥手期间每帧 `sk.bones.map(...)` 新数组 + `_setPose` 内 `forEach` 闭包，只为把骨骼四元数拷回自身。 | 每帧 -1 数组 -2 闭包 | `_setPose(null)` 跳过自拷贝 | 极低 |
| E5 | 65-weapons.js:1284/1428/1518 | P2 | 曳光/火箭/地狱火每个推进切片先在 `_terrainAdvanceBlocked` 取一次 `_groundH`，随后触地判定再取一次同一点（位置未变）。`groundHeightAt` 是网格三角查找 + 战区 + 峡谷三源取 max。20 曳光×8 段 = 每帧约 160 次冗余采样。 | 连发时地面采样减半 | `_terrainAdvanceBlocked` 记下 `_advGy`，触地判定复用 | 低：同点同函数，结果逐位相同 |
| E6 | 65-weapons.js:872/980 | P2 | 每发机炮/地狱火 `['drone','balloon','plane','enemy'].includes(...)` 新建数组字面量。 | 连发 -10 数组/s | 提升为模块常量 Set | 极低 |
| E7 | 50-controls.js:100 | P2 | 双指缩放每个 pointermove `[...this._ptr.values()]` 新数组。 | 触屏缩放零分配 | 迭代器取前两项 | 极低 |
| E8 | 65-weapons.js:968-1097 | P2 | 地狱火每次发射 new Box3/多个 Vector3/clone + 新 Group+10 Mesh。每次发射非每帧，≤8 枚。 | 小 | 不改，记录 | — |

### D. 交互/手感（次要）

| # | 位置 | P | 问题 | 方案 |
|---|---|---|---|---|
| H1 | 46-fpview.js:648-651 | P2 | FPV 弹药面板低弹药阈值写死 1200/38/8，"减半装填"或准备型挂载时红色提示时机错误。 | 本轮不改（与 70-hud 同口径需一起改，跨组） |
| H2 | 46-fpview.js:482 | — | 光标备用瞄准死区 12% 合理，不改。 | — |

### 计数

| 维度 | P0 | P1 | P2 |
|---|---|---|---|
| 物理/游戏逻辑 | 0 | 7（L1–L7） | 5（L8–L12） |
| 后处理画质 | 0 | 0 | 3（Q1–Q3） |
| 执行效率 | 0 | 4（E1–E4） | 4（E5–E8） |
| 交互/手感 | 0 | 0 | 1（H1） |
| 合计 | 0 | 11 | 13 |

## 二、任务分解（准备实施）

1. **T1 Betty 告警修复（L1/L2/L3/E3）**
   - 1a 求和读 `hellfire`，非有限数按 0；vm 测：准备型 ammo 低于 20% 时念 AMMO。
   - 1b ALTITUDE 用 AGL；vm 测：地面 20、alt 22 下降 → 报警；平地语义不变。
   - 1c 静音分支同步 `_prevAlt`、cancel 仅在 speaking/pending；vm 测：静音期间下降后解除静音不误报、静音空闲时 cancel 计数 0。
   - 1d 上限缓存；vm 测：多帧 `ammo()` 调用次数 = 1，换 preparation 后重算。
2. **T2 IHADSS 提前量弹速同源（L4）**：WeaponRig 加 `gunVel=355` 并用于曳光；46 读 `rig.gunVel`；vm 测：假 ctx 抓 arc 坐标，与 355 u/s 推算一致。
3. **T3 IHADSS 布局读数节流（E1）**：0.25s 缓存；vm 测：60 帧内 getBoundingClientRect 调用 ≤ 1+帧数/15。
4. **T4 锁定候选零分配（E2）**：对象池；vm 测：连续两帧返回同一数组/对象引用，且锁定选择与原逻辑一致。
5. **T5 火箭/爆炸地形基准（L5/L6）**：vm 测：地面 10 时半瞄准方向 y 指向 10.9 附近、飞溅尘 y≥ground。
6. **T6 弹道地面采样复用 + 空中类型常量（E5/E6）**：vm 计数 groundHeightAt 调用减少且弹道终点逐位一致。
7. **T7 帧率无关（L9/L10）**：damp 等效；vm 测：60fps 结果与旧公式逐位相等，30fps vs 120fps 收敛差 < 1%。
8. **T8 环绕相机地形钳制 + 双指零分配（L7/E7）**：vm 测：地面 30 时相机 y ≥ 30.35。
9. **T9 救援挥手零分配（E4）**：vm 测 `_setPose(null)` 不分配不拷贝。
10. **T10 后处理噪声时间回绕（Q1）**：vm 构造 Composer，render 传大时间，uTime < 1000。
11. **T11 方位播报文案（L8）**：纯函数测试。
