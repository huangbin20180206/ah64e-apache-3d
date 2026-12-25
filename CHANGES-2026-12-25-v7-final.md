# 2026-12-25：v7-final——修复 v7-auto 自动化中发现的 3 个缺陷

基线：v7-merge（v6-postfix-20261225 = fbcae98 → v7-fix afb7d6c → v7-auto cherry-pick）。
不涉及 src/app/15-terrain.js（duneFarH 第 436–441 行原样保留）。未新增跨文件顶层符号，docs/module-contracts.md 不变。

## (a) 帮助抽屉内「再看 30 秒出动说明」后 Esc 关不掉（P1）

- 根因：#hint 已在 `HOST.dialogs` 栈顶；01-host 捕获阶段 keydown 先处理 Esc，调用 #hint 的 onClose（点击 #hint-close），
  该 click 被 73-keycard 的捕获 click 监听吞掉，且 `stopImmediatePropagation` 让说明卡自己的 Esc 处理器收不到。
- 修复（`src/app/73-keycard.js`）：用户主动「再看」（`showKeycard(id, true)`）时，说明卡以
  `HOST.dialogs.open(el, { onClose: _kcClose, initialFocus: box })` 入栈，入栈在 `box.focus()` 之前，
  对话框管理器因此把「再看」按钮记为回焦目标；`_kcClose` 出栈（`HOST.dialogs.close(el)`）。
  结果：第一次 Esc 只关说明卡，焦点回「再看」按钮，栈顶回到 #hint；第二次 Esc 关帮助抽屉，焦点回 #btn-help。
- 任务开场自动弹出（非 force）**不入栈**，保持 v6-g4 起的原行为（不回焦、不改栈、不影响 test_product_upgrade PU13）。

## (b) 说明卡 Tab 只剩一个停靠点（P2）

- 同一根因：01-host 的 Tab 圈定按 #hint 执行，把焦点挪到 #hint-close，说明卡再改焦到「开始行动」。
- 修复：说明卡入栈后 01-host 按说明卡圈定（`.kc-box` 本就 `tabindex=0`，与「开始行动」两个停靠点）；
  说明卡自己的 Tab 处理器在 `e.defaultPrevented`（01-host 已在边界处理并挪好焦点）时直接返回，不再二次切换。
  Tab / Shift+Tab 均在 `.kc-box ↔ .kc-dismiss` 间交替循环。

## (c) FARP 补满后仍悬停，提示条仍写「悬停 3 秒完成补给」（P2 观感）

- `src/app/89-resources.js`：`fast()` 零分配通道增加 `rtbLatch`（补给完成锁存，离开补给窗口才解除；`state()` 原已有）。
- `src/app/70-hud.js` `updateFarpHud`：距坪 <6u 且锁存时文案为「补给完成 · 油弹已满，可起飞」；
  离开补给窗口（升高 >RTB_ALT 或远离）后锁存解除，回到原「已抵达 FARP · 降落或悬停 N 秒完成补给」/「FARP 准备补给中」。

## (d) 合并后浏览器门禁暴露：巡航接管当帧按钮文案滞后（P2，顺带修）

- 现象：在 v7-merge 上首跑 `test_v7_sortie_farp` 时 U5a 失败——方向键接管当帧 `aria-pressed` 已复位为 false，
  按钮文案仍是「接管驾驶」（v7-auto 单独跑时通过，取决于 0.15s 面板节流与那一帧的相位，属时序偶发）。
- 修复（`src/app/70-sortie.js` `stopSortieCruise`）：断开时把面板节流计时 `sortie._uiT` 拨到 0.15，
  同帧 70-loop 随后调用的 `updateSortieNav` 立即重写文案；按钮点击断开则下一帧刷新。
- 复跑 U5a：接管当帧 `{'pressed': 'false', 'text': '航线巡航'}`，PASS。

## 测试

- `tools/tests/test_v7_focus_save.py`：说明卡 Tab/Esc 两项由「KNOWN-ISSUE 告警 + V7_STRICT_* 开关」改为**默认严格断言**
  （Tab 序列必须同时含 box 与 dismiss 且交替；说明卡位于对话框栈顶；第一次 Esc 关说明卡、抽屉仍开且回到栈顶；
  焦点回「再看」；第二次 Esc 关抽屉回 #btn-help）。开关已删除。
- `tools/tests/test_v7_sortie_farp.py`：补给完成后断言提示条显示且含「补给完成」、不含「悬停/秒完成补给」，再悬停 1.5s 不回退、不重复补给。
- 新增 `tools/tests_pure/v7_final_drive.mjs` + `tools/tests_pure/test_v7_final.py`（4 项）：
  真实 89-resources 状态机 + 真实 70-hud `updateFarpHud`（node vm 求值）完整走一遍「补给 → 补满后继续悬停 59 帧 → 升空离窗 → 落地」；
  说明卡入栈/出栈/Tab 让位的结构护栏；`fast()` 暴露 `rtbLatch`；巡航断开同帧刷新面板的结构护栏。
  反向验证：`V7_ROOT=../wt-v7-auto node tools/tests_pure/v7_final_drive.mjs farp_done_text` 对修复前的树失败
  （「补满后仍悬停不得提示悬停补给：已抵达 FARP · 降落或悬停 3 秒完成补给」）。
- 浏览器测试不新增（manifest 仍 125）。
