# Task 2 武器就绪与地形终止反馈实施报告

状态：实现及定向自验完成；独立代码审计确认原 limited_ammo 指引问题已修复，纯测覆盖通过。2026-12-11 当前构建的浏览器专项已验证受限弹药文案与真实武器反馈。功能分支 feat-visuals-aerodynamics，基线 40c849a。

## 实施内容

- WeaponRig.weaponReadiness(weapon,out?) 只读派生 gun/rk/hf 的 ready/unmounted/empty/jammed/offline，复用可选 out；中文 reason/action。火箭不读取机炮卡壳，HF 不要求锁定；通过 visible 或 launched 成员区分未挂载与已耗尽，并检查实际可用未离架节点。
- onShotOutcome 的 kind 固定 terrain-blocked，at 使用当前模拟时间。只在火箭/机炮/HF 的原有地形阻断和贴地终止共六处分支插入回调；原先命中/爆炸/随机调用顺序保留。机炮0.5秒最小间隔且滑动一秒最多两条。
- HUD 缓存节点与派生对象，三武器就绪标签仅变化时写 DOM；短提示0.8模拟秒且不读取布局。clearTransient 重置节流并清提示，现有任务清场/重试/换任务复用它；菜单入口增加一行 guarded 即时清理。
- 不提供虚构挂载设施或无效航电修复指引：未挂载提示检查任务挂载配置，HF武器系统离线提示返场检修。

## 实际执行与结果

|命令|退出码|证据|
|---|---:|---|
|uv run --with pytest pytest -q tools/tests_pure/test_weapon_feedback_contract.py（初始红测）|1|AssertionError: weaponReadiness must be implemented；生产实现前执行|
|uv run --with pytest pytest -q tools/tests_pure/test_weapon_feedback_contract.py tools/tests_pure/test_canyon_hits.py tools/tests_pure/test_mission_preparation_weapons.py（最终）|0|9 passed；真实 WeaponRig 源码与真实HUD头部函数，稳态100帧零额外DOM查找/写入，布局读取抛错守卫|
|node build.mjs|0|拓扑、符号、ID及资源契约检查全部通过；bundle SHA256 f76ede63deeb9b64f8d71b4629695c1241046fe7288d4e2bf47a58de25fbf779|
|node --check dist/app-check.mjs|0|语法通过|
|uv run --with playwright==1.62.0 python tools/tests/test_weapon_feedback.py（最终）|0|docs/evidence/task2-evidence/run-04-weapon-final/result.json，ERRORS none|
|uv run --with playwright==1.62.0 python tools/tests/test_hit_feedback.py|0|docs/evidence/task2-evidence/run-02-hit-feedback/result.json，跳弹/穿透/反射/软目标伤害与统计通过；ERRORS none|
|git diff --check|0|仅CRLF规范化提示，无空白错误|

新浏览器专项经真实 shoot/launchRocket/launchHf 发射，在当前真实地表下方进行一次短步进，不替换地形或命中函数：三种武器各消耗一发，shotsBy各增加1；各发出一次 terrain-blocked，弹体全部终止；hits保持0，目标HP保持不变。后续步进不会重复上报同一弹体。真实三类发射均已接通HUD，.81秒后隐藏；重试、换任务和菜单清理均通过。

专项浏览器端口 APACHE_TEST_PORT=8655，APACHE_TEST_OUT 与 APACHE_PW_RESULT 按 run 独立配置。run-01/run-03是保留的先前通过运行：run-01首张图仍含启动遮罩，run-03移动图面板展开，因此最终截图以run-04为准。旧文件均保留，没有覆盖失败原件。初始纯测红测及修正期控制台输出可从本会话工具记录复查。

## 证据与边界

- 最终结果与四视口几何值：run-04-weapon-final/weapon_feedback.json。desktop与320×568、390×844、667×375、844×390截图已实际查看；中文提示可见、处于画面边界内，短标签位于中心瞄准区上方。四移动图是视口布局验证，未声明实体触屏输入验收。
- 最终源码与dist逐文件SHA256：run-04-weapon-final/source-dist-binding.json。dist内嵌git_sha仍为构建时基线40c849a，包含本任务尚未提交源码；以同文件bundle SHA和逐文件内容SHA绑定本次运行，不把git_sha误当作已提交源码证明。
- test_hit_feedback在最终HUD缓存数组小修前执行；其65-weapons/命中/伤害源码与最终一致，后续仅HUD缓存对象复用和专项截图等待/面板遮挡修正。最终新专项与9项纯测在全部生产源码完成后通过。
- 没有运行全量门禁或npm test；未声称整游戏回归、全关卡自然战斗、多设备性能提升、实体触控/手柄、随机序列种子全轨迹对比已完成。随机与伤害保持依据最小diff、既有真实命中测试以及新专项统计/HP检查，未新增随机调用。
- 浏览器护具各运行结束关闭；本人8655静态服务已停止，释放确认时间2026-12-10T16:10:33Z。src/dist已冻结交主代理。

## 提交范围

仅提交本任务业务文件、module-contracts、两项新增定向测试、本报告及最终/命中专项证据。未纳入 Task 1 的 test_visual_identity.py 修改、天气baseline/脚本、其他设计/计划文件。最终commit号由提交后回报提供。

## Important1 窄修补充

独立复审指出 limited_ammo 在89-resources禁用返场窗口，旧HF离线action在此变体无法执行。现仅在65-weapons的既有offline分支只读 HOST.S._mission.variant：limited_ammo显示“本任务无法维修，切换可用武器”；普通任务或无任务上下文仍显示“返场检修武器系统”。没有修改维修、武器门控、弹药、伤害或随机规则，也没有增加依赖。

新增纯测实际加载完整65-weapons源文件，通过真实WeaponRig.weaponReadiness调用同一个helper，覆盖无上下文、standard和limited_ammo。每种上下文仍返回offline，且校验调用前后弹量、_hfOff、节点visible和launched数量完全不变。首次红测输出受Windows默认GBK解码影响，先将测试子进程解码显式设为UTF-8，再观察真实文案断言失败：exit1，1 failed/1 passed；生产窄修后执行相同命令 uv run --with pytest pytest -q tools/tests_pure/test_weapon_feedback_contract.py，exit0，2 passed in 0.39s。

本补充当时未构建、未运行浏览器；原run-04源码绑定属于窄修前版本，不能据此声明新提示已经浏览器验收。后续整合阶段已在完整当前构建补齐浏览器复核，详见下文。

## 当前构建浏览器复核（2026-12-11）

- `uv run --offline --with playwright==1.62.0 python tools/tests/test_weapon_feedback.py`，exit 0；`docs/evidence/task2-evidence/run-11-weapon-limited-hf/result.json` 为 PASS、`errors=[]`。完整生产 `dist` 中测试真实 `WeaponRig`、真实地表终止分支和生产 HUD；机炮、火箭、HF 各消耗一发并各报告一次 `terrain-blocked`，发射统计各增加一，命中为零、目标 HP 不变、无待处理伤害；提示在 0.8 秒后消失，重试/换任务/菜单均清理。
- 测试先把正式 `DamageSystem.sys.weapons` 设至离线级别并重算派生状态，之后将任务变体置为 `limited_ammo`；HUD 显示“本任务无法维修，切换可用武器”。这个状态注入只用于定向检查生产读状态和 DOM 映射，不代表通过真实任务选择器开出完整 `limited_ammo` 自然任务。
- 同目录 `source-dist-binding.json` 保存 94 项当前应用源、模板、构建脚本、`dist/index.html` 与测试脚本的运行前后 SHA256。两份清单一致，Git HEAD 均为 `f6f36d5b4d128224dd7e3a0e1fc03b80008786de`；构建内嵌 SHA 与完整 HEAD 相符。
- `run-09-weapon-current`、`run-10-weapon-diagnostic` 的旧失败原件仍保留；run-09/10 的断言失败暴露出测试夹具未建立由机务系统派生的 HF 离线状态，本次只修正专项触发方式，无生产源改动。
- 结果包含桌面与 320×568、390×844、667×375、844×390 截图；四个移动视口的提示矩形均在边界内且避开中心准星安全线。此视口检查不等同实体设备或完整任务 HUD 验收。
