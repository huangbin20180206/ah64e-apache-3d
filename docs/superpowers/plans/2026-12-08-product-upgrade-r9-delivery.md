# 产品升级 r9 实施与交付任务书

> 面向实施代理：采用 subagent-driven-development。主代理负责产品取舍、文件分工、集成审查和最终验收；实施和独立复核由 subagent 承担。

**目标：** 在已完成的产品体验重构上，关闭启动交互、导览时钟、反馈与场景采样问题，交付同一版本可追溯的完整产品。

**架构：** 沿用原生 DOM/CSS、Three.js、数字前缀模块及单 HTML 构建。保留18关、评分、解锁、弹道、存档和连续归队1.5秒判据；体验层与验收工具按各自边界修复。

**技术栈：** JavaScript、Node.js、Python/Playwright、Windows PowerShell 5.1、Windows Job。

## 总体判断与路线

接管源码为 `986f4b57c6bb0ec73d83d1d051d75012115b1646`，分支 `feat-visuals-aerodynamics`；工作区存在未提交修复。12月7日产品设计和实施计划已经落地任务推荐、搜索预览、统一航空主题、共享暂停与焦点、触屏操纵、归队提示、真实存档状态和热路径优化。本轮先完成这条行动闭环的可靠交付，再依据实际性能与看图结果决定必要修正。

比较三条路径：只改配色不能解决交互和可靠性；更换引擎会扩大玩法回归；本轮选择按功能边界收束既有升级并完成真实验收。首次音频同步耗时和小屏信息密度仍需如实披露，注册顺序修正不等于消除了音频长任务。

工作顺序固定为：现状审计 → 整体方案与本任务书 → 编码及离线验证 → 集中构建与八专项 → 冻结提交 → 同轮105项认证 → 五尺寸看图/性能/独立验包 → 证据报告与开发分支推送。

## 全局约束

- 只在本仓库编辑，保留已有未提交改动，不回退用户工作。
- 注释、文案、任务和报告使用中文；不改评分、解锁、出生、安全域、弹道、存档schema或归队规则。
- 不删除失败记录、不放宽运动和几何断言、不拼接不同认证轮次。
- scene保留40点、至少250ms间隔、30秒预算；只等待原生rAF，不等待运动数值达标。
- 主代理独占构建和GPU调度；实施代理不得自行启动浏览器、提交或推送。
- 完整认证到独立验包结束期间不编辑受测源码、不重建、不产生新提交。
- 最终只推送既有开发分支；本任务不合并main、不创建Release、不部署线上。

## 任务1：现状、产品与规格复核

**文件：** 12月7日产品设计、原实施计划、最终复核计划；本任务书。
**输入：** 当前diff、历史认证原件和三路独立审计。
**输出：** 明确当前身份及P01—P10的证据要求。

- [x] 主代理完成仓库、分支、差异与已有规格核对。
- [x] 产品、运行时、交付三路只读审计完成。
- [x] 整体思路已向用户说明，本任务书先于本轮新编码保存。
- [x] 产品代理把审计结论写入 `docs/product-review-2026-12-08.md`，区分已实现、待验收与后续改进。

## 任务2：交付入口加固与独立复核

**文件：** `scratch/product_final_pipeline_r9.py`、`scratch/product_preflight_r9.py`、`scratch/finalize_product_docs.py`，依赖现有Job和性能校验helper。
**输入：** 已复审候选 `product_final_pipeline_r9_review_draft.py` 和 `finalize_product_docs_startup_lineage_r9.py`。
**输出：** 可直接启动且失败/中断可回收的正式入口；如实保留历史编译证据的报告生成器。

- [x] 交付代理备份原入口，接入已复审Job候选。
- [x] 预检同样使用Job约束自有进程族，保留八项清单、原退出码和身份检查。
- [x] 接入性能JSON身份、错误、样本与清理校验，不重写测量结果。
- [x] 报告生成器允许且只允许获准的音频监听移位，历史HEAD、SHA与编译helper原字节继续强校验。
- [x] 真实离线测试验证正常完成、失败、中断、短命父进程后代及无关进程隔离；另一代理复审diff，无阻断。记录见 `scratch/r9-delivery-integration-report.md` 与 `scratch/r9-delivery-independent-review.md`。

## 任务3：运行时修复与采样验证

**文件：** 既有diff中 `src/app/70-start.js`、`72-uibind.js`、`74-tour.js`；相关 `tools/tests` 与 `tools/tests_pure`。
**接口：** 驾驶路由先于首次音频手势监听；导览dt限定到0—0.05；HUD使用同次真实就绪快照。

- [x] 运行代理复核真实源码纯回归及原断言AST，44项通过；冻结对象仍失败、无帧仍有界超时并清理，原122条断言保留。
- [x] 主代理执行 `npm test`、`git diff --check`；最终456项通过，构建/语法/契约通过，日志 `artifacts/product-upgrade/preflight-r9c-green.log`。首轮455通过/1测试桩失败记录保留，修正只区分诊断与取消计数。
- [x] 串行八项预检在 `artifacts/product-upgrade/preflight-r9c` 同轮8/8、exit0；identity_unchanged、complete及pass均true，全部9组Job清理通过。该预检不替代105项完整认证。
- [x] 运动专项在当前dirty候选 `36848528fd524e31e25e04a8d7f4aae13b077713` 构建后单项浏览器复验PASS：40点、250ms间隔、真实rAF读取、雷达/巡逻/烟柱原阈值及S1-S8均通过，页面/控制台错误为空；摘要和源码/dist SHA见 `artifacts/product-upgrade/scene-motion-r12-20261208-215313/`。未运行完整纯测、八专项或105项认证。

```powershell
npm test
uv run --with playwright==1.62.0 --with pillow python scratch/product_preflight_r9.py --out artifacts/product-upgrade/preflight-r9c --port 8676
```

## 任务4：冻结与同轮完整认证

**文件：** 正式 `tools/run_tests.ps1` 和105项权威manifest。
**输出：** 单次完整认证，绑定干净的40位产品提交。

- [ ] 主代理显式暂存并提交已审查文件，记录完整SHA与干净状态。
- [ ] 唯一完整流水线运行 `uv run python scratch/product_final_pipeline_r9.py --head <实际SHA>`。
- [ ] 核对105/105、exit0、certification_valid=true、subset_only=false、dirty_before=false、post_consistency_ok=true。
- [ ] 若失败，保留原轮次，针对根因修复后新建轮次，不复用输出目录。

### r9失败追加诊断与修复边界（2026-12-08）

- [x] 保留r9原始整轮证据：`artifacts/product-upgrade/full-gate-r9/evidence-20261208-132001-8668.json`，104/105，唯一失败`test_wind`；认证SHA为`36848528fd524e31e25e04a8d7f4aae13b077713`，cert/post/clean/subset检查有效。详情见`scratch/r9-full-gate-terminal-review.md`和机器校验JSON。
- [x] 在同一冻结dist上复用原`test_wind.run`和原测试触发顺序完成只读仪器诊断，记录结果在`artifacts/product-upgrade/wind-diagnostic-r9a/wind-diagnostic.json`。`__dbg`出现时风值为0、`S.time=0`、应用`washfx.update`次数为0；首个原测试采样前自然首帧已执行，样本幅值有效且此后原9点全部满足既有幅值阈值。10条采样（第1条安装后初态+9条原WGET）与同次evaluate记录一致，首测值字段、完整测试源码SHA、冻结HEAD/dist SHA和仪器hook清理均留证。
- 根因定为测试就绪条件落后于它所测的运行状态：`__dbg`调试接口在应用首个真实更新前已暴露，测试马上读取构造默认值`(0,0)`；不是风模型阈值或运行中风量失效。
- 最小修复仅允许改`tools/tests/test_wind.py`及其有意义的`tools/tests_pure/`回归：以有界条件等待首次真实浏览器动画帧/应用`washfx.update`完成后开始原9点采样。超时必须失败并提供诊断快照；禁止等待幅值、方向变化或任何原断言达成。保持原9点、每点400ms、完整幅值/相邻步长/总变化、共享uniform/草场/涟漪及清理断言全部原样。不要改风模型生产代码或认证阈值。
- [x] 运行时代理新增`tools/tests_pure/test_wind_first_update.py`并在`tools/tests/test_wind.py`加20秒首个自然应用帧门槛；主代理重跑定向纯测为4 passed，并串行运行单项浏览器`test_wind.py`为`RESULT PASS`、exit0。首轮实际浏览器发现Playwright须用`arg=`传值，失败原件保留在`artifacts/product-upgrade/wind-single-r9b/`；修正后成功原件在`wind-single-r9c/`。未构建、未运行整轮门禁。
- [x] 独立代理复核风场测试最小diff和完整原assert保留情况；审查通过，报告见 scratch/r9-wind-fix-independent-review.md。单项PASS和4项纯测结果缺少完整源码/dist身份，报告明确保留此边界。
- [ ] 后续候选冻结、105项认证和归档；保留r9失败原件。当前用户明确要求未获新指令不得运行全量门禁，因此暂停于局部验收，不构造新的全量通过结论。

## 任务5：画面、运行效率与独立部署包

**文件：** 五尺寸画面/几何JSON、有限性能探针、`tools/package_web.py`。
**输出：** 与认证同一SHA的实际运行证据和新命名ZIP。

- [x] 已采集并逐张查看1280×800、390×844、844×390、667×375、320×568的菜单/地图/简报/飞行/暂停/结果共30张；联系表和原图SHA清单见 artifacts/product-upgrade/visual-r9/contact-sheets/。
- [ ] 将视觉证据绑定到最终冻结产品SHA/dist，并在该候选上完成最终P03签收；本轮现有 geometry.json 的dist SHA与原r9完整认证不一致，阶段性观察见 scratch/visual-review-r9-observations.md。
- [ ] 检查主操作命中、44px触屏目标、裁剪、遮挡、键盘焦点；审美评价与几何通过分别记录。
- [x] 阶段性几何及审美观察已记录；发现短屏地图首屏任务卡发现性、暂停/结果面板折叠提示、飞行中央提示遮挡和30×30暂停目标等P2项。未做真实手势/键盘路径验收，详见阶段性审阅记录。
- [ ] 同参数真实rAF采样，保留P95/P99、不利数据、首次加载长帧及设备环境，不用同步step估算FPS。
- [ ] 新ZIP经CRC、全部成员SHA、独立解压、HTTP回读及真实首次引导/起飞/开火释放/巡航验证。
- [ ] 确认全部自有进程族与服务已回收。

## 任务6：证据归档、交付与远端核验

**文件：** 新中文CHANGES、交付报告、README与项目状态、必要JSON证据。

- [ ] 独立代理审查P01—P10覆盖，负责人核实原始记录。
- [ ] 归档r6/r7/r8和本轮失败原件，不把旧445177d/104项报告当作本轮结论。
- [ ] 报告分列产品受测SHA和文档SHA；注明仍存在的音频首次耗时与小屏密度边界。
- [ ] 提交文档、推送 `feat-visuals-aerodynamics`，以实时 `git ls-remote` 核实远端。
- [ ] 全部要求有实证后才把本goal标记完成。
