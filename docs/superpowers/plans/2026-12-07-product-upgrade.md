# 阿帕奇产品体验升级实施计划

> 面向实施代理：按 `subagent-driven-development` 在本会话执行；每项完成后进行规格与代码审查，主代理负责整轮验收。

**目标：** 将现有战役升级为统一的任务工作台，改善选择、操纵、暂停、复盘、视觉及运行效率。

**架构：** 保留数字前缀模块与单IIFE构建，体验层读取现有玩法/存档；共享暂停、焦点和通知由HOST提供，性能路径增加内部复用接口。

**技术栈：** 本地Three.js、原生DOM/CSS、Node构建、Python/Playwright回归、PowerShell权威门禁。

**当前状态：** 2026-12-07，产品代码已集成，处于升级验收。最近一次 `npm test` 为
374项通过，9组产品浏览器专项和6项既有功能定向回归通过，最终集中复验进行中。下方实施项勾选表示代码或数据已落地，
不表示本轮完整门禁、五尺寸视觉或部署包验收已通过；最终证据由主代理补入交付报告。
设计见 [产品升级设计](../specs/2026-12-07-product-upgrade-design.md)，
范围见 [本轮变更](../../../CHANGES-2026-12-07-product-upgrade.md)。

## 全局约束

- 源码仅在 `E:/ai_test/new_apache/apache_web-main` 修改；维持已交付战役、物理和存档语义。
- 先设计和本计划，再写产品代码；注释、UI文案和文档中文。
- `src/template.html`、`01-host.js`、共享契约和最终清单只有主代理编辑。
- 各实施者不运行build或完整浏览器清单，避免构建覆盖及端口冲突；提交前由主代理集中核验。
- 已有335项纯测试和104项浏览器不是本轮完成证明；新增用例进入权威manifest。
- 不采用隐藏失败、放宽规则或拼接轮次；新包和报告绑定本轮受测源码。

## 任务1：测量基线与有界探针（运行效率代理）

**文件：** `tools/probe_perf.py`；新增 `tools/product_upgrade_probe.py`。

**输入：** `__dbg`、真实渲染rAF和renderer.info。**输出：** 独立JSON，包含构建身份、场景、视口、画质、帧分位数、渲染器和有限采样清理状态。

- [x] 修正旧探针每个rAF的停止/取消；finally恢复layers、autoReset和observer。
- [x] 新探针导航前安装长任务观察器，菜单、训练悬停、白热及城市战区逐场景有限采样。
- [x] 在主代理重建前完成原dist采样，保存 `artifacts/product-upgrade/baseline-performance.json`。
- [x] 采用相同脚本采集新版本并保留 `artifacts/product-upgrade/after-performance.json`，不预设帧率收益。
- [ ] 主代理核对采样参数、构建身份、清理状态及场景边界，在最终报告解释前后差异。

有限采样约定：
```js
let raf = 0, stopped = false;
function finish() { stopped = true; cancelAnimationFrame(raf); observer.disconnect(); }
function tick(t) { if (stopped) return; samples.push(t); raf = requestAnimationFrame(tick); }
```

验收：第二轮采样结束后没有残留计数/观察器；不能使用同步step估算FPS。

## 任务2：菜单与任务工作台（战役体验代理）

**文件：** `src/app/70-appmode.js`、`70-play.js`、`70-operationui.js`、`92-progress.js`；纯测试 `tools/tests_pure/test_product_workspace.py`。

**输入：** HOST.levels、progress、现有startLevel。**输出：** 稳定class/DOM接口交主代理配样式；推荐/筛选/预览读取同一源。

- [x] 新档推荐1-1；有进度推荐首个可出击未通关任务；全通关推荐可提升星级任务。
- [x] 菜单增加 `ln-continue` 原生按钮及推荐内容，原 `ln-show/ln-play/ln-armory` 继续有效。
- [x] 战役增加搜索、章节、状态筛选、结果数量、清空条件和任务预览；所有关卡保留DOM，隐藏用hidden。
- [x] 直接 `.lm-lv` 仍进入原简报；预览独立动作支持读取锁定任务，并解释解锁条件。
- [x] 搜索输入、筛选、难度更改不丢焦点、滚动和当前预览；DOM文案使用textContent处理输入。
- [x] 地图和存档通过HOST.dialogs管理焦点；打开/关闭后调用HOST.uiSession.sync()。
- [x] 结果动作改原生button，保留 `.mact .chip` 及 `res-next/res-retry/res-map` id和既有入口。
- [x] `progress.storageState()` 反映写入成功/不可用；旧schema、导入导出、record算法不变。

接口：
```js
HOST.dialogs.open(element, { initialFocus: element, onClose() {} });
HOST.dialogs.close(element);
progress.storageState(); // { state: 'saved'|'session'|'error', message: string }
```

验证命令：`uv run --with pytest pytest -q tools/tests_pure/test_product_workspace.py tools/tests_pure/test_levels.py`。
浏览器验收由主代理覆盖查询、筛选、推荐、锁定、焦点、存档异常和下一步动作。

## 任务3：操纵与归队反馈（互动代理）

**文件：** `src/app/76-mobile.js`、`77-mobilefire.js`、`70-sortie.js`、`73-coach.js`；对应纯测试。

**输入：** 既有输入源合并、FLY、部署和归队判据。**输出：** 同一操纵语义、只读归队状态和稳定反馈DOM。

- [x] 单次触屏按钮使用click动作并防止指针兼容click双触发；持续武器支持键盘按下/释放。
- [x] 每个持续按钮只认领一个pointerId；额外手指不会提前释放已认领来源。
- [x] pointercancel/lostpointercapture/blur/暂停释放并归中，键盘与手柄来源仍互不覆盖。
- [x] 右摇杆保存归一化升降意图，按dt积分；不同move频率结果一致，松手保高。
- [x] `HOST.sortie.state().homeCheck` 从原距离/AGL/速度/状态/稳定门禁派生原因与进度。
- [x] `sortie-status` 显示归队未满足条件及稳定进度；返航时教练说明优先。
- [x] 单次按钮首次Enter/Space保留原生默认动作，重复keydown调用preventDefault；补事件级回归。
- [x] 主代理完成长按Enter/Space的真实浏览器键盘复验，验证原生激活及重复保护。

只读格式：
```js
homeCheck: { reason: 'outside'|'altitude'|'speed'|'takeoff'|'stable',
 distance: 0, agl: 0, speed: 0, stable: 0, required: 1.5 }
```

断言：同偏转2秒在20/120次move输入下高度差小于0.1u；原1.5秒门禁与唯一record不变。
验证：`uv run --with pytest pytest -q tools/tests_pure/test_product_inputs.py tools/tests_pure/test_sortie.py tools/tests_pure/test_held_inputs.py`。
重复键修复后，`test_product_inputs.py` 与 `test_held_inputs.py` 定向运行4项通过，
`77-mobilefire.js` 语法和定向差异检查通过；该结果不能替代真实浏览器复验。

## 任务4：运行调度和热路径（运行效率代理）

**文件：** `src/app/70-loop.js`、`70-hud.js`、`70-battlefield.js`、`70-nightops.js`、`94-nightvision.js`、`46-fpview.js`；
补充独立rAF：`74-tour.js`、`75-routes.js`、`78-cinematic.js`、`82-cutscene.js`。

**输入：** HOST.uiSession.paused、实际rAF间隔、目标/材质生命周期。**输出：** 玩法不变的复用路径和可信FPS。

- [x] `_frame` 入口暂停守卫同样约束诊断step；暂停不推进模拟。主循环暂停时跳过整帧。
- [x] loop后台/暂停返回刷新clock.last；菜单渲染上限30Hz，隐藏战术HUD不更新，任务保留原更新频率。
- [x] HUD真实FPS使用未截断renderDt；step不采样，暂停恢复重置窗口，自适应阈值/冷却保留。
- [x] 夜视增加内部持久热描述/热表；公开快照仍独立；失活/模型替换时材质恢复。
- [x] FPV用getMode代替完整热表快照；减少重复整机矩阵更新和不变数字写入。
- [x] 复用audio.cockpit对象，相关相机、锁定、发射原点与声音回归纳入最终验收。
- [x] 四条独立rAF冻结会话暂停/后台时间、位置和相机；visibilitychange记录后台阻塞，恢复首帧重置时基。
- [x] 导览、航线、开场及任务过场暂停时让出接管输入；Esc退出不继续触发暂停，设键捕获优先。
- [x] 航线诊断步进遵守会话暂停，保留原导览和任务导览自身的独立暂停状态；增加运行时纯回归。

推荐签名：
```js
function _frame(dt, doRender, renderDt = null) {
  if (HOST.uiSession && HOST.uiSession.paused) return;
  // dt用于模拟，renderDt仅在真实渲染时提供；step不参与画质采样。
}
```

验证：夜视防篡改/恢复、FPV、模拟步进和FPS纯测试；与任务1同脚本A/B比较分配/遍历/帧时。

## 任务5：共享会话、反馈和视觉总装（主代理）

**文件：** `src/app/01-host.js`、新 `src/app/70-sessionui.js`、`src/template.html`、`70-mission.js`、
新 `src/styles/product.css`、`build.mjs`、`docs/module-contracts.md`。

**输入：** 以上DOM和HOST契约。**输出：** 完整主题、暂停设置、嵌套焦点、短反馈历史、结算摘要。

- [x] HOST.dialogs嵌套栈支持可见初始焦点、Tab环绕、Esc先关顶层及恢复；不得吞文本输入。
- [x] HOST.uiSession派生地图/存档/帮助/暂停状态，暂停释放输入、停止巡航，恢复不重拉扳机。
- [x] 新暂停入口与设置原生控件映射现有声音/画质/动态选项；可继续、读帮助和看地图。
- [x] 通知增加最多32条相邻去重历史，可从暂停界面回读；保留即时toast和现有测试语义。
- [x] 统一设计tokens、菜单、任务列表/预览、HUD、触屏、暂停、存档和结果；有键盘focus、disabled和pressed。
- [x] 结果使用更宽区域、首屏及滚动时可达操作、摘要和折叠战报；分享按钮原生化；不改算分。
- [x] product.css独立维护，build经模板占位符内联并校验，保持单HTML及零新增外部样式请求。
- [x] 五尺寸30场景的视口/祖先裁剪、重要区域避让和主操作命中通过；实际看图后修复手机难度栏、训练雷达标记及横屏计数；reduced-motion禁用新增动画。
- [x] 登记新模块依赖/符号和DOM契约，添加中文CHANGES及更新README、game-progress指向验收中状态。

## 任务6：集成、独立审查与交付（主代理统筹）

**文件：** 新 `tools/tests/test_product_upgrade.py`、`tools/tests/test-manifest.json`、交付报告、证据和打包说明。

- [x] 浏览器新增真实交互用例：菜单推荐、筛选、暂停不消耗、恢复、Tab/Esc、触屏、归队原因、结果按钮。
- [x] 注册manifest并保持现有用例的规则断言，不用删除测试掩盖行为改变。
- [x] 主代理审查三条实施diff，独立代理复查规格和代码；补齐暂停鼠标隔离、返回菜单取消、后台首帧、训练Esc及摄影/下一关快捷键隔离修复。
- [ ] `npm test`、`git diff --check` 和定向浏览器通过后提交干净源码。
- [ ] Windows PowerShell5.1运行 `tools/run_tests.ps1` 完整权威清单，核对退出码、certification_valid和post_consistency_ok。
- [ ] 采集菜单/地图/实际飞行/暂停/结果五尺寸截图并实际查看，采样持续任务态及菜单效率。
- [ ] 按现有package-web流程产生新ZIP，验证CRC、每成员SHA、独立解压与HTTP回读，以及起飞/开火/释放。
- [ ] 将P01–P10逐项证据、性能边界、源码/包身份写入最终报告，更新game-progress；全部满足后才完成goal。

## 当前任务账本

- [x] 基线核对及335项纯测试。
- [x] 三项只读审查、路径比较、设计文档和实施边界。
- [x] 任务1–5代码实施、前后性能原始数据和共享样式集成。
- [x] 集成npm test为374 passed，9组产品浏览器专项通过；最终认证另取同一提交证据。
- [ ] 五尺寸实际画面、真实输入复验与性能数据解释。
- [ ] 任务6整轮验证与交付。
