# -*- coding: utf-8 -*-
"""v6-g3：70 层帧循环/HUD/任务复位的效率与状态修复回归（node 真实求值为主）。

用例由 v6_g3_drive.js 从 src/app/70-*.js 切出真实函数体，在最小桩里运行：
复位跨局瞬态、NaN 兜底可恢复、作战帧入参零分配、座舱特效/FARP/航线面板稳态零 DOM 写、
照明弹按地面熄灭、屏外标签不写坐标。每个用例在 2146744 基线源码上均失败（已反向验证）。
"""
import re
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
DRIVE = Path(__file__).resolve().parent / "v6_g3_drive.js"
APP = ROOT / "src" / "app"

CASES = [
    "reset_transients",
    "nan_recover",
    "combat_scratch",
    "prep_ammo",
    "cockpit_fx",
    "farp_class",
    "sortie_nav",
    "flare_ground",
    "labels_offscreen",
]


@pytest.mark.parametrize("case", CASES)
def test_v6_g3_drive(case):
    r = subprocess.run(["node", str(DRIVE), case], cwd=ROOT, capture_output=True, text=True, timeout=60)
    assert r.returncode == 0, r.stderr or r.stdout


def rd(name):
    return (APP / name).read_text(encoding="utf-8")


def test_weapon_feedback_no_per_frame_key_concat():
    """F10：武器就绪态按字段比较，不再每帧拼 state|reason|action。"""
    h = rd("70-hud.js")
    body = h[h.index("function _tickWeaponFeedback()"):h.index("if (typeof HOST !== 'undefined') HOST.weaponFeedback")]
    assert "'|'" not in body
    assert "prev.state === r.state && prev.reason === r.reason && prev.action === r.action" in body


def test_session_shown_single_style_query():
    """F11：sessionUI 可见性判断每元素只查一次计算样式，暂停层结果复用。"""
    s = rd("70-sessionui.js")
    fn = s[s.index("function shown(node)"):s.index("const mission = () =>")]
    assert fn.count("getComputedStyle(") == 1
    sync = s[s.index("  function sync() {"):s.index("  function renderMessages()")]
    assert sync.count("shown(UI('pause-dialog'))") == 1


def test_loop_uses_nan_recovery_and_combat_helpers_hoisted():
    lp = rd("70-loop.js")
    assert "_recoverFlightNaN();" in lp
    cb = rd("70-combat.js")
    sam = cb[cb.index("function _tickSamwar"):cb.index("function _tickDamage")]
    # 帧函数体内不再定义闭包
    assert not re.search(r"=\s*\([^)]*\)\s*=>", sam), "._tickSamwar 不应在帧内新建箭头函数"
    assert "E.occluded = _swOccluded;" in sam
    assert "damageSys.update(C);" in cb and "HOST.threatFeedback.evaluate(I);" in cb
