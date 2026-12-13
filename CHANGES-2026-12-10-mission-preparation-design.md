# 2026-12-10 任务准备战术取舍设计

## 用户已确认的产品规则

- 试点为2-1初次出击、3-1压制防空；路线与挂载独立选择，默认直达+地狱火。
- 直达/侧向折线集结均到原rally，之后手动接敌；侧向增加实际航点及航程，不宣称规避威胁或改变攻击方向。
- 标准载荷1200/38/8；无地狱火按布场每辆坦克增加2发火箭，2-1为1200/42/0、3-1为1200/44/0。补偿不表示等效战力。

## 设计边界与审查修订

- 唯一本局快照m.preparation，route仅一条出发折线，deployment深拷贝；返航终点显式为home@3，部署home.alt仍为0。
- direct及无快照保留旧构点/径向-10裁剪；flank端点不可只因投影而删除，保留距离/高度到达条件。候选坐标与静态距离不视为实际净空证据。
- 仅地面briefing、未冻结且无任务过场可改；只改路线不装弹，同值选择不装弹，不重开任务或重置敌军、资源、轮次和遥测。
- 三类武器实际挂载由快照控制，雷达等wp旁路同样服从；试点强制机炮/火箭可用，首次备份旧checked/disabled并在真正退出恢复。
- ammo为基础方案量，HOST.missionPreparation.ammo(m)统一派生变体有效量，供装填/简报/满载判断；无HF补给后显式归零，累计射击和初始基线不重置。
- 重试回本关默认，切关不继承；不增加存档字段，不改变原rally、评级额度、归队门禁、任务判据及奖励。

## 产物与当前证据口径

- [设计规格](docs/superpowers/specs/2026-12-10-mission-preparation-decisions.md)。
- [实施计划](docs/superpowers/plans/2026-12-10-mission-preparation.md)。
- [玩家路线图](docs/product-roadmap-military-player-2026-12-09.md)及[阶段计划](docs/superpowers/plans/2026-12-09-military-player-roadmap.md)同步第二阶段设计状态与2026-12-10产物日期。

第二阶段在批准范围内交付完成。run-09专项与独立终审均PASS，规格/质量PASS，Critical 0 / Important 0 / Minor 0；48项定向纯测通过。第三至第五阶段未获编码授权。结论不外推全量门禁、实体设备、性能或玩家收益认证。

最终证据为 `artifacts/military-player/20261210/mission-preparation/run-09/`：七stage PASS、errors=[]、八组合、八布局、四journey、八航迹、34截图；pure/build/syntax/diff退出码均0。独立终审及逐值JSON归档为 `.superpowers/sdd/2026-12-10-mission-preparation/final-review.md`、`final-verification.json`；逐需求定位见同目录 `delivery-evidence.md`。run-01–08失败原件保留，首期20261209 run-08不能替代本期。

最终正常过场修复限82-cutscene的cutStart/cutCancel/cutEnd三处既有事务复用统一locked/sync，解决业务锁定而radio仍enabled，不改变时长和任务规则。服务/Playwright driver/headless_shell范围清理后监听/相关进程均0。

收尾只修改文档并归档审查，不另跑构建/动态验证，不改源码/专项脚本/dist，不提交/推送/打包。run内前后身份不变不等于文档收尾后git dirty完全相同。
