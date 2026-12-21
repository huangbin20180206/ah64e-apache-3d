# AI 代码复核交接单：Browser Preview P2–P4

> 交接对象：后续 AI、代码审查者和需要复现验收的开发者  
> 项目：`ah64e-apache-3d` / `apache_web-main`  
> 交付目标：Chrome/Edge + 静态网页 Browser Preview  
> 本交接单范围：P2、P3、P4 代码与自动化验收；P1 按用户要求暂不执行

## 1. 先读结论

- 本次不是 Windows 单机版，也没有引入 Tauri/Electron；产品仍是 Three.js 静态网页 Preview。
- P2 的任务深化、战役整合、18 关节奏矩阵和核心循环守护已落地。
- P3 的视觉/HUD 层级、战术任务可视化、音频总线和暂停设置已落地；音频自动化通过，人工听感留到 P1 之后的最终阶段。
- P4 的浏览器发布包、离线资源、存档/设置、全屏、错误恢复、Chrome/Edge smoke 和门禁已完成自动化验收。
- P1 真人首次游玩、人工听感签收、独立低配 PC 认证明确未执行，不得在复核报告中写成已完成。
- 当前版本定位是个人学习/测试用 Preview。用户已说明商业发布前再补第三方素材署名、许可证或付费核对，本次不以此阻塞交付。

## 2. Git 基线与交接状态

仓库：`E:\ai_test\new_apache\apache_web-main`  
远端：`https://github.com/huangbin20180206/ah64e-apache-3d.git`  
目标分支：`main`  
开发分支：`feat/preview-p2-p4`

本次代码改动来自以下 7 个提交（相对合并前的 `origin/main`）：

| 顺序 | SHA | 提交说明 |
|---:|---|---|
| 1 | `9503055` | `fix: stabilize preview gate and ship asset credits` |
| 2 | `fa90987` | `test: stabilize full preview gate timing` |
| 3 | `6a770f6` | `test: align brass timeout contract` |
| 4 | `39369dd` | `feat: deepen campaign escort and audio mix preview` |
| 5 | `3bc8301` | `feat: finish preview fullscreen and ammo regression` |
| 6 | `cdcfab3` | `test: align low-radar mission deployment assertions` |
| 7 | `a6d1ce3` | `qa: harden preview smoke launcher and low-power evidence` |

合并前的远端基线为 `origin/main=e6eaf8ded5f088b241a5de1668e1733e3d94cf93`。当前主线已通过 `--no-ff` 合入功能分支（merge commit `a0da2fe`），并包含 handoff 初始提交 `c07d020`。正式门禁发现当前宿主的 Windows PowerShell 5.1 会被注入的 PowerShell 7 模块路径污染；修复已单独提交为 `37b1f352f8ef316f9951e32a0e0b5a88a5685b1d`。该 SHA 上的全量门禁结果见下节。handoff 后续仅有文档状态补记，不改动被认证源码集合。

## 3. 改动范围

### 3.1 P2：任务事件与战役整合

- `src/app/70-mission.js`、`src/app/70-missiontick.js`、`src/app/91-levels.js`：
  - 将 `low_radar_run`、`multi_rescue`、`convoy_escort` 接入真实任务状态、部署、进度、失败/完成和返航结算。
  - 5-2「黄昏接人」为 3 名人质接力救援，按 `0/3` 到 `3/3` 计数。
  - 5-5「最后一条路」为车队护航，友军车队沿路线移动，近距且已部署的伏兵才造成车队损耗，抵达后进入返航结算。
  - 4-2「雷暴低空突防」增加航线入口、顺序检查点、低空高度判定和终点判定；入口前和跳过检查点不能直接完成。
  - 5-3 使用露天矿分区目标，避免与 2-3 盐池任务只换文案；没有把复用机制虚报为全新玩法。
- `src/app/29-tacticalvis.js`：新增/集中维护低雷达、车队路线、车队位置、救援标记等 TSD/HUD 战术可视化。
- `src/app/70-hud.js`、`src/app/70-sessionui.js`：同步目标卡、进度、行动消息和暂停层中的战术信息。
- `tools/tests/test_sprint6_tactical.py`、`tools/tests/test_sprint9_tactical_hud.py`、`tools/tests/test_operations.py`、`tools/tests/test_level_expedition.py` 及对应纯逻辑测试：覆盖状态生命周期、路线/覆盖圈/HUD、部署、返航、解锁和回归场景。
- `docs/campaign-rhythm-matrix-2026-12-21.md`：记录当前真实 18 关数据、机制、场景、时限、解锁链、返航要求和事件摘要。

### 3.2 P3：视觉、HUD 与音频收口

- `src/app/18-audio.js`：增加并持久化旋翼/战斗、环境、配乐、机载语音四条混音轨；拖动设置时立即更新 Web Audio 总线。
- `src/app/47-betty.js`：让机载语音遵循语音总线音量。
- `src/app/70-sessionui.js`、`src/app/70-start.js`、`src/template.html`、`src/styles/product.css`：暂停设置、全屏切换、可访问状态同步、F11 回退提示和布局样式。
- `src/app/10-tactical.js`、`src/app/70-loop.js`：把战术任务状态和可视化接入运行循环，避免逐帧热路径创建不必要的目标快照。
- `docs/preview-visual-audio-acceptance-2026-12-21.md`、`releases/qa-2026-12-21-preview-p2-p4/P2-P4-VISUAL-SPEC.md`：记录桌面信息层级、目标/威胁的非颜色区分、环境识别、夜战/雷暴可读性和音频层级。
- 自动化截图覆盖 `1280×720`、`1366×768`、`1920×1080`；自动化音频覆盖总线、静音/恢复、暂停恢复和设置持久化。人工截图连续游玩和听感仍留到 P1 之后。

### 3.3 P4：Browser Preview 发布与 QA

- `build.mjs`：更新发布资产清单/契约检查，确保静态网页构建和发布资源清单一致。
- `tools/run_smoke.ps1`：稳定 smoke 启动器，使用当前宿主的绝对 PowerShell 路径并过滤 Codex 注入模块路径，避免 `Get-FileHash` 被错误模块遮蔽；补充低功耗 Iris Xe 采样入口。
- `tools/tests_pure/test_asset_release_inventory.py`、`assets/targets/AIGC-NOTICE.txt`、`assets/targets/mq1_predator-LICENSE.txt`、`CREDITS.md`：维护当前 Preview 资产清单和已知来源记录。商业发行前仍须按最终资产逐项复核。
- `docs/preview-release-asset-audit-2026-12-20.md`：记录发布资产审计范围。

## 4. 已验证结果与证据

### 4.1 代码/纯逻辑门禁

已知结果：

- `npm test`：`601 passed`。
- 正式浏览器门禁：`122/122 PASS`。
- `certification_valid=true`。
- `post_consistency_ok=true`。
- `gate_exit_code=0`。
- 关键历史阻塞 `test_failure_mission_debrief`、`test_fail_paths`、`test_operations` 均已闭环通过。

合并前正式门禁记录：

- run ID：`20261221-211540-7208`
- evidence：`scratch/final-gate-p2-p4-r4/evidence-20261221-211540-7208.json`

合并后正式主线门禁（Windows PowerShell 5.1）：

- run ID：`20261221-234141-2982`
- 被认证 SHA / expected SHA：`37b1f352f8ef316f9951e32a0e0b5a88a5685b1d`
- 结果：`122/122 PASS`、`all_pass=true`、`certification_valid=true`、`gate_exit_code=0`、`dirty_before=false`、`post_consistency_ok=true`。
- manifest SHA-256：`b17f112534b92373ca786e1fdc305d72f0a80c398d0243443702edee83fbaa85`
- source-set SHA-256：`c24ffd5ed29482b510c17f21151ff70b42efc1b6414ffecdd84e942a7960f1a3`
- 本机原始 evidence：`C:\Users\huang\AppData\Local\Temp\apache_pw\20261221-234141\evidence-20261221-234141-2982.json`（临时验收目录不随仓库推送）。
- `test_failure_mission_debrief`、`test_fail_paths`、`test_operations`、`test_sprint6_tactical`、`test_sprint9_tactical_hud` 均通过。

合并后重新运行的 smoke 子集 ID：`20261221-233633-4415`，`test_ci_smoke` 为 `1/1 PASS` 且 `post consistency: True`；该子集不是正式认证，正式认证以 run `20261221-234141-2982` 为准。

上述 `scratch/` 是本地验收现场目录，按 `.gitignore` 不入库；GitHub 可复核的测试代码、交付说明和矩阵位于 `tools/`、`docs/` 与本 handoff。

### 4.2 发布包独立复验

- 发布身份：`apache-web-preview-2026-12-21-p2-p4-r4`
- ZIP：`releases/apache-web-preview-2026-12-21-p2-p4-r4.zip`
- ZIP SHA-256：`e28ea174320f45f4b6cf5ab60f2162f58913493e7c40ff8d6e151d65b409179d`
- 产品 bundle SHA-256：`598acd36bdf984b1e972f6019737b9714958d5532ed5ba196b550aed88f74572`
- 独立验包：128 个成员、CRC 通过、解压后哈希通过、HTTP `128/128`、HTTP 错误 0。
- 复验记录：`releases/qa-2026-12-21-preview-p2-p4/package-verification-r4.json`。

`releases/` 也按 `.gitignore` 保留在本机，不是 GitHub 交付物。需要复核本地包时使用该路径；需要从 GitHub 重建时按第 5 节命令重新生成 `dist/`。

### 4.3 Chrome/Edge smoke

- Chrome `159` 和 Edge `159` 均对 r4 独立解压目录执行 smoke。
- 默认入口、首次引导、真实简报、旋翼启动、T 起飞、G 实射、巡航、暂停/恢复、全屏进入/退出均通过。
- 失败请求、HTTP 错误、外网请求、控制台错误均为 0。
- 两浏览器 WebGL 实际使用 D3D11 `NVIDIA GeForce RTX 4060 Laptop GPU`。
- 本次 smoke 通过脚本开放 2-1 入口；起飞、射击和巡航为真实输入，不等价于真人完整试玩。
- 本地证据：`releases/qa-2026-12-21-preview-p2-p4/browser-smoke-r4.json`、`chrome-webgl-preview.webm`、`edge-webgl-preview.webm`。

### 4.4 低功耗样本边界

- Intel Iris Xe + D3D11 八种 `pad/grass/desert/water × quality 1/0.75` 组合平均 `46.6–60.3 FPS`，页面错误 0。
- 停机坪高画质出现过一次 `316.7ms` 长帧。
- 这是同一台机器的集显代理采样，不是独立低配 PC 认证；当前不声明最低配置。
- 本地证据：`releases/qa-2026-12-21-preview-p2-p4/performance-low-power-iris-xe.json`。

## 5. 其它 AI 的复核步骤

### 5.1 取得代码并确认范围

```powershell
git clone https://github.com/huangbin20180206/ah64e-apache-3d.git
cd ah64e-apache-3d
git switch main
git log --oneline --decorate -n 12
git status -sb
```

确认：工作树应为干净；`main` 应包含本 handoff、P2/P3/P4 的 7 个功能提交和最终合并提交。

### 5.2 构建与静态检查

在 Windows PowerShell、Node.js 和 Python/`uv` 可用的环境中执行：

```powershell
npm install
node build.mjs
node --check dist/app-check.mjs
npm test
```

检查点：

1. `node build.mjs` 成功，并完成 UI id/发布资产契约检查。
2. `node --check dist/app-check.mjs` 无语法错误。
3. `npm test` 的 pure tests 全部通过；现有基线结果为 601 passed。

### 5.3 浏览器回归

```powershell
npm run test:smoke -- -Tests test_ci_smoke
npm run test:browser
```

必要时直接运行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools/run_tests.ps1
```

重点抽查这些测试名和对应功能：

- `test_operations`
- `test_sprint6_tactical`
- `test_sprint9_tactical_hud`
- `test_campaign_continuity`
- `test_failure_mission_debrief`
- `test_fail_paths`
- `test_visual_identity`
- `test_product_upgrade`
- `test_audio`
- `test_audio_resume`
- `test_music_bus`

### 5.4 代码审查顺序

1. 先看 `src/app/91-levels.js` 和 `docs/campaign-rhythm-matrix-2026-12-21.md`，确认 18 关数据与审计描述一致。
2. 再看 `src/app/70-mission.js`、`70-missiontick.js`、`29-tacticalvis.js`，重点检查三种战术任务的状态转移、失败/成功边界和 HUD 绘制是否共用同一份状态。
3. 看 `src/app/18-audio.js`、`70-sessionui.js`、`70-start.js`，核对音量总线、localStorage、暂停冻结和全屏拒绝回退。
4. 看 `tools/tests/test_sprint6_tactical.py`、`test_sprint9_tactical_hud.py`、`test_operations.py` 以及 `tools/tests_pure/`，确认测试不是只断言文案，而是覆盖状态、数值、进度和结算。
5. 运行构建和全量门禁后，再用 Chrome/Edge 查看截图/录屏；不要把自动化截图代替人工听感或真人试玩。

## 6. 复核重点与潜在回归点

- 车队护航伤害必须只来源于距车队 30u 内、存活且已部署的敌方目标；不能恢复为按全局存活敌人数扣血。
- 5-2 的救援顺序必须保持逐人绞车、返航送达、再开放下一人，不应一次性把 3 人计为完成。
- 4-2 必须先通过入口和顺序航点；直接飞到终点不能完成任务。
- 低空任务的高度、雷达覆盖/暴露值和返航状态必须和 HUD/TSD 显示一致。
- 车队友军模型不能被当成敌军命中对象，也不能重复计入普通敌军目标总数。
- 暂停时飞行、交战、任务计时和音频状态必须冻结/恢复；全屏按钮文字与 `aria-pressed` 必须同步。
- 不要用旧的 4-2 坦克环线断言替代当前低雷达路线断言；该关补偿火箭弹预期为 38 枚。
- `tools/run_smoke.ps1` 的 PowerShell 解析修复是 Windows 环境稳定性修复，若迁移到其它 shell，不要假设 `Get-FileHash` 的解析行为相同。
- `dist/`、`releases/`、`scratch/` 是生成/验收现场；不要把本地生成物误当作源码变更，也不要因重新生成 dist 产生未提交噪音。

## 7. 已知限制与非目标

- P1 真人首次游玩：按用户要求后置，未执行。
- 人工音频听感：自动化已覆盖总线和持久化，但未完成真人听感签收。
- 独立低配 PC：只有本机 Intel Iris Xe 代理样本，未认证最低配置。
- 本交付不认证 Windows 单机包装版、Tauri、Electron、Steam 或安装包。
- Preview 保留 `window.__dbg` 诊断出口，见发布清单；当前定位是学习/测试版本。
- 第三方 `assets/skin_army.jpg` 的作者/出处/许可证信息由用户后补；商业发布前应补齐 CREDITS 和发行版资产清单。模型、名称/标识的当前用户口径为项目有权公开使用；正式商用仍按最终资产逐项复核。

## 8. 完工判定

只有同时满足以下条件，才可以把本次 P2–P4 交付标为完成：

1. `main` 已包含全部代码提交、本 handoff 和 PowerShell 门禁修复，并已推送到 `origin/main`。
2. `git status -sb` 干净，远端 `main` SHA 与本地 `main` 一致。
3. `node build.mjs`、`node --check dist/app-check.mjs`、`npm test` 和 `npm run test:browser` 全部通过；主线构建/纯逻辑复测为 601 passed，正式全量门禁见上述 run ID。
4. 正式门禁报告显示 `122/122 PASS`、`certification_valid=true`、`post_consistency_ok=true`。
5. P1、人工听感和独立低配 PC 仍明确标为未执行，而不是被错误标成通过。

