# 产品升级 r13 变更记录

日期：2026-12-09

## 已完成的定向改动

- P0 来源探针：补齐 renderer cache / material / properties / Map 身份校验、稳定 pendingId 与 bindSeqs 记录；普通 Node VM 36/36、--expose-gc 39/39 通过。探针位于被 .gitignore 忽略的 scratch/，尚无当前 r13 受管 provenance-only 浏览器证据，因此性能结论保持 INCONCLUSIVE。
- P1 展示分页：五个展示 tab 使用稳定 id、aria-controls、aria-selected 与 roving tabindex；全部 .sec 进入 #show-tabpanel；仅 show 模式启用 tabpanel 语义。定向纯测 11/11 通过；当前 r13 尚无真实读屏器验收原件。
- P2 窄屏 HUD：保留双摇杆、武器键、暂停和遥测，对横屏任务提示、雷达与火力区做定向收敛。最终候选四视口 HUD 与短横屏专项均已通过；窄竖屏提示条为避开左摇杆向上收紧，行动消息和雷达说明保留可滚读命中层。
- P2a 机位条：移动出动 HUD 默认收纳 #views，提供原生 44px 机位入口；展开后保留现有机位并补齐 aria-expanded/aria-controls、radio roving tabindex、aria-checked、方向键/Home/End、Enter/Space 和焦点回落。P2a 及相关回归共 20 项纯测通过，node --check 与 git diff --check 通过。
- 控制面板可达性：#btn-panel 明确控制 #panel，展开状态同步 aria-expanded、aria-label 与 title；移动模式自动收起/展开路径复用同一同步函数，并新增纯源码契约测试。

## 当前状态与边界

- 本轮只做定向验证；未运行 105 项整轮认证、全量门禁、打包、提交或推送。
- r9–r12 改动仍与 r13 一起保留在工作树；当前候选已完成本轮定向冻结验收，但不是经过全量门禁的发布包。
- P2a 最终候选四视口、短横屏、HUD 与内容可读性证据已绑定当前 dist：机位41/41、短屏2/2、HUD5/5、内容2/2，均错误0且身份前后一致。
- 性能来源归属仍不完整，性能结论继续保持 INCONCLUSIVE。

## 最终定向证据

- `artifacts/product-upgrade/r13-camera-final3-20261209-102745`：四视口机位专项41/41。
- `artifacts/product-upgrade/r13-short-final4-20261209-102947`：直接/旋转短横屏2/2。
- `artifacts/product-upgrade/r13-hud-final4-20261209-102555`：桌面+四触屏HUD5/5。
- `artifacts/product-upgrade/r13-content-final3-20261209-102320`：两种触屏内容可读性2/2。
- 当前 bundle SHA256：`ec04b48091ab26122931b638d563e261eb196430b5b6c57826798f6bfff21c58`；`dist/index.html` SHA256：`8fda5a87c9626c5eae5bc63a3f62c09029143ad8084198944c18a735d2332c57`。
