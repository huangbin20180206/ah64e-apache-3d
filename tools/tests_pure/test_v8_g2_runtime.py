"""v8-g2 武器 / 告警 / FPV / 操控 / 后处理回归：经 v8_g2_drive.mjs 真实执行源码（node vm + three），无 GPU。

反向验证：`V8G2_ROOT=<v7-merge 工作树> node tools/tests_pure/v8_g2_drive.mjs` 在基线源码上运行，
本文件除“行为不变”的对照断言外全部失败（数值见 work/v8/g2-audit.md）。
"""
import json
import os
import subprocess
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent


@pytest.fixture(scope="module")
def out():
    run = subprocess.run(["node", str(HERE / "v8_g2_drive.mjs")], capture_output=True,
                         text=True, encoding="utf-8", timeout=90, env=dict(os.environ))
    assert run.returncode == 0, run.stderr
    data = json.loads(run.stdout)
    for k, v in data.items():
        assert not (isinstance(v, dict) and "error" in v), (k, v)
    return data


# ---------- 65-weapons ----------
def test_shock_ring_sits_on_local_ground(out):
    s = out["shock"]
    # 地面 20：旧实现贴地环 y = 20.2·0.25 ≈ 5（埋在地下 15u），现贴地 +0.06
    assert s["high3"][0] == pytest.approx(20.06, abs=1e-6)
    assert s["high2"][0] == pytest.approx(20.06, abs=1e-6)
    assert s["high3"][1] == pytest.approx(20.75, abs=1e-6)   # 凝结环原本就按爆心 y，不变
    # 平地与空爆：与旧公式逐位相同
    assert s["flat3"] == pytest.approx([0.06, 0.75])
    assert s["flatAir"][0] == pytest.approx(2.0)


def test_projectile_puff_options_are_shared_constants(out):
    p = out["puffAlloc"]
    assert p["calls"] > 300                 # 6 枚火箭 + 2 枚地狱火 30 帧确实吐了大量烟团
    assert p["distinct"] <= 4               # 旧实现每次调用一个新对象（distinct == calls）
    assert p["frozen"] is True              # 共享对象冻结，防止 _puff 以后改写选项污染
    assert p["sightCalls"] == 60
    assert p["sightDistinct"] == 1          # 地狱火导引视线终点复用同一 scratch


def test_reload_resets_rotation_and_fire_timers(out):
    r = out["reload"]
    a = r["after"]
    assert (a["hfIdx"], a["rkSide"]) == (0, 0)
    assert a["gt"] == 0 and a["rkT"] == 0   # 残留正计时清零：新一轮首发不被推迟
    assert a["gunAmmo"] == 1200 and a["hfVisible"] == 8
    assert r["keepNeg"] == {"gt": -0.02, "rkT": -0.03}   # 负计时保持（与 update 的 min(_,0) 同语义）


# ---------- 47-betty ----------
def test_betty_ammo_base_follows_sortie_load(out):
    b = out["bettyAmmo"]
    assert b["lim"]["max"] == 600 + 19 + 8
    assert b["lim"]["spoken"] == []         # 余 34.8%：旧实现按 1246 算成 17.5% 误报 AMMO
    assert b["limLow"]["spoken"] == ["AMMO"]
    assert b["pre"]["max"] == 1246          # 未激活回落满载
    assert b["prep"]["max"] == 1246         # 准备型仍以准备快照为准


def test_betty_altitude_ignores_teleport(out):
    t = out["bettyTeleport"]
    assert t["jump"] == []                  # 单帧 14→2 是复位/落位，不是下降
    assert t["fall"] == ["ALTITUDE"]        # 真实低空下降仍告警


# ---------- 46-fpview ----------
def test_fpv_ammo_low_threshold_uses_sortie_base(out):
    f = out["fpAmmo"]
    warn = "var(--warn)"
    # 受限弹药 600/19/8：200 发（33%）与 5 枚（26%）不标红，地狱火 1/8 标红
    assert f["limited"] == [["200", ""], ["5", ""], ["1", warn]]
    # 无制导挂载：地狱火未挂载（基数 0）不标红；火箭基数 46 → 8 枚（17%）标红
    assert f["unguided"] == [["1200", ""], ["8", warn], ["0", ""]]
    # 无任务：回落满载 1200/38/8（旧语义）
    assert f["show"] == [["199", warn], ["38", ""], ["8", ""]]


# ---------- 50-controls ----------
def test_wheel_delta_mode_normalized(out):
    w = out["wheel"]
    assert w["px100"]["ratio"] == pytest.approx(1.1162780704588713, rel=1e-12)   # 像素模式不变
    assert w["line3"]["ratio"] > 1.1        # 行模式一格 ≈ 像素模式一格（旧 1.0033）
    assert w["page1"]["ratio"] < 0.9
    assert w["nan"]["finite"] and w["nan"]["ratio"] == 1   # 异常增量不把 tDist 写成 NaN


# ---------- 40-post ----------
def test_quality_switch_sizes_rebuilt_scene_target(out):
    seq = out["postQuality"]
    for st in seq:
        assert (st["w"], st["h"]) == (640, 360), st      # 旧实现切到 0.75 档留 2×2 占位
        assert st["depth"] == (st["q"] >= 1)
        if st["depth"]:
            assert st["depthW"] == 640
        assert st["dof"] == (st["q"] >= 1)
        assert st["ao"] == (st["q"] >= 1.5)              # 各档资源开关与 QUALITY_PRESETS 一致


# ---------- 62-detailparts ----------
def test_detail_parts_hidden_when_tier_lowered_mid_load(out):
    d = out["detail"]
    assert d["loaded"] == 2
    assert d["midVisible"] == [False]       # 旧实现：加载途中切低档，已到件一直可见到全部加载完
    assert d["endVisible"] == [False, False]
