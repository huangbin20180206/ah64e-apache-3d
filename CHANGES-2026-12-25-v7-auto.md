# 2026-12-25：v7-auto 人工验收单自动化（只加测试与脚本，不改 src/）

基线 v6-postfix-20261225（fbcae98 = 2146744 + v6 补丁 + 沙丘外缘修复，内容等同 Kyle 本地 155f88b）。
目标：把 v6 polish 人工验收单（TEST-manual）里能自动化的项目变成可重复的测试，缩短真机/人工清单。
**本批没有修改 `src/` 下任何文件**，也没有修改既有测试断言。

## 新增纯测试（node vm 真实求值源码，无浏览器）
- `tools/tests_pure/v7_auto_drive.mjs` + `tools/tests_pure/test_v7_auto_manual.py`（18 项，约 0.4s）：
  - **P8 帧率无关**：46-fpview 以 30fps / 144fps 跑同一 2 秒组合输入（W+A+R → E + 俯仰键），速度通道逐位一致，
    姿态差 <0.005rad、位置差 0.11u/14.6u；65-weapons 地狱火导引律（远目标 5° 偏角 0.5s 收敛）30/60/144fps 相差 <2%，
    横穿目标 2 秒追踪终态方向差 ≈0.5°，炮口火光与炮管后坐衰减曲线一致。
  - **V2 沙丘真实网格**：复刻 30-world 的 470u/220 段远景沙丘网格与 `makeGroundHeightSampler`，在浏览器门禁口径
    (26.5,−35) 得到 5.336281108118899（与复核方真实浏览器读数逐位相同，>5）；整圈网格径向坡度 <3、r>50.2 回到地坪。
  - **P1/P2 Betty 冷却**：30 秒反复低空下沉只报 4 次 ALTITUDE（间隔 ≥8s），40 秒低弹药 AMMO 恰在 0/14/28s，
    PULL UP 间隔 ≥3s；刚好高于 20% 不报、结算冻结后不报。
  - **P6 照明弹全程**：真实 `launchFlare` + `_tickNightOps`，台地上空在离地 0.49u 处熄灭（22.4s，未拖到 25s 寿命），
    六种地形下任何一帧都不在地面以下发光。
  - **U3 配乐**：胜利后 0.6s 重开（再叠一次 `setMode('battle')`），重开后 0.06s 即有底鼓、底鼓严格每 4 拍一次、
    踩镲每拍一次不加倍、`start()` 幂等只有一个调度器。
  - 变异验证：把 `_dk` 改回线性、AMMO 冷却改 0、照明弹改回世界高度判据、沙丘外缘改回旧起点、地狱火导引改回 `dt*4.5`、
    配乐 `start()` 去掉幂等，各自至少 1 项失败。

## 新增浏览器测试（Playwright，已登记 test-manifest.json：122 → 125）
- `tools/tests/test_v7_focus_save.py`：U1 图鉴 Tab 只在「容器 ↔ 关闭」循环、Esc 回 #btn-armory；成就抽屉 Esc 回 ★；
  帮助抽屉 Esc 回 #btn-help；U4 `{"schema_version":9}` 坏档 → 页面提示已另存备份 → 结算写档后备份键原样保留 → 再刷新仍保留。
- `tools/tests/test_v7_sortie_farp.py`：U5 战役 2-1 真实 T 起飞 + 键盘激活「航线巡航」，方向键接管当帧按钮复位为
  「航线巡航」/aria-pressed=false 且后续刷新不回写；FARP 低空悬停补给进度条出现并递增，补给完成（满弹）后隐藏。
- `tools/tests/test_v7_retry_residue.py`：P7 FPV 真实受击链出现裂纹/红闪 → 退出重试 → 新局再进 FPV 无裂纹/红闪；
  `ah64_killcam='all'` 击毁非最终目标进入特写 → 立即重试 → 无遮幅、无慢动作/顿帧、FOV 复原、回到简报。

## 新增截图脚本
- `tools/v7_visual_capture.py`：一条命令按 V1–V6 预设（湖面正午/黄昏、沙漠外圈切向/外侧视、2-1 低空/高空阴影、
  战区日/黄昏/夜、暴雨平/俯/仰视、敌直升机东西向爬升/俯冲）出图并写 `shots.json`（环境、天气、机位、离地高度、渲染器）。
  自带静态服务（记 PID、结束按 PID 关闭）；`--only`、`--burst`、`--width/--height`、`--keep-ui`、`--url` 可选。

## 本批发现、未修（不改 src 的约束下只记录）
1. **U1 说明卡 Esc 失效（P1 交互）**：从帮助抽屉「再看 30 秒出动说明」打开说明卡时，`#hint` 仍在 `HOST.dialogs` 栈顶；
   01-host 的对话框 keydown（捕获、先注册）收到 Esc 后调用 #hint 的 onClose（点击 #hint-close），该 click 被
   73-keycard 的捕获 click 监听吞掉，且 `stopImmediatePropagation` 让说明卡自己的 Esc 处理器收不到——
   **Esc 既不关说明卡也不关帮助抽屉**（点「开始行动」或按其他键可以关闭，回焦正常）。
2. **U1 说明卡 Tab 两停靠点退化为一个（P2）**：同一原因，01-host 的 Tab 圈定先把焦点挪到 #hint-close，说明卡处理器再改焦到
   「开始行动」，滚动区 `.kc-box` 再也 Tab 不到。
   - 浏览器测试对这两项默认打印 `WARN KNOWN-ISSUE` 并继续；修复后设 `V7_STRICT_KEYCARD_ESC=1`、`V7_STRICT_KEYCARD_TAB=1`
     跑 `test_v7_focus_save` 应通过，再把严格模式改成默认。
   - 修复方向（供修复组参考）：说明卡打开时 `HOST.dialogs.open(_kcEl, { onClose: _kcClose })` 入栈并在 `_kcClose` 出栈，
     或 01-host 在 `document.querySelector('#keycard')` 存在时让位。
3. **FARP 补给完成后文案（P2 观感）**：满弹满油后仍在坪上悬停时，提示条显示「已抵达 FARP · 降落或悬停 3 秒完成补给」，
   容易被理解为还要再补一次；进度条本身已正确隐藏。

## 门禁
- build、`node --check dist/app-check.mjs`、topology 8/8、undefined 7/7（影子 96）、manifest **125** 1:1、
  `pytest tools/tests_pure` **737 passed**（基线 719，+18）。
- 沙箱（aarch64 headless chromium + SwiftShader）实跑：`test_v7_focus_save` PASS（含 2 条 KNOWN-ISSUE 告警）、
  `test_v7_sortie_farp` PASS、`test_v7_retry_residue` PASS；截图脚本 V1–V6 实跑出图（帧率不作结论）。
