# v6-g4 最终报告（71–99 号文件 + template.html）

- 分支 / 工作副本：`v6-g4` @ `work/wt-v6-g4`，基线 origin/main `2146744`
- 提交：`2663b74b7ac201b5109fdb43be025682d4b91b2f`（1 个本地提交，未 push）
- 补丁：`work/v6/g4.patch`（`git format-patch origin/main..HEAD --stdout`，780 行）
- 审核明细与任务分解：`work/v6/g4-audit.md`

## 一、审核发现（按维度 × P 级）

| 维度 | P0 | P1 | P2 |
|---|---|---|---|
| 物理与游戏逻辑 | 0 | 4 | 3 |
| 交互体验 | 0 | 4 | 3 |
| 执行效率 | 0 | 1 | 4 |
| 画质 | 0 | 2 | 0 |
| **合计** | **0** | **11** | **10** |

共 21 项，无 P0。80-music 已核查无音频节点泄漏（节点 start/stop 自动回收，噪声缓冲共享）。

## 二、已实施清单（11 项 P1 + 3 项 P2，9 个文件）

| # | 文件:行号（提交后） | 改了什么 | 收益 | 测试 |
|---|---|---|---|---|
| 1 | 84-samwar.js:176-181, 188-194 | 导弹在飞时锁定源被摧毁 → 导弹结束后从仍合法的发射位重抽；lock 到期 site 为空则回 idle 并计 lockBrokenN | 消除“永远锁定却不出弹”的幽灵告警（基线 node 实测 800 帧中 751 帧空 site 锁定、0 次发射；修复后 0 帧、5 次正常发射） | test_samwar_no_ghost_lock_after_site_removed / test_samwar_no_sites_left_goes_idle |
| 2 | 80-music.js:49-51 | 非 victory 模式切换清除胜利回落标记 | 胜利后 1.6s 内重开任务不再被打回 ambient（整局无鼓点） | test_music_victory_flag_does_not_kill_new_battle |
| 3 | 88-enemyvis.js:118-121, 246 | 敌机 ×2、无人机 ×3 group `rotation.order='YXZ'` | 机头朝向 = 真实飞行方向（基线最坏点积 −0.27，即俯冲时机头上扬；修复后 >0.999） | test_enemyvis_orientation_and_crash_ground |
| 4 | 88-enemyvis.js:413-420 | 坠毁触地按 `HOST.groundHeightAt`，爆点 `gy+0.5` | 山地不再穿山、峡谷不再半空爆炸 | 同上（地形高 10 → 爆点 y=10.5） |
| 5 | 88-enemyvis.js:26-27, 409 | 坠毁火焰 puff 参数常量化 | 坠毁期间每 0.04s 少 1 个对象分配 | 同上（同一常量对象） |
| 6 | 79-weather.js:315-338 | 雨丝矩阵重写：长轴沿下落速度（长 1.35），宽度轴 ⟂ 视线的柱面公告板 | 暴雨真正可见（基线雨丝长 0.124u、横躺 90°；修复后 1.35u、倾角 ≤7°） | test_rain_streak_matrix_and_single_windvec |
| 7 | 79-weather.js:240-247, 294-296, 349-370 | windVec 每帧只取一次下传 | 沙暴每帧少 1 个数组分配 | 同上（计数 =1） |
| 8 | 71-armory.js:510-517 | Tab/Shift+Tab 在图鉴容器与关闭按钮间循环 | aria-modal 全屏层焦点不再逃逸到被遮住的面板 | test_armory_tab_focus_trap |
| 9 | 72-uibind.js:664-688, 724 | 说明/成就抽屉关闭（按钮/Esc/H/A）时焦点回到顶栏触发按钮 | 键盘与读屏用户不再丢焦到 body | test_ui_return_focus_and_service_sync_contracts（源码契约） |
| 10 | 72-uibind.js:137-156 | 机务面板 2Hz 同步：文本/disabled/aria-pressed/title 先比较再写 | 消除每 0.5s 的无效 DOM 变更 | 同上 |
| 11 | 73-keycard.js:58, 163-170, 260-262 | 从帮助抽屉「再看」打开的说明卡关闭后回焦打开按钮（开场自动弹出不回焦） | 焦点连续，且不会把焦点落到可被空格误触的面板按钮 | 同上 |
| 12 | 76-mobile.js:153-156 | 右摇杆升降意图 15% 死区 + 线性重标定 | 横推转向不再顺带掉高/爬高（基线 4px 纵向抖动 = 0.12 意图 ≈1u/s 漂移） | test_mobile_altitude_deadzone_and_rect_cache |
| 13 | 76-mobile.js:37, 82, 110, 120 | 按下时缓存底座矩形，move 复用 | 拖动期间零 `getBoundingClientRect` 强制重排（基线每个 pointermove 1 次，60–120Hz） | 同上（20+ 次 move 只量 1 次） |
| 14 | 92-progress.js:19, 129-134, 144-152 | 不可读/未来版本存档覆盖前一次性备份到 `ah64_progress_unreadable` | 切回新版本或人工恢复不再永久丢进度 | test_progress_backs_up_unreadable_save |

新增测试文件 `tools/tests_pure/test_v6_g4_polish.py`（9 项；node vm 真实求值源码，8 项在基线上失败、修复后通过，1 项为对照组）。纯测试不在浏览器清单管辖范围（check_manifest 只核 tools/tests），无需登记。

## 三、未实施及原因

- 86-damage `weaponsCycle()` 未卡壳失败会卡枪：UI 入口（72-uibind:109）已拦截，当前不可达，不改。
- 84/87 单槽 hitPending 同帧覆盖：频率极低，注释已声明。
- 97-threatfeedback evaluate 每帧建快照：返回值语义是“本帧新建只读快照”，收益小于回归风险。
- 88-enemyvis 命中曳光每帧一个 puff（帧率相关）：会改变视觉密度，需人工比对后再定。
- 79-weather 雨池随画质缩放：test_sprint5_weather_chain 锁定 0.75 档 count=360，需改既有断言，本轮不放宽。
- 77-mobilefire 热成像键 `.lit` 与键盘/手柄切换不同步：需 70 层回调，跨组。
- 18-audio `setMix` 每次 input 写 localStorage：属 g1 文件，且 g1 可能同改，避免补丁冲突未动。建议：`setMix` 里改为 250ms 防抖写盘 + `pagehide` 时立即落盘。
- 80-music “ctx 缺失时不挂起 victory”：会改变浏览器测试 test_music 读到的 `victory===1` 口径，撤回；第 2 项已消除其实际危害。
- 95-gamepad：本轮只查缺陷，未发现需改的确定性缺陷（未重做震动）；iOS 安全区按要求不做。

## 四、门禁结果（提交 2663b74）

- `node build.mjs`：exit 0（顶层声明 463、0 重名；部署 gzip 804 KB / brotli 608 KB）
- `node --check dist/app-check.mjs`：通过
- `node tools/check_topology_selftest.mjs`：8/8
- `node tools/check_undefined_selftest.mjs`：7/7（影子基线 96，未变）
- `node tools/check_manifest.mjs`：122 项 1:1
- `python -m pytest -q -p no:cacheprovider tools/tests_pure`：**679 passed**（基线 670，+9，无删改既有断言）

## 五、跨组改动

无。只改了 71/72/73/76/79/80/84/88/92 号文件；未动 template.html、build.mjs、docs/module-contracts.md（未新增跨文件顶层符号；新增的 `_EV_PUFF_FIRE`、`PROGRESS_BACKUP_KEY` 都只在本文件内用）。仓库根新增 `CHANGES-2026-12-24-v6-g4-ui-ai-weather.md`。

## 六、需 GPU / 真机 / 人工验收（逐条可操作）

1. **暴雨雨丝**：面板天气选「暴雨」，低空悬停分别平视、俯视、仰视，应看到斜落的细长雨丝（此前几乎不可见）；转动机位时雨丝不应变成“隐身的薄片”；看最低画质下帧率是否正常（推断开销不变：同 360 实例、同 1 draw）。
2. **敌机朝向**：进有敌武装直升机的关卡，看敌机向东/西飞、爬升/下降时机头俯仰是否跟着飞行方向；第 3 章起的沙赫德无人机俯冲时机头应下压（任意方位）。
3. **坠毁触地**：在山地/峡谷/雪原地形击落敌直升机，残骸应在地面爆炸，不穿山、不在半空爆。
4. **SAM 告警**：有 SAM 的关卡被锁定发射后，立即摧毁那个发射位；导弹结束后 RWR 不应再长时间显示“跟踪/锁定”却不来弹；若还有别的发射位，应正常进入新一轮跟踪→锁定→发射。
5. **配乐**：通关后 1 秒内立刻“再来一次/下一关”，新任务里鼓点应持续（不被切回垫乐）。
6. **键盘焦点**：按 3 打开装备图鉴，反复按 Tab，焦点只在图鉴与 ✕ 之间；按 A 打开成就再按 Esc，焦点回到 ★ 按钮；帮助里点「再看 30 秒出动说明」后按 Esc，焦点回到该按钮。
7. **手机摇杆**：真机悬停时只左右推右摇杆转向（手指自然带一点上下），高度应基本不变；推到顶/底仍能全速升降。
8. **存档备份**：在 DevTools 把 `localStorage.ah64_progress` 改成 `{"schema_version":9}` 后刷新，存档面板应提示“已另存备份”，通关一关后 `ah64_progress_unreadable` 仍是原串。
