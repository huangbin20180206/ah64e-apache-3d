# -*- coding: utf-8 -*-
"""v7-fix：v6 交接单遗留项回归（node 真实求值为主）。

用例由 v7_fix_drive.mjs 载入真实 src/app 源码（必要时配真实 three）运行：
① 18-audio 混音写盘 250ms 防抖 + pagehide/visibilitychange 立即落盘、读回不变；
② 05-config windVec 复用暂存数组、数值逐位不变、调用方全部当场读取；
③ 01-host 对话框关闭后还原 aria-modal / 兜底 tabindex（含非栈顶关闭）；
④ 70-killcam 结束约 0.35s 平滑回切，复位/重试/离开游戏立即结束不残留；
⑦ 79-weather 雨丝随画质 effects 缩放（0.75 档 198），切档无闪烁、只上传活跃前缀。
每个用例对基线 fbcae98（V7_ROOT=../wt-v6）运行均失败（已反向验证，见 work/v7/fix.md）。
"""
import json
import subprocess
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DRIVE = HERE / "v7_fix_drive.mjs"


def drive(case):
    r = subprocess.run(["node", str(DRIVE), case], cwd=ROOT, capture_output=True, text=True,
                       encoding="utf-8", errors="replace", timeout=90)
    assert r.returncode == 0, r.stderr or r.stdout
    return json.loads(r.stdout)


def test_audio_mix_debounced_and_flushed_on_hide():
    r = drive("audio_mix_debounce")
    assert r["writes"] == 4
    assert r["mix"] == {"effects": 0.33, "ambient": 0.4, "music": 1, "voice": 0.71}


def test_wind_vec_reuses_scratch_and_callers_read_immediately():
    r = drive("wind_vec_reuse")
    assert r["calls"] >= 5


def test_dialogs_restore_aria_modal_and_tabindex():
    assert drive("dialogs_restore_attrs")["ok"] is True


def test_killcam_blends_back_and_reset_ends_immediately():
    r = drive("killcam_blend")
    assert 0.3 <= r["blendSec"] <= 0.42
    assert r["maxStep"] < r["hardCut"] * 0.2


def test_rain_pool_scales_with_quality():
    r = drive("rain_quality_scale")
    assert r == {"low": 198, "high": 360}


def rd(name):
    return (ROOT / "src" / "app" / name).read_text(encoding="utf-8")


def test_set_mix_no_sync_write_and_reset_path_covers_blend():
    au = rd("18-audio.js")
    body = au[au.index("  setMix(channel, value) {"):au.index("  _scheduleMixSave() {")]
    assert "localStorage.setItem" not in body, "setMix 本身不得同步写盘"
    assert "this._scheduleMixSave();" in body
    ms = rd("70-mission.js")
    assert "if (kc && (kc.on || kc.blending) && kc.end) kc.end();" in ms
    kc = rd("70-killcam.js")
    # 跳过键/点击走过渡，复位/回放走 killcamEnd 立即结束
    assert kc.count("_kcFinish(); } }, true);") == 2
    assert "killcamEnd();" in rd("70-replay.js")
