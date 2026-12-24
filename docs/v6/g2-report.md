# v6-g2 最终报告（组号 N=2，2026-12-24）

- 工作副本：`$P/work/wt-v6-g2`（分支 v6-g2，基于 origin/main 2146744）
- 提交：`8179a28`（代码 + 测试）、`dbc3e30`（变更记录 + 注释整理）；HEAD = **dbc3e30**
- 补丁：`$P/work/v6/g2.patch`（`git format-patch origin/main..HEAD --stdout`，2 个提交，1141 行）
- 审核：`$P/work/v6/g2-audit.md`；仓库内变更记录：`CHANGES-2026-12-24-v6-g2-physics-efficiency.md`

## 一、审核发现（共 24 项，无 P0）

| 维度 | P0 | P1 | P2 |
|---|---|---|---|
| 物理/游戏逻辑 | 0 | 7 | 5 |
| 后处理画质 | 0 | 0 | 3 |
| 执行效率 | 0 | 4 | 4 |
| 交互/手感 | 0 | 0 | 1 |
| **合计** | 0 | **11** | **13** |

## 二、已实施（11 个任务，覆盖 18 项发现；行号为提交后行号）

| # | 文件:行号 | 改了什么 | 收益 | 测试（test_v6_g2_runtime.py） |
|---|---|---|---|---|
| 1 | 47-betty.js:89 `_ammoMax` | AMMO 上限读 `hellfire`（旧读 `cap.hf` 得 NaN，准备型关卡 AMMO 永不告警）；按 (任务, 准备快照, 变体) 缓存 | 恢复告警；每帧少 1 次对象展开 | `test_betty_ammo_warns_with_preparation_hellfire_key`、`..._cap_cached_per_preparation` |
| 2 | 47-betty.js:79/119 | ALTITUDE 改用离地高度 | 山地/远征关卡低空告警恢复，与 IHADSS 雷达高度同源 | `test_betty_altitude_uses_ground_relative_height` |
| 3 | 47-betty.js:72 `_silence` + update 静音分支 | 静音时同步 `_prevAlt`；cancel 只在 speaking/pending 时调用 | 解除静音不再误报；静音空闲时语音 API 调用从每帧 1 次降到 0 | `test_betty_mute_syncs_altitude_and_skips_idle_cancel` |
| 4 | 65-weapons.js:88 / 46-fpview.js:1085 | WeaponRig.gunVel=355 作为唯一弹速，曳光与 IHADSS 提前量环共用（旧环写死 260） | 提前量不再放大约 1.37 倍 | `test_ihadss_lead_pip_uses_gun_velocity`、`test_gun_velocity_single_source` |
| 5 | 46-fpview.js:899 `_ihadssLayout` | 导航条/标题格的布局读数（getBoundingClientRect/getComputedStyle）0.25s 节流，视口变化立即失效 | FPV 每帧去掉 1–3 次强制重排（1 秒内 60 次 → 4 次） | `test_ihadss_layout_reads_are_throttled` |
| 6 | 46-fpview.js:678/704 | 锁定候选改为对象池（复用数组与对象，去掉 3 个闭包），候选变少时清掉池尾引用；manualLock 查找去闭包 | 每帧调用的路径稳态零分配 | `test_lock_candidates_reuse_pool_and_pick_same_target`、`..._count_drops_when_target_dies` |
| 7 | 65-weapons.js:1152 / 759 | 火箭对地半瞄准的低空门限和瞄点都以地面为基准；爆炸飞溅尘贴当地地面 | 高地火箭不再瞄向地下；飞溅尘可见 | `test_rocket_half_aim_is_ground_relative`、`test_explosion_splash_dust_sits_on_local_ground` |
| 8 | 65-weapons.js:566–577 `_sliceGround` / 8 `_W_AIR_TYPES` | 弹道切片地面采样复用（曳光/火箭/地狱火每切片 2 次 → 1 次，结果相同）；空中类型判定改为模块 Set | 连发时地面采样减半；每发少建一个数组 | `test_tracer_samples_ground_once_per_slice`、`test_air_lock_types_hoisted` |
| 9 | 46-fpview.js:91 `_dk` + 6 处；65-weapons.js:649/1486/1490 | FPV 速度/升降/侧飞/姿态、炮口火光、地狱火加速与导引改为指数等效收敛：60fps 与旧式等价，其他帧率时间常数一致 | 手感不随帧率变化（推断） | `test_fpv_damping_frame_rate_independent`、`test_muzzle_light_decay_frame_rate_independent` |
| 10 | 50-controls.js:181 / 100 | 环绕相机按相机下方地面 +0.35 做钳制（地面高度 ≥0，平地行为不变）；双指缩放不再展开数组 | 山地关卡环绕机位不再穿进山体 | `test_orbit_camera_clamped_above_local_ground` |
| 11 | 48-rescue.js:232/456 | 挥手姿态去掉每帧 `bones.map` 和自拷贝 | 每帧少 1 个数组和 2 个闭包 | `test_rescue_wave_pose_no_self_copy` |
| 12 | 40-post.js:717 | `uTime` 回绕到 [0,1000)，只用于颗粒/震屏/热噪的噪声 | 长时间游玩后颗粒不再因 fp32 sin 精度问题出现条纹 | `test_post_noise_time_wraps` |
| 13 | 46-fpview.js:61 `fpBaseBearingText` | 进入 FPV 时的基地方位播报：夹角 >90° 显示"右/左后方" | 不再误导玩家转错方向 | `test_base_bearing_text_distinguishes_rear` |

新增测试：`tools/tests_pure/test_v6_g2_runtime.py`（19 项）和驱动 `tools/tests_pure/v6_g2_drive.mjs`。驱动用 node vm 加载真实 three，执行 40/46/47/48/50/65 的真实源码，不靠字符串断言。tests_pure 不在 test-manifest 管理范围内（check_manifest 只核对 tools/tests/ 下的浏览器测试），所以不需要登记清单。

## 三、未实施及原因

- **Q2 辉光模糊核权重错位**（40-post.js:5/278）：每趟总能量 0.911，4 级级联后只剩约 47%，核形也不是标准线性采样高斯。改正会同时改变辉光半径和亮度，需要在 GPU 上目视调参，本轮只记录。
- **L11 曳光分段上限 12**：只有在 dt=0.05 的极低帧率下每段约 1.48u；目标另有 0.5u 判定余量，风险低，只记录。
- **L12 救援幸存者 y=0**：实测当前两个出生点地面高度都是 0，没有实际危害。
- **H1 FPV 弹药面板低弹阈值写死**：要和 70-hud 统一口径，属于跨组改动，本轮不做。
- **E8 地狱火发射时的分配、Q3 低档未用 mip 的显存**：按次发生且量很小，收益不足。
- 45-flight 起降俯仰收敛的帧率依赖很小（≤5%，只影响姿态观感），没有改动。

## 四、门禁结果（提交 dbc3e30）

- `node build.mjs` 通过；`node --check dist/app-check.mjs` 通过
- `check_topology_selftest` 8/8；`check_undefined_selftest` 7/7，影子基线仍为 96（中途用 `static dk` 时出现 1 个误报，改成实例方法 `_dk` 后消除）
- `check_manifest` 122 项 1:1
- `pytest tools/tests_pure`：**689 passed**（基线 670，+19，没有删除或放宽已有断言）

## 五、跨组改动

无。只改动了本组文件（40/46/47/48/50/65），另新增本组测试和仓库根目录的 CHANGES 记录。没有改动 docs/module-contracts.md、template.html、build.mjs 或其他组的 js：新增的顶层符号 `fpBaseBearingText`、`_W_AIR_TYPES` 只在本文件内使用，不涉及跨文件契约。

## 六、需 GPU / 真机 / 人工验收

1. **山地关卡环绕机位**：进入地面抬高的远征关卡，在环绕模式下把相机拉到最低俯角（phi 最大）并拉远到 90。相机应贴在山坡上方，不穿进山体；在峡谷边缘移动时会因地面突变出现一次轻微上抬，属于预期。
2. **山地关卡 ALTITUDE 告警**：在地面较高处悬停后按 Q 快速下降到离地 4u 以内，应听到 ALTITUDE；在平地 pad 上的表现与旧版一致。
3. **准备型关卡 AMMO 告警**：进入带任务准备的关卡（如 2-1），把弹药打到总量的 20% 以下，应听到 AMMO（旧版不会响）。
4. **IHADSS 提前量环**：FPV 下锁定一架横向飞行的无人机，压着提前量环连射，命中率应明显高于旧版。旧版的环在目标前方偏得过远。
5. **高地火箭对地**：在高台上空低于 4u 悬停，或压机头对卡车/油桶齐射，火箭应飞向目标而不是在近处扎地；爆炸时周围飞溅尘应贴着地面可见。
6. **FPV 布局**：短横屏（宽 600–900、高 ≤480）的触控布局下，航向带仍应正确让位到标题格；切换出航导航条显示或隐藏后，0.25 秒内应完成重排。
7. **长局颗粒**：连续游玩 20 分钟以上，在移动端观察颗粒和夜视热噪，应保持均匀，不出现条纹。
8. **帧率无关手感（推断）**：在锁 30fps 和 144fps 的设备上各飞一次 W+A，加速与转向手感应基本一致。SwiftShader 无法给出帧率结论。
