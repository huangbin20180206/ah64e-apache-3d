# v9 设计四项（2026-12-27，Kyle 定）

基于 v9-review（dacd5b4）。

1. **结算前回 FARP 刷弹药套分 → 堵住**（70-mission）：新增 `missionAmmoLeftScored`，结算“剩余弹药”逐武器按 `min(当前存量, 出击基数 − 本局已发射)` 计。回补给点补满之后，结算奖分和“省弹家”成就都不会再被抬高。没补给过的局，结果和以前完全一样。
2. **暂停菜单“返回主菜单 / 战役地图”加确认**（70-sessionui + product.css）：任务进行中（phase=active、未冻结）第一次点只会变成红字“确认放弃本局？…（再按一次）”，4 秒内再点一次才会离开，超时、继续游戏或重新打开暂停页都会还原按钮。已结算、简报中或没有任务时，点一次就直接离开。按钮文字变化时会用 aria-live 播报。HUD 上的 ⌂ 按钮不在这次范围内。
3. **无尽模式清完一波改为专用播报**（70-radio + 70-missiontick）：新增 `wave` 台词：“本波已肃清，下一波正在集结，保持警戒”。原来误用了任务完成的“可以返航”。
4. **结算“最高分 / 最佳”去重**（70-mission）：关卡局的得分行只显示“总分”，个人纪录统一放在战报的“本关最佳”一行（含新纪录或差距）。自由局没有关卡记录，保留“总分 / 本难度最高分”。

测试：新增 `tools/tests_pure/test_v9_design.py` + `v9_design_drive.mjs`（四项都是行为加断言），tests_pure 共 789 passed，build、app-check 绿。暂停确认的真实点击需要在浏览器里人工确认一次。

## 补充（2026-12-28，Kyle 定）：HUD ⌂ 也加离开确认

- 70-appmode：任务进行中点 HUD 右上角 ⌂，第一次只会让按钮红框高亮，并弹出提示“再按一次 ⌂ 放弃本局并返回主菜单（4 秒内有效）”。4 秒内再点才会回主菜单。不在任务中时，点一次直接回去。
- 70-sessionui：确认逻辑提到模块级 `confirmLeave(id, label, compact)`，经 `HOST.uiSession.confirmLeave` 暴露（已同步 docs/module-contracts.md）。暂停菜单的两个按钮和 HUD ⌂ 共用同一个待确认状态。图标按钮不改图标本身，只更换 aria-label 和 title，复原时恢复原值。
- product.css：新增 `.iconbtn.session-confirm` 红框样式。
- 纯测 v9_design_drive.mjs 增加图标按钮的待确认与复原断言，以及 appmode 接线断言。
