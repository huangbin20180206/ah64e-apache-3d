# -*- coding: utf-8 -*-
# v5 第 3 组（71~99 号文件）交付打磨回归——纯 node 驱动，无浏览器。
# 每条断言都在基线 e6eaf8d 上复现失败（基线实测值写在注释里），修复后通过。
import json
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
DRIVER = HERE / "v5_g3_drive.js"


def drive(case: str) -> dict:
    r = subprocess.run(["node", str(DRIVER), case], capture_output=True, text=True,
                       timeout=60, cwd=str(HERE), encoding="utf-8", errors="replace")
    assert r.returncode == 0, f"{case} 驱动失败: {r.stderr}"
    return json.loads(r.stdout)


def test_enemyair_los_ray_is_lazy_and_shared_with_fire():
    """87：攻击帧每机只投射一次遮挡射线（基线 2 次）；远超失联视距不投射（基线 20 帧 40 次）。"""
    out = drive("air_los_calls")
    assert out["attackStep"] >= 15 and out["attackPhase"] == "attack", out
    assert out["attackCalls"] == 1, out
    assert out["farCalls"] == 0, out


def test_enemyair_patrol_unit_reacts_to_being_shot():
    """87：视锥外中弹的巡逻机转记忆搜索、记忆点=中弹时玩家位置（基线仍 patrol）；
    遮挡下不开火；安全期中弹不转搜索。"""
    out = drive("air_patrol_hit")
    assert out["before"] == "patrol" and out["hitOk"] is True
    assert out["after"] == "search", out
    assert out["mem"]["ok"] is True and out["mem"]["memSearch"] is True
    assert out["mem"]["x"] == out["heli"]["x"] and out["mem"]["z"] == out["heli"]["z"]
    assert out["noFireOccluded"] is True
    assert out["safePhase"] == "patrol"


def test_samwar_lock_blocked_by_terrain_does_not_flash_launch():
    """84：锁定结束时视线遮断→不出弹、不进入 launch（基线会闪一帧「来袭」）、记锁定中断；
    恢复视线正常发射；失锁导弹不再投射遮挡射线（基线每帧 1 次）。"""
    out = drive("sam_lock_occluded")
    b = out["blocked"]
    assert b["launchN"] == 0 and b["sawLock"] is True
    assert b["sawLaunch"] is False, out
    assert b["lockBrokenN"] >= 1, out
    assert out["fired"] == 1 and out["phaseAfterFire"] == "launch"
    assert out["lostCalls"] == 0, out


def test_mobile_altitude_and_blocked_idle():
    """76：高度 80u 时轻推升降不被钳回 40u（基线 40）；常规上限仍 40u、下限地面+2u；
    封锁期空闲 30 帧零 style 写入（基线 120 次），有按住态时只清零一次；摇杆屏蔽长按菜单。"""
    out = drive("mobile_alt")
    assert out["highUp"] == 80, out
    assert out["highDown"] == 79, out
    assert out["normalCap"] == 40
    assert out["floor"] == 2
    assert out["idleWrites"] == 0, out
    assert out["released"] == {"pl": -1, "on": 0, "flightOff": 1}
    assert out["ctxMenu"] == ["mstick-l", "mstick-r"]


def test_cutscene_key_pass_rules():
    """82：修饰键 / F1~F12 / Ctrl·⌘ 组合 / 自动连发 / 准备弹窗内 Tab 不再跳过过场；
    普通按键、Esc、空格仍按原语义处理。"""
    out = drive("cut_keys")
    for k in ("shift", "alt", "f5", "f11", "f12", "ctrlR", "metaW", "repeat", "tabPrompt"):
        assert out[k] is True, (k, out)
    for k in ("tabTour", "keyW", "esc", "space", "f13"):
        assert out[k] is False, (k, out)


def test_threat_feedback_evaluate_returns_snapshot_without_copy():
    """97：evaluate 每帧返回本帧快照本体（与 peek 同一对象，基线深拷贝）；state() 仍是独立副本。"""
    out = drive("tf_snapshot")
    assert out == {"same": True, "top": "sam_lock", "copyIndependent": True, "cue": "sam_lock"}
