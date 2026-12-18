# CHANGES 2026-12-18 · v5 交付级打磨（总记录：第 1/2/3 组 + 第二轮收尾）

分支 `v5-polish-20261218`，基于 origin/main `e6eaf8d`。本文件合并了原 `CHANGES-2026-12-18-v5-g1.md`（已删除）。
状态：**代码已入 src**；**构建通过**（`node build.mjs` Exit 0，dist/index.html 2644 KB）；纯测试 `tools/tests_pure` **631 passed**（基线 598）；核心浏览器冒烟结果见文末（headless SwiftShader，仅作“是否引入新失败”的对照，不作帧率结论）。

## 第 1 组（src/app 00–35）
- **步兵跟随战区部署偏移**（27-infantry `_syncOffset`）：战役 2-1 起基地平移到约 900u 外，步兵原先钉在原点基地、离起飞坪 75u，出击途中被“看不见的基地”开火。偏移唯一真源 = `range._operationOffset`（16-targets `setOffset` 维护）。
- **平民/牲口/摩托/民用车跟随偏移**（27-life `_syncOffset`）：基地摩托跟基地偏移，城镇生活跟 `range.town._operationOffset`；共享路线数组逐点只平移一次；十字路口判定改用偏移后的城镇中心。70-start 注入 `life.range = targets`（一行）。
- **步兵视线**（27-infantry `_losBlocked`）：开火前判城镇/峡谷/战区地形遮挡，与 16-targets `canEngageTarget` 同口径；被挡时 0.6s 后再试。
- **RPG 撞山**（27-infantry）：逐帧线段判战区地形与真实地面高度，撞上即炸。
- **机体受损烟不再冻结**（16-targets `_syncDamageSmoke`）：只要有机位就逐帧跟随/熄灭，不再依赖“在高炮射程内”。
- **城镇 GLB 皮肤半毁压暗保留本色**（16-targetprops `townSkinDamageTint`，16-town 共用）：原 `setScalar(0.62)` 使深色楼体半毁反而变亮。
- **smoothstep 退化边界**（00-utils）：`e0 === e1` 时退化为阶跃，不再产生 NaN。
- 性能：16-targets 曳光/RPG 逐帧推进改用模块级 scratch；26-airtargets 热气球燃烧目标色改为模块级常量。
- 测试：`test_v5_g1_polish.py` + `v5_g1_drive.mjs`（11 项）。

## 第 2 组（结算/回放/告警，40–70）
- **回放遮幅加载即隐藏**（70-replay `_rpCss`）：`#replay-ov` 默认 `display:none` + `aria-hidden`，首次结算前跳过按钮不再可被 Tab 聚焦。
- **「▶ 精彩回放」按钮可见**（70-mission `_presentMissionResult`）：`.rp-btn` 移出折叠战报 `<details>`，结算后直接可点。
- **手柄跳过回放**（70-battlefield `applyGamepad`）：回放中 Start / B 调 `HOST.replay.stop()`，不再误切夜视。
- **结算后停火**（70-combat `_tickSamwar`、70-loop）：任务冻结后 SAM 不再发射告警/toast，余弹只消费不入账；地面火力仅在本次 `targets.update` 内临时 passive。
- **结算后告警静默**（47-betty `_settled/settle`）：结算瞬间清空排队语音，再播 GOOD EFFECT / MISSION FAILED。
- 回放开播门控（只在 play 模式且 done/failed）、遇战役地图/武器库/暂停/设键等模态收起并归还相机序列、跳过监听单入口、按钮 min-height 44px。
- 性能：65-weapons 抛壳偏移复用 scratch。
- 测试：`test_v5_g2_settle.py` + `v5_g2_drive.js`（11 项）。

## 第 3 组（71–99）
- **敌机视线按需求值**（87-enemyair）：超出失联视距不投射遮挡射线，攻击态 `_fire` 共享本帧判定（攻击帧 2→1 次，远距 20 帧 40→0 次）。
- **巡逻机中弹转记忆搜索**（87-enemyair `hitTest`）：以中弹时玩家位置为记忆点，飞向火力来向，开火仍须重新目视确认；安全期不触发。
- **SAM 发射瞬间遮断不闪「来袭」**（84-samwar）：`_fireFrom` 返回 `'los'` 时退回 track 并计入 lockBrokenN；失锁/被诱骗导弹跳过遮挡射线。
- **触屏升降高空不掉高**（76-mobile `_altStep`）：上限 `max(40, 地面+40, 当前高度)`；封锁期空闲零 DOM 写入。
- **过场按键放行**（82-cutscene `cutKeyIgnored`）：修饰键、F1~F12、Ctrl/⌘ 组合、自动连发、准备弹窗内 Tab 不再吞掉或触发跳过。
- **威胁快照免逐帧深拷贝**（97-threatfeedback `evaluate`）；摇杆底座与 #mfire 屏蔽长按菜单（76/77）。
- 测试：`test_v5_g3_fixes.py` + `v5_g3_drive.js`（6 项）。

## 第二轮收尾（本轮）
- **结算列出全部新解锁关**（92-progress `record()` 新增 `unlocked`，70-mission `missionUnlockHint`）：1-1 首飞通过同时解锁 1-2 与 2-1，结算面板原先只写「已解锁 1-2」，现在写「已解锁 1-2 机炮与火箭、2-1 初次出击」。`unlockedNext`/`next` 保留兼容；重玩无新解锁时不出提示。
- **键盘 PageUp / 手柄集体杆高空不掉高**（70-loop、70-battlefield）：与 76-mobile 同口径，上限 `max(40, 地面+40, 当前高度)`，高于 40u 时轻推只保持或下降；常规上限 40u、下限地面+2u、手柄死区不变。
- **威胁反馈每帧轻量读取**（84-samwar / 87-enemyair 新增 `threatView()`，70-combat `_tickThreatFeedback` 改用）：复用同一视图对象，不再每帧建新数组和十余个 `toFixed` 字符串；逐帧对照 `state()` 证明 900 帧内 SAM/敌机字段与威胁反馈结果、告警完全一致（不改行为）。`state()` 保留给调试与测试。
- 契约：`docs/module-contracts.md` 末尾追加「v5-polish 收尾」三条。
- 测试：`test_v5_polish.py` + `v5_polish_drive.js`（5 项）。解锁与高度两组在基线上复现失败（基线值写在测试注释里）。

## 测试数
| 阶段 | tests_pure |
|---|---|
| 基线 e6eaf8d | 598 |
| + 第 1 组 | +11 |
| + 第 2 组 | +11 |
| + 第 3 组 | +6（合并后 626） |
| + 第二轮收尾 | +5 → **631 passed** |

没有删除或放宽任何已有断言。`check_manifest` 122 项 1:1（tests_pure 不登记）；拓扑自检 8/8、未定义符号自检 7/7（影子基线 96）、id 契约死引用 0、顶层声明 0 重名。

## 人工验收清单
1. 战役 2-1 及以后各关：起飞后经过原点北 75u 不再挨打；平移后的基地里能看到步兵且站在地面上。
2. 3-3 城镇突击：平民、牲口、民用车出现在平移后的城镇里，起飞坪附近不再有平民。
3. 战区关卡：躲在山脊后面时步兵不开火；RPG 撞山会炸。
4. 损伤到 4 以上后飞离敌方射程：受损烟跟着机体走；抢修后烟熄灭。
5. 城镇建筑半毁：GLB 外观变暗，不发灰也不变亮。
6. 最高档（1.5/2）SSAO 开/关对比：接触阴影强度、透过烟火的暗斑、轮廓暗边、FP 座舱亮度、首次切档有无卡顿。
7. 结算精彩回放实玩：完成一次、失败一次，各看自动开播；字幕、遮幅、各段机位；跳过按钮、Esc、手柄 Start/B；回放中按 M 打开地图应收起回放。
8. 失败、超时结算后静置 30 秒：不应再有 MISSILE LAUNCH、AMMO、中弹音效或震屏。
9. 窄屏和触屏：结算面板「▶ 精彩回放」按钮的位置与可点性。
10. 安卓 Chrome、iOS Safari 长按「机炮」「火箭」3 秒以上：不弹菜单、连射不中断；长按摇杆不强制归中。
11. 第一人称爬到 40u 以上再退出，分别轻推右摇杆（触屏）、按 PageUp（键盘，峡谷/战区悬停）、推集体杆（手柄）：高度都不应突降；低空时上限仍为 40u。
12. 关卡导览或准备弹窗期间按 Shift、F11、Ctrl+R：不应开局；弹窗内 Tab 能切换焦点；Esc、空格、回车行为不变。
13. 从背后用机炮打巡逻敌机：敌机转向搜索火力来向，重新看见玩家后才攻击（空战难度略升，需试玩确认手感）。
14. 躲在山后或楼后被 SAM 锁定：RWR 不再闪「来袭」，回到「扫描」。
15. 城镇和峡谷敌机多的场面观察帧时间（减少了遮挡射线与每帧分配）。
16. 新档首飞 1-1 拿到 ≥1★：结算面板写「已解锁 1-2 机炮与火箭、2-1 初次出击」；重玩 1-1 不再出现解锁提示；战役地图两关均可进入。
17. 被 SAM 锁定/导弹来袭/诱骗成功/敌机接敌时，RWR 文案、IHADSS 告警框、Betty 语音与之前一致（threatView 等价替换）。

## 未修（遗留，均 P2，详见 work/v5/g1~g3.md）
- 26-airtargets 自杀无人机俯冲为死代码（需产品决定）；16-targets `flashHit` 每次命中 `setTimeout`；01-host 对话框 `aria-modal` 不撤；18-audio 每帧 `setTargetAtTime`；16-course 低帧率穿圈漏判等小项。
- SSAO：透明粒子被 AO 压暗（需拆分透明 pass）、半分辨率上采样暗边、首次切档编译卡顿、FP 座舱偏暗——需真机截图判断。
- 回放期间玩家仍可开火/飞行（交互取舍，战报已冻结不受影响）。

## 浏览器冒烟对照（2026-12-18，headless Chromium + SwiftShader，2 核沙箱）
同一组测试分别跑本分支与 origin/main e6eaf8d（临时 worktree，跑完已删除），各自起独立 http 服务。只看是否引入新失败。

| 测试 | 本分支 | 基线 e6eaf8d | 结论 |
|---|---|---|---|
| test_hud_recovery | PASS（86s） | PASS（85s） | 一致 |
| test_arcade_settle | PASS（31s） | PASS（45s） | 一致 |
| test_mission | PASS（78s） | PASS（73s） | 一致 |
| test_gameplay_integrity | FAIL：载入遮罩 15s 内未淡出 | 同样 FAIL | 环境超时，非新失败 |
| test_failure_mission_debrief | FAIL：点击「展开完整战报」30s 超时（FPS≈1） | 同样 FAIL | 环境超时，非新失败 |
| test_ci_smoke | 两边并行跑到 900s 超时被终止，停在同一检查点（P6 修复批之后），之前全部断言 OK | 同左 | 环境超时，非新失败 |

结论：本分支没有引入新的浏览器测试失败。
