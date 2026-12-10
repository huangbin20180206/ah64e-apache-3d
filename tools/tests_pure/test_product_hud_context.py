"""运行HUD真实提示函数，验证任务行动与训练、首访、FPV优先级。"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_mission_context_and_priority_from_real_hud():
    script = r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const source = fs.readFileSync('src/app/70-hud.js', 'utf8');
const extract = name => source.match(new RegExp('function ' + name + '\\([^]*?\n\}', 'm'))[0];
function harness(touch) {
  let homeReads = 0, reason = '降低高度 · 来自归队接口', coach = '';
  const tips = [], S = { mode: 'mission', running: true, spin: 1, _guide: 0,
    _mission: { phase: 'active', deployment: { training: false }, rallyReached: false } };
  const context = vm.createContext({ S, FLY: { state: 'hover', MIN_SPIN: .92 }, fp: { active: false }, rescue: null,
    _hudTouch: touch, TRAIN_NUM: ['①'], TRAIN_STEPS: ['启动旋翼'], toast: text => tips.push(text),
    HOST: { coachTip: () => coach, keyBindings: { display: key => key === 'hoist' ? 'H' : '', formatHint: x => x },
      sortie: { homeGuidance() { homeReads++; return reason; } } },
    document: { getElementById: () => ({ classList: { contains: () => false } }) } });
  vm.runInContext(['_hudKey', '_hudMissionActionTip', '_hudContextTip'].map(extract).join('\n'), context);
  return { context, S, tips, tip: () => context._hudContextTip('空格', 'T', 'C'),
    reads: () => homeReads, setReason: x => reason = x, setCoach: x => coach = x };
}
for (const touch of [false, true]) {
  const h = harness(touch), m = h.S._mission;
  assert.match(h.tip(), /出发.*航线巡航/);
  m.rallyReached = true; assert.match(h.tip(), /接敌.*目标标记/);
  m.returning = true; assert.match(h.tip(), /目标完成 · 返航 · 降低高度 · 来自归队接口/);
  h.setReason('减速 · 接口新状态'); assert.match(h.tip(), /减速 · 接口新状态/);
  assert.equal(h.reads(), 2);
  m.returning = false; m._homeRequested = true; assert.match(h.tip(), /返航补给.*接口新状态/);
  m._homeRequested = false;
  h.context.rescue = { ok: true, state: 'aboard' }; assert.match(h.tip(), /送返医疗点.*接口新状态/);
  h.context.rescue.state = 'holding'; assert.match(h.tip(), /救援.*等待挂接/);
  h.context.rescue.state = 'lifting'; assert.match(h.tip(), /等待幸存者登机/);
  h.context.rescue.state = 'idle'; m.variant = 'timed_rescue';
  assert.match(h.tip(), touch ? /点「绞车」/ : /按 H 放绞车/);
  h.context.rescue.state = 'delivered'; assert.match(h.tip(), /接敌/);
  h.context.FLY.state = 'ground'; h.S.running = false;
  assert.match(h.tip(), touch ? /启动旋翼/ : /按 空格 启动旋翼/);
  h.S.running = true; h.S.spin = .5; assert.match(h.tip(), /旋翼加速中/);
  h.S.spin = 1; assert.match(h.tip(), /起飞/); assert.doesNotMatch(h.tip(), /灯光|切场地/);
  h.context.FLY.state = 'down'; assert.equal(h.tip(), '降落中…');
  h.context.FLY.state = 'hover'; h.S._guide = 2;
  assert.match(h.tip(), /③ 接敌/); assert.match(h.tips.at(-1), /首访起飞完成/);
  assert.doesNotMatch(h.tip(), /灯光|切场地|一键导览/);
  h.S._guide = 0; h.S.mode = 'train'; h.S._train = 1; m.deployment.training = true;
  assert.match(h.tip(), /训练 ①/);
  h.S._guide = 1; h.setCoach('教练 · 当前操作'); assert.equal(h.tip(), '教练 · 当前操作');
  assert.equal(h.S._guide, 0);
  h.context.fp.active = true; h.S._guide = 1; assert.equal(h.tip(), '');
}
const show = harness(false); show.S._mission = null; show.S._guide = 2;
assert.match(show.tip(), /③ 点右上角.*一键导览/);
// 正式关的generic coach在真实guide写入链路中不再覆盖行动阶段。
const integration = harness(false), mission = integration.S._mission;
mission.levelId = '3-3'; integration.setCoach('机炮 · 保持高度并瞄准目标');
const pane = { dataset: {}, style: {}, textContent: '' };
const guideFragment = source.slice(source.indexOf('    const tip = _hudContextTip('), source.indexOf('    S._hudTime = 0;'));
const render = new Function('_hudContextTip', 'UI', 'rotorKey', 'takeoffKey', 'fpvKey', guideFragment);
// 正式简报直到离地才推进active；真实guide链路覆盖地面三个必要动作。
for (const touch of [false, true]) {
  const briefing = harness(touch), m = briefing.S._mission;
  m.phase = 'briefing'; m.frozen = false; briefing.context.FLY.state = 'ground';
  const box = { dataset: {}, style: {}, textContent: '' };
  const refreshBriefing = () => {
    render(briefing.context._hudContextTip, () => box, '空格', 'T', 'C'); return box.textContent;
  };
  briefing.S.running = false; assert.match(refreshBriefing(), /启动旋翼/);
  briefing.S.running = true; briefing.S.spin = .5; assert.match(refreshBriefing(), /旋翼加速中.*起飞/);
  briefing.S.spin = 1; assert.match(refreshBriefing(), /起飞.*出发.*航线巡航/);
  assert.doesNotMatch(refreshBriefing(), /灯光|切场地|导览/);
  m.frozen = true; assert.equal(briefing.context._hudMissionActionTip(), '');
  m.frozen = false;
  for (const phase of ['done', 'failed']) {
    m.phase = phase; m.returning = true; assert.equal(briefing.context._hudMissionActionTip(), '');
  }
  m.phase = 'briefing'; m.returning = false; m.deployment.training = true;
  assert.match(refreshBriefing(), /环境切夜间看灯光/);
  m.deployment.training = false; m.variant = 'train_flight';
  assert.match(refreshBriefing(), /环境切夜间看灯光/);
  briefing.S._mission = null; assert.match(refreshBriefing(), /环境切夜间看灯光/);
}
const refresh = () => { render(integration.context._hudContextTip, () => pane, '空格', 'T', 'C'); return pane.textContent; };
assert.match(refresh(), /^出发/); mission.rallyReached = true; assert.match(refresh(), /^接敌/);
integration.context.rescue = { ok: true, state: 'holding' }; assert.match(refresh(), /^救援/);
integration.context.rescue.state = 'aboard'; assert.match(refresh(), /^送返医疗点/);
integration.context.rescue = null; mission.returning = true; assert.match(refresh(), /目标完成 · 返航/);
integration.context.FLY.state = 'ground'; assert.match(refresh(), /^机炮/);
mission.deployment.training = true; integration.context.FLY.state = 'hover'; assert.match(refresh(), /^机炮/);
mission.deployment.training = false; mission.variant = 'train_flight'; assert.match(refresh(), /^机炮/);
// 调用真实HUD写入片段，稳定100次不重复写文案、dataset或opacity。
let writes = 0;
const guide = { dataset: new Proxy({}, { set(o, k, v) { writes++; o[k] = v; return true; } }),
  style: new Proxy({}, { set(o, k, v) { writes++; o[k] = v; return true; } }),
  set textContent(v) { writes++; this.text = v; } };
const fragment = source.slice(source.indexOf('    const tip = _hudContextTip('), source.indexOf('    S._hudTime = 0;'));
const sync = new Function('_hudContextTip', 'UI', 'rotorKey', 'takeoffKey', 'fpvKey', fragment);
sync(() => '接敌', () => guide, '', '', ''); writes = 0;
for (let i = 0; i < 100; i++) sync(() => '接敌', () => guide, '', '', '');
assert.equal(writes, 0);
"""
    result = subprocess.run(['node', '-e', script], cwd=ROOT, capture_output=True,
                            text=True, encoding='utf-8', timeout=30)
    assert result.returncode == 0, result.stdout + result.stderr
