# AH-64E Apache 改动交接单（供独立 AI 审查与复核）

- 生成日期：2026-12-28
- 审查对象：`E:\ai_test\new_apache\apache_web-main` 当前未提交工作树（相对 `HEAD` 的全部改动 + 新增文件）
- 目的：让另一位审查者在不依赖本轮会话记忆的前提下，理解改了什么、为什么改、哪些结果已复现、哪些只是声明，并能独立重跑和挑战结论。
- 建议阅读顺序：本文件 → `CHANGES-2026-12-27-director-release.md` → `artifacts/final-evidence.md` → `docs/DIRECTOR-2026-12-27-release-plan.md`。

## 0. 给审查者的边界

- **不要提交或推送。** 用户明确要求改动停留在本地工作树；`HEAD` 仍是 `0a35ee29fd9423d4325041cab7b6e80098d5afbd`，`main` 跟踪 `origin/main`，工作树为脏。
- 本轮目标是按用户指定顺序完成 **2 HUD／流程 → 3 视觉一致性 → 4 渐进模块化 → 1 本机可执行验收**；不得把未执行的发布门禁改写成通过。
- 审查方式建议只读：`git diff`、读源文件、重跑命令到新的 `--out` 目录。重跑 `director_cdp_capture.mjs` 时不要复用 `artifacts/director-release-2026-12-27/acceptance-final`，否则会覆盖原始证据。
- 本轮未做 commit、未做公网部署、未在实体 iOS／Android 或实体手柄上验证。Chromium 触屏与手柄输入均为仿真。

## 1. 快照身份

| 项 | 值 |
|---|---|
| 仓库 | `E:\ai_test\new_apache\apache_web-main` |
| 分支 / HEAD | `main` / `0a35ee29fd9423d4325041cab7b6e80098d5afbd` |
| 已跟踪修改 | 34 个文件，+396 / −296 行（`git diff --numstat`；含 2026-12-29 本次小修） |
| 新增未跟踪 | `src/app/manifest.json`、`tools/app_manifest.mjs`、`src/app/88-gradecore.js`、`src/app/94-gamepad-core.js`、`tools/director_cdp_capture.mjs`、`tools/tests_pure/director_architecture_drive.mjs`、`tools/tests_pure/test_director_architecture.py`、`docs/DIRECTOR-2026-12-27-release-plan.md`、`CHANGES-2026-12-27-director-release.md`、`artifacts/final-evidence.md`、`artifacts/evidence.json` 及最终截图目录；历史轮次截图已由 `.gitignore` 排除 |
| 构建产物 | `dist/` 被 `.gitignore` 忽略，不入库；最近构建于 2026-12-29 |
| 当前预览 bundle | `dist/app-check.mjs` SHA-256 `dad6fddac7020ccc702ba0ff8d43fcc443f1bc928ebd5b1fe992499ac79d5ccc` |
| `dist/index.html` | 2,793,306 字节，SHA-256 `3bc26a4ad9a95b080a64ba9faaa7027d38a5b062bf8841e677369e750f00fc2f` |
| 运行环境 | Windows，Node v24.14.0（CDP 采集脚本依赖全局 `WebSocket`，需 Node 21+），uv 0.12.5，Python 3.12.14 |

2026-12-28 `acceptance-final` 的 runId / 截图 / 性能记录对应旧 bundle `cae590…`，现明确标为历史证据；本次没有重采截图。2026-12-29 当前工作树复测：纯逻辑 **776 项通过**（不含 Python 无线电包装），Node 无线电专项通过；上一轮核心浏览器冒烟 10/10，第二轮任务／击毁特写局部回归 2/2，第三轮天气／任务局部回归 2/2，第四轮天气／任务／准备简报回归 3/3；完整 125 项发布门禁仍未执行。

2026-12-29 五视口真实浏览器专项现已通过：`artifacts/quality-baseline-2026-12-29/visual-r27/geometry.json` 记录 5 个视口 × 菜单、地图、简报、飞行、暂停、结果共 30 个 PASS 场景，12 张补充截图，0 浏览器错误。app-check SHA-256 为 `dad6fddac7020ccc702ba0ff8d43fcc443f1bc928ebd5b1fe992499ac79d5ccc`；证据绑定 `dist/index.html` SHA-256 `f332090d2470899d2eef78e2a9b8f866a3eec4ca6a05918722b6bca82da4a842`。这不替代实体设备与 125 项发布门禁。

## 2. 变更地图（按审查优先级）

### A. 任务面板与 HUD（流程核心，优先审）

| 文件 | 改了什么 | 审查重点 |
|---|---|---|
| `src/app/70-mission.js` | 重写 `updateMissionPanel`：active 阶段不再每 0.5s 整块重建 `innerHTML`，改为一次性建壳（`_missionActiveShell`，639 行起），之后只写字段（`_missionPanelText`／`_missionPanelStat`）；新增 `_missionPrimary`（667 行）计算主动作文案；目标明细折叠进 `<details id="mission-objectives">`；`showMissionBriefing`／`completeMission`／`failMission` 维护 `mp.dataset.view`（`briefing`→`active`→`result`）；`beginMission` 在 play 模式下调用 `HOST.setControlPanel(false)`（1552 行）；`mission-active` 类改由 `70-hud.js` 派生 | ① 各变体（标准、`air_superiority`、`train_flight`、`train_rescue`、`endless`、`timed_rescue`、`sead_strike`、`returning`）的主动作、四行统计、下一步提示、目标明细是否与 `HEAD` 版本语义等价（对照 `git show HEAD:src/app/70-mission.js`）；② `dataset.view` 状态机在简报→active→结算→重试／重开的所有路径是否一致；③ `_missionPrimary` 与 `_levelProgressHtml()` 当前目标是否一致 |
| `src/app/70-hud.js` | `_tickHud`（585 行起）按 `S.app`＋任务 phase＋frozen 缓存 `body.mission-active`（587 行）；EMI 抖动由 `Math.random()` 改为 `S.time` 复合正弦（264 行）；战斗态后处理 `grain` 0.65→0.24、`chroma` 0.55→0.20、`vignette` 0.55→0.32（315 行） | `mission-active` 在返回菜单、暂停、结算、失败、重开、WebGL 恢复后是否正确清除；使用 `S.time` 的前提是仿真时钟推进；`_photo`／`_reducedMotion` 分支未被破坏 |
| `src/app/72-uibind.js` | 抽出 `HOST.setControlPanel(visible)`（732 行），统一 `.hide`／`.on`／`aria-expanded`／label／title；`btn-panel.onclick` 改为调用它 | `HOST.setControlPanel` 只在 `bindUI()` 内注册，`bindUI()` 在 `70-start.js:505` 由 `70-app` 调用；确认所有能触发 `beginMission` 的路径都晚于该注册 |
| `src/template.html` | 给 `#hud` 的威胁、分数、连击、FPS 加 `hud-supplemental` 类 | 被隐藏信息是否有替代可视（尤其威胁／连击）；`dev-only` 读数不受影响 |
| `src/styles/product.css` | 新增 `body.mission-active` 规则（隐藏补充遥测、`#btn-arcade`、`#btn-shot`、品牌副标；任务卡 250px、可滚动；主动作与统计字号层级；`details` 折叠；粗指针 44px；横屏 150px 上限） | 触屏和键盘用户在 active 阶段能否触达街机模式与截图；横屏 844×390 是否仍不裁切目标；`#btn-panel` 在 active 下是否仍满足 44px；所有 `body.mission-active` 选择器在退出 active 后无残留 |

### B. 场景与视觉

| 文件 | 改了什么 | 审查重点 |
|---|---|---|
| `src/app/15-terrain.js` | 四类地形雾密度下调：草地 0.0050→0.0036、沙漠 0.0034→0.0026、雪原 0.0048→0.0038、湖面 0.0060→0.0045 | 雾是纯渲染层还是参与玩法／目标可见度判定；低能见天气变体的观感是否反而变差 |
| `src/app/20-scene.js` | 环境预设曝光、bloom、fog 下调（night 曝光 1.45→1.28、bloom 1.35→0.90、fog 0.0090→0.0062；dusk／afternoon／day／sunrise 同步收敛） | 夜间 5-5 的暗部目标可见度；是否影响依赖环境预设的测试或截图基线 |
| `src/app/31-theater.js` | `road()`（158 行）增加路肩、车辙、修补片（同一合批，`roadSegments` 仍只记主路面，`A.roads` 每段只加一次）；新增护栏／油桶／碎石实例（359 行起，只用既有 GLB，不入目标或碰撞集合）；路线标记 trim 改为颜色乘 0.72（484 行）；地面 shader 增加路面裂纹并降低自发光（emissive 0.32→0.10、缓存键 v1→v2，548 行） | 新道具是否与集结区、目的地、停机坪净空或可着陆点重叠；每段道路新增 4–6 个 box 的几何／合批开销；`spec[4]` 是否存在且为预期颜色；修补片位置用 `A.roads` 奇偶，确定性是否仍成立（是否不消耗地形随机序列）；旧 shader 缓存键升级是否彻底 |

### C. 渐进模块化（架构）

| 文件 | 改了什么 | 审查重点 |
|---|---|---|
| `src/app/manifest.json`（新） | 100 个 app 模块唯一有序清单，schema 1 | 与实际磁盘 `src/app/*.js` 一一对应；顺序是否与旧排序 `(parseInt, localeCompare)` 完全一致 |
| `tools/app_manifest.mjs`（新） | `loadAppManifest`、`readAppFiles`；校验 schema、重复、命名规则、数字前缀顺序、漏登记、磁盘缺失 | 新增／删除模块未同步清单时是否必然抛错；是否有路径回退到旧 `readdirSync` |
| `build.mjs` | 改用清单驱动模块拼接、资源引用扫描、重复声明检查（改用 `check_topology.analyze()` 的全部顶层符号，构建日志报 997 个顶层符号） | 与旧正则版相比检查范围扩大（含 const/let/class），是否误报／漏报；构建日志数字是否与 `docs/module-contracts.md` 一致 |
| `tools/check_dom_ids.mjs` | 改用清单 | 合成夹具测试 `test_dom_id_contract.py` 是否因新增 `manifest.json` 依赖而变脆弱 |
| `tools/check_topology.mjs` | 改用清单；在真实仓库模式下新增 `contract-coverage`（清单文件缺契约）与 `contract-stale`（契约含已删除文件）两类违规 | `opts.files` 合成模式跳过契约覆盖检查是否合理；自测 `tools/check_topology_selftest.mjs` 是否仍通过 |
| `src/app/88-gradecore.js`（新） | 从 `90-campaign.js` 抽出 `GRADE_BASE`／`GRADE_ORDER`／`GRADECFG`／`baseGrade`／`_gradeIdx`／`gradeOutcome`，零 DOM 零平台依赖 | 与 `HEAD:src/app/90-campaign.js` 逐行等价（除注释）；`gradeOutcome(ctx, cfg)` 的 cfg 缺省与注入语义 |
| `src/app/90-campaign.js` | 删除上述定义，`CampaignModule.grade` 改为 `return gradeOutcome(ctx, this.cfg)`；公开工厂 `HOST.makeCampaign`／`HOST.baseGrade`、存档键 `ah64_campaign`、schema 1 不变 | 共享 IIFE 内 88 先于 90 加载；`HOST.baseGrade` 仍指向 `baseGrade`；对外返回结构 `{grade, base, drops, kept, detail}` 不变 |
| `src/app/94-gamepad-core.js`（新） | 从 `95-gamepad.js` 抽出 `GAMEPAD_MAP`、`_gp*` 归一化／钳制／死区／曲线函数，零平台依赖 | 与 `HEAD:src/app/95-gamepad.js` 逐行等价；`95` 内对 `_gp*` 的引用全部可在 94 找到 |
| `src/app/95-gamepad.js` | 删除映射与纯函数，保留 `GamepadModel`、状态机、边沿触发、震动、`HOST.makeGamepad` | 边沿触发、断连重连、灵敏度裁剪的旧测试 `gamepad_drive.js` 是否仍覆盖同样行为 |
| `docs/module-contracts.md` | 机读契约块重导（符号级边 490→1001，文件级 172→363），登记 88／94 并更新说明 | 契约为分析器导出，不是手写；用 `node tools/check_topology.mjs` 复核 |

### D. 测试与夹具

- 新增 `tools/tests_pure/director_architecture_drive.mjs` 与 `tools/tests_pure/test_director_architecture.py`：清单完整性、拓扑共用性、契约覆盖、评级 golden（`['S','A','A','A','B','B','C']`、facade 结果、rookie 封顶 A、cfg 注入、`gradeOutcome` 与 `CampaignModule.grade` 一致）、手柄非法输入／边界值／死区归一化等，全部为断言，无豁免分支。
- `tools/tests_pure/campaign_drive.js`、`gamepad_drive.js`、`mission_ammo_drive.js`、`operation_budget_drive.js` 以及 6 个 Python 测试的改动只有一处：手工 `vm.runInContext` 把 `88-gradecore.js`／`94-gamepad-core.js` 与旧文件拼接后再执行，以模拟 IIFE 共享作用域；`test_sprint2_visuals.py` 的 shader 键断言同步为 `theater-material-roles-v2`；`test_startup_compile.py` 的 DOM stub 补 `removeAttribute`。
- `test_director_upgrade.py` 第 7 项由“断言 `build.mjs` 内含 `parseInt` 排序”改为“断言 `build.mjs` 用 `loadAppManifest`、排序在 `tools/app_manifest.mjs`”。
- `test_dom_id_contract.py` 的合成夹具补写 `manifest.json`。
- 审查重点：这些改动是否属于合理的接口迁移，而不是为让测试变绿而削弱断言；尤其 `campaign_drive.js`／`gamepad_drive.js` 手工拼接顺带掩盖了清单顺序问题的可能性（真实构建顺序另有 `director_architecture_drive.mjs` 校验）。

### E. 工具与证据

- `tools/director_cdp_capture.mjs`（新，约 23 KB）：无 Playwright 依赖的 Chromium DevTools Protocol 采集器。对 `--url http://apache.local` 启用请求拦截，把 `dist/` 字节直接应答给页面，不需要监听端口；输出 8 张截图、`evidence.json`，`--acceptance` 时追加性能／DRS／内存／WebGL 上下文恢复段。
- `artifacts/director-release-2026-12-27/`：`baseline`、`hud`、`hud-final`、`graphics-v1`、`graphics-final`、`architecture`、`acceptance`、`acceptance-final` 各轮截图与 `evidence.json`，`acceptance-final` 另含 `pixel-metrics.json`、`desktop-current-view.json`、`mobile-current-view.json`。
- `artifacts/evidence.json`：声明式覆盖清单（version 1，指向 2 份当前视图报告与 5 个必备产物）。
- 文档：`CHANGES-2026-12-27-director-release.md`、`artifacts/final-evidence.md`、`docs/DIRECTOR-2026-12-27-release-plan.md`、`artifacts/game-progress.md`。

## 3. 必须保持的不变量

审查任何改动时，以下约束不可破坏（若发现被破坏，按缺陷报告）：

1. `src/app/*.js` 不得出现 `import`／`export`；100 个模块按清单顺序拼入同一个 IIFE。
2. 跨模块访问只经 `HOST` 槽位；`97`／`98`／`99` 等编号后的文件不得被低编号文件反向引用（`check_topology` 管）。
3. 公开工厂与全局名保持：`HOST.makeCampaign`、`HOST.baseGrade`、`HOST.makeGamepad`、`HOST.bindUI`、`HOST.setControlPanel`（新增）、`window.__dbg` 仅预览保留。
4. 存档键 `ah64_campaign`、schema 1 及迁移行为不变。
5. 部署形态：单个 `dist/index.html` ＋外部 `assets/`（GLB／贴图／音频流式加载），无外部 CDN、无网络字体。
6. 渲染确定性：地形生成不得因视觉道具改变随机数消耗顺序；玩法 RNG 不可被视觉逻辑调用。
7. 既有 GLB 节点名、蒙皮名不可改；新增场景道具只能用既有正式 GLB。
8. 本轮验收夹具里的强制回血／补油、强制切换到夜间风暴只用于性能采样，不构成玩法或平衡结论。

## 4. 复现命令

以下均在仓库根目录执行。

### 4.1 构建与静态检查

```powershell
node build.mjs
node --check dist/app-check.mjs
node tools/check_manifest.mjs
node tools/check_topology_selftest.mjs
node tools/check_undefined_selftest.mjs
```

等价快捷入口：`npm run check`（内部同样跑 `build.mjs`＋上述自测与 `check_manifest.mjs`）。

复核时应看到的构建日志要点：`app 模块顺序` 含 100 个文件；`顶层声明冲突检查：997 个顶层符号，0 重名`；`id 契约检查：template 338 个 / 代码引用 279 个 / 死引用 0`；资源引用 65 项；拓扑 `analyze()` 报告 1001 条跨文件符号边、0 违规。

复核 bundle 哈希：

```powershell
(Get-FileHash dist\app-check.mjs -Algorithm SHA256).Hash.ToLower()
```

### 4.2 纯逻辑测试

```powershell
uv run --with pytest pytest -q tools/tests_pure --ignore=tools/tests_pure/test_radio_preview.py
node tools/tests_pure/test_radio_preview.mjs
```

- 第一条约 50 秒，本轮结果 **757 passed**。排除项只有 `test_radio_preview.py`（Python 包装在子进程里创建临时目录时报 `EPERM: mkdtemp`，属环境权限问题）；其 Node 正文由第二条命令覆盖并单独通过。
- 若你的环境允许 `mkdtemp`，可直接运行 `npm run test:pure` 复核 758 项。
- 新增的架构／golden 测试在 `tools/tests_pure/test_director_architecture.py`，可单跑：`uv run --with pytest pytest -q tools/tests_pure/test_director_architecture.py`。

### 4.3 浏览器验收采集（CDP，无需 Playwright）

前置：启动一个带远程调试端口的独立 Chrome／Chromium（建议用一次性 `--user-data-dir`，结束后清理）：

```powershell
& "C:\Program Files\Google\Chrome\Application\chrome.exe" --headless=new --remote-debugging-port=9222 --user-data-dir="<你选择的独立临时目录>" about:blank
```

（Chrome 路径以本机实际安装位置为准；不要用默认用户资料目录。）

然后：

```powershell
node tools/director_cdp_capture.mjs --url http://apache.local --out artifacts/director-release-2026-12-27/<新的目录名> --acceptance --soak-seconds 120
```

- `--url http://apache.local` 触发脚本内置的请求拦截，直接从 `dist/` 读取字节，所以不需要先启动静态服务器，也不会因端口被占用失败。
- 不加 `--acceptance` 时只做 8 项界面检查与截图（约 1 分钟）；加 `--acceptance` 会额外跑 120 秒持续负载（前 108 秒正常、后 12 秒 4× CPU 限速）、DRS、JS 堆、`WEBGL_lose_context` 恢复，总耗时约 3–4 分钟。
- 运行结束应看到 `checks` 8 项通过、0 浏览器错误。请在任务结束后关闭该 Chrome 进程并删除 `--user-data-dir` 临时目录。

### 4.4 既有浏览器门禁（本轮未通过）

```powershell
npm run test:smoke          # 日常冒烟
npm run test:browser        # 125 项全量，本轮未实际执行完成
```

- 本轮全量门禁在开发模式跑到纯测试阶段后，以 `test_radio_preview.py` 的 `mkdtemp EPERM` 结束（755 passed／3 failed，其中 2 项模块化旧契约已修复并复测，剩余 1 项即该环境问题）。**125 项浏览器清单没有执行完成，不能视作通过。**
- 脚本可能要求 `GATE_EXPECT_SHA` 环境变量；本轮传入的是 `HEAD`（`0a35ee29…`），因此进入的是“脏工作树开发模式”，不是发布认证模式。

### 4.5 证据清单存在性检查

`artifacts/evidence.json` 未配仓库内校验脚本，可用下面的一行命令确认声明的文件都存在（本轮确认 20 个文件）：

```powershell
$e = Get-Content artifacts\evidence.json -Raw | ConvertFrom-Json; @($e.captures | ForEach-Object { $_.report }) + $e.artifacts | ForEach-Object { "{0}  {1}" -f (Test-Path $_), $_ }
```

## 5. 已验证与未验证

| 声明 | 状态 | 依据 |
|---|---|---|
| 构建、语法、清单、拓扑、DOM ID 检查 | 通过 | `node build.mjs`、`node --check dist/app-check.mjs` |
| 纯逻辑测试 | 757 项通过（排除 `test_radio_preview.py`）；无线电 Node 正文另测通过 | 见 4.2 |
| 桌面真实输入：`T` 起飞、`G` 机炮 1200→1197；触屏 `mf-fly`、`mf-gun` 1200→1199 | 通过（Chromium 仿真） | `acceptance-final/evidence.json` 的 `actions` |
| HUD 五项检查：自动收拢、战斗信息隐藏、任务卡固定节点、44px 触控目标、横屏不裁切 | 通过 | `acceptance-final/evidence.json` 的 `checks` |
| 持续负载性能：正常段均值 59.84 FPS、p95 16.8 ms、p99 16.9 ms；4× 限速段 34.87 FPS | 已测 | 同上；GPU 为 RTX 4060 Laptop／ANGLE D3D11，仅本地拦截环境 |
| DRS 5 次缩放、最终 scale 0.8；JS 堆 −11.97% | 已测（2 分钟） | 同上；不替代 30 分钟门禁 |
| WebGL 上下文丢失与恢复后保持 active、画面非空 | 已测 | `desktop-context-restored.png` 与 evidence |
| 视觉复评：内部 0–4 评分 2.44；Three.js skill 0–3 校准 1.85 | 自评／校准 | `artifacts/final-evidence.md`；两套量表不可互相换算 |
| 像素指标 | 自定义 Python 计算 | `acceptance-final/pixel-metrics.json`，不是官方 canvas inspector 输出 |
| 公开构建（`APACHE_PUBLIC_BUILD=1`，无 `window.__dbg`） | 未验证 | 证据全部来自保留 `__dbg` 的预览构建 |
| 真实静态 HTTP 主机上的路径、缓存、部署 | 未验证 | CDP 拦截是内存内应答，不是网络部署 |
| 实体 iOS／Android 触控、传感器、横竖屏、后台恢复、热稳定 | 未验证 | 仅 Chromium 设备仿真 |
| 实体手柄、震动、断连重连、完整任务 | 未验证 | 纯逻辑单测覆盖归一化与边沿，不等于实机 |
| 30 分钟性能／内存／热稳定 | 未验证 | 仅 2 分钟采样 |
| 自然任务、公平性、首次玩家体验 | 未验证 | 本轮无玩家研究 |
| `assets/targets/tank.glb` 的许可与来源 | 未解决 | 无相邻许可文件，GLB 元数据仅有 `glTF-Transform v4.5.1` |

## 6. 建议审查者重点挑战的问题

按重要性排列，每条都能落到具体代码：

1. **任务面板行为等价性（`70-mission.js:680-730`）。** 新版把目标明细折叠进 `<details>`，旧版 `air_superiority`／`train_*`／`endless` 是直接内联展示 `_levelProgressHtml()`。请对照 `HEAD` 判断：是否存在必须立即看到的目标信息被折叠后影响可玩性；`mission-next` 由 `hidden` 切换，`_missionPanelStat` 用 `labelEl.parentElement.style.display` 隐藏整行，是否与 `mission-stats` 网格布局冲突（例如隐藏后留下空行）。
2. **`dataset.view` 状态机。** `showMissionBriefing`（`70-mission.js:229`）设 `view='briefing'`，`_missionActiveShell`（639 行）以 `view==='active'` 作为“已建壳”判断，`completeMission`／`failMission`（828／1275 行）设 `view='result'`。审查所有重试／重开／换关入口，确认没有任何路径在 `view==='active'` 时 DOM 已被换掉却跳过重建，或在 `view` 非 active 时写入旧节点。
3. **`body.mission-active` 生命周期（`70-hud.js:585-592`）。** 派生条件是 `S.app==='play' && S._mission && S._mission.phase==='active' && !S._mission.frozen`，并缓存于 `S._hudPhase`。请检查暂停菜单、结算、失败、返回主菜单、直接重开、WebGL 丢失恢复这些路径下该 class 是否与界面状态一致；`S._hudPhase` 是否会在仿真重置时成为陈旧缓存。
4. **`HOST.setControlPanel` 的注册与调用时序（`72-uibind.js:732`，`70-start.js:505`，`70-mission.js:1552`）。** 是否存在早于 `bindUI()` 的 `beginMission` 调用（例如自动开场、读档直接进入任务）导致面板未关闭；`beginMission` 只在 `HOST.appMode.mode==='play'` 时收面板，展示模式下开始任务的行为是否符合预期。
5. **active 状态下隐藏的入口（`product.css:766-767`）。** `#btn-arcade` 与 `#btn-shot` 在 `body.mission-active` 下 `display:none`。请确认触屏玩家和只用鼠标的玩家在任务进行中是否还有任何可达入口打开街机模式或截图；键盘快捷键是否仍然有效且没有提示缺失。以及隐藏威胁、分数、连击、FPS 后，是否需要把威胁／连击迁到常驻层。
6. **触控目标与横屏（`product.css:780-790`）。** `mission-objectives summary` 默认 36px，仅在 `pointer:coarse` 下为 44px；`body.mission-active` 下 `#btn-panel`、`#mp-toggle` 等按钮是否仍 ≥44px；`@media(pointer:coarse) and (orientation:landscape)` 下任务卡 `max-height:150px` 且 `overflow-y:auto`，请判断在 844×390 且展开 `<details>` 时是否挤压或裁切目标文本——本机只截了静态首屏，没有操作展开态。
7. **`_missionPrimary` 的关卡映射（`70-mission.js:667-679`）。** `finale` 用 `m._fin`、`train_flight` 用 `course.stage` 取 `LV.objectives`，其余变体固定取 `objectives[0]`；对 `sead_strike`、`multi_rescue` 等多阶段关卡，主动作是否始终是“当前应做的一件事”，会不会长期停在第一条目标。
8. **EMI 抖动改确定性（`70-hud.js:264`）。** 用 `S.time` 替代 `Math.random()`，请确认 `S.time` 在暂停或简报时不会推进导致抖动冻结／跳变，`_reducedMotion` 会在更上层把 `emi` 置零；该改动是否与任何依赖“EMI 期间随机数消耗”的测试或回放契约冲突。
9. **雾与后处理数值下调（`15-terrain.js`、`20-scene.js`、`70-hud.js:315`）。** 请判断降雾、降曝光、降 bloom 后，夜间 5-5 与黄昏场景的目标／地形层次是否仍可辨；`theater-material-roles-v2` 缓存键升级后旧 `v1` 程序缓存不会复用，请确认所有引用该键的测试已同步（`test_sprint2_visuals.py` 已改）。
10. **车道与中景道具（`31-theater.js:158-180`、`359-364`）。** ① 新 `box()` 调用是否在 `A.roads` 递增前完成、`roadSegments` 是否保持每段一条；② 修补片位置依赖 `A.roads` 奇偶，请确认同一种子下重建结果一致且不触碰地形 RNG；③ `barrier`／`rubble`／`drums` 的坐标是否与 `rally`、`destination`、`home` 的安全半径、停机坪净空或障碍碰撞重叠（特别是 `home.x+13/-9` 与 `tent`、`fueltank` 的间距）；④ `spec[4]` 是否总是合法颜色值。
11. **纯内核拆分后的作用域依赖（`88-gradecore.js`、`90-campaign.js`、`94-gamepad-core.js`、`95-gamepad.js`）。** 两文件靠同一 IIFE 共享作用域，单测驱动用手工字符串拼接模拟。请核对拼接顺序与 `manifest.json` 顺序一致，且 `HOST.baseGrade` 仍指向 `baseGrade`（不是 `gradeOutcome`）；`GRADE_BASE` 等旧名字若被低编号模块直接引用，是否满足拓扑规则。
12. **清单与检查器（`tools/app_manifest.mjs`、`tools/check_topology.mjs`、`build.mjs`）。** ① `analyze()` 改为按清单读文件后，重复符号检查的覆盖面是否严格不弱于旧版（旧版扫磁盘全部 js，新版扫清单，而清单校验保证与磁盘一致——请确认这一链条无缺口）；② `contract-coverage`／`contract-stale` 只在真实仓库模式启用，合成测试模式跳过，是否存在测试覆盖不到的分支；③ `check_dom_ids` 夹具依赖 `manifest.json`，请确认对其他合成临时目录的兼容性。
13. **测试改动是否只是同步拆分，而不是降级断言。** 逐条查看第 2 节 D 组的 11 个测试文件 diff；重点核对 `test_radio_preview.py` 未通过的说明是否成立——请在能创建临时目录的环境里单独运行它，若仍失败，原因需要写清楚，不能用“环境问题”一句带过。
14. **验收夹具的诚实性（`tools/director_cdp_capture.mjs`）。** 持续负载段每 2 秒清零伤害累计并补满燃油，仅服务渲染采样；另有固定机位、固定关卡解锁等诊断接口。请确认这些操作全部标注在 `acceptance` 元数据里，且未混入任何玩法、平衡或结算结论。

## 7. 已知未闭环项（不属于本轮修复范围）

- 完整 125 项浏览器门禁尚未执行完成（见 4.4）。
- 公开构建与真实静态主机部署未验证。
- 实体移动设备、实体手柄与震动、30 分钟热稳定、首次玩家测试均未执行。
- `assets/targets/tank.glb` 缺少作者、来源与许可记录。
- 视觉复评仍指出远景建筑、地表材质、矩形任务统计卡与关卡辨识度不足；内部 2.44／4 与 skill 1.85／3 都显示未达到该 skill 的 premium 门槛。

## 8. 审查产出建议

- 请按“文件:行号 → 问题 → 严重级别（阻断／应修／建议）→ 复现方式”的格式反馈。
- 对代码改动本身，优先给出能在本机重跑的命令或脚本，而不是仅凭截图判断。
- 若确认某条不变量被破坏，请直接标为阻断，并说明影响的是构建、玩法、存档还是部署。
- 不要以“未验证”为由要求把发布门禁写成通过；本轮交付定位是公开 Beta 验证候选，不是商业发布认证。

## 9. 文件索引

| 路径 | 内容 |
|---|---|
| `CHANGES-2026-12-27-director-release.md` | 本轮变更、测试与声明边界（中文） |
| `artifacts/final-evidence.md` | 汇总证据报告：构建身份、命令、截图、输入、性能、内存、DRS、恢复、像素、双评分 |
| `artifacts/evidence.json` | 声明式证据覆盖清单（version 1） |
| `docs/DIRECTOR-2026-12-27-release-plan.md` | 商业差距评估、执行计划、验收标准与未关闭门禁 |
| `artifacts/game-progress.md` | 项目进度检查点 |
| `artifacts/director-release-2026-12-27/acceptance-final/` | 最终 8 张截图、原始 `evidence.json`、`pixel-metrics.json`、桌面／手机当前视图报告 |
| `src/app/manifest.json` | 100 个 app 模块唯一清单 |
| `docs/module-contracts.md` | 模块符号级契约（含 88／94 新条目） |
| `tools/director_cdp_capture.mjs` | CDP 采集与验收脚本 |
| `tools/tests_pure/test_director_architecture.py`、`tools/tests_pure/director_architecture_drive.mjs` | 清单、契约与纯内核 golden 测试 |
