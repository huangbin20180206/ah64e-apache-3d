# -*- coding: utf-8 -*-
# 94-nightvision.js 纯逻辑回归（纯 pytest，无浏览器——专业夜视传感器）
# 断言纪律：关系断言为主（单调/边界/隔离/确定性），不锁死实现浮点细节；
# off 恒零与模式序列是精确断言（契约行为）。
import json
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
NODE = "node"
DRIVER = HERE / "nightvision_drive.js"


def _load() -> dict:
    r = subprocess.run([NODE, str(DRIVER)], capture_output=True, text=True,
                       timeout=60, cwd=str(HERE))
    assert r.returncode == 0, f"驱动失败: {r.stderr}"
    return json.loads(r.stdout)


def _in01(x):
    return 0.0 <= x <= 1.0


def test_modes_cycle():
    """模式循环：off → flir → whitehot → blackhot → off → flir。"""
    d = _load()
    assert d["cycle"] == ["off", "flir", "whitehot", "blackhot", "off", "flir"]


def test_setmode_illegal_clamps_off():
    """非法模式钳制为 off（大小写敏感，未知/非字符串一律 off）。"""
    d = _load()
    assert d["illegal"] == ["off"] * 5
    assert d["illegalFinal"] == "off"


def test_off_always_zero():
    """off 模式可发现性恒 0，update 不产热目标。"""
    d = _load()["off"]
    assert d["vis"] == 0
    assert d["n"] == 0
    assert d["mode"] == "off"


def test_temp_monotonic():
    """温度越高越可见：发动机 > 人体 > 冷机，且全在 0..1。"""
    hot, human, cold = _load()["temp"]
    assert all(map(_in01, (hot, human, cold)))
    assert hot > human > cold


def test_distance_attenuation():
    """距离越远越难发现；极远距离趋近 0。"""
    near, far, extreme = _load()["dist"]
    assert all(map(_in01, (near, far, extreme)))
    assert near > far > extreme
    assert extreme < 0.01


def test_ambient_effect():
    """环境亮度：白天不低于黑夜（微光夜视增益夜间仍可用）。"""
    day, night = _load()["ambient"]
    assert _in01(day) and _in01(night)
    assert day >= night


def test_weather_attenuation():
    """雨雾衰减：晴天 > 暴雨，晴天 > 浓雾。"""
    clear, rain, fog = _load()["weather"]
    assert all(map(_in01, (clear, rain, fog)))
    assert clear > rain and clear > fog


def test_cover_facing():
    """掩体遮挡降低发现性；hot 面朝向观察者更易发现。"""
    open_, covered, front, back = _load()["cover"]
    assert all(map(_in01, (open_, covered, front, back)))
    assert open_ > covered
    assert front > back


def test_nan_zero_guards():
    """0/NaN/缺参/Infinity 不抛异常，结果恒在 0..1。"""
    d = _load()["nan"]
    assert d["threw"] is False
    assert all(map(_in01, d["vals"]))


def test_reset_clears():
    """切 off 清热表；reset 回 off 且清空（模式切换无残留）。"""
    d = _load()["reset"]
    assert d["nBefore"] > 0       # 有热目标才谈得上"清残留"
    assert d["nAfterOff"] == 0
    assert d["nRefill"] > 0
    assert d["mode"] == "off" and d["n"] == 0


def test_snapshot_isolated():
    """state() 快照隔离：外部篡改不污染内部。"""
    d = _load()["snapshot"]
    assert d["modeAfter"] == d["modeBefore"] == "flir"
    assert d["nAfter"] == d["nBefore"] > 0
    assert d["heatAfter"] == d["heatBefore"]
    assert d["lenAfter"] == d["nBefore"]


def test_deterministic():
    """确定性：双实例同输入同输出；重复 update 热表一致（无随机源）。"""
    d = _load()["determin"]
    assert d["va"] == d["vb"]
    assert d["h1"] == d["h2"] and len(d["h1"]) > 0


def test_hotlist_ref_heat():
    """update 产热目标强度列表：对象引用 + heat，供材质/传感器显示消费。"""
    d = _load()["hotlist"]
    assert d["n"] > 0
    assert all(k == "number" for k in d["kinds"])
    assert d["inRange"] is True
    assert d["keepsRef"] is True
