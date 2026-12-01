# -*- coding: utf-8 -*-
"""审核 g5 修复回归守护（2026-11-30，src/app/71~82 + template.html；审核清单 audit/71x82.md）"""
import json, re, subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SRC = ROOT / "src" / "app"


def _code(n):
    return re.sub(r"//[^\n]*", "", (SRC / n).read_text(encoding="utf-8"))


def _drive():
    out = subprocess.run(["node", str(HERE / "hark_g5_drive.js")],
                         capture_output=True, text=True, timeout=60, encoding="utf-8")
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout.strip().splitlines()[-1])


def test_p0_no_window_pointerup_trigger_release():
    c = _code("72-uibind.js")
    assert not re.search(r"window\.addEventListener\(\s*['\"]pointerup", c)
    assert "lostpointercapture" in c


def test_p0_arcade_on_m_not_a():
    c = _code("72-uibind.js")
    assert "key === 'm'" in c
    assert not re.search(r"key === 'a'\)\s*toggleArcade", c)
    assert "(M)" in (ROOT / "src" / "template.html").read_text(encoding="utf-8")


def test_fpv_x_no_rocket():
    assert "key === 'x' && !fpOn" in _code("72-uibind.js")


def test_cutscene_skip_ignores_repeat():
    assert "e.repeat" in _code("78-cinematic.js") and "e.repeat" in _code("82-cutscene.js")


def test_drive_weather_music_mobile():
    d = _drive()
    w, m, mo = d["weather"], d["music"], d["mobile"]
    assert w["stormPulses"] == 2 and w["thunder"]["cleared"] and w["thunder"]["immediateSfx"] == 0
    assert w["sandFade"]["endVis"] is False and w["dustMatrixWritten"]
    assert m["afterVictoryBattle"] == "battle" and m["victoryAutoAmbient"] == "ambient"
    assert m["catchupBeats"] <= 2 and m["noiseBuffers"] == 0   # 噪声 buffer 已缓存，后续不再新建
    assert mo["afterMovesNoTime"] is None and mo["heldStable"] and mo["rafLeft"] == 0
    assert mo["afterOneSecond"] < 14
