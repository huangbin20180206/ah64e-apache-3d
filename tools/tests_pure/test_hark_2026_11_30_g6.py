# -*- coding: utf-8 -*-
"""审核 g6 修复回归守护（2026-11-30，src/app/83~92 + build.mjs；审核清单 audit/83x92.md）"""
import re, subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SRC = ROOT / "src" / "app"


def _run(js):
    out = subprocess.run(["node", str(HERE / js)], capture_output=True, text=True,
                         timeout=60, encoding="utf-8")
    assert out.returncode == 0, out.stderr
    return out.stdout


def test_p0_storage_blocked_no_crash():
    o = _run("hark_g6_storage_throw.js")
    for k in ("makeArcade", "makeCampaign", "makeProgress"):
        assert (k + " OK") in o, o


def test_p0_crash_anim_not_hijack_new_wave():
    o = _run("hark_g6_crash_respawn.js")
    assert "crash 槽 on = [ false, false ]" in o
    assert "rotation.z(横滚)= 0.00" in o
    assert "坠毁黑烟 puff 数 = 0" in o


def test_resupply_once_and_no_fuel_out():
    o = _run("hark_g6_rtb.js")
    assert "resupplied 次数 = 1" in o
    assert "fuelOut" not in o


def test_damage_not_rounded():
    for n in ("84-samwar.js", "87-enemyair.js"):
        c = re.sub(r"//[^\n]*", "", (SRC / n).read_text(encoding="utf-8"))
        assert "Math.round(" not in c or "toFixed" in c or "* 100) / 100" in c


def test_build_uses_fileurltopath():
    b = (ROOT / "build.mjs").read_text(encoding="utf-8")
    assert "fileURLToPath" in b
