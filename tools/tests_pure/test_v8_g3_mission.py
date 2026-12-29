"""v8-g3 发布前复审：倒计时取整、跨局瞬态/无线电清理、失败原因兜底、设施击毁计数、玩家文案统一为米。"""
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
APP = ROOT / "src" / "app"


def _drive():
    r = subprocess.run(["node", str(ROOT / "tools/tests_pure/v8_g3_drive.js")], capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout.strip())


def test_countdown_rounds_up_and_is_nan_safe():
    d = _drive()
    assert d["left"] == ["0:01", "1:00", "1:00", "0:00", "0:00", "0:00"]
    assert d["panelUsesLeft"] == 4, "四处剩余时间面板都应走向上取整"


def test_retry_clears_slowmo_flash_shake_and_radio_window():
    d = _drive()
    assert d["fx"] == [0, 0, 0]
    assert d["radio"] == [0, 0, 0, False], "上局无线电优先级窗口/字幕不得带进新局"


def test_unknown_fail_reason_falls_back_to_chinese():
    d = _drive()
    assert d["reasonFailed"] == "任务条件未达成"
    assert d["reasonConvoy"].startswith("车队完好度归零")


def test_facility_kill_refreshes_hud_and_replay():
    assert _drive()["hostSlots"]


def test_player_facing_text_uses_meters_consistent_with_config():
    cfg = (APP / "05-config.js").read_text(encoding="utf-8")
    u2m = float(re.search(r"const U2M = ([\d.]+);", cfg).group(1))
    tac = (APP / "10-tactical.js").read_text(encoding="utf-8")
    safe = float(re.search(r"LOWRADAR_SAFE_AGL:\s*([\d.]+)", tac).group(1))
    route = float(re.search(r"CONVOY_ROUTE:\s*([\d.]+)", tac).group(1))
    assert f"≤ {round(safe * u2m)} 米" in (APP / "70-mission.js").read_text(encoding="utf-8")
    assert f"约 {round(route * u2m / 10) * 10} 米" in (APP / "70-mission.js").read_text(encoding="utf-8")
    hud = (APP / "70-hud.js").read_text(encoding="utf-8")
    assert f"离地 ≤ {round(safe * u2m)} 米" in hud and "安全高度" in hud
    # 面向玩家的中文字符串里不再出现内部单位 "数字u"
    pat = re.compile(r"['`\"][^'`\"\n]*[\u4e00-\u9fff][^'`\"\n]*\d(?:\.\d+)?u(?![A-Za-z])[^'`\"\n]*['`\"]")
    for f in ("48-rescue.js", "70-combat.js", "70-hud.js", "70-mission.js", "91-levels.js"):
        lines = [ln for ln in (APP / f).read_text(encoding="utf-8").splitlines() if not ln.lstrip().startswith("//")]
        bad = [ln.strip()[:80] for ln in lines if pat.search(ln.split("//")[0] if "'" not in ln.split("//")[0][-1:] else ln)]
        assert not bad, (f, bad)
