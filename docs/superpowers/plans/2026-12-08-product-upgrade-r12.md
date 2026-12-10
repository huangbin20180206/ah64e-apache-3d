# 产品升级 r12：冷程序来源、短横屏阅读与关键路径补证

> 实施方式：负责人使用 subagent-driven-development 统筹；单一代理独占生产编辑，独立代理审查规格及代码质量，负责人串行运行浏览器并核对原件。

日期：2026-12-08。工作区 `E:\ai_test\new_apache\apache_web-main`；分支 `feat-visuals-aerodynamics`；HEAD `36848528fd524e31e25e04a8d7f4aae13b077713`。本任务书先于 r12 新编码保存。

**目标：** 延续原产品升级路线，解决短横屏暂停阅读空间不足，定位并按证据处理仍存在的冷 shader program 阻塞，补足成功结果及自然焦点的局部浏览器证据。

**整体思路：** 功能以任务发现、预览、执行、暂停、结算形成闭环；界面沿用航空仪表、琥珀主行动与薄荷状态的既有语言，优先提升信息层级和可操作空间。效率改进先建立真实 program 与材质、变体、启动预备的身份链，再处理确证缺口。局部检查绑定源码和产物，明确未覆盖边界。

**技术结构：** 原生 JavaScript、CSS、Three.js r160、单文件 dist、Python/Playwright 局部探针；复用现有 Windows Job 和独占动态端口服务，不新增运行时依赖。r11 局部包已经独立复核并收口，已有 66 项纯测、构建及五尺寸证据不因文档编辑重复运行。

## 全局约束

- 没有用户新指令，不执行全量门禁、105 项整轮认证或完整流水线。
- 保留全部 r9/r10/r11 dirty 改动和失败原件；不自动提交、推送或打包。整体 goal 继续 active。
- 不改变关卡、评分、解锁、飞行/武器物理、存档结构及暂停语义。
- 不关闭 shader 错误诊断，不过滤错误，不放宽运动阈值，不延长现有 3 秒软探测或 12 秒硬兜底，不额外等待运动/性能数值达标。
- 四移动视口为 320×568、390×844、667×375、844×390；桌面对照为 1280×800。触屏关键操作目标至少 44×44 CSS px。
- 所有中文内容保留，不用隐藏正文、截断状态或预设滚动位置制造通过；CSS 不重排键盘顺序。
- 一名代理独占生产编辑。浏览器、GPU、构建由负责人串行调度；动态诊断期间生产、探针及其依赖冻结。
- 每次只运行覆盖当前改动的纯测或局部浏览器；通过后不无理由扩大或重复验证。诊断观测不等于性能改善。

## 任务 1：冻结交接与 program 来源诊断

文件：保留 `scratch/r11-handoff-identity-20261208.json`；新增 `scratch/r12-program-provenance-proposal.md`、来源探针及其受管入口、独立审查与原件。不得修改 r11 冻结报告或原件。

- [x] 负责人核对 r11 记录的 101 个文件与两份 dist：均与已验收版本一致；原运行记录显示 Job active=0、服务及线程回收。
- [x] 委派并收齐 r11 整合审查与性能报告；三份状态文档已收口，保留性能问题及所有未测边界。
- [x] 审定最小侵入的纯运行时来源探针；离线修复1项P1/3项P2，21项专测及限定复审通过，见 `scratch/r12-program-review-fixed.md`。
- [ ] 探针仅包装已有调用，不发额外 GL 就绪/日志查询，不改返回值/异常/等待策略。保留导航、稳态等待、采样窗前后全部事件；所有包装、观察器及循环有可核对清理。
- [x] 独立审查后，负责人在当前 r11 冻结产物运行一次 menu→hover 来源诊断，1600ms 稳态、各 6000ms。原件 `artifacts/product-upgrade/r12-program-20261208-193850-228/`；runner FAIL：8条 Map owner unknown 导致 complete=false。全部包装 restored=true，Job active=0、服务及线程回收；未追加采样。
- [ ] 以 program 身份解释长阻塞来自启动集合内未就绪、集合外后引入变体还是其他路径；只对有身份和时序支撑的原因立项修复。

### 任务 1B：补齐启动期 Map 的延迟材质归属

只修复 scratch 来源探针与其离线专测，不改生产代码、vendor、dist 或既有运行原件。已冻结的单次诊断显示 8 条未知归属 Map 写入发生在首次材质观测前；这证明探针接入存在时序盲区，仍不足以确定生产性能根因。

- [x] 在有界待关联表中以 WeakRef 保存早期未知 Map，并记录对应 variant.bind 事件序号；待关联仅持弱引用与标量，上限为 128 个 Map、4096 条绑定。
- [x] 后续 renderer.properties.get 观察到同一 properties.programs Map 时，建立材质归属并追加幂等解析事件，保留原始 bind 事件不变；同一 Map 多次写入须全部关联。
- [x] 覆盖成功晚绑定、未解析、目标回收、重复观察及两类容量溢出的真实源码驱动纯测；未解析或溢出令 complete=false，原 Map.set 调用语义保持不变。RED 为 19/23，普通 Node 24/24、--expose-gc 27/27；第二代理复审未发现阻断。基线源码文件缺失，故不能做逐字差异认证；审查基于当前代码、冻结 SHA 与既有约束。
- [x] 首版有界晚绑定探针经纯测与复审后，负责人仅执行一次原范围 menu→hover 复诊：artifacts/product-upgrade/r12-program-20261209-latebind-1/，runner r12-program-20261209-latebind-1-runner/identity.json。诊断退出2、浏览器子进程退出0；8条早期空owner绑定中6条按原始bindSeq精确晚解析，2条fault未带pendingId/bindSeq，无法映射到具体绑定，最终 complete=false，故来源认证仍 FAIL / INCONCLUSIVE。页面错误、请求失败和HTTP错误为空；cleanup中的包装、CDP、context/browser均恢复/关闭，Job active=0，服务及线程回收。rawUnchanged=true；因失败前未建profile/raw artifact hash基线，相关一致性字段false不构成被修改证据。原件保留，不重跑到通过。
- [ ] 增强离线探针：以有界 WeakRef 观察 WeakMap 的 material→properties 候选关系，支持首次 miss/set 与缓存 get；候选须由 renderer.properties.get(material)、同一 properties 对象及 properties.programs === Map 身份最终确认。不得用最近一次 get、cache key 或时序猜归属。为每个pending分配稳定ID，GC、未解析、歧义fault必须带 pendingId 与已知 bindSeqs。先做定向纯测、--expose-gc专测及独立复审，再决定是否进行一轮受管来源诊断。
- [ ] 只有来源链完整的结果才用于重新评估 H1；没有充分身份和时序证据时，不修改生产等待策略或宣称性能问题已解决。

实施合同补充（独立规格审查 `scratch/r12-scope-review.md`，负责人审定）：`__dbg` 尚未被应用赋值时，只撤销临时 setter 并恢复导航前属性；已经赋值后必须保留应用普通数据属性、同一对象及后续合法赋值，不能清理成属性不存在。回调匹配模板绑定实际执行的冻结 dist 文本，不以未去注释源码替代。所有恢复操作后仍需最终导出清理状态/冲突/异常，再关闭 context；各目标记录 restored/conflict/gone/unknown。恢复闭包、候选池和 descriptor 也受 WeakRef 与有界容量要求约束。仪器观察到的启动 timer 胜出只属于带仪器运行；同步日志原调用区间不等于 A 或整个 longtask 的全部成本。

## 任务 2：仅修复来源诊断确认的准备缺口

接口：消费任务 1 的原始 program 时间线及材质/变体关联；输出最小生产差异、真实源码驱动回归及独立审查。具体文件随确证路径在本任务下追加后才授权编辑，不能先猜测实现。

- [x] 本次来源诊断不完整，H1保持 INCONCLUSIVE；不据局部已知链授权生产性能修复，不试改等待或关闭错误。独立离线分析 `scratch/r12-program-runtime-analysis.md` 已冻结，未知归属、窗前事件与长日志全部保留；16份原件事后seal读取前后SHA一致。
- [ ] 若确认可修复的应用层缺口，先写能区分旧行为与新行为的定向回归并验证 RED，再实现最小修复及 GREEN。涉及异步资源时必须覆盖 dispose、共享 program、取消及异常回退。
- [ ] 独立规格/质量审查通过后冻结。修复后的性能只用同口径有限样本报告，不据单次结果宣称稳定 60FPS 或消除所有卡顿。

## 任务 3：短横屏暂停正文空间

依据：`scratch/r12-reading-density-proposal.md`。生产文件只允许 `src/styles/product.css`；正文结构、模板及 JS 不必改变。

- [x] 离线预算确认固定五行中页头约 106px、提示约 61px，正文只剩 84/98px；仅增加正文 min-height 会造成裁剪，不采用该做法。
- [x] 在 `(min-width:560px) and (max-width:1000px) and (max-height:440px)` 内使用提案的 8 组暂停专属选择器：页头 padding 6px 16px、内部两列 grid 与 2px 行间距；eyebrow 9px/1.4；标题 21px/1.2、margin 0；状态跨列、line-height 1.5；primary padding 4px 16px 0；提示及页脚 padding 4px 16px。保留继续按钮 54px、关闭和下翻 44px。
- [x] 第二轮667×375与844×390实际正文156/170px，均>=140；首文和固定行rect已记录。原件 `artifacts/product-upgrade/r12-reading-20261208-194632-535/` 整体仍FAIL，见任务4A，不能将部分覆盖改写为整轮PASS。
- [x] 同轮320×568、390×844、1280×800暂停初始正文234/522/457px，几何、截图与入口命中已记录；两横屏全部文字、首末内容、焦点和原生select/滚动行为已定向验证。负责人已看五尺寸初图、两横屏末条消息与到底图；模拟器结果不外推为实体设备安全区结论。

## 任务 4：局部补证与收口

文件：新增隔离的 r12 增量浏览器探针及受管入口、`CHANGES-2026-12-08-product-r12.md`；更新本计划与 `.superpowers/sdd/progress.md`。既有 r11 的 30 场景和 12 张补充图不重写、不改计数。

- [x] CSS静态复核及构建、语法退出0，日志 `scratch/r12-build-20261208-194042-179.log`。任务2未改JS，没有重复整套66项；任务4A后续template修复版仍须单独构建。
- [x] 第二轮完成两短横屏真实暂停开闭、下翻到底、原生Home/PageDown/End、Tab/Shift+Tab、select恢复、暂停/任务/存档不变，以及另三尺寸初态。首轮因探针对两条合法画质通知要求全文不变而FAIL；探针修正并独立复核，旧原件完整保留。
- [x] 第二轮完成fine pointer同文档1280→844×390→1280自然焦点/滚动，断言及截图先于cleanup，实际Tab后的可见焦点和存档保持；负责人已看四张resize图。此处补证不改写r11当轮的P3历史边界。
- [x] 用两个独立 context 补成功结果：2-1 的唯一主行动 `res-next` 实际点击到 2-2 简报；确认最后 ready 关 5-5 的唯一主行动 `res-retry` 实际点击回同关简报。允许复用现有测试的明确进度/返航归队 fixture，通过生产 mission tick 结算；不得直接写 done/phase 或注入结果按钮。报告必须注明这是受控结算路径，不是自然全程通关。
- [x] 成功结果补初始按钮 DOM/视觉顺序、44px 中心/四边命中、展开战报后的末尾及停靠行动命中；结算后阅读不得再次修改存档。
- [ ] 应用监听/observer 数量仅在能用运行时仪器可靠区分应用与探针时补测；否则保留 r11 未测边界，不用 DOM 数量替代。
- [x] 负责人查看新增截图、核对源码/dist/HTTP、原件不变、全部 Job/服务回收，独立审查生产与探针差异后收口。

### 任务 4A：增量发现的窄屏结算可见性冲突（先记录后实施）

第二轮 `artifacts/product-upgrade/r12-reading-20261208-194632-535/` 已完成5暂停初态、2阅读、1自然resize；两横屏正文156/170px。成功2-1真实生产tick结算后，res-next存在但mission/body全部rect为0；截图可见控制面板保持展开。根因是 `src/template.html:451-458` 的max-width820规则对所有mission应用!important隐藏。667默认面板展开，生产进入页仅在<=600自动收起，用户亦可真实展开；既有结果display:grid/z-index40无法覆盖此规则。不得通过测试自动收起面板绕过产品冲突。

- [x] 生产仅追加授权 `src/template.html` 该选择器为 `#panel:not(.hide) ~ #mission:not(.result)`，保留普通任务让位，结果保持可见；更新相邻中文注释，不改JS/玩法/评分/存档。
- [x] 已有浏览器失败作为真实RED；GREEN只跑两个受控成功增量，667明确保持面板展开，并记录结算前/后class、ARIA、computed display及rect；结果内主行动44px中心及四边真实命中、战报末尾可达，真实面板按钮开闭后结果持续可见、存档不变。不得force show、删除hide或改done/phase造证据。
- [x] 已通过五尺寸暂停/阅读/自然resize不重复运行；其证据绑定同版CSS，template后续单选择器变化单独报告。两个成功采用新固定success-only入口与完整身份/Job回收，不声称同版完整五尺寸或全量认证。
- [x] 独立定点审查、构建/语法及新增截图检查后更新本轮变更和边界。

### 任务 4B：next/retry 后清理结果阅读状态（先记录后实施）

r12-success两路径实际点击和目标phase均通过，但新2-2与5-5 briefing截图仍带有result网格和“已到内容末尾”提示。原case只记录新level与截图，没有断言新任务的mission class/布局/读者。源码链为 src/app/70-mission.js 的 startMission → showMissionBriefing：简报入口移除了fin但没有移除result；结算创建阅读器后 HOST.readingHint.sync() 按该遗留class继续认为结果可见。该缺口不推翻已证明的真实点击、结算和存档不变，也不补成简报布局通过。

- [x] 生产仅在 showMissionBriefing() 清理结果态：简报渲染前停止 result 阅读器并清除result状态，保留原有简报、show、评分/存档和玩法。
- [x] 增加真实源码单测并完成旧行为RED→修复GREEN：next/retry调用共享简报入口时，结果状态去除、结果reader/ARIA停止；普通briefing状态保持。运行仅覆盖该变化的纯测。
- [x] success-only两case在真实main action后均先断言phase/classes/目标关卡、结果DOM与阅读器/ARIA清理及存档不变。667×375且面板展开时，普通briefing按既有max-width820互斥规则预期隐藏；随后真实点击面板按钮收起面板，验证简报标题/正文可见、无结果态且存档不变并截图。844×390直接验证简报可见。保留next目标2-2、retry目标5-5、页面错误断言及截图。
- [x] 独立定点复审和负责人串行构建/语法、单次两case验证后，绑定该版source/dist/HTTP/Job身份及新截图；保留任务4A的浏览器PASS原件并注明其后发现未覆盖的briefing布局问题，不修改或覆盖历史报告。
- [x] 完成本次4B后更新变更说明、视觉记录、整合审查合同与进度账本。仍不运行全量门禁、整轮认证或完整流水线。

### 任务 4C：当前候选短屏地图首屏与下方内容可达性

r9阶段性截图曾显示短屏地图首卡发现性不足；r11代码已改为紧凑工具栏后首先显示1-1列表，r11几何证据通过。本轮不另改生产样式，只补当前r12候选身份下的两个短屏确认。

- [x] 产品审查确认当前DOM顺序为任务列表后接行动预览，短屏CSS没有把预览提前；r11证据中320×568和667×375的1-1任务卡与预览按钮均完整可见并可命中。
- [x] 当前dirty候选下分别在320×568、667×375打开地图，首屏 `scrollTop=0` 时1-1卡及预览按钮完全入视口、底边至少留8px、四边可命中且1-1可出击；截图先于任何滚动采集。
- [x] 验证地图仍可向下滚动访问行动预览、存档管理和末尾战役入口；记录截图、关键矩形、页面错误、HEAD/source/dist身份及服务/浏览器清理。
- [x] 独立核对探针断言和当前候选身份；此局部复验不代替实体设备或全量认证。

4C最终证据：`artifacts/product-upgrade/r12-map-4c-20261208-225208/` 与相邻 runner `identity.json` 均为 PASS，两个视口的 visual/runner 退出码均为0。首屏、五点真实命中、1-1真实点击、向下滚读行动预览/无尽入口、向上回到存档管理及展开动作区均通过；页面、控制台、请求和HTTP错误为空，HEAD/source/dist/bundle/HTTP身份一致，浏览器、服务、线程和Windows Job均已回收。未修改生产源码，早期入口/字段失败原件 `r12-map-4c-20261208-224319`、`224725`、`224925` 保留。

## 当前可交付与剩余边界

### 任务 4D：战役与地图难度单选组键盘导航（2026-12-09）

独立产品复审发现战役关卡和地图难度两个 ARIA radio 组此前让多个项目参与 Tab 停靠，且没有方向键与 Home/End 导航。战役复审还发现当前关卡不可玩时，tabindex 会回退首个可玩项，但 aria-checked 仍按旧索引计算，造成焦点入口与辅助技术选中态不一致。

- [x] 为战役单选组采用统一有效选中项：仅可玩关卡参与循环；当前项不可玩时首个可玩项同时成为视觉选中、aria-checked=true 和唯一 tabIndex=0；空可玩集不产生虚假选中或Tab停靠。左右/上下方向键循环，Home/End定位首末可玩关；选择启动后在简报同步重绘完成时聚焦新节点。
- [x] 为地图难度组设置唯一roving tabindex；左右方向键循环，Home/End定位首末难度；调整难度触发地图重建后，将真实焦点恢复到新建的所选按钮。
- [x] 新增 tools/tests_pure/test_product_radio_navigation.py，以真实源码驱动测试覆盖锁定项跳过、有效选中态、空可玩集、方向键、Home/End、环回及DOM重建后的焦点归属；在 tools/tests/test_campaign.py 加入单项真实浏览器断言。
- [x] 定向纯测27项通过（新单选组2项+相关既有25项）；两个应用脚本语法检查和 git diff --check 退出0。node build.mjs 通过，node --check dist/app-check.mjs 退出0。
- [x] 单项 Chromium 战役专项 C1–C6 与新增 C3b/C5b/C5c 全部通过；锁定跳过、解锁后选择、首尾环回、单一选中态及节点重建后的实际焦点均通过。pw-result.json 状态PASS、errors为空；截图为 artifacts/product-upgrade/r12-radio-navigation-20261209/run4/shot_radio_navigation.png。负责人已查看截图，确认焦点外框落在首关新节点。
- [x] 两次诊断失败原件保留在 artifacts/product-upgrade/r12-radio-navigation-20261209 根目录与 run2/；失败原因是测试使用了存档更新前创建的结果控件。测试改为从当前进度重新进入简报后通过，最终成功原件另存于 run4/，未覆盖失败记录。

本次仅执行相关纯测、单项构建/语法及 test_campaign.py 浏览器专项；没有执行完整门禁、105项整轮认证、打包、提交或推送。

r11 已有任务路径、滚读与启动全部变体捕获的局部证据；本轮增量不能冒充同版完整认证。r9五尺寸观察里的地图首卡可见性和暂停入口尺寸旧疑点已由r11实际几何记录覆盖；本轮4C又在当前dirty候选的320×568和667×375完成首屏与下方内容可达性复验，证据见 `artifacts/product-upgrade/r12-map-4c-20261208-225208/`。40点运动专项于2026-12-08在当前dirty候选单项浏览器复验PASS，证据见 `artifacts/product-upgrade/scene-motion-r12-20261208-215313/`。剩余实体设备、安全区、首次可信音频手势、持续性能、最终冻结版本完整认证、独立 ZIP 与远端交付仍依原总任务书管理。完整门禁必须等待用户新指令。

4B最终状态：artifacts/product-upgrade/r12-briefing-20261208-210649-runner/identity.json 为 PASS，visual/runner退出0，completed为0/0/0/2。probe记录的页面/网络错误数组为空，runner服务错误为空，network drain通过，全部Job reaped且active=0，服务关闭且线程停止。HEAD、source manifest、dist、build bundle与HTTP前后身份一致。identity SHA256：4537c8628383445c1c67eacd0b2ce1460a9e32b9a1c99f43bc6b4095783b9728；incremental SHA256：8334d39c3570f99507673b0cf6a2cff805c3be83a896b8fb9cef8f4f58ec15ff。此前205426与210136两次断言失败原件继续保留。最终来源性能仍INCONCLUSIVE，持续性能和全量认证未完成；整体goal保持active。运动专项另有当前dirty候选的单项PASS，但不改变全量认证边界。未经新指令不运行全量认证，不提交、推送或打包。

### 任务 4E：地图键盘专项夹具与展示分页单停靠（2026-12-09）

交接发现地图难度 radio 专项 run1 的左右环回、Home/End、ARIA 选中态与重绘后焦点断言均已通过，但运行因 GLTF blob 纹理加载错误被正确判 FAIL；server.err.log 记录 WinError 10053 客户端中止连接。现有 load_fresh() 在 READY 后清理存档并立即 reload；READY 只表示应用和机体对象已创建，不代表异步模型/纹理请求都结束。诊断支持测试夹具过早重载这一解释，具体被中断资源仍未知。保留 artifacts/product-upgrade/r12-map-radio-20261209/run1/ 全部失败原件，不过滤页面、控制台、网络或服务错误。

同轮只读复审发现 #ptabs 五个 role=tab 初始均处于 Tab 顺序且缺少 aria-selected；setShowTab() 更新视觉选择与分节，但没有同步 tabindex。已有左右方向键保留，切页后应且仅应让当前 tab 为 tabindex=0；点击切页与菜单/展示/游戏模式切换均需保持一致。

- [x] 只修地图专项测试夹具：新增 `load_fresh_after_assets()`，在清档、重载前后等待 `networkidle`；通用 `load_fresh()` 保持原样。原 run1 纹理/连接错误与所有错误护具保留，未过滤页面、控制台、请求、HTTP或服务错误。run2 因运行环境未提供 Playwright 而未生成 probe 结果，run3 暴露测试谓词路径和关闭时序问题；三个历史原件均保留。
- [x] 真实源码纯测覆盖分页初始选中、唯一 Tab 停靠、分节同步、左右键环回和鼠标选择；PU15 浏览器场景覆盖首次进入、Tab离组及 menu/show/play 往返。地图 PU14 断言方向键环回、Home/End、ARIA 状态和重绘后焦点。
- [x] 最小生产修改限于 `src/template.html` 与 `src/app/70-appmode.js`：模板初始 fly selected/tabindex=0，其余 false/-1；`setShowTab()` 同步 `aria-selected`、`tabIndex`、视觉类和内容分节。未改面板布局或业务状态。
- [x] 定向纯测 `3 passed`；新增探针/测试 Python 编译、bundle 语法和差异空白检查通过；`npm run build` 通过。受管 Chromium run4 原件 `artifacts/product-upgrade/r12-map-radio-20261209/run4/`，相邻 runner `run4-runner/identity.json`：PU14/PU15 均完成，页面/控制台/请求/HTTP错误数组为空；source/dist/bundle/HTTP前后身份一致，浏览器关闭成功、全部 Job active=0、服务关闭且线程停止、serverErrors为空。截图 `r12-show-tabs-mode-roundtrip.png` 已核查。
- [x] 更新本计划、`CHANGES-2026-12-08-product-r12.md` 与 `.superpowers/sdd/progress.md`；独立只读复审确认模式状态接口和清理修复。局部任务收口，不代表完整 goal 完成；未运行全量门禁、105 项认证或完整流水线，未打包、提交或推送。
