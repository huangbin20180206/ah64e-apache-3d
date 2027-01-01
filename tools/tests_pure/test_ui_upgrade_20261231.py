# -*- coding: utf-8 -*-
"""2026-12-31 界面缺口与交互保护（WP2）纯逻辑/静态断言。

覆盖：fp-tip 键位 span 与 textContent 等价、画质档键集合一致与极致档标签、
触屏 44px 命中区、换关确认复用 confirmLeave、无尽阵亡操作条。
"""
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


def node(script):
    r = subprocess.run(["node", "-e", script], cwd=ROOT, capture_output=True, text=True,
                       encoding="utf-8", timeout=30)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


# ---------- fp-tip ----------
FP_TIP_ORIGINAL = ("W/S 前后 · A/D 转向 · R/Q 升降 · Z/E 侧飞 · 鼠标瞄准 · 左键机炮 · "
                   "右键火箭 · F 地狱火 · Tab 切目标 · V 装填 · J 热焰弹 · ; 箔条 · O 夜视 · C 退出")


def test_fp_tip_spans_keep_identical_text_content():
    tpl = read("src/template.html")
    m = re.search(r'<div id="fp-tip">(.*?)</div>', tpl, re.S)
    assert m, "未找到 #fp-tip"
    inner = m.group(1)
    stripped = re.sub(r"<[^>]+>", "", inner)
    assert stripped == FP_TIP_ORIGINAL, stripped
    # 用 HTML 实体解析再核对一次（; 等符号转义不改变可见文本）
    import html
    assert html.unescape(stripped) == FP_TIP_ORIGINAL


def test_fp_tip_key_spans_bind_real_keybinding_actions():
    tpl = read("src/template.html")
    kb = read("src/app/96-keybindings.js")
    inner = re.search(r'<div id="fp-tip">(.*?)</div>', tpl, re.S).group(1)
    spans = re.findall(r'<span data-kb-help="([^"]+)">([^<]*)</span>', inner)
    assert len(spans) == 14, spans
    defaults = dict(re.findall(r"(\w+): '((?:Key|Digit|Semicolon|Space)[^']*)'", kb.split("FROZEN")[0] if False else kb))
    # 默认键帽显示：KeyX -> X, Semicolon -> ;
    def display(code):
        return code[3:] if code.startswith("Key") else (";" if code == "Semicolon" else code)
    for action, text in spans:
        assert action in defaults, (action, defaults)
        assert display(defaults[action]) == text, (action, text, defaults[action])
    # 鼠标左右键与 Tab 无 keybinding 动作，保持纯文本
    assert re.search(r'<span[^>]*>(左键|右键)', inner) is None
    assert '>鼠标瞄准<' not in inner
    assert 'Tab' in inner and 'data-kb-help="Tab"' not in inner


# ---------- 画质档 ----------
def test_quality_tiers_consistent_across_presets_chips_and_session_select():
    cfg = read("src/app/05-config.js")
    block = re.search(r"const QUALITY_PRESETS\s*=\s*\{(.*?)\n\};", cfg, re.S).group(1)
    preset_keys = set(re.findall(r"'(0\.75|[0-9.]+)'\s*:\s*\{", block))
    tpl = read("src/template.html")
    qual_row = re.search(r'<div class="grid2" id="qual-row".*?</div>\s*<div class="qhint"', tpl, re.S).group(0)
    chip_keys = set(re.findall(r'data-q="([^"]+)"', qual_row)) - {"auto"}
    sess = re.search(r'<select id="session-quality">(.*?)</select>', tpl, re.S).group(1)
    session_keys = set(re.findall(r'<option value="([^"]+)"', sess)) - {"auto"}
    sel = re.search(r'<select id="sel-quality">(.*?)</select>', tpl, re.S).group(1)
    hidden_keys = set(re.findall(r'<option value="([^"]+)"', sel))
    assert preset_keys == {"0.75", "1", "1.5", "2"}, preset_keys
    assert chip_keys == session_keys == hidden_keys == preset_keys, (chip_keys, session_keys, hidden_keys, preset_keys)


def test_quality_sync_and_labels_cover_extreme_tier():
    src = read("src/app/72-uibind.js")
    assert "q >= 2 ? '极致'" in src
    assert "'2': '极致画质" in src
    assert "S.quality >= 2 ? '2'" in src
    # 选集与 syncSettings 读取同一个 select，无需硬编码
    sui = read("src/app/70-sessionui.js")
    assert "ESelect" not in sui and "quality.value = selected.dataset.q" in sui


# ---------- 触屏 44px ----------
def test_touch_targets_are_44px_and_narrow_fine_pointer_keeps_26px():
    tpl = read("src/template.html")
    css = read("src/styles/product.css")
    assert "@media(max-width:390px) and (pointer:fine)" in tpl
    assert "#top-right .iconbtn{width:44px;height:44px;flex:0 0 44px" in css
    assert re.search(r"@media\(pointer:coarse\)\{\s*#top-right\{[^}]*\}\s*#top-right \.iconbtn\{width:44px;height:44px", css, re.S)
    arm = read("src/app/71-armory.js")
    # A6：图鉴样式迁入 product.css 静态表（原在 ARM_CSS 运行时注入）
    assert "@media(pointer:coarse){#armory .arm-x{width:44px;height:44px}}" in css
    assert "#9fd4b8" not in arm


# ---------- 换关确认 ----------
def test_confirm_leave_accepts_element_and_map_buttons_use_it():
    sui = read("src/app/70-sessionui.js")
    assert "const btn = typeof id === 'string' ? UI(id) : id;" in sui
    play = read("src/app/70-play.js")
    assert "function _confirmPlayLeave(btn, label)" in play
    assert "_confirmPlayLeave(b, " in play and "_confirmPlayLeave(btnEndless, " in play and "_confirmPlayLeave(start, " in play
    assert "HOST.uiSession.confirmLeave(btn, label)" in play


def test_sync_result_actions_skips_endless_and_fail_mission_appends_actions():
    play = read("src/app/70-play.js")
    assert re.search(r"m\.variant === 'endless'", play)
    # 行为驱动：无尽局不建条且清空 next
    out = node(r"""
const fs=require('fs');
const play=fs.readFileSync('src/app/70-play.js','utf8');
const src=play.match(/function syncResultActions\(next\) \{[\s\S]*?\n\}/)[0];
const removed=[];
const body={querySelector(){return null},appendChild(n){this.bar=n}};
const S={_mission:{phase:'failed',levelId:'2-1',variant:'endless'}};
const playState={next:'old'};
new Function('UI','S','playState','document','startLevel','showLevelMap', src+'; syncResultActions("");')(()=>body,S,playState,{createElement(){return{}}},()=>{},()=>{});
console.log(JSON.stringify({bar:!!body.bar,next:playState.next}));
""")
    assert out == {"bar": False, "next": ""}, out

    # failMission 无尽分支追加「再战无尽 / 战役地图」
    mission = read("src/app/70-mission.js")
    fm = re.search(r"function failMission\(reason\) \{[\s\S]*?\n\}", mission).group(0)
    assert "m.variant === 'endless'" in fm
    assert "mkAct('res-endless', '再战无尽', retryMission, true)" in fm
    assert "mkAct('res-map', '战役地图'" in fm


def test_fail_mission_endless_actions_drive():
    mission = read("src/app/70-mission.js")
    fm = mission[mission.index("function failMission(reason) {"):]
    fm = fm[:fm.index("\n}") + 2]
    script = r"""
const src = %s;
function El(tag){ return {tagName:tag,className:'',id:'',type:'',textContent:'',style:{},children:[],
  classList:{add(){},remove(){}}, appendChild(c){this.children.push(c);}, onclick:null}; }
const body = El('div');
const els = { 'mission-body': body, mission: El('section'), 'mission-title': El('div'),
  'p5-death-css': El('style'), 'btn-mission-retry': El('div'), 'btn-mission-map': El('div') };
const calls = {retry:0, map:0};
const document = { createElement: tag => El(tag), getElementById: id => els[id] || null };
const HOST = { appMode: { showLevelMap(){ calls.map++; } } };
const S = { _mission: { variant:'endless', t0:0, frozen:false, phase:'active', wave:3 }, time:5 };
const retryMission = () => { calls.retry++; };
const fail = new Function('document','UI','HOST','S','targets','stopSortieCruise','radioSay','fmtMissionTime',
  'missionTimeout','missionVariant','_deathAnalysisHtml','betty','music','arcade','_missionLevel',
  '_appendFailureDebrief','_presentMissionResult','retryMission',
  src + '; return failMission;')(
  document, id => els[id] || null, HOST, S, {totalCount:1,aliveCount:0}, ()=>{}, ()=>{}, String,
  ()=>99999, ()=>({name:'无尽生存'}), ()=>'', null, null, {onMissionFailed(){}}, ()=>null, ()=>{}, ()=>{}, retryMission);
fail('damage');
const bar = body.children.find(c => c.className === 'mact');
const ids = bar ? bar.children.map(b => b.id) : [];
const labels = bar ? bar.children.map(b => b.textContent) : [];
const primary = bar ? bar.children.filter(b => b.className.includes('mission-primary')).map(b => b.id) : [];
if (bar) { bar.children[0].onclick({ stopPropagation(){} }); bar.children[1].onclick({ stopPropagation(){} }); }
console.log(JSON.stringify({ ids, labels, primary, retries: calls.retry, maps: calls.map, phase: S._mission.phase }));
""" % json.dumps(fm)
    out = node(script)
    assert out == {"ids": ["res-endless", "res-map"], "labels": ["再战无尽", "战役地图"],
                   "primary": ["res-endless"], "retries": 1, "maps": 1, "phase": "failed"}, out


# ---------- 运行时注入样式收敛（70-mission 两处） ----------
def test_mission_debrief_styles_are_static_not_injected():
    mission = read("src/app/70-mission.js")
    css = read("src/styles/product.css")
    assert "createElement('style')" not in mission
    assert "p5-deb-css" not in mission and "p5-death-css" not in mission
    for rule in [".p5-deb{margin-top:8px", ".p5-deb-h{font-size:12px", ".p5-w i.off{opacity:.45}",
                 ".p5-death{margin-top:8px", ".p5-flight .p5-deb-h{color:#f0b45a}"]:
        assert rule in css, rule
