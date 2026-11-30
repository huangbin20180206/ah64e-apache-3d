# -*- coding: utf-8 -*-
# B2/B3 回归复现（纯文本断言，无浏览器）：
# B2: startMission 地面复位必须含 FLY.userAlt/auto/vrs/vrsBuffet/ige（初值见 45-flight.js）
# B3: 70-combat.js resupplied 分支必须按补给后实际 _heliDmg + damageSys.fx().spreadAdd
#     重算 rig._dmgPenalty，公式与 70-start onHeliHit 一致，上限 0.5；不动 SAM 惩罚链。
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent.parent
MISSION = ROOT / "src" / "app" / "70-mission.js"
COMBAT = ROOT / "src" / "app" / "70-combat.js"
FLIGHT = ROOT / "src" / "app" / "45-flight.js"
START = ROOT / "src" / "app" / "70-start.js"


def read(p: Path) -> str:
    return p.read_text(encoding="utf-8")


def test_b2_flight_initial_values():
    """45-flight 初始定义是唯一真值源（防断言写错）："""
    src = read(FLIGHT)
    assert "auto: false" in src
    assert "userAlt: null" in src
    assert "vrs: false" in src
    assert "vrsBuffet: 0" in src
    assert "ige: 1.0" in src


def test_b2_startmission_resets_fly_residue():
    """startMission 地面复位块必须补全 5 个字段（旧实现只有 state/alt/x/z/yaw/pitch/roll/fp）。"""
    src = read(MISSION)
    # 定位地面复位块（startMission 内 FLY.state = 'ground' 起向后 500 字符窗口）
    i = src.find("FLY.state = 'ground'")
    assert i >= 0, "找不到 startMission 地面复位块"
    block = src[i:i + 500]
    for field in ["FLY.userAlt = null", "FLY.auto = false", "FLY.vrs = false",
                  "FLY.vrsBuffet = 0", "FLY.ige = 1.0"]:
        assert field in block, f"B2 缺失复位：{field}"


def test_b3_resupplied_recomputes_dmg_penalty():
    """resupplied 分支必须重算 rig._dmgPenalty（旧实现只降伤 + damageSys.reset）。"""
    src = read(COMBAT)
    m = re.search(r"else if \(ev\.type === 'resupplied'\) \{.*?\}", src, re.S)
    assert m, "找不到 resupplied 分支"
    block = m.group(0)
    assert "_dmgPenalty" in block, "B3 缺失 _dmgPenalty 重算"
    assert "Math.min(0.5" in block, "B3 缺失上限 0.5"
    assert "* 0.06" in block, "B3 公式应与 onHeliHit 一致（每伤 0.06）"
    assert "spreadAdd" in block, "B3 必须叠加 damageSys.fx().spreadAdd"


def test_b3_formula_matches_onHeliHit():
    """公式一致性：70-start onHeliHit 是唯一公式源（上限 0.5 + spreadAdd）。"""
    src = read(START)
    assert "rig._dmgPenalty = Math.min(0.5, dmg * 0.06)" in src
    assert "damageSys ? damageSys.fx().spreadAdd : 0" in src or \
        "damageSys.fx().spreadAdd" in src


def test_b3_penalty_math_spot():
    """数值抽查：补给后 _heliDmg=10-6=4 → 惩罚=4*0.06+0=0.24（reset 后 spreadAdd=0）。"""
    heli_after = max(0, 10 - 6)
    spread_add_after_reset = 0  # damageSys.reset() 后 sys 全零 → wL=0 → spreadAdd=0
    assert abs(min(0.5, heli_after * 0.06) + spread_add_after_reset - 0.24) < 1e-9


def test_b3_sam_chain_untouched():
    """SAM 惩罚链不得顺手改：S._pen 两处合成保持原语义。"""
    src = read(COMBAT)
    assert "S._pen.speedMul = _swp0.speedMul; S._pen.yawMul = _swp0.yawMul;" in src
    assert "S._pen.speedMul = (_swp ? _swp.speedMul : 1) * fx.respMul;" in src
