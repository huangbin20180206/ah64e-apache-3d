# Task 4：统一机务处置专项报告

日期：2026-12-11。基线：c7165db47a32fa0d0a3828216052dccb3996be9f。

## 实现与自审

- 72-uibind 注册 HOST.serviceActions，action(cycle/reboot/power/reload) 委托原 damageSys 和 requestWeaponReload；state() 返回冻结快照。未增加处置计时器、冷却规则或补弹例外。
- N/I/U/V、已有装填按钮与机务面板共用动作入口。按钮原生 Enter 产生一次 click，面板隔离事件，不触发旋翼全局输入；进行中的上膛/重启按钮禁用重复激活。
- 紧凑入口默认收起，收起状态独立显示卡壳→上膛、航电失效→重启、超温→降功率建议，包含冷却或进行中语义。航电失效不遮挡该入口。
- 所有操作项与关闭按钮命中区至少44px。320px 展示模式提示条改为可用屏宽，截图中已恢复横向句子。
- 暂停、菜单、过场、失焦、隐藏页收起面板。失焦与隐藏页沿用现有触屏扳机释放逻辑；未新增持续输入源。专项实测暂停/菜单/失焦与过场守卫；隐藏页有 visibilitychange 路由，尚未实测真实标签页切换。
- HUD 只同步显示，不写损伤/弹药/飞行状态。模块契约与变更记录已更新，原武器反馈契约保留。
- 浏览器专项纳入 test-manifest.json，标准入口为 H.guarded_main；每个新增页面均监听 pageerror 与 console.error。

## 本轮命令及结果

1. node build.mjs：exit 0；拓扑、293个模板id/253个代码引用（死引用0）、顶层声明、静态资源检查通过。
2. node --check dist/app-check.mjs：exit 0。
3. uv run --offline --with pytest pytest -q tools/tests_pure/test_damage.py tools/tests_pure/test_mission_ammo.py：27 passed in 2.78s。
4. Playwright指定Chromium安装：下载多次被服务器关闭或30秒超时，最终安装失败；未修改通用护具。
5. 独立本地 Chrome 启动包装：APACHE_TEST_OUT=docs/evidence/task4-service-actions/run-04、APACHE_PW_RESULT=.../run-04/result.json，运行 uv run --offline --with playwright python scratch/task4_chrome_fallback.py。四视口320×568、390×844、667×375、844×390均打印PASS；ERRORS: none；RESULT PASS。result.json状态PASS且errors=[]。
6. git diff --check：通过（仅既有CRLF转LF提示）。未运行全量门禁。

## 验收证据与边界

- 本地截图：docs/evidence/task4-service-actions/run-04/shot_service_actions_*.png；四视口真实click、触屏tap、Enter、卡壳3秒/冷却、航电2秒/修复/冷却、超温降功率、N/I/U/V、任务补弹限制及面板关闭专项通过。
- 已实际查看run-03的320×568截图，提示条恢复整句，机务入口可见。其产品代码与run-04一致，run-04只增加失焦/过场测试。
- run-02保留失败证据：过宽的提示条测试断言误报667横屏短文案。断言已限定为<=600px的窄屏，后续run-03和run-04全通过。
- Chrome包装仅用于本机浏览器缺失情况下执行同一run()，留在被忽略的scratch目录。提交的标准脚本不含固定Chrome路径，标准护具运行仍受本机Chromium下载失败限制。
- 这是Task 4专项结论；其余任务证据、完整视觉/触发器整合验收和最终发布由负责人整合。

## 独立复审修正（2026-12-11）

- 修正长按按钮键盘重复激活：机务面板仍消费 Enter/Space 冒泡；仅在 keydown.repeat 时阻止该次默认激活，首次按键继续走原生 click。由此保留按钮语义和全局飞行输入隔离，避免 power/reload 在按住键时反复执行。
- 专项新增真实长按序列：按住 Enter 或 Space 四次 keydown 后松开，要求观察到3次 repeat keydown、仅1次 click；覆盖 power Enter、power Space 与 reload Enter，并验证飞行启旋未受影响。
- 修正显示键位：服务按钮、收起故障徽标及处置建议通过 HOST.keyBindings.display(action) 读取显示值，并为 cycle/reboot/power/reload 提供 N/I/U/V 兼容回退。浏览器专项已加显示映射替换断言，确认按钮和卡壳建议跟随显示 API。
- 本轮只跑了 uv run --offline --with pytest pytest -q tools/tests_pure/test_damage.py tools/tests_pure/test_mission_ammo.py（27 passed in 2.94s）、专项 Python 文件 py_compile 与 git diff --check。按负责人安排，本补丁未运行构建或浏览器；待负责人执行构建及 held-key/失焦扳机整合验证后更新此报告。
- 追加修正入口按钮 service-toggle：与面板内动作按钮相同，仅在重复 Enter/Space keydown 时 preventDefault，首次按键保留原生 click。专项新增入口 Enter 打开一次、Space 关闭一次的长按断言。补丁本轮纯测27 passed、专项 py_compile 与 diff 检查通过；仍由负责人负责构建和浏览器验证。
- 修正专项测试顺序：验证入口长按 Enter 打开、Space 关闭后，显式重新打开面板并断言可见，再继续测面板内触控按钮。纯测27 passed（2.45s），专项 py_compile 与 git diff --check 通过；未运行浏览器/构建。

## 最终专项复验（2026-12-11）

- 负责人在修正后重跑标准专项：`uv run --offline --with playwright==1.62.0 python tools/tests/test_service_actions.py`，exit 0；320×568、390×844、667×375、844×390 全部 PASS，ERRORS none。新证据保存在 `docs/evidence/task4-service-actions/run-08-final/`，四视口截图及 `result.json` 状态 PASS、errors=[]；此前 `run-07-final` 失败原件保留。
- 本次修复的是面板关闭时继续读取隐藏按钮坐标的测试顺序问题；最新运行已覆盖入口长按 Enter/Space、面板内动作长按、触摸点击、卡壳/航电/超温处置与任务补弹限制。
- 本轮展示模式模拟视口不等同真实任务 HUD 布局、真实浏览器标签页隐藏/恢复或实体触控验收；这些仍是未验证边界。未运行全量门禁。
