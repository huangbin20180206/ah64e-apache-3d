# -*- coding: utf-8 -*-
"""审核 g4 修复回归守护（2026-11-30，src/app/70-*；审核清单 audit/70.md 与 83x92#9/#10）"""
import json, re, subprocess
from pathlib import Path
import pytest

HERE = Path(__file__).resolve().parent
SRC = HERE.parents[1] / "src" / "app"


def _code(n):
    return re.sub(r"//[^\n]*", "", (SRC / n).read_text(encoding="utf-8"))


def _drive(case):
    out = subprocess.run(["node", str(HERE / "hark_g4_drive.js"), case],
                         capture_output=True, text=True, timeout=60, encoding="utf-8")
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_p0_rescue_timeout_after_clear():
    r = _drive("rescue_timeout")
    assert r["phase"] == "failed" and r["reason"] == "timeout"


def test_p0_sead_damage_after_clear():
    r = _drive("sead_damage")
    assert r["phase"] == "failed" and r["reason"] == "damage"


def test_standard_paths():
    r = _drive("standard_complete_no_double")
    assert r["phase"] == "done" and r["done"] == 1 and r["fail"] == []
    r = _drive("standard_fail_paths")
    assert r == {"r1": "timeout", "r2": "ammo"}


def test_airsup_escape_fails_and_warns():
    r = _drive("airsup_escape")
    assert r["phase"] == "failed" and r["reason"] == "escaped"
    assert r["hints"] == 1 and r["betty"] == ["BANDIT EGRESSING"]
    r = _drive("airsup_wave_ok")
    assert r["phase"] == "active" and r["fail"] == []


def test_variant_gate_and_resupply_stats():
    r = _drive("variant_gate")
    assert r["active"]["refill"] == 0 and r["briefing"]["refill"] == 1
    r = _drive("resupply_base")
    assert r["gun0"] == 1800 and r["acc"] <= 100


def test_p0_next_key_gated():
    c = _code("70-play.js")
    assert "HOST.appMode" in c and "'done'" in c


def test_visibility_suspend_audio():
    assert "visibilitychange" in _code("70-loop.js")
