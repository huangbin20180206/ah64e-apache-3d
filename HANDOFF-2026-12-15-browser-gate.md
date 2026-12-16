# Handoff：六项浏览器门禁修复（2026-12-15）

## 1. 当前目标

唯一维护仓库：`huangbin20180206/ah64e-apache-3d`

本轮用户要求：修复上一轮正式 109 项浏览器门禁中剩余的 6 项失败，并重跑这 6 项及直接相关测试；随后用户要求暂停并把现状交接给其他 AI。

旧仓库 `apache_web` 已归档，不要再修改、提交或推送。

## 2. 当前仓库状态

- 工作目录：`C:\Users\huang\Kyle_Projects\ah64e-apache-3d`
- 分支：`main`
- 当前 HEAD：`73a9b83aea0cab9fecba193d03bb8ff4338a5925`
- 远端：`https://github.com/huangbin20180206/ah64e-apache-3d.git`
- 当前没有提交或推送本轮改动。
- 当前工作区有 3 个未提交文件：

```text
 M tools/tests/pw_harness.py
 M tools/tests/test_edge_cases.py
 M tools/tests/test_orbit_yaw.py
```

不得使用 `git add .`，不得覆盖或丢弃这些改动。用户要求暂停时，8651 测试端口已确认没有残留监听。

## 3. 上一轮正式门禁基线

正式运行：`20261215-145841-5935`

- 总数：109
- 通过：103
- 失败：6
- `certification_valid=true`
- `post_consistency_ok=true`
- `gate_exit_code=1`
- 结论：这是有效的正式门禁运行，但没有全绿，不能称为认证通过。

六项失败：

1. `test_edge_cases`
2. `test_orbit_yaw`
3. `test_dive`
4. `test_betty`
5. `test_mobile_drive`
6. `test_mobile_mission`

专项运行证据目录（本机临时目录）：

- `C:\Users\huang\AppData\Local\Temp\apache_pw\six-current`
- 运行 ID：`20261215-183103-8262`

## 4. 最近一次六项专项结果（修复前）

命令运行了 6 项定向测试，结果如下：

```text
test_edge_cases       FAIL
test_orbit_yaw         FAIL
test_dive             FAIL
test_betty             FAIL
test_mobile_drive      PASS
test_mobile_mission    FAIL
```

重要现场：

- `test_edge_cases`：`total=56`，`noTab=11`；11 个都是 `role="radio"` 的机位条，当前机位 `tabindex=0`，其它机位 `tabindex=-1`。这是标准 roving tabindex，不是产品不可访问。
- `test_orbit_yaw`：A/D 转向通过；Hellfire 实际锁定 `{label: '敌雷达站', air:false, type:'radar'}`。这是生产代码明确支持的 SEAD 设施候选，不是产品锁定逻辑本身失败。
- `test_dive`：俯冲轨迹通过，`spd=19`、`alt=4.2`、前进约 18.8u；仅 Betty `ALTITUDE` 记录为空。
- `test_betty`：`betty log:` 为空，ALTITUDE/AMMO 都没有记录。
- `test_mobile_drive`：完整通过，包括摇杆、双指、touchCancel、blur、键盘降级、FPV 退出。
- `test_mobile_mission`：结构、简报、进度、结算均通过；日志最后到达：

```text
briefing readable on mobile
progress numbers match state source
results numbers match state source
```

随后发生 15 秒超时，没有打印第 ④ 重置成功或第 ⑤ 救援成功。根据日志顺序，优先排查第 ④ `_tap_until(... '#btn-reset-targets' ...)`，但目前没有单项 traceback，不能把该推断当成最终根因。

## 5. 已完成但尚未验证的改动

### 5.1 `tools/tests/test_edge_cases.py`

修改测试，使其正确理解机位 radio 的 roving tabindex：

- 普通 `.chip` 的负 tabindex 仍判失败。
- `role="radio"` 单独检查：必须恰好一个 `tabIndex===0`。
- `aria-checked="true"` 的 radio 必须就是 `tabIndex===0` 的那个。
- 未选中的 radio 必须是 `tabIndex===-1`，由方向键进入。
- 保留 `noTabItems` 诊断字段。

注意：该文件在本轮开始前已经是用户工作区的未提交文件，原先就有 `noTabItems` 诊断字段。不要恢复到 HEAD，也不要丢失用户原有意图。

### 5.2 `tools/tests/test_orbit_yaw.py`

在只验证“转向后可锁坦克”的测试段：

- 临时覆写 `narrative.nearest()` 返回 `null`。
- 同时临时覆写 `narrative.strikeTargets()` 返回空数组，排除雷达/SAM/弹药库等 SEAD 设施竞争。
- 使用 `try/finally` 恢复两个原方法并恢复 `__dbg.air.enabled=true`。

不要修改 `src/app/65-weapons.js` 的锁定优先级，也不要删除生产侧 SEAD 设施候选。`tools/tests/test_director_upgrade.py` 已把 SEAD 设施进入锁定候选作为正式行为验证。

### 5.3 `tools/tests/pw_harness.py`

新增：

```python
BETTY_TESTS = {'test_betty.py', 'test_dive.py'}
```

并使 `_mute_audio()` 对 Betty 两项跳过页面级：

```python
window.__dbg.audio.enabled = false
```

原因：`src/app/47-betty.js` 的 `_mutedOrPaused()` 在 `HOST.audio.enabled === false` 时按产品设计直接跳过 `warn()`/`speak()`。这解释了 `test_dive` 和 `test_betty` 同时没有 ALTITUDE/AMMO 的现象。

浏览器启动参数仍包含 `--mute-audio`，因此 Betty 测试不会实际外放；只是保持页面内音频逻辑开启，使 fake `speechSynthesis` 能记录告警文本。

## 6. 已停止的运行

为验证上述 3 处改动，曾启动：

```powershell
$env:GATE_EXPECT_SHA = (git rev-parse HEAD)
$env:APACHE_TEST_ONLY = 'test_edge_cases,test_orbit_yaw,test_dive,test_betty'
$env:APACHE_TEST_PORT = '8651'
$env:APACHE_TEST_OUT = 'C:\Users\huang\AppData\Local\Temp\apache_pw\four-fixed'
pwsh -NoProfile -File .\tools\run_tests.ps1
```

该运行在用户要求暂停后被停止，未得到四项修复后的 PASS/FAIL 结论。因此必须重新运行，不能引用“修后已通过”。

之前启动的只读分析任务也已停止或没有可用结果；不要假设它们仍在运行。

## 7. 下一步建议（按顺序）

### 第一步：验证 4 项已改测试

使用新端口，避免与其他门禁冲突：

```powershell
$env:GATE_EXPECT_SHA = (git rev-parse HEAD)
$env:APACHE_TEST_ONLY = 'test_edge_cases,test_orbit_yaw,test_dive,test_betty'
$env:APACHE_TEST_PORT = '8651'
$env:APACHE_TEST_OUT = 'C:\Users\huang\AppData\Local\Temp\apache_pw\four-fixed'
pwsh -NoProfile -File .\tools\run_tests.ps1
```

如果 `test_betty` 仍失败，再用：

```powershell
$env:APACHE_NO_MUTE = '1'
```

只作为诊断对照，不要把它作为永久门禁依赖。优先确认页面 `HOST.audio.enabled` 是否确实为 true，以及 fake speech 是否被 Betty 构造时的 `speechSynthesis` 引用绕过。

### 第二步：单独定位 `test_mobile_mission`

先运行该项并保留输出：

```powershell
$env:GATE_EXPECT_SHA = (git rev-parse HEAD)
$env:APACHE_TEST_ONLY = 'test_mobile_mission'
$env:APACHE_TEST_PORT = '8652'
$env:APACHE_TEST_OUT = 'C:\Users\huang\AppData\Local\Temp\apache_pw\mobile-mission'
pwsh -NoProfile -File .\tools\run_tests.ps1
```

重点在 `tools/tests/test_mobile_mission.py`：

- 第 150–176 行：第 ④ 重置流程，尤其是 `#btn-reset-targets` 的 `_tap_until`。
- 第 178–201 行：第 ⑤ 救援流程。
- 最近日志没有打印第 ④ 成功行，优先在 `_tap_until` 超时前打印 `S._mission`、`S._baseFound`、panel/mission display、按钮 rect、`elementFromPoint` 和 `rescue.state`。

生产状态机相关位置：

- `src/app/72-uibind.js`：重置按钮绑定与任务面板状态。
- `src/app/70-mission.js`：`resetRange()` / 任务重建。
- `src/app/70-missiontick.js`：靠近基地触发任务。
- `src/app/48-rescue.js:345-365`：绞车点击状态转换。
- `src/app/48-rescue.js:376-417`：部署、挂接、收回、送达状态推进。
- `src/app/76-mobile.js`：Pointer Events 摇杆，不要因 `test_mobile_drive` 已通过而改动。

### 第三步：重跑移动相关直接回归

至少包括：

```text
test_mobile_drive
test_mobile_mission
test_mobile
test_operations
test_rescue（若清单中存在）
test_mission_loop（若清单中存在）
```

实际名称以 `tools/tests/test-manifest.json` 为准。不要直接跑完整 109 项，除非用户另行要求。

### 第四步：更新记录但不要擅自推送

只有局部测试达到预期后，才更新 `CHANGES-2026-12-15-audio-button.md`，记录新的 run ID 和实际结果。

用户当前只是要求暂停并生成 handoff，没有授权本轮提交或推送。继续 AI 必须先完成验证，并在提交/推送前再次确认用户意图；绝不强推。

## 8. 不要做的事情

- 不要改 `src/app/65-weapons.js` 来强行让 orbit 测试锁 tank。
- 不要把所有 radio 的 tabindex 改成 0；这会破坏标准键盘导航。
- 不要在生产 Betty 逻辑中删除静音判断。
- 不要放宽 `test_mobile_drive` 的断言；它本轮已经 PASS。
- 不要把局部子集 PASS 写成正式 109 项认证通过。
- 不要使用 `git add .`。
- 不要删除/恢复用户未提交文件。
- 不要修改旧仓库 `apache_web`。
- 不要强推或删除分支。

## 9. 交接完成标准

交接后的 AI 至少应得到以下结果再报告本轮完成：

1. `test_edge_cases`、`test_orbit_yaw`、`test_dive`、`test_betty` 在当前未提交改动基础上重新跑通，或给出新的实际失败证据。
2. `test_mobile_mission` 定位到具体阶段并完成最小修复；不能只凭“15 秒超时”猜测。
3. 移动相关直接回归通过，至少包含已通过的 `test_mobile_drive`。
4. 明确记录哪些是测试隔离修复、哪些是产品修复；本轮目前没有已确认的产品代码修复。
5. 没有提交、推送或触碰旧仓库，除非用户另行明确授权。

---

**当前结论（2026-12-15）：** 六项中最近一次实际专项结果为 `1/6 PASS`；三处候选修复已写入工作区但尚未验证；`test_mobile_mission` 仍待定位。工作区改动已停留在本地，适合下一位 AI 继续。

## 10. 2026-12-16 续办结果（覆盖上述待办状态）

- `test_dive`：确认姿态反转需要时间，俯冲加速断言改为超过正常前向上限 `SPD_MAX=16`；拉起验证从姿态反转后的基线计算。
- `test_mobile_mission`：确认测试以 `app-all` 运行，而窄屏让位规则原先只覆盖 `app-play`；现两种模式均让位，重置、重新触发和救援触控通过。
- `test_failure_mission_debrief` 已纳入 manifest；清单现为 110 项。长篇失败复盘四类原因、桌面/移动视口、报告滚动、重试清理和成功隔离专项通过。
- 最终定向运行 `20261216-225159-8419`：13/13 PASS；构建/静态检查通过，纯测 549 passed。该运行是 `APACHE_TEST_ONLY` 子集，不构成正式全量认证。
- `docs/perf.json` 追加 3 份当前桌面重复采样；草地高画质为 44.7/54.0/44.7 FPS。无匹配前置基线、无尾延迟指标，不据此声称性能提升或移动端通过。
- 正式 110 项全量门禁及实体 iOS/Android/手柄验收仍未完成；本记录上文“下一步建议”仅作为 2026-12-15 的交接历史。
