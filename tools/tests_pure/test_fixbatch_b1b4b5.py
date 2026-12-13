# -*- coding: utf-8 -*-
# B1/B4/B5 小修复批次守护（源码级断言，无浏览器、可复现）：
#   B4：46-fpview / 88-enemyvis 逐帧·一次性视觉随机必须走确定性 rnd()，禁 Math.random；
#       46 对 00-utils 的 rnd 依赖必须进拓扑契约（88 已有则只核对）。
#   B5：70-combat _tickEnemyAir 必须消费敌机 fireEvent 并用 audio.playSfx('gun'/'flak')
#       按真实发射坐标发声（走现有距离衰减接口）；audio 须进 70-combat 契约依赖。
#   B1：地狱火/火箭发射初速继承载机速度投影——WeaponRig 私有方法（不新增跨文件
#       顶层符号），源为 HOST.fp 的 FPV 速度经机体四元数转世界系，非 FPV/无 HOST.fp
#       时为 0；初速写入 flying 记录；火箭为 ROCKET.V0+投影（V0 本身不动）。
import json
import re
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[2]
APP = REPO / "src" / "app"
DOC = REPO / "docs" / "module-contracts.md"


def _src(name):
    return (APP / name).read_text(encoding="utf-8")


def _contracts():
    s = DOC.read_text(encoding="utf-8")
    m = re.search(r"```json-contracts\s*(\{.*?\})\s*```", s, re.S)
    assert m, "契约块未找到"
    return json.loads(m.group(1))


# ---------- B4：确定性随机 ----------
def test_b4_no_math_random_in_fpview_enemyvis():
    for f in ("46-fpview.js", "88-enemyvis.js"):
        assert "Math.random" not in _src(f), f"{f} 仍有 Math.random，应改为 rnd()"


def test_b4_rnd_contract_46_and_88():
    c = _contracts()
    for f in ("46-fpview.js", "88-enemyvis.js"):
        deps = c[f]["depends"].get("00-utils.js", [])
        assert "rnd" in deps, f"{f} 契约缺 00-utils rnd 依赖"


# ---------- B5：敌机开火有声 ----------
def test_b5_enemy_fire_sound_wired():
    s = _src("70-combat.js")
    assert "fireEvent" in s, "70-combat 未消费敌机 fireEvent"
    assert "playSfx" in s and "'gun'" in s and "'flak'" in s, \
        "70-combat 未用 playSfx('gun'/'flak') 发声"
    # 真实发射坐标：必须透传事件自带 x/y/z，不得现编坐标
    assert re.search(r"\{\s*x\s*:\s*\w+\.x\s*,\s*y\s*:\s*\w+\.y\s*,\s*z\s*:\s*\w+\.z\s*\}", s), \
        "未透传 fireEvent 真实坐标"


def test_b5_audio_contract():
    c = _contracts()
    deps = c["70-combat.js"]["depends"].get("70-app.js", [])
    assert "audio" in deps, "70-combat 契约缺 70-app audio 依赖"


# ---------- B1：发射初速继承 ----------
def test_b1_carrier_boost_private_method():
    s = _src("65-weapons.js")
    assert re.search(r"_carrier\w*\s*\(\s*dir\s*\)", s), "缺少载机速度投影私有方法"
    assert "HOST.fp" in s, "未从 HOST.fp 取 FPV 速度"
    assert "quaternion" in s, "未按机体四元数转世界系"
    assert re.search(r"ROCKET\.V0\s*\+", s), "火箭未采用 ROCKET.V0+投影"


def test_b1_hf_initial_velocity_recorded():
    s = _src("65-weapons.js")
    m = re.search(r"this\.flying\.push\(\{([^}]*)\}\)", s)
    assert m and "v0" in m.group(1), "flying 记录未写入初速 v0"


def test_b1_no_new_top_level_symbol_and_v0_stable():
    s = _src("65-weapons.js")
    assert not re.search(r"^(const|let|function)\s+_carrier\w*", s, re.M), \
        "载机投影须为 WeaponRig 私有方法，不得新增顶层符号"
    assert "V0: 20" in _src("05-config.js"), "ROCKET.V0 基准被改动"
    assert "ROCKET.V0 =" not in s, "不得改写 ROCKET.V0 本身"
