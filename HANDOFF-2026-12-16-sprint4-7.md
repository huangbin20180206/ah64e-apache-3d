# HANDOFF：Sprint 4–7 执行提示词（2026-12-16）

> 用法：把下方「===== 提示词开始 =====」到「===== 提示词结束 =====」之间整段复制给接手的 AI。

===== 提示词开始 =====

你接手 `e:\ai_test\new_apache\apache_web-main`（Windows，远程 `https://github.com/huangbin20180206/ah64e-apache-3d.git`，分支 `main`）的「AH-64E 阿帕奇 3D」五维度升级项目，负责 **Sprint 4–7**。先通读本提示词，再读 `AGENTS.md`、`ROADMAP-2026-12-15-全量升级追踪.md`、`docs/module-contracts.md`（只读你要改的模块段落）。

## 0. 当前状态（接手前先自行核实 `git log --oneline -5` 与 `git status --short`）
- 已提交（仅本地，**未推送**）：`39aa5e0` Phase 1 打底、`e20c185` Sprint 1 性能地基、`e62f3b0` Sprint 2 画质深度重构。
- **Sprint 3（打击沉浸与座舱声学）代码已完成但未提交**，工作区有这些改动：`18-audio.js`、`70-combat.js`、`70-hud.js`、`70-loop.js`、`70-start.js`、`docs/module-contracts.md`、ROADMAP，以及新文件 `CHANGES-2026-12-15-sprint3-immersion.md`、`tools/tests_pure/test_sprint3_immersion.py`。纯测试 571/571、分级冒烟 11/11 已通过。**Sprint 3 没有截图/听感目视确认**。开工第一步：向用户确认后，把 Sprint 3 本地提交（中文提交信息，不推送）。
- 路线图 Sprint 4–7 全部为 `[ ]` 待启动。每个 Sprint 完成后：更新 ROADMAP 状态 → 写 `CHANGES-2026-12-16-sprintN-*.md` → **等用户确认后再本地提交**，再开下一个。

## 1. 铁律
1. **绝不 `git push`**（除非用户明确说）。**不要碰** `c:\Users\huang\Kyle_Projects\apache_web` 与 `C:\Users\huang\Kyle_Projects\ah64e-apache-3d`。
2. 注释、UI 文案、文档一律中文；每个功能在 `CHANGES-*.md` 记一笔。
3. Merge Gate（全绿才算完）：`npm run check`（含拓扑与 UI id 契约）→ `node --check dist/app-check.mjs` → 改动点截图留档（`shot_*.jpg`，gitignored，由人验收）→ 动了 `src/app/` 必须跑 `powershell -NoProfile -ExecutionPolicy Bypass -File tools/run_smoke.ps1 -ExtraTests <相关测试,逗号分隔>`。大版本/Sprint 7 才跑全量。
4. **子集运行不是认证**：`certification_valid=false` 的结果绝不能说成“全量 118 项认证通过”。
5. 拿不准、出错、口径不明：停下来，贴原文 + 中文解释 + 选项问用户，不擅自往下走。
6. 不绕过任何权限/沙箱/验证码限制。

## 2. 工程约定与已踩过的坑
- **运行 Python**：shell 里没有 `python`。用 `uv run --offline --with pytest pytest -q tools/tests_pure`；Playwright 用 `uv run --offline --with playwright==1.62.0 python tools/shard_gate.py --workers 1 --only <test名> --skip-static`。
- **拓扑契约**：新增跨文件引用必须在 `docs/module-contracts.md` 对应模块的 json 契约块里补 `provides` / `depends`，否则 `npm run check` 失败（`[undeclared-dep]`/`[unlisted-provide]`）。改契约时注意文件换行风格，建议按行插入、别整段字符串替换。
- **纯测试的受限作用域**：`tools/tests_pure/*_drive.js|mjs` 会用 `new Function`/`vm` 只加载少量源码并 mock 全局。你在被它们加载的文件里新增的跨文件函数调用，必须加 `typeof xxx === 'function'` 守卫（Sprint 3 因此踩过两次：`mission_ammo_drive.js`、`lighting_drive.mjs`）。`32-envpreset.js` 里对 `W.sunFar`/`W.groundAtmo` 的访问必须保持 `if (...)` 守卫。
- **纯测试有按文本窗口截取的断言**（如 `test_b2b3_fix.py` 截取固定长度的源码片段找关键字）：别把原有语句拉长，新增逻辑另起一行。
- **`65-weapons.js` 的 canvas mock** 只支持 `createImageData/putImageData/createRadialGradient/fillStyle/fillRect`；做程序化 CanvasTexture 用 ImageData 像素循环，或同步更新 mock。
- **Three.js r160**：`#include <map_fragment>` 先于 `#include <color_fragment>`；材质注入点需注意顺序。
- **Playwright 截图**：`Orbit.flyTo(v, dur)` 不能传 `dur=0`（除零）；切地形后要等 1 帧再生成弹坑；低空悬停会触发 WashFX 尘雾，截全景要抬高或关旋转。
- **性能基线**：城镇 Draw Calls 约 305（目标 <150），2.2M 三角面；已有实例化+3 级 LOD、隐藏着色器预热、DRS、`shard_gate.py` 并发门禁（Sprint 1）。新增特效优先复用现有粒子池/实例化，不要新增每帧分配。
- **无障碍**：任何震屏/闪烁/惯性位移必须尊重 `S._reducedMotion`（衰减或关闭）。
- **ID 契约**：`src/template.html` 里的 UI id 受 `npm run check` 约束；动态创建的 DOM 可用 JS 挂载（Sprint 3 的 `#cockpit-fx` 即如此），避免动模板 id。
- 已有可复用件：`70-hud.js` 的 `_recoilKick/_cockpitHit/_tickCockpitFx`、`18-audio.js` 的 `playSfx(type, power, pos)`（含声速延迟/低通/声像）、`_bladeSlap`、`doppler`/`rumble` 音效；`S._shake/_flash/_slowmo`；`gamepad.rumble(strength, ms)`（70-start 已接入战场轰鸣）；`W.sun/sunFar`、`ENV_PRESETS`、`79-weather.js`、`84-samwar.js`（`state().activeMissiles`）、`86-damage.js`。

## 3. 任务清单

### Sprint 4：操控全面升级
目标：方便快捷，且不破坏现有 `test_mobile_*`、`test_controls*`、`test_gamepad*` 类断言。
1. **街机快飞模式**：热机一键起飞 + 准星智能吸附（辅助瞄准）。基于已有「稳飞辅助」（`46-fpview.js`）扩展，做成可开关、默认关闭、持久化到设置；吸附力度有上限，不破坏拟真模式的命中语义。
2. **战术快捷径向轮盘**：单键（桌面）/长按（移动端）呼出，轻微慢动作（尊重 reduced-motion），切换武器 / 夜视档 / 机位。动态挂载 DOM，键位不得与现有绑定冲突（先 `git grep` 键位表）。
3. **移动端拇指热区重构 + 陀螺仪微调瞄准**：陀螺仪必须用户显式授权（iOS 需 `DeviceOrientationEvent.requestPermission`），失败静默降级；不得遮挡 HUD。
4. **手柄 Dual-Rumble**：区分机炮（弱高频）、火箭/地狱火（中）、中弹/爆炸（强低频），经 `gamepad.rumble` 统一出口，可在设置里关闭。
验证：新增 `tools/tests_pure/test_sprint4_controls.py`；分级冒烟含 `test_mobile_drive,test_mobile_mission,test_controls*,test_gamepad*`（先 `ls tools/tests` 确认真实文件名）。

### Sprint 5：新气象与可破坏连锁
1. **新气象与演出**：暴雨风挡雨滴、穿云层、雪原山地、夜战缓降照明弹、局内黄昏→入夜 / 晴转沙暴渐变。在 `79-weather.js`、`32-envpreset.js`、`20-scene.js` 的 `ENV_PRESETS` 体系内扩展；所有 shader/光照改动保持 `test_lighting.py` 不破；粒子复用现有池，并纳入 `_warmupHiddenShaders`（`70-start.js`）以免首帧编译卡顿；`test_weather_quality_budget` 必须过。
2. **环境可破坏与战术连锁**：炸雷达/供电站削弱 SAM（`84-samwar.js`）、炸油库产生 30 秒浓烟遮蔽带（可挂接已有 `_smokeSunOcc` 与烟柱）、炸桥断增援车队。连锁状态必须可重置（任务重开/切地形/补给），并在任务重置路径清零。
验证：`tools/tests_pure/test_sprint5_weather_chain.py`；冒烟含 `test_weather*,test_battlefield_lifecycle,test_battlefield_next,test_context_restore_quality,test_town`。

### Sprint 6：三大新任务玩法
车队护航、多人质协同撤离、低空雷达盲区突防。接入现有任务/战役/战报体系（`70-mission.js`、`70-missiontick.js`、`83-arcade.js`、`98-career.js`），任务完成统计口径沿用 `Math.min(100, ...)` 的命中率钳制；任务生命周期（开始/重试/清场/结算/切模式）必须全部清零新状态。每个新任务要有：简报文案、成功/失败判定、三星条件、战报字段、至少一条纯测试 + 一条浏览器端到端测试（加入 `tools/tests/` 并**同步更新测试清单 manifest**，`check_manifest` 要求 manifest 与磁盘 `test_*.py` 1:1，当前 118 项）。
验证：`test_mission*,test_career*,test_gameplay_integrity,test_hud_recovery` + 新增测试。

### Sprint 7：资产瘦身 + 全量认证
1. 61 个 GLB（`dist/assets/targets/` 等）Meshopt/Draco 压缩 + 纹理 WebP/KTX2，按关卡/地形懒加载。需确认 `loader` 解码器的加载方式与离线可用，压缩前后做视觉对比截图，注意 `check` 的「资源引用检查」与 `dist` 体积（当前 `dist/index.html` 约 2.5 MB、gzip 约 757 KB）。
2. 回归：Draw Calls、三角面、首帧/开火编译卡顿、DRS 行为不退化；记录前后数据到 CHANGES。
3. **全量认证**：`npm run check` + `node --check dist/app-check.mjs` + `uv run --offline --with playwright==1.62.0 python tools/shard_gate.py --workers <N>`（并发门禁，不带 `--only`）或 `npm run test:browser`，必须得到 `certification_valid=true` 且 118+ 项（含新增）全部 PASS，才可写“全量认证通过”。若有失败，先判断是本次改动引起还是既有不稳定（对照 `HANDOFF-2026-12-15-browser-gate.md` 里的既有失败清单），不确定就停下问用户。

## 4. 每个 Sprint 的交付物
- 代码 + 纯测试 + 必要的浏览器测试；契约块同步。
- `CHANGES-2026-12-16-sprintN-*.md`：改了什么、验证命令与结果、**未做/已知限制**（如实写，包括未目视验证的部分）。
- ROADMAP 对应行更新为 `[x] 已完成待验收`，并在用户确认后写入提交 SHA。
- 截图 `shot_sprintN_*.jpg`（>150k token 的会话里，看图委托只读子代理，只回传文字结论）。
- 最终回复用中文，简洁：做了什么、测试结果（区分子集与全量）、没做/没验证的、需要用户决定的事。

## 5. 汇报口径
只陈述你亲眼看到的命令输出；没跑过的测试不要写成通过；改了测试断言要说明原因；发现需求有歧义就问，不要猜。

===== 提示词结束 =====
