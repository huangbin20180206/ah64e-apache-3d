"""默认 pytest 入口执行公开 Preview 无线电专项。"""
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]


def test_radio_preview_subtitles_and_build_exclude_voice_assets():
    result = subprocess.run(
        ["node", "tools/tests_pure/test_radio_preview.mjs"],
        cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=30,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    assert "无线电定向验证通过：" in result.stdout, result.stdout + result.stderr
