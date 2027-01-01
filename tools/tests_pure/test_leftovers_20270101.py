# -*- coding: utf-8 -*-
"""2027-01-01 遗留项收口回归（A5 绿色令牌 / A6 运行时样式迁移 / B1 触屏 FPV 拖动瞄准 /
B9 任务中装填提示 / C5 地形贴图空闲预热 / D1 每战区 accent / D4 夜间敌方轮廓光 /
D10 地平线雾色接缝）。全部为纯逻辑 / 静态断言，无浏览器。"""
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


def node(script):
    r = subprocess.run(["node", "-e", script], cwd=ROOT, capture_output=True, text=True,
                       encoding="utf-8", timeout=30)
    assert r.returncode == 0, r.stdout + r.stderr
    return r.stdout.strip()


# ---------- A5 绿色令牌收口 ----------
def test_green_literals_collapsed_to_tokens():
    tpl = read("src/template.html")
    css = read("src/styles/product.css")
    # 模板与产品样式表不再残留四种旧绿字面量
    for old in ("#5fd0a8", "#9fd4b8", "#00e6a8", "rgba(95,208,168", "rgba(159,212,184"):
        assert old not in tpl, ("template 残留旧绿: " + old)
        assert old not in css, ("product.css 残留旧绿: " + old)
    # 唯一绿色令牌：--mil / --mil-rgb / --accent 指向 --mil
    assert "--mil:#8ed4bd" in tpl and "--mil-rgb:142,212,189" in tpl
    assert "--mil:#8ed4bd" in css and "--mil-rgb:142,212,189" in css
    assert "--accent:var(--mil)" in tpl
    # JS 侧不再用旧绿
    for f in ("src/app/16-course.js", "src/app/46-fpview.js", "src/app/70-appmode.js",
              "src/app/70-hud.js", "src/app/71-armory.js", "src/app/73-keycard.js",
              "src/app/73-wheel.js"):
        src = read(f)
        for old in ("#5fd0a8", "#9fd4b8", "#00e6a8", "0x9fd4b8", "0x00e6a8",
                    "159,212,184", "95,208,168", "95, 208, 168"):
            # 允许 CSS 注释/历史文案外的字面量，任何位置一律不允许残留
            assert old not in src, (f, old)


# ---------- A6 运行时注入样式迁入静态表 ----------
def test_no_runtime_style_injection_remains():
    for f in ("70-appmode.js", "70-combat.js", "70-killcam.js", "70-nightops.js",
              "70-radio.js", "70-replay.js", "71-armory.js", "73-keycard.js",
              "73-wheel.js", "74-tour.js", "78-cinematic.js", "82-cutscene.js"):
        src = read("src/app/" + f)
        assert "createElement('style')" not in src, ("仍残留运行时样式注入: " + f)


def test_migrated_selectors_now_live_in_product_css():
    css = read("src/styles/product.css")
    for sel in ("#p5-hitvig{", "#killcam-bars{", "body.p5-flir::after{", "#radio-sub{",
                "#replay-ov{", ".kc-nav{", "#armory{", "#keycard{", "#radial-wheel{",
                "body.route-mode #specs", "#cinema-bar-t", "#cut-bar-t"):
        assert sel in css, ("product.css 缺少迁入样式: " + sel)
    # 原测试断言的「静态即隐藏 replay 遮幅」必须继续成立
    assert "#replay-ov{position:fixed;inset:0;z-index:60;pointer-events:none;display:none}" in css


# ---------- B1 触屏 FPV 拖动瞄准 ----------
def test_fpview_has_touch_drag_look():
    src = read("src/app/46-fpview.js")
    assert "// B1：触屏自由瞄准" in src
    assert "e.pointerType === 'mouse'" in src, "拖动只认触摸/触控笔，不得抢鼠标"
    assert "this.vYaw -= dx * s;" in src and "this.vPitch = clamp(this.vPitch + dy * s, -1.05, 1.82);" in src
    assert "7 * 0" not in src  # 占位避免空断言
    css = read("src/styles/product.css")
    assert "body.fp-mode #gl{touch-action:none}" in css


# ---------- B9 任务中装填提示 ----------
def test_mission_reload_tip_switch_in_hud():
    tpl = read("src/template.html")
    assert 'id="fp-tip-reload-label"' in tpl
    hud = read("src/app/70-hud.js")
    assert "UI('fp-tip-reload-label')" in hud
    assert "' 返场补给' : ' 装填'" in hud


# ---------- C5 地形贴图空闲预热 ----------
def test_terrain_prewarm_function_and_wiring():
    w = read("src/app/30-world.js")
    assert "function _terrainMapsFor(key)" in w
    assert "function prewarmTerrains()" in w
    assert "requestIdleCallback" in w
    assert "setTerrain, prewarmTerrains," in w
    s = read("src/app/70-start.js")
    assert "W.prewarmTerrains" in s
    assert "typeof W !== 'undefined' && W && typeof W.prewarmTerrains === 'function'" in s
    # 预热/缓存共享统一实现：setTerrain 内不再自建贴图
    st = w[w.index("function setTerrain(key) {"):]
    assert "const maps = _terrainMapsFor(key);" in st
    assert "T.make()" not in st.split("padMat.map = maps.map;")[0]


# ---------- 18 战区 accent 行为驱动 ----------
def test_eighteen_theater_accents_distinct():
    out = node(r"""
const fs=require('fs'),vm=require('vm');
const theater=fs.readFileSync('src/app/31-theater.js','utf8');
const tbl=theater.slice(theater.indexOf('const accents = {'), theater.indexOf('};', theater.indexOf('const accents = {')));
const entries=[...tbl.matchAll(/(\w+):\s*0x([0-9a-fA-F]{6})/g)].map(m=>[m[1], parseInt(m[2],16)]);
const names=new Set(entries.map(e=>e[0]));
console.log(JSON.stringify({count:entries.length, uniq:new Set(entries.map(e=>e[1])).size,
  names:names.size}));
""")
    import json
    d = json.loads(out)
    assert d["count"] == 18 and d["uniq"] == 18, d
    src = read("src/app/31-theater.js")
    assert "const trim = accents[d.profile] != null ? accents[d.profile] : identity[2];" in src
    assert "accent: accents[d.profile] != null" in src
    assert "accent: live.accent" in src


# ---------- D4 夜间敌方轮廓光 + D10 地平线雾色接缝 ----------
def test_night_enemy_rim_and_horizon_fog_seam():
    ev = read("src/app/88-enemyvis.js")
    assert "_syncNightRim()" in ev
    assert "m.emissive.setHex(0x2a4a55); m.emissiveIntensity = 0.55;" in ev
    assert "HOST.composer" in ev
    scene = read("src/app/20-scene.js")
    assert "uFogCol" in scene
    assert "clamp(hz, 0.0, 0.60)" in scene
    assert "hzCol" in scene
    preset = read("src/app/32-envpreset.js")
    assert "u.uFogCol.value.setHex((P.fog && P.fog[0]) || P.horizon)" in preset
