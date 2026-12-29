"""v8-g1 发布前复审：弱网/加载失败降级、音频请求超时重试、资源释放（node vm 真实求值源码）。"""
import json
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
DRIVE = ROOT / "tools" / "tests_pure" / "v8_g1_drive.mjs"
CASES = ["glb_retry_policy", "glb_fail_notify", "critical_slow_hint",
         "audio_fetch_timeout_retry", "apron_partial_load", "shahed_swap_dispose"]


@pytest.mark.parametrize("case", CASES)
def test_v8_g1_case(case):
    r = subprocess.run(["node", str(DRIVE), case], capture_output=True, text=True, encoding="utf-8", timeout=90)
    assert r.returncode == 0, r.stdout + r.stderr
    out = json.loads(r.stdout.strip().splitlines()[-1])
    assert out.get("case", case) == case or out.get("ok") is True
