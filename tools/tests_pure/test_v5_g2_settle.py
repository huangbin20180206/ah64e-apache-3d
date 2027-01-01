# -*- coding: utf-8 -*-
"""v5 第 2 组（src/app 40–70）交付打磨回归守护：
结算精彩回放（70-replay）状态清理 / 跳过交互 / 按钮可达性，结算后残余告警（47-betty、
70-combat SAM、70-loop 地面火力），以及 65-weapons 抛壳每发分配。
node 仿真见 v5_g2_drive.js；结算面板排版用与 test_product_workspace 同款极简 DOM 仿真。"""
import json
import re
import subprocess
from functools import lru_cache
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SRC = ROOT / "src" / "app"


def rd(name):
    return (SRC / name).read_text(encoding="utf-8")


@lru_cache(maxsize=1)
def _out():
    r = subprocess.run(["node", str(HERE / "v5_g2_drive.js")], capture_output=True, text=True,
                       timeout=60, encoding="utf-8")
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


# ---------- 70-replay ----------
def test_replay_overlay_styled_and_hidden_at_load():
    """#replay-ov 是模板静态节点，默认以 display:none 隐藏（A6：遮幅样式已迁入 product.css 静态表，
    随首屏内联生效，不再依赖运行时注入），跳过按钮不可被 Tab 聚焦。"""
    o = _out()["load"]
    assert o["hidesOv"], 'product.css 静态表应默认隐藏 #replay-ov'
    assert o["styleAtLoad"] == 0, 'A6 后模块不再运行时注入 <style>'
    assert o["ariaHidden"] == "true"


def test_replay_start_gate_single_entry_and_aria():
    f = _out()["flow"]
    assert f["activeRefused"]                    # 任务进行中不得开播（会被下一帧立刻停掉）
    assert f["rows"] == 1                        # 重复 replayOffer 只留一个「精彩回放」入口
    assert f["started"] and f["ariaOn"] == "false" and f["ariaOff"] == "true"
    assert f["stylesOnce"] == 0 and f["skipListeners"] == 1   # A6 静态样式后不再注入；跳过监听只装一次


def test_replay_enters_and_leaves_host_dialog_stack_with_skip_focus():
    calls = _out()["flow"]["dialogCalls"]
    assert calls == [
        {"kind": "open", "root": "replay-ov", "initialFocus": "btn-replay-skip", "hasOnClose": True},
        {"kind": "close", "root": "replay-ov"},
    ]


def test_replay_never_starts_outside_play_mode():
    m = _out()["menu"]
    assert m["everOn"] is False and m["manual"] is False and m["owner"] is None


def test_replay_yields_to_modal():
    m = _out()["modal"]
    assert m["s0"] and m["stillOn"] and m["after"] is False and m["owner"] is None


def test_replay_button_outside_collapsed_report():
    """结算面板把旧节点移进默认收起的 <details> 战报；回放入口必须留在外面。"""
    script = r"""
const fs = require('fs');
const source = fs.readFileSync('src/app/70-mission.js', 'utf8');
const extract = name => source.match(new RegExp('function ' + name + '\\([\\s\\S]*?\n\\}'))[0];
const document = { createElement: tag => new Element(tag) };
class Element {
  constructor(tag, cls = '', text = '') { this.tagName = tag; this.className = cls; this._text = text; this.children = []; this.dataset = {}; this.attrs = {}; }
  get classList() { return { contains: name => this.className.split(' ').includes(name) }; }
  get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }
  set textContent(v) { this._text = String(v); this.children = []; }
  setAttribute(k, v) { this.attrs[k] = v; }
  appendChild(c) { if (c.parentNode) c.parentNode.children = c.parentNode.children.filter(x => x !== c); this.children.push(c); c.parentNode = this; return c; }
  replaceChildren(...n) { for (const c of this.children) c.parentNode = null; this.children = []; for (const c of n) this.appendChild(c); }
  closest(sel) { let p = this; while (p) { if (p.tagName === sel) return p; p = p.parentNode; } return null; }
  querySelector(sel) { for (const c of this.children) { if (c.classList.contains(sel.slice(1))) return c; const f = c.querySelector(sel); if (f) return f; } return null; }
}
const body = new Element('div');
const UI = id => id === 'mission-body' ? body : null;
const fns = new Function('document', 'UI', 'arcade', 'targets', 'HOST',
  ['fmtMissionTime', '_presentMissionResult'].map(extract).join('\n') + ';return {_presentMissionResult};')(document, UI, null, null, {});
const actions = new Element('div', 'mact');
const share = new Element('div', 'mhint mission-share');
const rp = new Element('div', 'mhint rp-btn'); const chip = new Element('span', 'chip', '▶ 精彩回放（2 段）'); rp.appendChild(chip);
for (const c of [new Element('div', 'mrow', '用时'), new Element('div', 'p5-deb', '战报'), share, rp, actions]) body.appendChild(c);
fns._presentMissionResult({ phase: 'failed' }, { elapsed: 30, reason: '超时' });
console.log(JSON.stringify({ order: body.children.map(c => c.className), inDetails: !!chip.closest('details') }));
"""
    r = subprocess.run(["node", "-e", script], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert r.returncode == 0, r.stderr
    o = json.loads(r.stdout)
    assert o["inDetails"] is False
    assert o["order"] == ["mact", "mission-summary", "mhint mission-share", "mhint rp-btn", "mission-report"]


def test_gamepad_start_or_back_skips_replay():
    """95-gamepad 不合成 Esc：回放中 Start(sensor)/B(back) 由 applyGamepad 改为跳过，
    且不得再误切夜视；回放外 Start 仍是夜视循环。"""
    p = _out()["pad"]
    assert p["onStart"] == ["stop"]
    assert p["onBack"]["calls"] == ["stop"] and p["onBack"]["back"] == 0
    assert p["offStart"] == ["nv"]


# ---------- 结算后残余告警 ----------
def test_betty_silent_after_settlement():
    b = _out()["betty"]
    assert b["activeSpoken"] == ["AMMO"]               # 进行中照常告警
    assert b["settleCancels"] == 1                     # 结算瞬间清空排队语音
    assert b["settledSpoken"] == []                    # 结算后 ALTITUDE/PULL UP/AMMO/warn 全静默
    assert b["finalSpoken"] == ["MISSION FAILED"]      # 结算播报本身不受影响


def test_settlement_calls_betty_settle_before_result_voice():
    ms = rd("70-mission.js")
    assert "if (betty) { if (betty.settle) betty.settle(); betty.speak('GOOD EFFECT'); }" in ms
    assert "if (betty) { if (betty.settle) betty.settle(); betty.speak('MISSION FAILED'); }" in ms


def test_sam_ceasefire_after_settlement():
    cb = rd("70-combat.js")
    seg = cb[cb.index("function _tickSamwar"):cb.index("function _tickDamage")]
    assert "const settled = !!(S._mission && S._mission.frozen);" in seg
    assert re.search(r"E\.aaOn = !inCut && !settled &&", seg)
    # 结算后的发射增量不再 toast/告警，余弹命中只消费不入账
    assert "if (!settled) {" in seg and "if (settled && samwar.hitPending) samwar.hitPending = null;" in seg
    assert seg.index("if (settled && samwar.hitPending)") < seg.index("if (targets && samwar.hitPending)")


def test_ground_fire_ceasefire_after_settlement():
    lp = rd("70-loop.js")
    i = lp.index("const _pasHold = targets.passive;")
    seg = lp[i:i + 400]
    assert "if (S._mission && S._mission.frozen) targets.passive = true;" in seg
    assert seg.index("targets.update(dt, apache.root.position, S._mission)") < seg.index("targets.passive = _pasHold;")


def test_player_weapons_stop_during_briefing_and_settlement():
    lp = rd("70-loop.js")
    i = lp.index("// 武器特效：机炮 / 地狱火 / 烟尘 / 起降尘环")
    seg = lp[i:lp.index("if (scenery)", i)]
    gate = "if (S._mission && (S._mission.phase === 'briefing' || S._mission.frozen))"
    # 只拦截实际发射，不清除 held-input；否则键盘/触屏的持有状态会被每帧吞掉。
    assert "rig._fireBlocked = !!(S._mission" in seg
    assert "S._mission.phase === 'briefing' || S._mission.frozen" in seg
    assert "rig.gunOn = false;" not in seg and "rig.rocketOn = false;" not in seg
    w = rd("65-weapons.js")
    assert "isFireBlocked()" in w
    update = w[w.index("update(dt, cam, time, spinRatio) {"):w.index("update(dt, cam, time, spinRatio) {") + 1500]
    assert "const fireBlocked = this.isFireBlocked();" in update
    assert "if (!fireBlocked && this.gunOn" in update
    assert "if (!fireBlocked && this.rocketOn" in update
    assert "if (this.isFireBlocked()) return false;" in w[w.index("shoot() {"):w.index("shoot() {") + 160]
    rocket = w[w.index("launchRocket() {"):w.index("launchRocket() {") + 140]
    assert "if (this.isFireBlocked()) return false;" in rocket
    gate_fn = w[w.index("isFireBlocked() {"):w.index("isFireBlocked() {") + 220]
    assert "!!this._fireBlocked" in gate_fn
    assert "mission.phase === 'briefing' || mission.frozen" in gate_fn
    hf = w[w.index("launchHf() {"):w.index("launchHf() {") + 240]
    assert "if (this.isFireBlocked()) return false;" in hf
    assert hf.index("this.isFireBlocked()") < hf.index("this.hfAmmo <= 0")
    mobile = rd("77-mobilefire.js")
    mi = mobile.index("tap('mf-hf'")
    mseg = mobile[mi:mi + 500]
    assert "mission.phase === 'briefing' || mission.frozen" in mseg
    assert mseg.index("mission.frozen") < mseg.index("toast(")


# ---------- 性能 ----------
def test_shell_eject_reuses_scratch():
    w = rd("65-weapons.js")
    seg = w[w.index("_ejectShell(from) {"):w.index("_groundH(x, z) {")]
    assert "new THREE.Vector3" not in seg.replace("(this._shellOff = new THREE.Vector3())", "")
    assert "this._shellOff" in seg
