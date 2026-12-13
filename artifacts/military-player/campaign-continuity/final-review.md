# 阶段三独立终审：任务间战役连续性

审查日期：2026-12-10。范围：指定规格、计划、review.diff、阶段三生产实现及 tools/tests/test_campaign_continuity.py。本终审不修改源码、不运行全量门禁；dirty 工作树中的早期阶段改动不作为阶段三新增内容。最终基于 run-02 候选及落盘证据，全部已发现阻断问题已关闭。

## 有证据的发现

0. **[原 P1，已修复并验证] legacy key 未来版本迁移边界。** 初审用生产 91-levels + 92-progress 及隔离 storage 复现：缺少 ah64_progress、旧键 schema_version=9、unlocked=6、levels 含 A/999 分时，错误授予 2-1 两星及 3-1 解锁并写回。最新 92-progress.js:91-92 已在共享 migrateV1 入口拒绝所有显式非 1 版本，load 与 import 同受保护；无版本 legacy 兼容保留。新增 legacyKeyLoads 用例验证无战果、无解锁、未知情报、旧键保留，并验证合法 v1/无版本仍可迁移；run-02 通过。本终审未修改生产代码。
1. **未来 schema 导入回退缺陷已窄修并通过定向纯测。** 初次审查发现数组 levels 可触发 v1 回退。最新 src/app/92-progress.js:211-212 已限定 schema_version 为 1 或没有该自有字段，未来 schema 被拒绝且不会进入迁移。新增纯测同时断言拒绝不改内存、不写存储，以及合法 v1 与无版本 legacy 保持兼容。静态复核与 run-02 均通过。
2. **真实观察器异常分支已补生产 helper 用例且通过。** 70-mission.js:153-162 严格要求实际 SEAD 状态，异常返回 null。最新 levels_drive.js:11-40 从生产源码直接抽取 helper，包含确认、缺失任务、错误关卡/变体、缺失观察器/方法/状态、抛错、缺失 SAM、非数组 strikes、活动/零值/缺失布尔等 16 个分支；没有复写被测逻辑。
3. **浏览器证明范围明确。** 专项经生产 narrative.hitTest、targets.destroy 与生产 tick 结算，固定机位到返航点并验证 homeStable >= 1.5。这证明归队与写档门禁，不能证明玩家手飞或真实武器体验。浏览器继续 tick 证明冻结不重复记档；最新 levels_drive.js:21-32 另从生产完整源码抽取 completeMission，对 done/failed frozen 任务分别调用两次，断言零写档、任务对象相同且内容不变；run-02 通过。

## 规格合规核对

- 单一事实源：92-progress.js:17-18,39-40 继续使用 ah64_progress，schema 为 3。migrateV2 丢弃旧档情报并规范化保留旧进度字段，本地迁移写回；旧 v1 原键保留。
- 严格情报：92-progress.js:48-56,147-150 只保存 3-1、version 1、radarSuppressed 严格 true 的事实，getter 返回复制。未从星级或全解锁推导事实。
- 原子记档：70-mission.js:650-655,837-843 在冻结与归队门禁后提交 helper 结果；92-progress.js:224-242 将关卡结果与情报放入同一对象且只调用一次 _persist()。无效事实保留旧确认，reset 同时清除两者。
- 同源展示：70-play.js:425-427 与 70-mission.js:562-567 先检查 3-2 已解锁才读取 getter。锁定传 undefined、未知传 null；70-operationui.js:24-34,150-151,199-200 单一 helper 输出规格逐字文案。CSS 同时提供状态标题与颜色。
- 入口门禁：70-play.js:478-480 保留 progress.isUnlocked() 实际开局控制。

**规格合规结论：通过本阶段定向验收。** 两个未来版本迁移边界均已修复并有生产源码回归证明，正常 SEAD 成功归队、失败保留、迁移未知、锁定隔离与同源展示均有对应证据。

## 代码质量与验证结论

变化集中于 progress 规范化、成功结算传参和单一展示 helper；沿用依赖注入，没有第二事实源或额外存储事务。阶段三参数追加于末尾，保持旧调用兼容。未发现其他已确认的阻断实现问题。

最终证据目录：artifacts/military-player/20261210/campaign-continuity/run-02。已读取 pure.log：43 passed in 2.26s；browser-result.json 为 PASS，时间 2026-12-10 15:58:37，errors=[]。browser.log 七分支全部通过：unknown-paired、failure-retry-unknown、real-sead-return-atomic-save、confirmed-reload-paired、known-replay-failure-retained、schema2-migration-unknown、locked-no-consumption-or-entry。build.log 已生成产物，verification.json 明确记录 pure/build/syntax/diff 退出 0，diff-check.log 仅换行格式提示。browser-cleanup.json 记录端口监听和 Playwright 浏览器进程均为 0。

本终审逐一重算 identity-before.json 中 15 个文件 SHA256，全部与当前文件一致；campaign-continuity.json 的 bundle_sha256 与当前 dist/index.html 一致（fe88a619d4ef78290cd176734b76094edc539c10c4dfe2aafed38a5b2324ecae），浏览器测试自身还比较 HTTP 响应与本地 dist 内容。因此最终源码、窄测与浏览器证据属于同一候选。未运行或宣称全量门禁通过。

**代码质量结论：通过。** 迁移入口已统一校验，异常路径采用保守未知，生产 helper 与冻结结算直接受测；无未闭合审查发现。浏览器采用确定性机位/命中夹具，玩家实飞体验不在本次证据覆盖内。
