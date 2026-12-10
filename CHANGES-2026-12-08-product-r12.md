# 产品升级 r12 交付记录

日期：2026-12-08。工作区`E:\ai_test\new_apache\apache_web-main`，分支`feat-visuals-aerodynamics`，证据HEAD为`36848528fd524e31e25e04a8d7f4aae13b077713`。**r12局部交付已完成，overall goal保持active。** 最终success-only证据为PASS（0/0/0/2）；性能来源仍INCONCLUSIVE，全量认证及其他未测边界保持开放。

## 本轮已完成的产品变化

`src/styles/product.css`在560–1000px宽且高度不超过440px的范围内，调整暂停页8组专属样式：压缩页头、提示和页脚留白，标题与状态分行组织，保留54px继续动作及44px关闭/下翻目标。两短横屏正文实测667×375为156px、844×390为170px，达到本轮>=140px目标；对照初态320×568、390×844、1280×800分别为234/522/457px。没有通过隐藏正文、截断消息或预设滚动位置制造空间。

两短横屏已定向覆盖真实暂停开闭、下翻到底、末条消息、Home/PageDown/End、Tab/Shift+Tab、原生画质select恢复与暂停/任务/存档保持；另三尺寸完成暂停初态与入口检查。同文档fine pointer的1280→844×390→1280已覆盖自然焦点/滚动，断言及截图在cleanup之前，未把程序恢复当作自然行为。负责人已实际查看五尺寸初态、两横屏末条/到底和四张resize图；核对记录见`scratch/r12-visual-observations.md`。截图观察与JSON断言各有范围，不能互相替代。

CSS静态复核及构建/语法退出0已有记录：`scratch/r12-build-20261208-194042-179.log`。这是已执行证据，本次文档工作没有重跑。未因本轮CSS变化重跑r11整套66项或改写r11的30场景、12张补充图计数。

## 各轮结果及保留的失败

|运行原件目录（artifacts/product-upgrade下）|整体状态|完成范围与停止原因|
|---|---|---|
|r12-program-20261208-193850-228|FAIL / INCONCLUSIVE|固定一次menu→hover来源诊断；8条Map owner unknown使complete=false；未追加采样|
|r12-reading-20261208-194058-721|FAIL，visual/runner退出1|首个667×375用例在endTextUnchanged断言停止，正式完成计数全0；已有截图和失败原件保留|
|r12-reading-20261208-194632-535|FAIL，visual/runner退出1|已完成5暂停初态、2阅读、1自然resize、0成功路径；success-next因res-next不可见停止|

第一轮阅读失败是探针对两条合法画质通知仍要求全文不变。探针修正并独立复核后第二轮记录固定正文及合法通知变化；原失败不删除，也不按已有截图倒填完成计数。

第二轮通过生产mission tick进入2-1成功结算后，`res-next`数量为1、enabled=true，但mission/body和按钮rect均为0，无法实际点击。窄屏控制面板保持展开，`src/template.html`的max-width820规则对mission使用!important隐藏，覆盖了结果显示；不允许通过测试自动收起面板回避该冲突。这是任务4A的真实RED，不能称下一关成功路径已覆盖，5-5重试路径也尚未完成。

## 单次program来源诊断

探针为独立scratch仪器；原1项P1/3项P2及callback筛选保护经修正，已报告21项离线专测通过并限定复审放行。真实运行仍按来源完整性失败保留：child退出0且errors/pageerrors/requestfailed/httpErrors为空，但8条未知绑定集中在1034.5–1290.3ms，早于renderer属性链接入后的首次材质观测1852.7ms；overflow=null。完整性失败不能由空错误数组覆盖。

局部已知链：菜单native/program54的原getProgramInfoLog耗时229.3ms，关联启动capture之外的m628；hover准备/稳态仍有130.8–231.3ms长日志，包含原启动材质新增program56/变体，以及后续首见材质。保留共享owner、早期Map缺链和材质构造时间unknown，不据不完整诊断授权生产性能修复，不关闭shader诊断或改变3秒/12秒策略。

menu采样rAF timestamp P99=16.8ms、max=233.3ms，callbackNow最大间隔261.2ms、composer最大242ms，窗内longtask243ms；hover窗内P99/max=16.8ms，但准备/稳态671/494ms等longtask仍全部保留。没有用好看的P99或采样窗内平滑掩盖窗前阻塞，也不直接归因GPU或宣称稳定提速/60FPS。profile时钟仅按两侧anchors保留不确定区间，仪器运行不外推无仪器表现。详情见`scratch/r12-program-runtime-analysis.md`。

来源cleanup为restored=true：2275项中2112 restored、162 gone、1个__dbg布尔成功；全部Job active=0，服务及线程回收。来源完整性仍false，清理成功不使来源认证通过。

## 身份与日志边界

来源诊断运行时source/dist/HTTP/dirtyOutsideEvidence及diagnosis rawUnchanged均true。runner在来源完整性校验早退，未建立profileSha256/rawArtifactSha256，故对应两个consistency=false表示缺少基线，不能直接说文件遭修改。`scratch/r12-program-runtime-manifest.json`事后封存16份原件，离线读取前后SHA一致，diagnosis匹配runner原rawSha；此seal不能追溯补证采样期间profile/sample从未改变，也不改runner FAIL。

来源诊断结束回收后，才实施上述CSS并构建：来源运行HTTP index为`98bad8edc8033be51e3388c64a861fb4c97aef620cba9f0e77a7b87bd978b83a`；两轮阅读使用CSS版index `6863743bf9abd3ecba3c53761e36843a9f0f21bfa30a67c00c3dbc7a2786133f`，CSS SHA为`dc9a8d0756d955057e3c5251d69a2f11b7e912df17abdde8c374035bf7424f03`。两阶段app-check均为`0765af08f200f0f195927d95c025821d855838d5dc8044470202e097f2382560`。这是计划内后续变更，不是诊断期间身份漂移；后续4A template版本须另绑定身份，不能套用这些截图。

第二轮reading/runner JSON均FAIL；当轮head/source/dist/bundle/dirty/HTTP前后一致，各Job已reaped且active=0、服务closed及threadStopped=true。**当轮没有完整记录页面网络失败、HTTP错误及服务错误流。** 负责人视觉记录还保留终端WinError10053未归因边界；现有结果JSON或runner摘要不能证明其具体请求、原因或影响，也不能宣称无网络错误。HTTP前后index一致只证明该端点身份，不能补齐全程网络日志。

可核查入口：两轮目录中的`incremental.json`、`pw-result.json`及相邻`-runner/identity.json`；第二轮`success-next-failure.png`保留产品失败画面。来源报告SHA为`a0a1b80fecb5e18d366e89897030bf0f22b8f85dffc6c6e97002418ad446bd89`，事后manifest SHA为`56c70cc154482c321ef81c87096a763b1a4c5335a17beb9143426140a7927004`。

## Pending与交付限制

- **任务4A/4B局部补证已完成：** 4A选择器修复及最终面板行为已由成功路径截图验证；4B两条受控成功路径及briefing状态/reader清理均完成。完整细节见下方最终证据段。
- 应用listener/observer数量NOT_MEASURED；实体设备、安全区、首次可信音频手势、持续性能、40点运动专项、最终冻结版完整认证、独立ZIP及远端交付仍未覆盖。模拟器零safe-area不认证实体设备。

整体goal继续active；未经用户新指令禁止全量门禁、105项整轮认证或完整流水线。保留全部dirty改动与失败原件；未提交、推送或打包。

## 任务4C：短屏地图首屏与下方内容可达性（2026-12-08）

最终原件为`artifacts/product-upgrade/r12-map-4c-20261208-225208/`，runner身份为相邻目录的`identity.json`；状态PASS，visual/runner退出码均为0。320×568与667×375均在未滚动的`scrollTop=0`首屏确认1-1任务卡和“行动预览”按钮完整入视口，卡片底边余量超过8px，中心及上/下/左/右边中点均由真实浏览器命中测试通过；随后通过真实卡片点击进入1-1 briefing。

两种视口均通过真实滚轮向下到达行动预览主按钮和战区无尽入口，再回滚到存档管理并真实展开动作区；关键矩形、滚动位置和截图已保存。页面、控制台、请求及HTTP错误均为空，源码/dist/bundle/HTTP与HEAD身份一致；两个浏览器context已关闭，服务与线程停止，全部Windows Job active数量为0。此次为当前dirty候选的局部Chromium模拟视口证据，不替代实体设备、安全区或全量认证。

4C仅新增`scratch/r12_map_4c_probe.py`、`scratch/run_r12_map_4c.py`、`scratch/r12-map-4c-brief.md`和`scratch/r12-map-4c-report.md`等离线探针/记录，未修改生产源码，未运行全量门禁、打包、提交或推送。早期入口或字段错误原件`r12-map-4c-20261208-224319`、`r12-map-4c-20261208-224725`、`r12-map-4c-20261208-224925`继续保留，不能被本次PASS覆盖。整体goal保持active，性能来源仍INCONCLUSIVE，实体设备、持续性能、最终冻结版完整认证、独立ZIP验包和远端交付仍未完成。
## 单选组键盘导航补强（2026-12-09）

独立产品审查发现战役关卡和地图难度两个 ARIA radio 组缺少单Tab停靠与完整键盘导航。战役关卡还有一个状态边界：如果当前关卡已锁定，初始停靠、视觉态和 aria-checked 必须一起回退到首个可玩关；如果全部锁定，则不能制造虚假选中项。

src/app/70-mission.js 现以统一有效选中项同步样式、aria-checked 与 tabIndex，锁定关不进入循环；方向键支持左右/上下环回，Home/End抵达可玩关首末项。src/app/70-play.js 的地图难度组也采用单一Tab停靠，左右箭头和Home/End操作后，在同步重绘中把焦点归还新建的所选按钮。现有点击和出击入口保持原有调用链。

tools/tests_pure/test_product_radio_navigation.py 的新回归2项通过，覆盖真实源码、锁定项跳过、无可玩关的无选中状态、方向键与Home/End、DOM重建后的焦点；相关既有纯测25项通过。构建、两个应用脚本语法检查、bundle语法检查和差异空白检查均退出0。单项 Chromium tools/tests/test_campaign.py 的 C1–C6 与新增 C3b/C5b/C5c 全部通过，errors=[]；最终截图 artifacts/product-upgrade/r12-radio-navigation-20261209/run4/shot_radio_navigation.png 显示首关焦点外框，负责人已查看。早期失败原件仍保存在该目录根层和run2/，最终PASS另存于run4/。

本次没有运行全量门禁、105项整轮认证或完整流水线；没有打包、提交或推送。整体产品升级目标保持active，实体设备、安全区、完整认证、持续性能、独立验包及远端交付边界维持开放。

## 最终受控成功路径补证（2026-12-08）

原件为 artifacts/product-upgrade/r12-briefing-20261208-210649/，runner身份为相邻目录 r12-briefing-20261208-210649-runner/identity.json。最终状态PASS，visual与runner退出码均为0，完成计数0/0/0/2：res-next从2-1进入2-2简报；res-retry从最后ready关5-5返回5-5简报。两条均由明确进度/返航归队fixture经生产mission tick结算，属于受控路径，不是自然全程通关。

667×375面板展开时，普通briefing按既有窄屏规则隐藏；真实点击关闭面板后简报可见。844×390简报直接可见。两条路径的结果DOM、fin/result状态、reader末尾语义及ARIA均已清理，目标关卡与存档原文符合断言。负责人已查看最终截图并确认画面稳定。

probe记录的页面/网络错误数组为空，runner服务错误为空，network drain通过；全部Windows Job已reaped且active=0，服务关闭、线程停止。HEAD为36848528fd524e31e25e04a8d7f4aae13b077713，source/dist/build bundle/HTTP前后身份一致；HTTP index SHA256为c4757bd0bc10fe0ffe71b9416edd27bbbeda992d42312bb7b8ef0020af451cd5，bundle SHA256为640e654f82d6ac78431f24a50570dc9a1bb3ab7e899e05cf49dc47ccf1a7e4c3。identity SHA256为4537c8628383445c1c67eacd0b2ce1460a9e32b9a1c99f43bc6b4095783b9728；incremental SHA256为8334d39c3570f99507673b0cf6a2cff805c3be83a896b8fb9cef8f4f58ec15ff。

新增定向纯测2 passed；npm run build与node --check退出码均为0。此前205426断言错误FAIL与210136存档数据类型断言FAIL两次原件均保留，不被最终PASS覆盖。来源性能仍INCONCLUSIVE；40点/持续性能与完整全量认证未完成。保留dirty改动；不提交、推送或打包，整体goal继续active。

## 地图单选与展示分页键盘专项（2026-12-09）

地图专项夹具新增 `load_fresh_after_assets()`：先等待启动GLTF与相关请求收敛，再清除存档、重载并等待新菜单资源收敛；通用 `load_fresh()` 未改变。展示分页模板初始仅“飞行”页为 `aria-selected=true`、`tabindex=0`，其余页为 `false/-1`；`setShowTab()` 在每次切页时同步 ARIA、Tab停靠点、视觉选中和对应内容分节。PU14 覆盖地图难度radio的方向键环回、Home/End、ARIA与DOM重绘后焦点；PU15 覆盖分页初始状态、左右键、鼠标选择、Tab离组及 menu/show/play 模式往返。

定向纯测 `3 passed`；Python编译、`node --check dist/app-check.mjs`、`git diff --check` 与 `npm run build` 通过。最终受管Chromium证据位于 `artifacts/product-upgrade/r12-map-radio-20261209/run4/`，身份报告为 `run4-runner/identity.json`：PU14和PU15完成计数均为1，页面/控制台/请求/HTTP错误数组为空，source/dist/bundle/HTTP身份前后一致；browserClosed=true，全部Job active=0，服务关闭、线程停止、serverErrors为空。截图 `r12-show-tabs-mode-roundtrip.png` 已检查。

run1纹理/连接失败、run2缺少Playwright依赖、run3错误使用测试调试字段且浏览器关闭发生在Playwright context之后等历史失败原件继续保留；这些原件没有被run4覆盖。没有运行全量门禁、105项整轮认证或完整流水线，也没有打包、提交或推送。性能来源、持续性能、实体设备/安全区、完整认证、独立验包与远端交付仍属于整体goal未完成边界。

## 来源诊断补录（2026-12-09）

一次首版晚绑定复诊保存在 artifacts/product-upgrade/r12-program-20261209-latebind-1/，runner身份在相邻 r12-program-20261209-latebind-1-runner/identity.json。8条早期 variant.bind（seq 4、7、16、25、34、41、42、46）中6条解析到确定材质：16→material 1、25→636、34→637、41→638、42→639、46→640。另两条fault分别是 weak target gone 与收尾 unresolved (1 binds)，fault格式没有pending ID或bindSeq，无法判断分别属于seq 4还是7。最终来源记录 complete=false，runner退出2；浏览器子进程退出0。本轮未证明来源完整，也未据此定位生产性能根因。

页面错误、requestfailed和HTTP错误数组为空；清理状态显示原探针包装恢复、CDP已分离、context和browser已关闭，Windows Job active=0，服务关闭且线程停止。身份报告的 rawUnchanged=true；rawArtifactsUnchanged 与 profilesUnchanged 为false是因为来源完整性提前失败，runner未建立相关hash基线，不能据此认定文件被改。该次原件保留，不追加浏览器重跑。

下一步只修离线探针：WeakMap set/get仅提供material→properties候选，最终仍由同一properties对象的 programs Map身份及真实 renderer.properties.get(material) 确认；每个pending/fault需要稳定ID和bindSeq，歧义及容量溢出继续判不完整。完成限定纯测与独立复审后，再考虑单次受管来源诊断。H1保持INCONCLUSIVE；不改生产等待策略，不运行全量门禁、105项整轮认证或完整流水线。
