# -*- coding: utf-8 -*-
"""v5-drone：自杀无人机接线静态守护——威胁反馈、伤害链、击落计分/回放、停火、重置、
视觉桥接、拓扑与契约、每帧零分配、旧死代码移除。行为本身由 test_v5_drone_behavior 覆盖。"""
import json
import re
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SRC = ROOT / "src" / "app"


def rd(name):
    return (SRC / name).read_text(encoding="utf-8")


def code(name):
    """去掉 // 行注释后的源码（注释里允许提及历史符号）。"""
    return "\n".join(re.sub(r"//.*$", "", ln) for ln in rd(name).split("\n"))


def _fn(src, name):
    m = re.search(r"\n  " + name + r"\([^)]*\) \{([\s\S]*?)\n  \}\n", src)
    assert m, name
    return m.group(1)


def _kz_src():
    s = rd("87-enemyair.js")
    return s[s.index("class KamikazeModule"):]


def test_threat_feedback_entries():
    out = json.loads(subprocess.run(["node", str(HERE / "v5_drone_drive.js")], capture_output=True,
                                    text=True, timeout=60, encoding="utf-8").stdout)["threat"]
    assert out["t1"][:2] == ["drone_lock", 3] and out["c1"] == "drone_lock"
    assert out["t2"][:2] == ["drone_dive", 4] and out["t2"][2].endswith("23m") and out["c2"] == "drone_dive"
    assert out["t3"] == "clear" and out["t4"] == "sam_incoming" and out["t5"] == "clear"


def test_combat_tick_damage_path_and_ceasefire():
    s = rd("70-combat.js")
    body = s[s.index("function _tickKamikaze(dt)"):s.index("function _tickThreatFeedback")]
    assert "m.frozen" in body and "m.phase === 'active'" in body and "FLY.state !== 'ground'" in body
    assert "E.occluded = _swEnv.occluded" in body           # 复用 g3 遮挡判定
    assert "targets._hitSrc = 'shahed'" in body and "targets.onHeliHit(targets._heliDmg, b, b.dmg)" in body
    assert "targets._lastHitFrom = new THREE.Vector3(b.x, b.y, b.z)" in body
    assert re.search(r"if \(!ready \|\| !targets \|\| !\(b\.dmg > 0\)\) continue;", body)   # 结算后只消费不计伤
    assert "arcade.onKill('drone', m)" in body and "replayRecord(" in body and "type: 'drone'" in body
    assert "_tickKamikaze(dt);\n  _tickThreatFeedback();" in s
    # v6-g3：威胁评估入参改为复用 scratch（I.drone = …），接线语义不变，属性赋值与字面量两种写法都认
    assert re.search(r"drone\s*[:=]\s*typeof kamikaze !== 'undefined' && kamikaze \? kamikaze\.threatView\(\) : null", s)
    assert "cue.cue === 'drone_lock'" in s and "cue.cue === 'drone_dive'" in s


def test_mission_spawn_and_reset_paths():
    s = rd("70-mission.js")
    rs = s[s.index("function resetScenarioState"):s.index("HOST.resetScenario = resetScenarioState")]
    assert "kamikaze?.reset()" in rs
    st = s[s.index("function startMission("):]
    assert "kamikaze.countFor(LVd)" in st and "kamikaze.spawn(kn, a, LVd.id)" in st
    assert "!(VT && VT.train)" in st


def test_vis_bridge_covers_drones():
    s = rd("88-enemyvis.js")
    assert "attachKamikaze(km)" in s and "this.kamikaze.hitTest(pos, dmg, margin)" in s
    near = s[s.index("  nearest(from, dir, coneDeg) {"):s.index("  // 玩家武器命中入口")]
    assert "kz.units[k]" in near and "this.kzWraps[bestKz.i]" in near
    clr = s[s.index("  clearVisual() {"):]
    assert "this.kzUnits" in clr.split("\n  }")[0]
    st = rd("70-start.js")
    assert "kamikaze = HOST.makeKamikaze ? HOST.makeKamikaze() : null;" in st
    assert "enemyVis.attachKamikaze(kamikaze)" in st


def test_per_frame_paths_allocation_free_and_no_timers():
    k = _kz_src()
    for name in ("update", "_cruise", "_warn", "_dive", "_miss", "_steer", "_visible", "_busy", "threatView"):
        body = _fn(k, name)
        assert "new " not in body, name
        assert "=>" not in body, name
        assert "[" not in body.replace("this.units[k]", ""), name
    assert "setTimeout" not in k and "setInterval" not in k
    assert "rnd(" not in k and "Math.random" not in k


def test_topology_and_contracts():
    s = rd("87-enemyair.js")
    assert "HOST.makeKamikaze = (opts) => new KamikazeModule(opts);" in s
    doc = (ROOT / "docs" / "module-contracts.md").read_text(encoding="utf-8")
    m = re.search(r"```json-contracts\n(.*?)\n```", doc, re.S)
    d = json.loads(m.group(1))
    assert {"KAMIKAZECFG", "KamikazeModule", "_kzUnit"} <= set(d["87-enemyair.js"]["provides"])
    assert "kamikaze" in d["70-app.js"]["provides"]
    for f in ("70-combat.js", "70-mission.js", "70-start.js", "72-uibind.js"):
        assert "kamikaze" in d[f]["depends"]["70-app.js"]
    assert "v5-drone 自杀无人机" in doc
    for f in ("16-targets.js", "26-airtargets.js", "65-weapons.js", "46-fpview.js"):
        assert "KamikazeModule" not in code(f) and "KAMIKAZECFG" not in code(f)


def test_dead_dive_code_removed_from_training_targets():
    s = code("26-airtargets.js")
    assert "canDive" not in s and "onRam" not in s and "onNotice" not in s
    assert "t.kamikaze = false" in s                        # 浏览器回归仍断言训练靶机恒不自杀
    assert "air.onRam" not in code("70-start.js") and "air.onNotice" not in code("70-start.js")
