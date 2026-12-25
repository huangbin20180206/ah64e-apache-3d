# -*- coding: utf-8 -*-
"""v7-final：修复 v7-auto 发现的 3 个缺陷的纯回归。

(c) FARP 补满后仍在坪上悬停：真实 89-resources 状态机 + 真实 70-hud updateFarpHud（node vm 求值），
    提示条写「补给完成」而非「悬停 3 秒完成补给」；离开补给窗口后恢复原提示。对修复前的树（V7_ROOT 指向
    wt-v7-auto / fbcae98）运行该用例失败（已反向验证）。
(a)(b) 说明卡入 HOST.dialogs 栈：行为由浏览器测试 tools/tests/test_v7_focus_save.py 严格断言；
    此处只做结构护栏，防止回退到不入栈的旧实现。
"""
import json
import re
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DRIVE = HERE / "v7_final_drive.mjs"


def drive(case):
    r = subprocess.run(["node", str(DRIVE), case], cwd=ROOT, capture_output=True, text=True,
                       encoding="utf-8", errors="replace", timeout=60)
    assert r.returncode == 0, r.stderr or r.stdout
    return json.loads(r.stdout)


def test_farp_hud_says_done_after_resupply_while_hovering():
    r = drive("farp_done_text")
    assert "补给完成" in r["doneText"] and "悬停" not in r["doneText"]
    assert r["afterFrames"] > 40
    assert "悬停 3 秒完成补给" in r["leftTxt"]


def test_keycard_joins_dialog_stack_when_reopened_from_help():
    src = (ROOT / "src/app/73-keycard.js").read_text(encoding="utf-8")
    show = src[src.index("function showKeycard("):src.index("// 阅读与滚动保留原生行为")]
    # 入栈：onClose 指向 _kcClose，初始焦点为滚动区；且在 box.focus 之前入栈（回焦目标记为「再看」按钮）
    m = re.search(r"HOST\.dialogs\.open\(el, \{ onClose: _kcClose, initialFocus: box \}\)", show)
    assert m, "说明卡应以 onClose=_kcClose 入 HOST.dialogs 栈"
    assert show.index("HOST.dialogs.open(el") < show.index("box.focus({ preventScroll: true })")
    assert "if (force && HOST.dialogs)" in show, "只在用户主动「再看」时入栈，开场自动弹出保持原行为"
    close = src[src.index("function _kcClose()"):src.index("function showKeycard(")]
    assert "HOST.dialogs.close(el)" in close, "关闭说明卡须出栈"
    # 滚动区保持可 Tab（tabindex=0），说明卡 Tab 处理器在 01-host 已处理边界时不二次切换
    assert "box.tabIndex = 0;" in show
    keyh = src[src.index("// 阅读与滚动保留原生行为"):]
    tab = keyh[keyh.index("if (e.key === 'Tab')"):]
    assert tab.index("if (e.defaultPrevented) return;") < tab.index("e.preventDefault();")


def test_resources_fast_exposes_rtb_latch():
    src = (ROOT / "src/app/89-resources.js").read_text(encoding="utf-8")
    fast = src[src.index("  fast() {"):src.index("  state() {")]
    assert "rtbLatch: false" in fast and "c.rtbLatch = this._rtbLatch" in fast


def test_sortie_stop_refreshes_panel_same_frame():
    # 断开巡航当帧强制航线面板刷新：70-loop 先 updateSortieCruise、后 updateSortieNav（同帧），
    # stopSortieCruise 把节流计时拨到阈值，按钮文案与 aria-pressed 同帧复位
    src = (ROOT / "src/app/70-sortie.js").read_text(encoding="utf-8")
    stop = src[src.index("function stopSortieCruise("):src.index("function resetSortie(")]
    assert "sortie._uiT = 0.15;" in stop
    nav = src[src.index("function updateSortieNav("):]
    assert "sortie._uiT += dt; if (sortie._uiT < .15) return;" in nav
    loop = (ROOT / "src/app/70-loop.js").read_text(encoding="utf-8")
    assert loop.index("updateSortieCruise(dt)") < loop.index("updateSortieNav(dt)")
