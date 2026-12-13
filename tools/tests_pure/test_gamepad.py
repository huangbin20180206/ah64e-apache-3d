# -*- coding: utf-8 -*-
# 95-gamepad.js 纯逻辑回归（纯 pytest，无浏览器）
# 断言纪律：期望值全部写死（边界精确、布尔硬断言）；只注入快照，不 mock 被测本身。
import json
import subprocess
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
NODE = "node"
DRIVER = HERE / "gamepad_drive.js"


def drive(case: str) -> dict:
    r = subprocess.run(
        [NODE, str(DRIVER), case],
        capture_output=True, text=True, timeout=60, cwd=str(HERE),
    )
    assert r.returncode == 0, f"{case} 驱动失败: {r.stderr}"
    return json.loads(r.stdout)


def test_center_zero():
    """中心：全零快照 → 零轴值、零意图、已连接、held 全假。"""
    out = drive("center")
    assert out["connected"] is True
    assert out["moveX"] == 0 and out["moveY"] == 0
    assert out["viewX"] == 0 and out["viewY"] == 0
    assert out["lt"] == 0 and out["rt"] == 0 and out["collective"] == 0
    assert out["intents"] == []
    assert out["heldCannon"] is False and out["heldRocket"] is False


def test_deadzone_small():
    """死区：0.05 级小偏移 → 全部归零。"""
    out = drive("deadzone")
    assert out["moveX"] == 0 and out["moveY"] == 0
    assert out["viewX"] == 0 and out["viewY"] == 0


def test_radial_deadzone():
    """径向死区：模 0.1188<0.12 归零；单轴 0.11<0.12 同样归零（锁径向实现）。"""
    out = drive("radial")
    assert out["moveX"] == 0 and out["moveY"] == 0
    assert out["singleX"] == 0


def test_direction_sign():
    """方向：右满偏 moveX=1；前推(axes -1) moveY=+1；后拉=-1；右杆右偏 viewX=1。"""
    out = drive("direction")
    assert out["rightX"] == 1 and out["rightY"] == 0
    assert out["fwdY"] == 1
    assert out["backY"] == -1
    assert out["lookX"] == 1 and out["lookY"] == 0


def test_curve_damps_mid():
    """指数曲线：半行程输出 < 线性重缩放 0.4318，且落在 (0.2, 0.35) 内。"""
    out = drive("curve")
    assert out["mag"] < out["linear"]
    assert abs(out["linear"] - 0.4318) < 0.001
    assert 0.2 < out["mag"] < 0.35


def test_edge_no_repeat():
    """边沿：按住 A 只发一次，松开再按发第二次；X 按住 held 常真但意图不重复。"""
    out = drive("edge")
    assert out["first"] == ["takeoff"]
    assert out["second"] == []
    assert out["onRelease"] == []
    assert out["third"] == ["takeoff"]
    assert out["xFirst"] == ["cannon"]
    assert out["xHeld1"] is True
    assert out["xSecond"] == []
    assert out["xHeld2"] is True


def test_action_mapping():
    """动作映射：各键 → 固定意图令牌。"""
    out = drive("mapping")
    assert out["A"] == ["takeoff"]
    assert out["B"] == ["back"]
    assert out["X"] == ["cannon"]
    assert out["Y"] == ["rocket"]
    assert out["RB"] == ["hellfire"]
    assert out["LB"] == ["flare"]
    assert out["START"] == ["sensor"]


def test_trigger_analog_and_edge():
    """扳机：LT 模拟量 0.8 + pressed + 边沿一次；RT-LT=collective 0.7。"""
    out = drive("trigger")
    assert out["lt"] == 0.8
    assert out["ltPressed"] is True
    assert out["first"] == ["triggerL"]
    assert out["second"] == []
    assert out["lt2"] == 0.3 and out["rt2"] == 1.0
    assert abs(out["collective"] - 0.7) < 1e-9


def test_disconnect_clears():
    """断开：poll([]) → 失连、零轴、held 清、零意图；重连 A 可再触发。"""
    out = drive("disconnect")
    assert out["connected"] is False
    assert out["moveX"] == 0
    assert out["heldCannon"] is False
    assert out["intents"] == []
    assert out["heldReIntents"] == [] and out["releasedIntents"] == []
    assert out["reConnected"] is True
    assert out["reIntents"] == ["takeoff"]


def test_reset_semantics():
    """reset：按住中复位全清；复位后 A 必须松开再按才触发。"""
    out = drive("reset")
    assert out["connected"] is False
    assert out["heldCannon"] is False
    assert out["moveX"] == 0
    assert out["reHeldIntents"] == [] and out["reReleaseIntents"] == []
    assert out["reIntents"] == ["takeoff"]


def test_sensitivity_limits():
    """灵敏度：2x 放大半行程；下限钳 0.5；NaN 忽略；上限钳 2。"""
    out = drive("sens")
    assert out["half2"] > out["half1"]
    assert abs(out["half2"] - min(1.0, out["half1"] * 2)) < 5e-4  # 4 位量化舍入上限 1.5e-4
    assert out["s1"] == {"move": 0.5, "view": 0.5}
    assert out["s2"] == {"move": 0.5, "view": 0.5}
    assert out["s3"] == {"move": 2, "view": 2}


def test_illegal_never_throws():
    """非法输入：永不抛错、形状稳定、意图为空、超界钳入 [-1,1]。"""
    out = drive("illegal")
    assert out["threw"] is None
    assert out["allShaped"] is True
    assert out["allEmptyIntents"] is True
    for k in ("moveX", "moveY", "viewX", "viewY"):
        assert -1 <= out["clamped"][k] <= 1


def test_rumble_fallback():
    """震动：无执行器回 false 不抛；注入 true 走 true；注入抛错吞掉回 false。"""
    out = drive("rumble")
    assert out.get("threw") is None
    assert out["r1"] is False
    assert out["r2"] is True
    assert out["r3"] is False


def assert_rearm_neutral(out):
    assert out["connected"] is True
    assert out["intents"] == []
    assert out["held"] == {"cannon": False, "rocket": False}
    assert out["axes"] == {
        "moveX": 0, "moveY": 0, "viewX": 0, "viewY": 0,
        "lt": 0, "rt": 0, "collective": 0,
    }


def test_rearm_suppresses_continuous_input():
    """复位和断连后，即使继续按住武器并偏杆，持续输出也必须中性。"""
    for case in drive("rearm_continuous"):
        for key in ("blocked", "repeated", "state"):
            assert_rearm_neutral(case[key])


def test_rearm_requires_both_sticks_centered():
    """四根轴逐个留偏均不能重新武装；死区内回中后接收新输入。"""
    for case in drive("rearm_axes"):
        for key in ("blocked", "stillBlocked", "centered"):
            assert_rearm_neutral(case[key])
        assert case["resumed"]["intents"] == ["takeoff"]
        assert any(value != 0 for value in case["resumed"]["axes"].values())


def test_rearm_requires_every_button_released():
    """未映射标准按钮和半压扳机也必须先释放，不能重新武装后串入武器。"""
    for case in drive("rearm_buttons"):
        assert_rearm_neutral(case["blocked"])
        assert_rearm_neutral(case["stillBlocked"])
        if not case.get("partialTrigger"):
            assert_rearm_neutral(case["released"])
            assert case["resumed"]["intents"] == ["cannon"]
            assert case["resumed"]["held"]["cannon"] is True


def test_rearm_snapshots_remain_isolated():
    """poll/sample/state 的嵌套快照不能反向修改模型，输入也不保留引用。"""
    out = drive("rearm_isolation")
    assert_rearm_neutral(out["state"])
    assert out["state"]["pressed"]["a"] is False
    assert out["state"]["pressed"]["b"] is False
    assert out["state"]["sens"] == {"move": 1, "view": 1}
    assert out["active"]["axes"] == out["returnedAxes"]
    assert out["active"]["held"] == {"cannon": True, "rocket": True}


if __name__ == "__main__":
    import sys
    sys.exit(pytest.main([__file__, "-v"]))
