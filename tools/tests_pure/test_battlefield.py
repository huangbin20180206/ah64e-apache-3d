# -*- coding: utf-8 -*-
# 93-battlefield.js 纯逻辑回归（纯 pytest，无浏览器——动态战场事件）
# 断言纪律：期望值全部写死（边界精确、布尔硬断言）；不 mock 被测对象，
# 只喂 ctx（任务阶段/存活目标/玩家位置/雷达/波次），属构造参数。
import json
import subprocess
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
NODE = "node"
DRIVER = HERE / "battlefield_drive.js"
SRC = HERE / ".." / ".." / "src" / "app" / "93-battlefield.js"

ALLOWED_TYPES = {"reinforce", "patrol_shift", "convoy", "backup_radar", "retreat"}
# 动作白名单：只允许改变现有目标/敌机/叙事/toast，禁止新建/复活/数值 buff
ALLOWED_OPS = {
    "toast", "targets.converge", "targets.reroute", "targets.convoy",
    "targets.retreat", "narrative.radarBackup",
}
FORBIDDEN_OP_FRAGMENTS = ("spawn", "create", "add", "revive", "resurrect")
FORBIDDEN_KEYS = ("dmg", "damage", "rate", "aaDmg", "aaRate", "hp", "kill")


def drive(case: str) -> dict:
    r = subprocess.run(
        [NODE, str(DRIVER), case],
        capture_output=True, text=True, timeout=60, cwd=str(HERE),
        encoding="utf-8", errors="replace",
    )
    assert r.returncode == 0, f"{case} 驱动失败: {r.stderr}"
    return json.loads(r.stdout)


def test_plan_first_event_not_before_12s():
    """标准任务首个事件不早于 12s，且预告恰好提前 8s。"""
    out = drive("plan")
    assert len(out["plan"]) >= 1
    first = out["plan"][0]
    assert first["at"] >= 12
    assert first["warnAt"] == pytest.approx(first["at"] - 8)


def test_plan_gap_35_to_70_and_max_two():
    """后续事件间隔 35~70s；多种子扫描事件数恒 1~2。"""
    out = drive("sweep")
    assert len(out["rows"]) == 20
    for row in out["rows"]:
        assert 1 <= row["n"] <= 2
        for i, at in enumerate(row["ats"]):
            if i == 0:
                assert at >= 12
            else:
                gap = at - row["ats"][i - 1]
                assert 35 <= gap <= 70
            assert row["warns"][i] == pytest.approx(at - 8)


def test_plan_types_in_allowed_set():
    """事件类型全部落在五类集合内（增援/巡逻改道/车队/备用雷达/撤退）。"""
    out = drive("sweep")
    seen = set()
    for row in out["rows"]:
        for t in row["types"]:
            assert t in ALLOWED_TYPES
            seen.add(t)
    # 20 个种子应覆盖全部五类（计划多样性）
    assert seen == ALLOWED_TYPES


def test_gate_inactive_no_advance():
    """active 外不推进：briefing/空 ctx/false 均不走时钟，active 才走。"""
    out = drive("gate")
    assert out["t0"] == 0
    assert out["t1"] == 5


def test_determinism_same_seed():
    """同 seed+同 ctx 序列逐位一致（含动作与消费序列）。"""
    out = drive("determinism")
    assert out["same"] is True
    assert out["a"] == out["b"]


def test_warn_before_trigger_order():
    """预告先于触发：warn→trigger 顺序出队，触发时刻≈计划 at。"""
    out = drive("warn_trigger")
    assert out["kinds"][:2] == ["warn", "trigger"]
    assert out["tTrig"] == pytest.approx(out["at"], abs=0.11)
    assert out["tWarn"] == pytest.approx(out["warnAt"], abs=0.11)
    assert out["tTrig"] - out["tWarn"] == pytest.approx(8, abs=0.2)


def test_cancel_on_targets_cleared():
    """目标清零取消后续事件：待发转 cancelled，原因为 targets_cleared。"""
    out = drive("cancel")
    assert out["statuses"]
    assert all(s == "cancelled" for s in out["statuses"])
    assert all(r == "targets_cleared" for r in out["reasons"])
    assert any(n["kind"] == "cancelled" for n in out["notes"])


def test_leave_area_cancels_pending():
    """玩家离开区域改变后续事件：待发转 cancelled，原因为 player_left。"""
    out = drive("leave")
    assert out["statuses"]
    assert all(s == "cancelled" for s in out["statuses"])
    assert all(r == "player_left" for r in out["reasons"])


def test_expire_after_trigger():
    """触发后 35s 不消费则过期：首事件 expired、有过期通知、其动作撤回。"""
    out = drive("expire")
    assert out["status0"] == "expired"
    assert "expired" in out["notes"]
    assert all(a.get("eventId") != "bf0" for a in out["actionsAfter"])


def test_actions_only_alive_targets():
    """动作只引用存活目标：引用 id 恒在当时存活表内，无复活类 op。"""
    out = drive("actions_alive")
    assert out["refs"], "应有目标类动作引用 id"
    assert out["lateRefs"] == []
    for op in out["ops"]:
        assert op in ALLOWED_OPS
        for frag in FORBIDDEN_OP_FRAGMENTS:
            assert frag not in op


def test_actions_no_damage_rate_buffs():
    """事件不直接提高伤害/射速：动作 JSON 无数值 buff 键、无新增目标。"""
    out = drive("actions_alive")
    blob = json.dumps(out["actions"])
    low = blob.lower()
    for key in FORBIDDEN_KEYS:
        assert f'"{key}"' not in low, f"动作含禁用键: {key}"


def test_empty_ctx_safe():
    """ctx 缺省安全：缺省/空/非法 dt 不抛异常不走时钟；显式 active 照常走。"""
    out = drive("empty_ctx")
    assert out["ok"] is True, out["err"]
    assert out["tQuiet"] == 0
    assert out["t"] == pytest.approx(0.1)


def test_reset_clears():
    """reset 完全清理：时钟/队列/消费计数归零，同种子重建同计划。"""
    out = drive("reset_clears")
    assert out["tMid"] > 0
    assert out["t"] == 0
    assert out["queueLen"] == 0
    assert out["consumed"] == 0
    assert out["planSame"] is True
    assert all(s == "scheduled" for s in out["statuses"])


def test_state_snapshot_isolation():
    """state 返回快照：篡改返回物不影响模型内部状态。"""
    out = drive("snapshot")
    assert out["same"] is True


def test_consume_single_consumer():
    """consumeEvent 单消费者：warn→trigger 成对出队，队空返回 null。"""
    out = drive("consume")
    kinds = [n["kind"] for n in out["seq"]]
    assert kinds[:2] == ["warn", "trigger"]
    # warn/trigger 必须成对（过滤过期/取消通知后交替出现）
    wt = [k for k in kinds if k in ("warn", "trigger")]
    assert len(wt) >= 2 and len(wt) % 2 == 0
    for i in range(0, len(wt), 2):
        assert wt[i] == "warn" and wt[i + 1] == "trigger"
    assert out["tailNull"] is True
    # trigger 通知自带可执行动作
    trig = [n for n in out["seq"] if n["kind"] == "trigger"]
    assert trig and all(n["hasActions"] for n in trig)


def test_focus_state_exposes_warning_and_active_window():
    """动态事件应提供预告/进行中状态、中文说明和剩余秒数。"""
    out = drive("focus")
    assert out["before"] is None
    warned = out["warned"]
    assert warned["status"] == "warned"
    assert warned["type"] in ALLOWED_TYPES
    assert warned["text"]
    assert 7.8 <= warned["remaining"] <= 8.1
    triggered = out["triggered"]
    assert triggered["status"] == "triggered"
    assert triggered["id"] == warned["id"]
    assert 29.8 <= triggered["remaining"] <= 30.1


def test_battlefield_hud_contract():
    """运行期态势卡读取模型 focus，不复制事件计划或胜负规则。"""
    hud = (HERE.parent.parent / "src" / "app" / "70-hud.js").read_text(encoding="utf-8")
    tpl = (HERE.parent.parent / "src" / "template.html").read_text(encoding="utf-8")
    assert "function _tickBattlefieldHud()" in hud
    assert "bf.state().focus" in hud
    assert 'id="battlefield-hud"' in tpl
    assert 'aria-label="动态战场态势"' in tpl


def test_wave_boundary_events_do_not_drift_across_waves():
    """无尽模式波次推进后，触发中的事件不得把动作漂移到新波目标。

    设计契约（battlefield-next-plan.md）："无尽模式沿用波次边界，
    动态事件只增援当前波。"第 1 波触发的事件在第 2 波开始时应按波次
    变化处置（过期），actions() 不再输出目标类动作。
    """
    out = drive("wave_boundary")
    assert out["trigWave1"] == "triggered"
    assert any(op != "toast" for op in out["actionsWave1"])   # 波内动作正常
    assert out["statusAfter"] == "expired"
    assert out["reasonAfter"] == "wave_changed"
    assert out["actionsAfter"] == []                          # 不再漂移
    kinds = [n["kind"] for n in out["notes"]]
    assert "expired" in kinds


def test_source_no_nondeterminism():
    """源码卫生：无 Math.random/Date/performance，保证种子确定性。"""
    text = SRC.read_text(encoding="utf-8")
    assert "Math.random" not in text
    assert "Date." not in text and "new Date" not in text
    assert "performance" not in text
    assert "BattlefieldModel" in text
    assert "HOST.makeBattlefield" in text
