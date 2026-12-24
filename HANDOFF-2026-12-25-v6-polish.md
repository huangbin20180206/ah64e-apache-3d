# AI 代码复核交接单：v6 画质 / 物理逻辑 / 交互 / 执行效率提升

> 交接对象：其它 AI、独立代码审查者、需要复现本轮验收的开发者
> 仓库：https://github.com/huangbin20180206/ah64e-apache-3d
> 基线：`origin/main` **2146744**（2026-12-24 23:38 +0800）
> 本轮分支：`v6-polish-20261224`（5 个提交，未推送；以 `git log 2146744..HEAD` 为准）
> 范围：不加新玩法、不加新关卡；只做画质、物理/游戏逻辑、交互体验、执行效率四类提升与缺陷修复。

## 1. 结论速览

| 组 | 文件范围 | 发现（P0/P1/P2） | 已实施 | 新增测试 |
|---|---|---|---|---|
| g1 | 00–35 场景/地形/水面/阴影 | 0 / 5 / 10 | 8 | `test_v6_g1_polish.py`（9） |
| g2 | 40–69 后处理/飞行/武器/告警 | 0 / 11 / 13 | 13 项（覆盖 18 处） | `test_v6_g2_runtime.py`（19） |
| g3 | 70-* 主循环/HUD/任务状态 | 2 / 4 / 11 | 12 | `test_v6_g3_loop_hud.py`（12） |
| g4 | 71–99 + template 交互/敌方 AI/天气/存档 | 0 / 11 / 10 | 14 | `test_v6_g4_polish.py`（9） |
| 合计 | 44 文件 +2332/−255（含文档与测试） | 2 / 31 / 44 | 47 | 49 |

新增测试大多在 node vm 中真实求值 `src/app/*.js` 切出的函数（g2 用真实 three），并在基线 2146744 上验证过“修复前失败、修复后通过”。

## 2. 提交

```text
5955a0e fix(v6-g1)：场景画质与执行效率
0d38971 v6-g2：物理/火控逻辑修正与热路径零分配
d7b0781 v6-g2：补变更记录并整理地狱火导引注释
fee76c1 v6-g3：70 层任务复位跨局瞬态、NaN 兜底可恢复、照明弹按地面熄灭；HUD 稳态零 DOM 写
5459745 修复：v6-g4 SAM 幽灵锁定、配乐胜利回落、敌机朝向与坠毁触地、雨丝矩阵、焦点、触屏死区、坏档备份
（另有本交接单与 docs/v6 附录提交）
```

各组变更记录：`CHANGES-2026-12-24-v6-g1.md`、`-v6-g2-physics-efficiency.md`、`-v6-g3-loop-hud.md`、`-v6-g4-ui-ai-weather.md`。

## 3. 合并后门禁（Linux 沙箱，Node + Python）

| 门禁 | 结果 |
|---|---|
| `node build.mjs` | 通过；id 契约 template 326 / 引用 276 / 死引用 0；顶层声明 476，0 重名 |
| `node --check dist/app-check.mjs` | 通过 |
| `node tools/check_topology_selftest.mjs` | 8/8 |
| `node tools/check_undefined_selftest.mjs` | 7/7，影子基线 96（与基线相同） |
| `node tools/check_manifest.mjs` | 122 项 1:1（新测试均为纯测试，不入浏览器清单） |
| `pytest tools/tests_pure` | **719 passed**（基线 670，+49） |
| 122 项浏览器门禁 `npm run test:browser` | **未跑**：沙箱无 GPU（SwiftShader），需在 Windows GPU 机上执行 |

四组补丁按 g1→g2→g3→g4 顺序 `git am -3` 无冲突。

## 4. 审查重点（请优先看）

1. **g3 F2 NaN 兜底**（`70-loop.js` `_recoverFlightNaN()`）：检测扩展到 pitch/roll/userAlt 并复位相机目标缓存；确认没有遗漏会被写成 NaN 的其它缓存。
2. **g3 F1 复位拆分**（`70-mission.js` `resetScenarioState` → `_resetScenarioThreats()` / `_resetScenarioTransientFx()`）：函数体 1238 字符（测试上限 1400）；确认复位顺序与 `HOST.killcam.end()` 调用时机。
3. **g2 帧率无关收敛**（`46-fpview.js`、`65-weapons.js` 地狱火加速/导引）：60fps 下与原值一致；请审查指数收敛公式。
4. **g2 提前量环弹速**：IHADSS 由写死 260 改为共用 `rig.gunVel`（355），手感变化明显，需人工确认。
5. **g1 阴影光空间纹素对齐**（`32-envpreset.js`）与湖面逐像素波浪法线（`30-world.js` onBeforeCompile）。
6. **g4 SAM 幽灵锁定**（`84-samwar.js`）：发射位被毁后重新选位或回待机。
7. **g4 敌机朝向**（`88-enemyvis.js`）：旋转顺序改为先偏航后俯仰（`YXZ` 语义）。
8. 已有测试唯一调整：`test_v5_drone_wiring.py` 一条字面量断言改为等价正则（入参改为复用对象赋值），强度未放宽。

## 5. 未实施（留待下一轮）

- 40-post 辉光模糊核权重每趟亮度损失约 9%（4 级后约 47%）：改正会改变辉光范围与亮度，需 GPU 目视调参。
- 40-post 最终输出加抖动以消除天空渐变色带（g1 提出）。
- 18-audio `setMix` 每次 input 写 localStorage，建议 250ms 防抖 + pagehide 立即写盘。
- 05-config `windVec` 每帧新建数组；击毁特写结束硬切回原视角（需改 50-controls）。
- 79 雨丝数量随画质缩放（需调整已有测试断言，本轮未放宽）。
- 雷达 12Hz 重绘闭包、FPV 未锁定时模式徽标每帧拼字符串、无线电首句总是第 2 条（收益小）。
- 早前遗留：对话框关闭后 `aria-modal` 未撤；`assets/targets/tank.glb` 来源待核实（发行阻塞）。

## 6. 人工 / GPU 验收清单（合并版）

画质
1. 湖面低空悬停（正午、黄昏）：波浪明暗随浪起伏，浮台周围无规整亮环，远处不闪烁。
2. 沙漠 20–40u 绕圈：外圈沙丘缓降，无“切面墙”。
3. 战役 2-1 后任一关离地 2–6u 慢移：机体阴影边缘稳定；爬升到 20u 以上阴影不截断。
4. 战区低空 3–10u：地面有细节、无明显平铺，夜间/黄昏色调正常。
5. 暴雨天平视/俯视/仰视：可见斜落细长雨丝。
6. 敌直升机东西向飞、爬升下降：机头俯仰跟随航向；无人机俯冲机头下压；山地击落残骸在地面爆炸。

物理与逻辑
7. 高地快速降到离地 4u 内：听到 ALTITUDE；2-1 等带任务准备的关卡弹药低于 20%：听到 AMMO。
8. FPV 锁定横飞无人机压提前量环连射：命中率明显提高。
9. 高地低空齐射火箭打卡车/油桶：飞向目标，飞溅尘贴地。
10. 被 SAM 发射后立刻摧毁该发射位：无长时间空告警；有其它发射位时能再次锁定发射。
11. 夜间起伏地形从山坡上方投照明弹：落地附近熄灭。
12. FPV 受伤出现裂纹后重试：新局无裂纹、无红闪；`localStorage.ah64_killcam='all'` 击毁时立即重试，简报无黑边/慢动作。
13. 30fps 与 144fps 下体验 FPV 手感一致。

交互
14. 图鉴内反复 Tab 只在两处循环；成就、“再看出动说明”按 Esc 关闭后焦点回到原按钮。
15. 手机真机悬停只左右推右摇杆：高度基本不变。
16. 通关后 1 秒内重开：战斗鼓点持续。
17. DevTools 把存档改成 `{"schema_version":9}` 后刷新：提示已另存备份；通关后 `ah64_progress_unreadable` 仍为原内容。
18. 航线巡航接通后用方向键接管：按钮立即复位；FARP 补给进度条到 100% 后隐藏；部件标签移出/移回画面正常。

效率
19. 草地贴地 5 秒后升空：压痕约 5 秒消失（原来每帧上传 4MB 贴图且永不停止）。
20. GPU 机 Chrome Performance 录 30 秒战役交战：GC 次数与样式重算次数不高于基线；中低端手机战役关帧时间无明显上升（战区地面多 2 次采样、湖面每像素约 24 次 sin）。
21. 全量 122 项浏览器门禁在合并后 SHA 上通过。

## 7. 复现

```bash
git fetch origin && git checkout -b v6-review 2146744
git am ah64e-v6-polish-2026-12-25.patch
node build.mjs && node --check dist/app-check.mjs
node tools/check_topology_selftest.mjs && node tools/check_undefined_selftest.mjs && node tools/check_manifest.mjs
python -m pytest -q tools/tests_pure        # 期望 719 passed
npm run test:browser                        # Windows GPU 机，122 项
```

## 附录：各组详细报告

各组审核明细（文件:行号、证据、实现方案、风险）见下列附录原文。

- `docs/v6/g1-report.md` / `docs/v6/g1-audit.md`
- `docs/v6/g2-report.md` / `docs/v6/g2-audit.md`
- `docs/v6/g3-report.md` / `docs/v6/g3-audit.md`
- `docs/v6/g4-report.md` / `docs/v6/g4-audit.md`
