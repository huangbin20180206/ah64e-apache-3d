# 2026-12-14 单机生涯、无尽模式与横屏复核

本轮以 `main` 的 `0cde605f6679c6815789558448b7981f8322c1d3` 为基线。原提交的 [浏览器回归 49124555243](https://github.com/huangbin20180206/ah64e-apache-3d/actions/runs/49124555243) 已成功。历史视觉升级按 `git diff d9be6804..1c1be670 -- src` 核对了变更范围，另对照 `626870a` 及当前实现。下列行号均指本轮改后源码。历史截图保留在 `docs/evidence/director-upgrade-20261211/` 和 `docs/evidence/director-playability-2026-12-13/`。

## 发现与处理

**Critical** 本轮覆盖范围内没有确认的阻断性缺陷。存档错写、结算错误、画面恢复失败和触控遮挡列为 Important。

|等级|复现条件与影响|修复位置与验证|
|---|---|---|
|Important|在两个标签页先后修改同一生涯，旧页可能覆盖新战果。只读存储写入失败后也会读回旧值。试装权限消失后，失效装备仍占槽。|`src/app/98-career.js:162,179,228` 修改前同步，存储失败后保留内存副本，装备时清除失效项。`src/app/70-play.js:232` 依有效装备显示并禁用锁定项。内存降级只保本页，跨页同时写入仍非原子。|
|Important|带夜间协议进入训练后切回普通任务，或无尽续波，原来可能出现时段、倍率与战报不一致。|`src/app/98-career.js:259` 训练只豁免夜间协议。`src/app/70-mission.js:299,742,1251` 切换时重算本局快照并统一主题，结算沿用快照。`src/app/72-uibind.js:401` 阻止局内覆盖强制夜间。浏览器验证训练和普通任务分别为 ×1.30 和 ×1.56。|
|Important|带伤清波会恢复机体。燃油耗尽与清波同帧时，曾抢先记下一波和奖金。|`src/app/16-targets.js:423` 换波保留受损状态。`src/app/70-missiontick.js:122` 先检查损伤、超时和燃油。`src/app/89-resources.js:100` 预判不消费燃油。专项中第 4 波同帧耗尽，终局仍为第 4 波，无空投、奖金为零。|
|Important|选择后重复触发空投或操作旧波按钮，可能重复发放。点稍后决定后无入口。|`src/app/70-missiontick.js:160,203` 和 `src/app/70-hud.js:886,920` 校验本局待领波次、选项和按钮来源，消费一次并允许领取前收起再展开。测试覆盖 320×568、667×375、900×800。|
|Important|触发 WebGL 上下文丢失并恢复后再切换画质，旧目标可能产生 GL 错误 1282。|`src/app/70-app.js:31`、`src/app/30-world.js:587`、`src/app/40-post.js:435,449` 在丢失时释放旧附件，恢复后重建并重新绑定。见下表第 1 项。|
|Important|触屏打开普通关卡 2-1，起飞后切入第一人称，顶部信息遮住航向带，机务入口与返航重合，任务卡压住前进键。底部遥测曾与引导、消息及六个按钮相交。|`src/app/46-fpview.js:898`、`src/styles/product.css:617` 将航向带放入标题区，调整任务卡和按键，遥测与机位、机务分列底栏。`tools/tests/test_fpv_touch_layout.py:8` 验证两种尺寸的绘制像素、九个控件中心命中和遥测矩形。|
|Minor|同局先刷新波次、后刷新得分，结算会混淆两项纪录。连击回落后保档标签消失。战报折叠时难以看见差距。|`src/app/98-career.js:345,358` 分开累计并显示两项纪录。`src/app/83-arcade.js` 暴露本局峰值，`src/app/70-hud.js:860` 据此显示保档。`src/app/70-mission.js:888` 将三星差距和生涯配置放进可见摘要。|
|Minor|禁止返场时仍提示返场，补给时间与改装不符。|`src/app/70-hud.js:785,816`、`src/app/70-combat.js:493`、`src/app/70-mission.js:382,1134` 按模式和本局配置显示提示，补给后复位提醒。|

## 原始六项风险

|项目|复核结论及证据边界|
|---|---|
|1. 后处理与恢复|确认存在问题，恢复路径已修复。通过 `WEBGL_lose_context` 实际丢失并恢复两次，1.0 / 0.75 画质共 6 次检查均有绘制，帧缓冲完整，GL 错误为 0。`src/app/40-post.js:74,125,162,233,304` 在关键采样和合成处限制 HDR 与混合权重，超过 64 的亮度会饱和。中间模糊没有对每个采样逐点过滤。移动端精度、WebGL1 兼容性与长期显存增长需实机验证。|
|2. 第一人称|确认存在遮挡，已修复并核对 667×375、844×390 的截图。训练关不展示此导航，专项使用演练解锁的 2-1，未伪造 CSS 类。`src/app/46-fpview.js:606` 保留原俯冲相机逻辑。极端俯冲与视角切换的手感、低端 GPU 帧时需专项验证。|
|3. 音频|接口及音频图回归通过。`src/app/18-audio.js:111,158,473` 独立效果声混响不经过座舱低通，二参监听器默认 +Z，`src/app/70-start.js:193` 相机传 true 对应 −Z。双卷积峰值 CPU、前后左右实听需补测。|
|4. 难度和遮挡|调用契约通过。`src/app/70-start.js:280` 二参及碰撞沿用原值，仅明确提供非空增量且非碰撞时应用游戏倍率。`src/app/87-enemyair.js:463` 使用场景遮挡回调。已测损伤和部分自然任务，山脊临界位置的对称性与 3-1 至 5-2 无注入连续通关难度仍需验证。|
|5. 输入与动画|既有修复在测试覆盖范围内通过。`src/app/72-uibind.js:790,803` 保留源码切片签名，退出后按当前视角决定是否保留巡航，`finally` 清临时标记。`src/app/70-app.js:192` 取消旧帧回调再重启动画。延迟重复的原生事件、物理手柄和每帧连续重播的观感仍需实机验证。|
|6. 面板断点|原来的宽屏自动收起已由历史修复限制。`src/app/70-appmode.js:251,321` 在宽度 ≤600 或触屏游玩且 ≤820 时自动收起。844 宽不再因粗指针被强制收起，浏览器布局和机务入口通过。混合触控笔记本的真实指针切换未测。|

## 本地复现与证据

Windows，Node 24.14.0，Python 3.14.7，Playwright 1.62.0，Chromium 151.0.7922.34。执行 `npm.cmd run check`（含 `node build.mjs`、`node --check dist/app-check.mjs` 和两组检查器自测）与 `npm.cmd run test:pure`（`uv run --with pytest pytest -q tools/tests_pure`）。拓扑 0 违规，DOM 300 定义、258 引用、0 死引用，418 个顶层声明无重复，检查器 8/8、7/7，549 项纯测试通过，耗时 42.45 秒。未定义符号影子基线 72 项，仅作记录。

浏览器主批次由两个 `http.server.ThreadingHTTPServer` 实例分别在本机随机端口服务同一份 `dist/`。启动器使用 `uv run --offline --with playwright==1.62.0 --with pillow python`，每项按 `python tools/tests/test_<名称>.py` 执行，分别设置 `APACHE_TEST_PORT`、`APACHE_TEST_OUT`、`APACHE_PW_RESULT`。名称、退出码、耗时和文件哈希见 [regression.json](docs/evidence/career-fixes-2026-12-13/regression.json)。测试清单新增生涯、恢复和横屏专项。涉及演练存档、模拟时间或构造边界状态的用例仅证明相应路径。

任务准备专项首次因旧证据目录已有文件而在启动前退出，另用空目录及相同构建重跑。最终工作树的 21 项浏览器专项全过，任务准备 7 阶段通过且前后身份一致。`visual_identity` 仍校验新增绘制批次为 0。此处没有运行 `tools/run_tests.ps1` 的全量发布认证。提交前的 `dist/index.html` 含基线 Git SHA，提交后重建时该字段会变化。JS 产物 `dist/app-check.mjs` 另有独立摘要。

[生涯与无尽](docs/evidence/career-fixes-2026-12-13/summary.json) · [恢复检查](docs/evidence/career-fixes-2026-12-13/restore.json) · [横屏矩形](docs/evidence/career-fixes-2026-12-13/layout.json) · [起飞](docs/evidence/career-fixes-2026-12-13/takeoff.jpg) · [第一人称](docs/evidence/career-fixes-2026-12-13/fpv-667x375.png) · [操作截图](docs/evidence/career-fixes-2026-12-13/shot_fpv_fire.jpg)
