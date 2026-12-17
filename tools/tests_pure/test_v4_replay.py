# -*- coding: utf-8 -*-
"""v4 任务结算精彩回放（70-replay.js）回归守护：
源码断言（击毁点记录 / 结算入口 / 清空 / 复用击毁特写机位 / 模板契约）+ node 仿真（v4_replay_drive.js）。"""
import json, subprocess
from functools import lru_cache
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SRC = ROOT / "src" / "app"


def rd(name):
    return (SRC / name).read_text(encoding="utf-8")


@lru_cache(maxsize=1)
def _out():
    r = subprocess.run(["node", str(HERE / "v4_replay_drive.js")], capture_output=True, text=True,
                       timeout=60, encoding="utf-8")
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


# ---------- node 仿真：评分 ----------
def test_score_components():
    s = _out()["score"]
    assert s["plain"] == 1 and s["tank"] == 1.5 and s["barrel"] == 0.5 and s["chain"] == 0.5
    assert s["double"] == 2.5 and s["triple"] == 4                 # 多杀每多一个 +1.5
    assert s["far65"] == 3 and s["far500"] == 4                   # 远距加分封顶 +3
    assert s["final"] == 4                                        # 最后一击 +3


# ---------- node 仿真：内存上限 ----------
def test_cap_evicts_lowest_keeps_final():
    c = _out()["cap"]
    assert c["n"] == 24 and c["hasFinal"]                         # 上限 24；最后一击（低分也）不淘汰
    assert len(c["evicted"]) == 7
    assert c["maxEvicted"] <= c["minKept"]                        # 淘汰的都是评分最低的
    r = _out()["record"]
    assert r["capped"] == 24 and r["n"] == 41                     # 记录 41 次，表里只留 24
    assert r["afterClear"] == 0 and r["nAfter"] == 0              # 重开任务清空


# ---------- node 仿真：选段 ----------
def test_pick_dedupe_order_limit():
    o = _out()
    assert o["pick"] == [32, 60, 90]                              # 连杀波只取三杀；远距；最后一击（殉爆被并掉）；按时间升序
    assert o["pick1"] == [5] and o["pickEmpty"] == 0              # 只有 1 条就回放 1 段
    assert o["consts"] == {"max": 24, "pick": 3, "gap": 2.5, "far": 50}


def test_caption_text():
    c = _out()["caption"]
    assert c["final"] == "最后一击　坦克 · 地狱火 · 68 米"
    assert c["triple"] == "三杀　卡车 · 火箭 · 45 米"
    assert c["far"] == "远距击杀　卡车 · 地狱火 · 136 米"
    assert c["plain"] == "击毁　油桶 · 机炮 · 23 米"
    assert c["noWeapon"] == "击毁　敌方武装直升机 · 91 米"


# ---------- node 仿真：记录门控 / 快照字段 ----------
def test_record_gate_and_snapshot():
    r = _out()["record"]
    s = r["snap"]
    assert r["gated"] == 1                                        # 简报/结算后/展示模式的击毁都不记
    assert s["t"] == 60 and (s["x"], s["z"]) == (30, 40) and (s["hx"], s["hy"], s["hz"]) == (0, 12, 0)
    assert s["yaw"] == 0.3 and s["w"] == 3 and s["type"] == "tank" and s["r"] == 2
    assert abs(s["dist"] - 51.42) < 0.01 and s["score"] == 2.82


# ---------- node 仿真：播放流程 ----------
def test_playback_flow_and_skip():
    p = _out()["play"]
    assert p["offer"]["rows"] == 1 and p["offer"]["txt"] == "▶ 精彩回放（3 段）" and p["offer"]["autoT"] == 1.2
    st = p["started"]
    assert st["on"] and st["owner"] == "replay" and st["ov"]      # 自动开播、持有相机序列所有权、遮幅显示
    assert st["segs"] == [10, 21, 50] and st["kcEnd"] == 1        # 开播先结束可能残留的击毁特写
    assert st["cap"].startswith("<em>精彩回放 1 / 3</em>") and st["puffs"] == 6
    assert 16 <= p["fovSet"][0] < 20                              # 远距段：射手视角长焦 20→16
    e = p["ended"]
    assert not e["on"] and e["owner"] is None and not e["ov"] and e["fov"] == 50   # 播完归还相机、恢复 fov
    assert e["segOrder"] == [1, 2] and e["poseMax"] == 1          # 逐段推进，击毁特写机位进度跑满
    assert p["b0"] and not p["afterBtn"]                          # 跳过按钮
    assert not p["afterEsc"] and p["stopped"] == 1 and p["prevented"] == 1   # Esc（手柄 Start）跳过且拦截，其他键不拦
    assert p["refused"] is False                                  # 相机被其他序列占用 → 不开播
    assert p["newRound"] is False                                 # 开新局自停


def test_auto_gates():
    a = _out()["auto"]
    assert a["webdriver"] is False and a["webdriverBtn"] == 1     # 自动化不自动播（按钮仍在）
    assert a["prefOff"] is False                                  # 与击毁特写同一开关
    assert a["empty"] == 0                                        # 无快照不出按钮


# ---------- 源码断言 ----------
def test_record_hooks_and_entry_points():
    app = rd("70-app.js")
    i = app.index("killcamTry(hit, _final);")
    assert "replayRecord(hit, { streak: _streak, final: _final, w: targets ? targets._hitPow : 0 })" in app[i:i + 400]
    assert "replayRecord({ pos: { x: k.x, y: k.y, z: k.z }, type: 'enemy'" in rd("70-combat.js")
    assert "air.onKill = (label, type, t) => {" in rd("70-start.js") and "replayRecord(t," in rd("70-start.js")
    assert "this.onKill(t.label, t.type, t)" in rd("26-airtargets.js")
    ms = rd("70-mission.js")
    cm = ms[ms.index("function completeMission"):ms.index("function _presentMissionResult")]
    fm = ms[ms.index("function failMission"):ms.index("function resetScenarioState")]
    assert "replayOffer()" in cm and "replayOffer()" in fm
    rs = ms[ms.index("function resetScenarioState"):ms.index("HOST.resetScenario = resetScenarioState")]
    assert "replayClear()" in rs
    lp = rd("70-loop.js")
    assert lp.index("killcamUpdate(rawDt)") < lp.index("replayUpdate(rawDt)")


def test_reuses_killcam_pose():
    kc = rd("70-killcam.js")
    assert "function killcamPose(o, e)" in kc and "killcamPose(KC, Math.min(1, KC.t / KC.dur))" in kc
    rp = rd("70-replay.js")
    assert "killcamPose(RP.pose," in rp
    assert "HOST.camSeq.request('replay')" in rp and "HOST.camSeq.release('replay')" in rp
    assert "e.key === 'Escape'" in rp and "stopImmediatePropagation" in rp


def test_template_and_contracts():
    tpl = (ROOT / "src" / "template.html").read_text(encoding="utf-8")
    for i_ in ("replay-ov", "replay-cap", "btn-replay-skip"):
        assert tpl.count(f'id="{i_}"') == 1
    assert "跳过回放（Esc）" in tpl
    mc = (ROOT / "docs" / "module-contracts.md").read_text(encoding="utf-8")
    assert '"70-replay.js"' in mc and "## 70-replay.js" in mc
    for sym in ("replayRecord", "replayOffer", "replayClear", "replayUpdate", "killcamPose", "killcamEnd"):
        assert f'"{sym}"' in mc
