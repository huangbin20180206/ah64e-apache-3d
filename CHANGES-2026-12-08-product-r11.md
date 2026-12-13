# 产品升级 r11：任务路径、阅读交互与启动准备

日期：2026-12-08。r11局部工作包已收口，整体goal仍为active，性能问题未关闭。本文件记录本轮改进与对应证据。工作区为 `E:\ai_test\new_apache\apache_web-main`，分支 `feat-visuals-aerodynamics`，基线 HEAD 为 `36848528fd524e31e25e04a8d7f4aae13b077713`；当前候选含未提交改动。

## 产品变化

- 四移动尺寸统一采用任务列表到行动预览的阅读顺序；存档管理默认收纳，保留原说明和操作。主动预览增加返回任务列表，恢复来源焦点及滚动位置；桌面维持双列。
- 暂停将继续主动作与正文分层，设置及行动消息由同一正文区域滚动；结果页按真实 DOM 顺序显示主动作、摘要和战报，主动作在正文顶部停靠。
- 暂停和结果共用阅读提示：有余文可真实下翻，到底明确提示，无溢出隐藏。保留原生键盘滚动，关闭时释放本轮监听及尺寸观察。
- 启动预编译一次捕获材质当时已有的全部 program 变体并等待就绪，补齐仅等待 currentProgram 的覆盖缺口；保留错误诊断、材质销毁、取消及原有软硬等待策略。

## 当前证据

- 任务书：`docs/superpowers/plans/2026-12-08-product-upgrade-r11.md`。
- 体验实现最终29项纯测通过，独立静态复核无确认阻断项：`scratch/r11-experience-task-report.md`、`scratch/r11-experience-review.md`。实际布局与原生交互随后完成下述定向浏览器覆盖。
- 启动修复以真实源码完成红绿：旧代码6项失败，修复后22项通过，直接相关15项通过；原件见 `scratch/r11-startup-task-report.md`。独立启动规格与质量审查通过，见 `scratch/r11-startup-review.md`。
- 负责人集中定向纯测66项通过，退出0：`scratch/r11-integrated-pure-20261208-184959-170.log`。仅覆盖六个相关纯测文件。
- 构建及 `node --check dist/app-check.mjs` 退出0：`scratch/r11-build-20261208-184959-285.log`。此时 bundle SHA256 为 `0765af08f200f0f195927d95c025821d855838d5dc8044470202e097f2382560`。
- 修复前一次有界 CPU 诊断已冻结于 `artifacts/product-upgrade/r11-cpu-20261208-183520-927/`：menu/hover 最大 rAF 间隔166.6/633.3ms。长任务主要停于首次程序初始化的同步日志查询；只凭变体等待纯测不能宣称长帧消失。
- 当前五尺寸专项PASS：`artifacts/product-upgrade/r11-targeted-20261208-185724-318/`，30个初始场景及12张补充PNG，errors为空；全部源码/产物/HTTP身份一致，Job回收且active=0、服务与线程停止。负责人已看五张联系表及三张末尾补充图。
- 四移动首卡bottom分别为516.375、362.28125、516.375、362.28125px，均满足height-8并实际命中；真实预览返回恢复来源焦点/滚动。五尺寸阅读到底、键盘、战报展开、存档不变及桌面32条消息专项通过。
- 最终整合独立审查完成：`scratch/r11-integration-review.md`。生产无确认P1/P2；保留P3探针盲点：回桌面后先程序还原再比较相等，只证明现场恢复，未单独验证自然焦点/滚动。缩小后真实Tab与存档不变证据仍有效。
- 候选一次同口径CPU采样 `artifacts/product-upgrade/r11-cpu-after-20261208-185908-090/` 完整留存；menu/hover最大rAF间隔仍为150/533.3ms，窗内longtask160/523ms，hover另有窗前143ms事件。残余冷程序阻塞仍在，未宣称稳定提速。
- 前后CPU离线分析已冻结：`scratch/r11-cpu-before-after-analysis.md`，SHA256 `9b2266b7b107a7bb8037e901f96bea404541075aa15f874b093624e3f7689f5a`。候选本次窗口内部分指标较低，但窗前143ms与窗内523ms均有getProgramInfoLog同步阻塞证据。两轮programs起点59/60、profile长度、多个产品改动及未控制的Windows/驱动缓存限制独立归因；单次观察不证明稳定提速或60FPS。累计longtask原轮17条、候选18条，未省略窗外不利事件；padGrass与Canvas2D navigation warning仍存在。

## 待完成边界

短横屏暂停正文高度84/98px，全文可读但仍可优化阅读密度；成功next/最终关主动作未做浏览器覆盖，仅有真实源码纯测及静态审查，真实应用listener/observer数量未测。P3自然恢复盲点保留。冷program来源、材质/变体身份、KHR状态与具体驱动等待仍需后续定位，性能问题继续开放。

没有运行全量门禁、105项整轮认证或完整流水线；未提交、推送或打包。实体设备、安全区、首次可信音频手势、持续性能、完整认证、独立验包及远端交付不由当前证据代替。局部收口不改变整体goal的active状态。
