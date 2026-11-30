# -*- coding: utf-8 -*-
# 07-airflow 纯逻辑回归（无浏览器）：确定性阵风/低空气流模型。
# 断言纪律：期望写死、边界精确；被测对象本身不 mock，只注入确定性参数。
import json
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
NODE = "node"
DRIVER = HERE / "airflow_drive.js"


def drive(case: str) -> dict:
    r = subprocess.run(
        [NODE, str(DRIVER), case],
        capture_output=True, text=True, timeout=60, cwd=str(HERE),
        encoding="utf-8", errors="replace",
    )
    assert r.returncode == 0, f"{case} 驱动失败: {r.stderr}"
    return json.loads(r.stdout)[case]


def test_determinism():
    """同输入逐位相同；相邻时刻有变化；输出有界（|风|<10u/s）。"""
    out = drive("determinism")
    assert out["same"] is True
    assert out["diff"] is True
    assert out["bounded"] is True


def test_zero_intensity_off():
    """强度 0 完全关闭：三维风 + 阵风全零（训练/展示局语义）。"""
    out = drive("zero")
    assert out["allZero"] is True


def test_base_wind_alignment():
    """高空（50u）阵风弱：水平风向贴近基向（<0.35rad），风速贴近基准±40%。"""
    out = drive("base")
    assert out["angDiff"] < 0.35, out
    assert abs(out["hMag"] - 1.15) < 1.15 * 0.4, out
    assert out["gust"] < 0.35, out


def test_altitude_shaping():
    """近地阵风衰减（0.5u<8u）；高空阵风弱（45u<8u）；近地均值<高空均值。"""
    out = drive("altshape")
    assert out["gustLo"] < out["gustMid"], out
    assert out["gustHi"] < out["gustMid"], out
    assert out["meanLo"] < out["meanHi"], out


def test_canyon_boost():
    """峡谷内阵风增强；远离峡谷无增强（≈关闭值）。"""
    out = drive("canyon")
    assert out["on"] > out["off"], out
    assert abs(out["far"] - out["off"]) < 1e-9, out


def test_path_canyon():
    """折线峡谷按真实路径增强，关闭后恢复且不残留旧直线峡谷。"""
    out = drive("pathCanyon")
    assert out["offMatch"] is True, out


def test_output_reuse():
    """传 out 返回同一引用；缺省走内部复用对象；字段恰为 x/y/z/gust。"""
    out = drive("reuse")
    assert out["sameOut"] is True
    assert out["shared"] is True
    assert out["keys"] == "gust,x,y,z", out


def test_extreme_inputs_safe():
    """NaN/无穷/超大/错类型全部钳制为有限值，不抛错。"""
    out = drive("nan")
    assert out["a"] is True and out["b"] is True and out["c"] is True


def test_state_reset():
    """state 只读快照（篡改不影响内部）；reset 回到构造初值。"""
    out = drive("statereset")
    assert out["init"] == 1 and out["changed"] == 0.3
    assert out["snapshotSafe"] is True
    assert out["resetOk"] is True


def test_pure_matches_class():
    """纯函数与类同参逐位一致（误差 <1e-12）。"""
    out = drive("pure")
    assert out["dx"] < 1e-12 and out["dy"] < 1e-12
    assert out["dz"] < 1e-12 and out["dg"] < 1e-12


def test_source_hygiene():
    """无随机源（禁 Math.random/时钟）；零 THREE；零 DOM。"""
    out = drive("meta")
    assert out["noRandom"] is True
    assert out["noThree"] is True
    assert out["noDom"] is True
    assert out["hasClass"] is True and out["hasConstants"] is True
