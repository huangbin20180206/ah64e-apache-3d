# AI 代码复核交接单：v5 合并、GPU 门禁与无人机复测

> 交接对象：其它 AI、独立代码审查者、需要复现本轮验收的开发者  
> 仓库：`E:\ai_test\new_apache\apache_web-main`  
> 远端：`https://github.com/huangbin20180206/ah64e-apache-3d.git`  
> 目标：Browser Preview（Chrome/Edge + 静态网页）  
> P1 真人首次游玩：按用户要求后置，本轮不执行

## 1. 交接结论

本轮按用户指定顺序完成：

1. 合并 `v5-polish-20261218`；
2. `git am` 应用 `ah64e-v5-merge-fix-2026-12-22.patch`；
3. 定位并修复武器火控 held-input 回归及任务开始闩锁回归；
4. 使用真实 D3D11 GPU 复测 4-3、5-5 自杀无人机，并确认 4-2 为 0 架；
5. 在干净最终 `main` SHA 上执行全量 122 项正式门禁；最终 SHA、run ID 和 evidence JSON 随交接结果一并提供。

本轮没有引入 Tauri/Electron/Windows 包装层，也没有重写 Three.js 引擎。

## 2. Git 基线

当前分支：`main`  
合并提交：

```text
e50ea73 Merge remote-tracking branch 'origin/v5-polish-20261218'
```

补丁应用后的提交：

```text
a8b824b 修复：并入 P2–P4 后 4-2 改为低空雷达突防，自杀无人机排除 low_radar_run，更新关卡范围测试与 v5 记录
```

本轮回归修复提交：

```text
3658491 fix: preserve weapon holds while mission fire is blocked
```

复核时不要假设上述短 SHA 是最终发布 SHA；以工作树中的：

```powershell
git rev-parse HEAD
git status -sb
```

为准。最终发布候选应为干净的 `main`，并已推送到 `origin/main`。

## 3. 本轮代码修复

### 3.1 `src/app/70-loop.js`

v5 原逻辑在任务 `briefing` 或 `frozen` 时每帧执行：

```js
rig.gunOn = false;
rig.rocketOn = false;
```

这会清掉 `WeaponRig` 中键盘、面板、触屏和手柄合并后的 held-input 状态，导致：

- `test_camera_owner` 在无指针锁定的 FPV 场景中看不到真实 G/X 扳机；
- `test_product_upgrade` 关闭键位卡后新的 G 按压无法恢复武器输入。

当前改为只写入：

```js
rig._fireBlocked = !!(S._mission
  && (S._mission.phase === 'briefing' || S._mission.frozen));
```

输入状态不再被逐帧清除。

### 3.2 `src/app/65-weapons.js`

新增 `isFireBlocked()`，同时检查运行循环门控和任务状态本身；因此即使直接调用武器方法，也不会在简报/结算期间实际发射。

以下路径均受门控：

- `shoot()`
- `launchRocket()`
- `update()` 中的机炮连发
- `update()` 中的火箭连发

弹体运动、视觉清理和正常 keyup/release 语义不变。`launchHf()` 原有的 briefing/frozen 门控保留。

### 3.3 `tools/tests_pure/test_v5_g2_settle.py`

测试从“断言每帧清除扳机”改为断言：

- 运行循环设置 `_fireBlocked`；
- 不再写 `rig.gunOn=false` / `rig.rocketOn=false`；
- 机炮、火箭实际发射路径均检查 `fireBlocked`；
- 直接 `shoot()` / `launchRocket()` 也有保护。

这不是放宽测试，而是将测试口径改为实际产品需求：**任务阶段禁止开火，但不能吞掉真实输入持有状态。**

### 3.4 `src/app/70-mission.js` 与两项真实入口回归

首轮全量门禁（`a87ae6b`）为 `120/122 PASS`，失败项是 `test_campaign` 与 `test_weapon_feedback`。两项测试先手动将任务 phase 改成 `active`，再调用 `beginMission()`，绕过了真实的 `briefing → active` 转换；同时 v5 火控闩锁仍为 `true`。机炮和火箭因此被拦截，地狱火因单独检查任务 phase 仍能发射。

修复在 `beginMission()` 将 phase 切为 `active` 后同步清除上一帧的 `rig._fireBlocked`。安全边界未放宽：`isFireBlocked()` 仍独立检查当前任务是否处于 briefing/frozen。两个浏览器测试也已改为走真实 `beginMission()`；仅将部署任务夹具置为 hover，以满足正常起飞门槛，不再手动伪造 active phase。

修复后的定向复测结果见第 4.3 节；正式全量结果见第 4.4 节。

## 4. 已完成的局部证据

### 4.1 纯逻辑与定向浏览器回归

修复后的定向 GPU 浏览器运行：

```text
run_id: 20261222-121020-4738
test_camera_owner: PASS
test_product_upgrade: PASS
TOTAL: 2/2 PASS
post consistency: True
```

该运行是 `APACHE_TEST_ONLY` 快跑，`certification_valid=false`，不能替代最终全量认证。证据路径：

```text
C:\Users\huang\AppData\Local\Temp\apache_pw\20261222-121020\evidence-20261222-121020-4738.json
```

### 4.2 真实 GPU 无人机复测

浏览器启动参数使用 `--use-angle=d3d11`，实际 WebGL renderer：

```text
ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x0000A7A0)
Direct3D11 vs_5_0 ps_5_0, D3D11)
```

复测使用运行时自身的无人机位置/机头方向把玩家飞到拦截位置，没有直接篡改无人机状态机。

#### 4-3

- 任务：`finale`
- `kamikaze.n = 2`
- 观察到：`cruise -> warn`
- `lockN` 本关从 0 增至 1
- `threatView.warn = true`
- HUD：`自杀无人机锁定 · 准备急转规避或机炮拦截`
- 观察到：`warn -> dive`
- `diveN` 本关从 0 增至 1
- `threatView.dive = true`
- HUD：`自杀无人机俯冲 ...`
- 随后 `blastN` 本关从 0 增至 1，第一架无人机退场，第二架仍在巡航

#### 5-5

- 任务：`convoy_escort`
- `kamikaze.n = 2`
- 以本关起始单调计数为基线，避免把上一关事件误算到本关
- `lockN` 本关从 1 增至 2
- 观察到本关新的 `warn` 和锁定 HUD
- `diveN` 本关从 1 增至 2
- 观察到本关新的 `dive` 和俯冲 HUD
- `blastN` 本关从 1 增至 2，第一架无人机起爆退场

#### 4-2 排除复核

- 任务：`low_radar_run`
- `layout.noAir = true`
- `kamikaze.active = false`
- `kamikaze.n = 0`
- `live = 0`

2026-12-23 在当前火控修复候选上重新执行集成复测，证据目录：

```text
C:\Users\huang\AppData\Local\Temp\apache_pw\drone-gpu-retest-20261223\
```

- Chrome headless Playwright 启动参数：`--use-angle=d3d11`；CDP `SystemInfo.getInfo` 确认 `displayType=ANGLE_D3D11`、`glImplementationParts=(gl=egl-angle,angle=d3d11)`、WebGL enabled。
- 实际 WebGL renderer：`ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x0000A7A0) Direct3D11 vs_5_0 ps_5_0, D3D11-32.0.101.6129)`。机器也枚举到 RTX 4060 Laptop GPU，但本轮实际 ANGLE renderer 是 Iris Xe，不将其记为 RTX 认证。
- 通过 `startLevel()` 启动真实关卡，并使用该关卡已生成无人机的位置设置玩家初始拦截位置；没有写入或替换无人机状态机状态。任务通过 `beginMission()` 进入 active，随后经真实 `_frame`/`_tickKamikaze` 运行。
- `4-3`：关卡入口生成 2 架；第一架观测到 `cruise → warn → dive → miss → gone`，`lockN/diveN/blastN` 各增加 1；威胁视图依次出现 warn/dive，统一反馈 top id 为 `drone_lock` / `drone_dive`，HUD 提示锁定 / 俯冲；第二架仍在场巡航。
- `5-5`：同样生成 2 架；本关基线之后第一架走完 `warn → dive → miss → gone`，本关 `lockN/diveN/blastN` 各增加 1（累计计数从 1 变为 2）；统一威胁反馈和 HUD 均出现对应锁定 / 俯冲信息。
- `4-2`：`variant=low_radar_run`、`layout.noAir=true`、`kamikaze.active=false`、`n=0`、`live=0`。
- 原始遥测：`metrics.json`；阶段截图：`4-3-warn.png`、`4-3-dive.png`、`5-5-warn.png`、`5-5-dive.png`，均在上述证据目录。

### 4.3 本轮火控生命周期定向复测

- 根因验证运行 `20261223-211051-9647`：只改两项测试夹具、未修正生产闩锁时，`test_campaign` 与 `test_weapon_feedback` 仍均失败；门禁证据：
  `C:\Users\huang\AppData\Local\Temp\apache_pw\20261223-211051\evidence-20261223-211051-9647.json`。
- 修复运行 `20261223-211349-9175`：`test_campaign PASS`、`test_weapon_feedback PASS`，`2/2 PASS`；三种武器均真实扣弹并收到 terrain-blocked 事件；门禁构建阶段的纯逻辑测试为 `663 passed`。
- 该运行由 `APACHE_TEST_ONLY` 触发，`certification_valid=false`，只作定向证据；不能代替第 4.4 节正式认证。
- 定向证据：`C:\Users\huang\AppData\Local\Temp\apache_pw\20261223-211349\evidence-20261223-211349-9175.json`。

### 4.4 最终干净 SHA 的全量门禁

在交付前必须于最终 `main` HEAD、干净工作树上执行：

```powershell
$env:GATE_EXPECT_SHA=(git rev-parse HEAD).Trim()
npm test
npm run test:browser
git status -sb
```

最终 SHA、run ID、`npm test` 与浏览器门禁结果、`certification_valid` / `dirty_before` / `post_consistency_ok` 以及 evidence JSON 路径，随交接消息提供。门禁结束后不得再修改或提交仓库文件；否则 HEAD 改变，必须在新 SHA 上重新认证。

## 5. 正式复核命令

在干净最终 `main` SHA 上运行：

```powershell
cd E:\ai_test\new_apache\apache_web-main
$env:GATE_EXPECT_SHA=(git rev-parse HEAD).Trim()
npm test
npm run test:browser
```

正式门禁必须满足：

- `npm test` 全部通过；
- `test-manifest.json` 中的 122 个浏览器测试全部运行；
- `122/122 PASS`；
- `certification_valid=true`；
- `dirty_before=false`；
- `post_consistency_ok=true`；
- `GATE_EXPECT_SHA` 等于运行时 `HEAD`；
- 门禁结束后 `git status -sb` 干净。

不要使用 `APACHE_TEST_ONLY` 的输出作为发布认证。

## 6. 推荐的代码审查顺序

1. `git show --stat e50ea73`：确认 v5 merge 范围；
2. `git show --stat a8b824b`：确认 `git am` 变更；
3. `git show 3658491 -- src/app/65-weapons.js src/app/70-loop.js tools/tests_pure/test_v5_g2_settle.py`；
4. 阅读 `src/app/65-weapons.js` 的 `isFireBlocked()`、`shoot()`、`launchRocket()`、`update()`；
5. 阅读 `src/app/70-loop.js` 武器更新段，确认没有恢复逐帧清扳机；
6. 阅读 `src/app/87-enemyair.js` 的 `KamikazeModule`：
   - `countFor`
   - `spawn`
   - `cruise/warn/dive/miss`
   - `threatView/state`
7. 阅读 `src/app/70-combat.js` 的 `_tickKamikaze()`，确认非 active、过场、地面停放、结算冻结均为安全门控；
8. 阅读 `src/app/88-enemyvis.js`，确认无人机视觉/命中桥接没有绕过 `KamikazeModule`；
9. 阅读 `src/app/91-levels.js`，确认 4-2/4-3/5-5 的关卡配置与出现范围；
10. 最后运行 `npm test` 和正式全量浏览器门禁。

## 7. 复核重点

- briefing/frozen 期间不能减少机炮或火箭弹药，不能生成新弹体；
- briefing/frozen 期间不能把真实 held-input 清成 false；
- 任务切换、失焦、暂停和 FPV 退出仍必须走既有统一 release 路径；
- 4-3、5-5 自杀无人机必须实际出现，不得只看关卡文案；
- 4-2 必须保持 0 架；
- 无人机预警和俯冲必须通过统一 threat feedback/HUD；
- 结算后的无人机事件只能消费，不能继续造成任务损伤或计分；
- 不要把纯逻辑状态机测试、GPU 自动化复测或截图验收写成真人试玩；
- 不要把当前 Intel Iris Xe 代理样本写成独立低配 PC 认证。

## 8. 范围边界

- P1 真人首次游玩：未执行，按用户要求后置；
- 人工连续游玩和人工听感：未签收；
- Windows 单机版、Tauri、Electron、Steam：不在本轮范围；
- 第三方 `assets/skin_army.jpg` 的作者、出处、许可证：用户承诺稍后补充，本轮不阻塞个人学习/测试版；
- 模型来源：用户口径为项目方原创并拥有公开发布权；
- `Apache` / `AH-64E` / `Boeing` / `U.S. Marines` 等名称/标识：用户口径为已获得授权；
- 正式商用前仍应重新核对最终发行包的全部资产、署名和许可证。

## 9. 交接完成条件

其它 AI 复核完成后，应给出：

1. 复核使用的完整 `HEAD` SHA；
2. `git status -sb` 结果；
3. `npm test` 结果；
4. 正式 `npm run test:browser` 的 run ID、122 项结果和 evidence 路径；
5. 对 `3658491` 的代码审查结论；
6. 明确保留 P1/人工听感/独立低配 PC 的未执行边界。

