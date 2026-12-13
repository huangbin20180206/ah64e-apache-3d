# AH-64E 体验升级实施计划

> 使用writing-plans和subagent-driven-development。用户已授权整体升级与持续执行，主代理统筹、裁决、复核，子代理分工实施。

目标：在画质、场景变化、真实反馈、操作便利、运行效率五方面形成玩家可见且可验证的改进。
架构：沿用战区根节点与合批、WeaponRig事件、HUD、机务动作及统一质量入口，保留单文件构建。

## 全局约束

- 不改任务目标、分数、评级、伤害、弹道、战役存档和既有输入语义。
- 不新增依赖或外部资产；仅功能分支提交/推送，不改远端main。
- 不运行全量门禁，只构建、语法、相关纯测和浏览器专项。
- 注释、UI、文档中文；确定性随机源；同时间一个业务实施者，独立审查可并行。

### Task 1: 战区视觉身份与路线参照

文件：src/app/31-theater.js、tools/tests/test_visual_identity.py、CHANGES-2026-12-10-experience-upgrade.md。
接口：消费deployment.profile/route/seed；state()增加visualIdentity/routeMarkers；原apply/groundHeightAt/occluded/collide/dispose不变。

- [x] 既有道路固定上限标记，profile家族不同形状/节奏，parts合批与live释放。
- [x] 有限增强共享材质语义，记录绘制和三角形增量，不重复制造已有地标。
- [x] 测前哨/矿区/铁路/水坝、重入与清理、物理高度和遮挡不变；真正截图留档。
- [x] 新专项与相关视觉回归、构建/语法；实施小提交，独立复核后登记完成。

### Task 2: 武器就绪与地形拦截反馈

文件：src/app/65-weapons.js、70-hud.js、70-start.js、70-app.js/70-mission.js/70-appmode.js（仅清理接线）、src/template.html、src/styles/product.css、docs/module-contracts.md、tools/tests/test_weapon_feedback.py、相关纯测。
接口：weaponReadiness(weapon)返回{weapon,state,reason,action}，可选out复用；onShotOutcome接收{weapon,kind,at}。weapon为gun/rk/hf，state为ready/unmounted/empty/jammed/offline，kind为terrain-blocked，reason/action为中文。HF以visible或launched区分真实挂载与全部离架；无HF方案保持未挂载。

- [x] 红测真实挂载/弹尽/卡壳/HF离线；HF无锁可射，火箭不受机炮卡壳限制；已耗尽挂架不误报未挂载。
- [x] 实现只读就绪，不复制火控逻辑。原火箭/机炮/HF地形终止点每弹仅报告一次，机炮每秒最多2条。
- [x] HUD安全区短提示0.8秒，变化才写DOM，无每帧布局读；换任务/重试/菜单清理。
- [x] 新专项、test_hit_feedback.py和相关纯测检查统计及伤害不变；小提交、独立规格与质量复审完成。`run-11-weapon-limited-hf` 在当前构建确认修复后的 `limited_ammo` 文案可见，并以运行前后源码/产物 SHA256 绑定。任务变体通过生产状态对象定向设置，完整自然任务路径仍未覆盖。

### Task 3: 天气质量预算与同条件性能证据

文件：src/app/79-weather.js、70-app.js、70-start.js、tools/tests/test_weather_quality_budget.py、tools/tests_pure/test_weather_quality_budget.py、docs/DEVICE-PERF-BASELINE-2026-12-10.md、变更记录。
接口：WeatherFX.setQuality(q)幂等；state()增加dustActive/dustAllocated；容量280，0.75档154活跃，1/1.5/2档280，未知档与qualityPreset默认一致。

- [x] 只更新/上传活跃矩阵，升档补齐后显示；不改雾、闪电、风声、雷声，不增加GL资源。
- [x] 构造和applyQuality接线；纯测低高档、幂等、矩阵有限、非沙暴不更新、资源身份。
- [x] 新浏览器专项与test_weather.py验证真实切档、none/sand/storm和菜单恢复。
- [x] 保留原始样本、不覆盖perf.json，并完成同GPU、同产品基线上的仅天气预算对照与独立审计。三次短样本均约60 FPS；当前条件下未观察到FPS增益，不能据此声称稳定帧率或整帧改善。

### Task 4: 统一机务处置与快捷入口

文件：src/app/72-uibind.js、77-mobilefire.js、70-sessionui.js/70-hud.js（仅同步）、src/template.html、src/styles/product.css、docs/module-contracts.md、tools/tests/test_service_actions.py、相关纯测和变更记录。
接口：HOST.serviceActions执行cycle/reboot/power/reload，状态只读；调用原damageSys和requestWeaponReload，键盘N/I/U/V行为不变。

- [x] 提炼当前动作，共用原规则、冷却和计时器。
- [x] 紧凑机务入口与44px可点击项，冷却/进行中/恢复功率状态；常态收起，按状态提供建议。
- [x] 隔离事件、非重复激活；暂停/过场/失焦/菜单关闭，不吞飞行输入、不残留扳机。
- [x] 四视口真实点击、Enter激活、卡壳/航电/引擎、冷却与任务装填限制专项；独立复审通过。修正脚本后 run-08-final 四视口均 PASS；真实任务布局、真实标签页切换仍未验证。

### Task 5: 负责人整合与交付证据

文件：本规格/计划、CHANGES-2026-12-10-experience-upgrade.md、artifacts/game-progress.md、最终证据报告。

- [x] 各任务独立规格/质量结论已完成；Task 2 原 Important 已修复并由后续审计关闭，Task 3 FPS 收益保留 INCONCLUSIVE，Task 4 独立复审通过。
- [x] 当前功能分支重新运行 `node build.mjs`、`node --check dist/app-check.mjs`、`git diff --check`、输入专项与相关纯测；构建及产物语法通过，62 项相关纯测通过，输入专项 run-19 至 run-21 连续 PASS；未跑全量门禁。
- [x] 检查桌面、四触控视口及夜间铁路/黄昏水库任务截图；输入专项的早期菜单恢复步骤出现间歇失败/超时，定位为测试未等待焦点交接稳定。改为确认一个可接收驾驶按键的焦点目标稳定后再发方向键，最终源码绑定 `run-19` 至 `run-21` 连续三次通过：真实页面入口、旋翼就绪、按 `T` 起飞、按住 `G` 并用 `ArrowUp` 驾驶，弹药减少且位置改变；96 项源码/产物/测试哈希前后相同。旧失败证据保留。该专项不覆盖正式任务流程、火箭/HF任务释放及返航归队。
- [x] 逐项复核五方面证据、性能边界和资源清理；受限弹药提示已有当前构建专项证据。实体设备、真实任务 HUD 全流程、真实标签页隐藏/恢复、完整自然任务及返航仍是未验证边界。
- [x] 汇总文档、测试和证据提交并推送当前功能分支；交付提交 `46ab696011250900a45aed03340501f1b3d80106` 已推送，推送时远端 SHA 已核对，不改远端 `main`。
