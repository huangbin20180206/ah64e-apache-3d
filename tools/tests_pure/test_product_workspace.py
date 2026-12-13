# -*- coding: utf-8 -*-
"""任务工作台的数据决策、存储降级及原生动作回归。"""
import json
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture(scope="module")
def workspace():
    script = r"""
const fs = require('fs');
const read = name => fs.readFileSync('src/app/' + name, 'utf8');
const HOST = {};
new Function('HOST', read('91-levels.js') + '\n' + read('92-progress.js'))(HOST);
const play = read('70-play.js');
const functionSource = name => play.match(new RegExp('function ' + name + '\\([\\s\\S]*?\n\\}'))[0];
const recommend = new Function(functionSource('recommendedLevel') + '; return recommendedLevel;')();
const matches = new Function(functionSource('levelMatchesWorkspace') + '; return levelMatchesWorkspace;')();
const levels = HOST.levels;
const memory = () => { const values = {}; return { getItem: key => values[key] || null, setItem: (key, value) => values[key] = value }; };
let fail = false;
const store = memory();
const storage = { getItem: store.getItem, setItem(key, value) { if (fail) throw Error('写入拒绝'); store.setItem(key, value); } };
const records = HOST.makeProgress({ storage });
const out = { freshRecommendation: recommend(levels, records).id, freshState: records.storageState() };
records.record('1-1', 'C', 20, { elapsed: 400 }, 'standard');
out.nextRecommendation = recommend(levels, records).id;
out.saved = records.storageState();
const snapshot = records.storageState(); snapshot.state = 'fake';
out.snapshotIndependent = records.storageState().state;
out.reloaded = HOST.makeProgress({ storage }).storageState();
fail = true; records.record('1-2', 'B', 30, {}, 'standard');
out.failedWrite = { state: records.storageState(), stars: records.rec('1-2').stars };
fail = false; records.toggleAllUnlocked(); out.recovered = records.storageState();
out.schema = JSON.parse(records.exportJson()).schema_version;
out.session = HOST.makeProgress({ storage: null }).storageState();
out.readFailure = HOST.makeProgress({ storage: { getItem() { throw Error('读取拒绝'); }, setItem() {} } }).storageState();
const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw Error('不可访问'); } });
out.blockedGetter = HOST.makeProgress().storageState();
if (originalDescriptor) Object.defineProperty(globalThis, 'localStorage', originalDescriptor); else delete globalThis.localStorage;
const fresh = HOST.makeProgress({ storage: memory() });
const find = state => levels.list.filter(level => matches(level, state, levels, fresh)).map(level => level.id);
out.available = find({ status: 'available' });
out.chineseSearch = find({ query: '首飞 南部机场' });
out.locationSearch = find({ query: '三角洲' });
out.idSearch = find({ query: '5-5' });
out.empty = find({ query: '<script>不存在</script>' });
out.chapter = find({ chapter: '5' });
out.uncleared = find({ status: 'uncleared' });
out.challenge = find({ status: 'stars' });
out.noMutation = fresh.totals().stars === 0 && !fresh.isUnlocked('5-5');
const data = fresh.save_data;
for (const level of levels.ready()) data.levels[level.id] = { stars: 3, clears: 1, bestGrade: 'S', bestScore: 50 };
data.levels['3-2'].stars = 2;
fresh.importData(JSON.stringify(data));
out.challengeRecommendation = recommend(levels, fresh).id;
data.levels['3-2'].stars = 3; fresh.importData(JSON.stringify(data));
out.perfectRecommendation = recommend(levels, fresh).id;
// 结算动作使用原生button，保留既有选择器及同一入口。
const missionBody = { querySelector() { return null; }, appendChild(node) { this.bar = node; } };
const state = { _mission: { phase: 'done', levelId: '1-1' } };
const invoked = [];
const document = { createElement(tagName) { return { tagName, children: [], appendChild(node) { this.children.push(node); } }; } };
new Function('UI','S','playState','document','startLevel','showLevelMap', functionSource('syncResultActions') + '; syncResultActions("1-2");')
  (() => missionBody, state, {}, document, id => invoked.push(id), () => invoked.push('map'));
out.resultButtons = missionBody.bar.children.map(button => ({ tag: button.tagName, id: button.id, type: button.type }));
for (const button of missionBody.bar.children) button.onclick({ stopPropagation() {} });
out.actions = invoked;
const resultFactory = new Function('UI','S','playState','document','startLevel','showLevelMap', functionSource('syncResultActions') + ';return syncResultActions;')
  (() => missionBody, state, {}, document, () => {}, () => {});
out.primaryPaths = [];
for (const [phase,next] of [['done','1-2'],['done',''],['failed','']]) {
  state._mission.phase = phase; resultFactory(next);
  out.primaryPaths.push(missionBody.bar.children.filter(button => button.className.includes('mission-primary')).map(button => button.id));
}
// 文本框在捕获阶段不被快捷键拦截；气泡阶段隔离驾驶事件。
const listeners = [];
const pane = { addEventListener(type, fn) { listeners.push({ pane: true, type, fn }); } };
new Function('UI','S','playState','HOST','addEventListener','showLevelMap', functionSource('bindPlayUI') + '; bindPlayUI();')
  (() => pane, { _mission: null }, { mapOpen: true }, HOST, (type, fn, capture) => listeners.push({ type, fn, capture }), () => {});
const keyboard = listeners.find(listener => listener.capture);
let intercepted = 0;
keyboard.fn({ key: '1', target: { tagName: 'INPUT' }, stopImmediatePropagation() { intercepted++; }, preventDefault() { intercepted++; } });
out.inputCaptureInterceptions = intercepted;
let bubbled = 0;
listeners.find(listener => listener.pane && listener.type === 'keydown').fn({ key: '1', stopPropagation() { bubbled++; } });
out.inputBubbleStops = bubbled;
console.log(JSON.stringify(out));
"""
    result = subprocess.run(["node", "-e", script], cwd=ROOT, capture_output=True,
                            text=True, encoding="utf-8", timeout=30)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def test_recommendations_follow_real_unlocks(workspace):
    assert workspace["freshRecommendation"] == "1-1"
    assert workspace["nextRecommendation"] == "1-2"
    assert workspace["challengeRecommendation"] == "3-2"
    assert workspace["perfectRecommendation"] == "1-1"


def test_search_supports_chinese_places_and_ids(workspace):
    assert workspace["chineseSearch"] == ["1-1"]
    assert "2-2" in workspace["locationSearch"]
    assert workspace["idSearch"] == ["5-5"]
    assert workspace["empty"] == []


def test_filters_preserve_unlock_and_all_nodes(workspace):
    assert workspace["available"] == ["1-1"]
    assert workspace["challenge"] == ["1-1"]
    assert len(workspace["uncleared"]) == 18
    assert workspace["chapter"] == ["5-1", "5-2", "5-3", "5-4", "5-5"]
    assert workspace["noMutation"]


def test_storage_reports_only_confirmed_persistence(workspace):
    assert workspace["freshState"]["state"] == "session"
    assert workspace["saved"]["state"] == "saved"
    assert workspace["reloaded"]["state"] == "saved"
    assert workspace["snapshotIndependent"] == "saved"
    assert workspace["schema"] == 3


def test_storage_write_failure_recovers_without_losing_progress(workspace):
    assert workspace["failedWrite"]["state"]["state"] == "error"
    assert workspace["failedWrite"]["stars"] > 0
    assert workspace["recovered"]["state"] == "saved"


def test_storage_unavailable_and_read_failure(workspace):
    assert workspace["session"]["state"] == "session"
    assert workspace["readFailure"]["state"] == "error"
    assert workspace["blockedGetter"]["state"] == "error"


def test_result_buttons_use_native_keyboard_activation(workspace):
    assert workspace["resultButtons"] == [
        {"tag": "button", "id": name, "type": "button"}
        for name in ["res-next", "res-retry", "res-map"]
    ]
    assert workspace["actions"] == ["1-2", "1-1", "map"]


def test_text_editing_reaches_control_but_not_flight(workspace):
    assert workspace["inputCaptureInterceptions"] == 0
    assert workspace["inputBubbleStops"] == 1


@pytest.fixture(scope="module")
def mission_presentation():
    script = r"""
const fs = require('fs');
const source = fs.readFileSync('src/app/70-mission.js', 'utf8');
const extract = name => source.match(new RegExp('function ' + name + '\\([\\s\\S]*?\n\\}'))[0];
const document = { activeElement: null, createElement: tag => new Element(tag) };
class Element {
  constructor(tag, cls = '', text = '') { this.tagName = tag; this.className = cls; this._text = text; this.children = []; this.dataset = {}; this.attrs = {}; this.events = {}; }
  get classList() { return { contains: name => this.className.split(' ').includes(name) }; }
  get textContent() { return this._text + this.children.map(child => child.textContent).join(''); }
  set textContent(value) { this._text = String(value); this.children = []; }
  set innerHTML(value) { if (value) throw Error('此测试无需HTML解析'); this.replaceChildren(); }
  setAttribute(name, value) { this.attrs[name] = value; }
  appendChild(child) {
    if (child.parentNode) child.parentNode.children = child.parentNode.children.filter(item => item !== child);
    this.children.push(child); child.parentNode = this; return child;
  }
  replaceChildren(...nodes) { for (const child of this.children) child.parentNode = null; this.children = []; for (const child of nodes) this.appendChild(child); }
  contains(target) { return target === this || this.children.some(child => child.contains(target)); }
  querySelector(selector) {
    for (const child of this.children) { if (child.classList.contains(selector.slice(1))) return child; const found = child.querySelector(selector); if (found) return found; }
    return null;
  }
  addEventListener(name, action) { this.events[name] = action; }
  focus() { document.activeElement = this; }
  click() { if (this.onclick) this.onclick({ stopPropagation() {} }); }
}
let body = new Element('div');
const row = new Element('div');
const UI = id => id === 'mission-body' ? body : row;
const arcade = { score: 1250, difficulty: 'standard', diffKeys: () => ['rookie','standard','veteran'], diffName: key => key, setDifficulty(key) { this.difficulty = key; return true; } };
const S = { _mission: { phase: 'briefing', frozen: false, difficulty: 'standard' } };
const targets = { totalCount: 8, aliveCount: 3 };
const functions = new Function('document','UI','arcade','S','targets','toast','HOST',
  ['fmtMissionTime','_missionActionButton','_presentMissionResult','renderDiffChips','setMissionDifficulty'].map(extract).join('\n')
  + ';return {_missionActionButton,_presentMissionResult,renderDiffChips,setMissionDifficulty};')(document, UI, arcade, S, targets, () => {}, {});
const story = new Element('section','operation-story','原行动后果');
const stars = new Element('div','mstars','★★☆'); stars.dataset.stars = '2';
const bonus = new Element('div','mobj','命中率不低于35%');
const oldRow = new Element('div','mrow','原评级A');
const debrief = new Element('div','p5-deb','原战报');
const actions = new Element('div','mact'); const retry = new Element('button','chip','重玩本关'); retry.id = 'res-retry'; actions.appendChild(retry);
const share = new Element('div','mhint mission-share');
const unlocked = new Element('div','mhint','已解锁 1-3');
for (const child of [story, stars, bonus, unlocked, oldRow, debrief, share, actions]) body.appendChild(child);
const mission = { phase: 'done', frozen: true, levelId: '1-2' };
const before = JSON.stringify(mission);
functions._presentMissionResult(mission, { grade: 'A', elapsed: 72 });
const report = body.querySelector('.mission-report'), summary = body.querySelector('.mission-summary');
const out = { order: body.children.map(child => child.className), reportTag: report.tagName, reportOpen: !!report.open,
  oldNodesPreserved: report.contains(story) && report.contains(oldRow) && report.contains(debrief) && body.querySelector('.p5-deb') === debrief,
  summaryPreserved: summary.contains(stars) && summary.contains(bonus) && summary.contains(unlocked),
  sameActions: body.children[0] === actions && actions.children[0] === retry && retry.id === 'res-retry',
  metrics: summary.querySelector('.mission-result-metrics').textContent, noMissionMutation: JSON.stringify(mission) === before };
let calls = 0, stopped = 0; const button = functions._missionActionButton('保存战绩图', () => calls++);
button.onclick({ stopPropagation() { stopped++; } });
out.share = { tag: button.tagName, type: button.type, cls: button.className, calls, stopped };
body = new Element('div'); body.appendChild(new Element('div','p5-death','受击明细'));
const reason = '燃油耗尽 <script>文本</script>';
functions._presentMissionResult({ phase: 'failed' }, { reason, elapsed: 83 });
out.failed = { reason: body.querySelector('.mission-result-reason').textContent, status: body.querySelector('.mission-result-status').textContent,
  keptDeath: !!body.querySelector('.mission-report').querySelector('.p5-death') };
functions.renderDiffChips(); row.children[1].focus();
const pressRight = () => document.activeElement.events.keydown({ key: 'ArrowRight', preventDefault() {}, stopPropagation() {} });
pressRight(); const first = document.activeElement.dataset.diff; pressRight(); const second = document.activeElement.dataset.diff;
functions.renderDiffChips(); const redrawn = document.activeElement.dataset.diff;
S._mission.phase = 'active'; functions.setMissionDifficulty('standard');
const frozenDifficulty = S._mission.difficulty;
const outside = new Element('input'); outside.focus(); functions.setMissionDifficulty('veteran');
out.difficulty = { first, second, redrawn, frozenDifficulty, keepsOutsideFocus: document.activeElement === outside,
  native: row.children.every(child => child.tagName === 'button' && child.type === 'button' && child.attrs.role === 'radio') };
console.log(JSON.stringify(out));
"""
    result = subprocess.run(["node", "-e", script], cwd=ROOT, capture_output=True,
                            text=True, encoding="utf-8", timeout=30)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def test_result_keeps_primary_actions_ahead_of_collapsible_report(mission_presentation):
    assert mission_presentation["order"] == ["mact", "mission-summary", "mhint mission-share", "mission-report"]
    assert mission_presentation["reportTag"] == "details"
    assert not mission_presentation["reportOpen"]
    assert mission_presentation["sameActions"]
    assert mission_presentation["oldNodesPreserved"]
    assert mission_presentation["summaryPreserved"]
    assert mission_presentation["noMissionMutation"]
    assert mission_presentation["metrics"] == "评级A总分1250用时1:12"


def test_result_primary_action_follows_next_level_availability(workspace):
    assert workspace['primaryPaths'] == [['res-next'], ['res-retry'], ['res-retry']]


def test_failed_result_keeps_reason_visible_and_death_report(mission_presentation):
    assert mission_presentation["failed"] == {
        "reason": "燃油耗尽 <script>文本</script>", "status": "行动未完成", "keptDeath": True
    }


def test_share_action_is_native_and_uses_original_callback(mission_presentation):
    assert mission_presentation["share"] == {
        "tag": "button", "type": "button", "cls": "chip", "calls": 1, "stopped": 1
    }


def test_difficulty_arrows_keep_focus_and_active_mission_snapshot(mission_presentation):
    assert mission_presentation["difficulty"] == {
        "first": "veteran", "second": "rookie", "redrawn": "rookie",
        "frozenDifficulty": "rookie", "keepsOutsideFocus": True, "native": True
    }
