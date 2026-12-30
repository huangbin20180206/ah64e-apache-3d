"""真实源码的按钮认领、时间积分及归队门禁回归，不创建渲染器。"""
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
FIXTURE = r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
class Node {
  constructor() {
    this.events = {}; this.style = {}; this.attributes = {}; this.captured = new Set();
    const classes = new Set();
    this.classList = { add: k => classes.add(k), remove: k => classes.delete(k),
      contains: k => classes.has(k), toggle(k, on) {
        if (on === undefined) on = !classes.has(k);
        on ? classes.add(k) : classes.delete(k); return on;
      } };
  }
  addEventListener(type, fn) { (this.events[type] ||= []).push(fn); }
  dispatch(type, data = {}) {
    const event = { button: 0, pointerId: 1, clientX: 34, clientY: 34, ...data,
      preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
    for (const fn of (this.events[type] || [])) fn(event);
    return event;
  }
  click() { this.dispatch('click', { detail: 0 }); }
  setAttribute(k, v) { this.attributes[k] = v; }
  setPointerCapture(id) { this.captured.add(id); }
  hasPointerCapture(id) { return this.captured.has(id); }
  releasePointerCapture(id) { this.captured.delete(id); }
  getBoundingClientRect() { return { left: 0, top: 0, width: 68, height: 68 }; }
}
function harness(files) {
  const nodes = {}, globalEvents = new Node(), document = new Node();
  document.body = new Node();
  const counters = { start: 0, hoist: 0, chaff: 0, radarChaff: 0, flare: 0, hf: 0, stop: 0 };
  const UI = id => nodes[id] ||= new Node();
  document.getElementById = UI;
  UI('btn-start').addEventListener('click', () => counters.start++);
  const ctx = vm.createContext({ document, window: {}, UI,
    addEventListener: (type, fn) => globalEvents.addEventListener(type, fn),
    setTimeout() {}, clearTimeout() {}, setInterval() {}, clearInterval() {},
    MutationObserver: class { observe() {} },
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    FLY: { x: 0, z: 0, alt: 10, userAlt: null, state: 'hover', fp: false },
    fp: { active: false }, NIGHT: {},
    actHoist() { counters.hoist++; }, actChaff() { counters.chaff++; }, actRadarChaff() { counters.radarChaff++; },
    launchFlare() { counters.flare++; }, cycleNightVision() {}, toast() {}, radioSay() {},
    S: { app: 'play', mode: 'mission', _mission: { phase: 'active', returning: true, levelId: '2-1',
      deployment: { training: false, returnRequired: true, home: { x: 0, z: 0 },
        rally: { x: 0, z: 100 }, center: { x: 0, z: 200 } } } },
    playState: { mapOpen: false }, rescue: null, U2M: 2.27,
  });
  const run = script => vm.runInContext(script, ctx);
  const read = file => fs.readFileSync('src/app/' + file, 'utf8');
  run(read('01-host.js'));
  run(`HOST.uiSession = { paused: false }; HOST.isGameplayInputBlocked = () => false;
    HOST.flightInput = HOST.makeHeldInputs(['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'a', 'd']);
    HOST.groundHeightAt = () => 0; HOST.sortie = { stop() {} };
    this.HOST = HOST;
    this.rig = { triggers: HOST.makeHeldInputs(['gun', 'rocket']),
      setTrigger(source, weapon, on) { this.triggers.set(source, weapon, on); },
      get gunOn() { return this.triggers.state.gun; },
      get rocketOn() { return this.triggers.state.rocket; }, launchHf() { return true; } };`);
  for (const file of files) run(read(file));
  return { ctx, run, UI, globalEvents, counters };
}
"""


def run_node(script):
    result = subprocess.run(["node", "-e", FIXTURE + script], cwd=ROOT,
                            capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert result.returncode == 0, result.stdout + result.stderr


def test_native_click_and_owned_held_buttons():
    run_node(r"""
const h = harness(['77-mobilefire.js']), fire = h.ctx.HOST.mobileFire;
const tap = h.UI('mf-start'), gun = h.UI('mf-gun');
tap.dispatch('pointerdown'); assert.equal(h.counters.start, 0);
tap.dispatch('pointerup'); tap.dispatch('click', { detail: 1 });
assert.equal(h.counters.start, 1, '指针动作只在兼容 click 执行一次');
const key = tap.dispatch('keydown', { key: 'Enter' });
assert.equal(key.stopped, true); assert.ok(!key.prevented);
for (const repeatKey of ['Enter', ' ']) {
  const repeat = tap.dispatch('keydown', { key: repeatKey, repeat: true });
  assert.equal(repeat.stopped, true);
  assert.equal(repeat.prevented, true, '重复按键不得产生原生按钮的默认激活');
}
const firstSpace = tap.dispatch('keydown', { key: ' ', repeat: false });
assert.equal(firstSpace.stopped, true); assert.ok(!firstSpace.prevented, '首次空格保留原生默认动作');
const release = tap.dispatch('keyup', { key: ' ', repeat: false });
assert.equal(release.stopped, true); assert.ok(!release.prevented, '空格释放保留原生click');
tap.click(); assert.equal(h.counters.start, 2, '保留辅助激活 click');
const radarChaff = h.UI('mf-radar-chaff');
radarChaff.dispatch('click', { detail: 1 });
assert.equal(h.counters.radarChaff, 1, '触屏箔条按钮只走箔条动作');
gun.dispatch('pointerdown', { pointerId: 11 });
gun.dispatch('pointerdown', { pointerId: 12 });
gun.dispatch('pointerup', { pointerId: 12 });
assert.equal(h.ctx.rig.gunOn, true, '额外手指松开不得释放认领者');
assert.equal(fire.state().held, 1);
gun.dispatch('keydown', { key: ' ' });
gun.dispatch('pointercancel', { pointerId: 11 });
assert.equal(h.ctx.rig.gunOn, true, '触屏松开不得覆盖键盘按钮来源');
gun.dispatch('keyup', { key: ' ' }); assert.equal(h.ctx.rig.gunOn, false);
gun.dispatch('keydown', { key: ' ' }); gun.dispatch('keydown', { key: 'Enter' });
gun.dispatch('keyup', { key: ' ' }); assert.equal(h.ctx.rig.gunOn, true);
gun.dispatch('keyup', { key: 'Enter' }); assert.equal(h.ctx.rig.gunOn, false);
const rocket = h.UI('mf-rk');
gun.dispatch('pointerdown', { pointerId: 51 }); rocket.dispatch('pointerdown', { pointerId: 52 });
gun.dispatch('lostpointercapture', { pointerId: 52 });
assert.equal(h.ctx.rig.gunOn, true); assert.equal(h.ctx.rig.rocketOn, true);
gun.dispatch('pointerup', { pointerId: 51 });
assert.equal(h.ctx.rig.gunOn, false); assert.equal(h.ctx.rig.rocketOn, true);
rocket.dispatch('pointerup', { pointerId: 52 });
for (const event of ['pointercancel', 'lostpointercapture']) {
  gun.dispatch('pointerdown', { pointerId: 8 });
  gun.dispatch(event, { pointerId: 8 });
  assert.equal(fire.state().held, 0); assert.equal(h.ctx.rig.gunOn, false);
}
h.ctx.rig.setTrigger('gamepad', 'gun', true);
gun.dispatch('keydown', { key: 'Enter' }); gun.dispatch('blur');
assert.equal(h.ctx.rig.gunOn, true, '按钮失焦仅释放自己的来源');
h.ctx.rig.setTrigger('gamepad', 'gun', false);
for (const stop of [() => h.globalEvents.dispatch('blur'), () => fire.reset()]) {
  gun.dispatch('pointerdown'); gun.dispatch('keydown', { key: ' ' }); stop();
  assert.equal(fire.state().held, 0); assert.equal(h.ctx.rig.gunOn, false);
  assert.equal(gun.attributes['aria-pressed'], 'false');
}
h.ctx.HOST.uiSession.paused = true;
gun.dispatch('pointerdown'); gun.dispatch('keydown', { key: 'Enter' }); tap.click();
assert.equal(h.ctx.rig.gunOn, false); assert.equal(h.counters.start, 2);
h.ctx.HOST.uiSession.paused = false;
gun.dispatch('keydown', { key: 'Enter', repeat: true });
assert.equal(h.ctx.rig.gunOn, false, '恢复后的旧按键重复不重拉扳机');
gun.dispatch('keyup', { key: 'Enter' }); gun.dispatch('click');
assert.equal(h.ctx.rig.gunOn, false, '恢复后的兼容 click 不重拉扳机');
""")


def test_stick_altitude_uses_frame_time_and_releases():
    run_node(r"""
function fly(moves) {
  const h = harness(['76-mobile.js']), stick = h.ctx.HOST.mobileSticks, r = h.UI('mstick-r');
  r.dispatch('pointerdown', { clientY: 0, pointerId: 5 });
  for (let frame = 0; frame < 120; frame++) {
    if (frame % (120 / moves) === 0) r.dispatch('pointermove', { clientY: 0, pointerId: 5 });
    stick.update(1 / 60);
  }
  const altitude = h.ctx.FLY.userAlt;
  r.dispatch('pointerup', { pointerId: 5 }); stick.update(1);
  assert.equal(h.ctx.FLY.userAlt, altitude, '松手保高');
  assert.ok(!r.captured.size); return altitude;
}
assert.ok(Math.abs(fly(20) - fly(120)) < .1);
assert.ok(Math.abs(fly(20) - 26) < 1e-8, '两秒全偏转升高16u');
const h = harness(['76-mobile.js']), stick = h.ctx.HOST.mobileSticks, r = h.UI('mstick-r');
r.dispatch('keydown', { key: 'ArrowUp' }); stick.update(.5);
assert.equal(h.ctx.FLY.userAlt, 14);
r.dispatch('keydown', { key: 'ArrowUp', repeat: true }); stick.update(.5);
assert.equal(h.ctx.FLY.userAlt, 18, '键盘重复只维持意图');
r.dispatch('keyup', { key: 'ArrowUp' }); stick.update(1); assert.equal(h.ctx.FLY.userAlt, 18);
for (const end of ['pointercancel', 'lostpointercapture']) {
  r.dispatch('pointerdown', { pointerId: 7, clientY: 0 });
  r.dispatch('pointerdown', { pointerId: 9, clientY: 68 });
  r.dispatch('pointerup', { pointerId: 9 });
  assert.equal(stick.state().r.altitudeIntent, 1);
  r.dispatch(end, { pointerId: 7 }); assert.equal(stick.state().r.altitudeIntent, 0);
}
h.ctx.HOST.flightInput.set('keyboard', 'a', true);
r.dispatch('pointerdown', { clientX: 0 }); stick.reset();
assert.equal(h.ctx.HOST.flightInput.state.a, true, '归中保留其他输入源');
r.dispatch('keydown', { key: 'ArrowUp' }); r.dispatch('pointerdown', { clientY: 0 });
h.ctx.HOST.uiSession.paused = true; stick.update(1);
assert.equal(h.ctx.FLY.userAlt, 18); assert.equal(stick.state().r.altitudeIntent, 0);
h.ctx.HOST.uiSession.paused = false;
r.dispatch('keydown', { key: 'ArrowUp', repeat: true });
stick.update(1); assert.equal(h.ctx.FLY.userAlt, 18);
r.dispatch('keydown', { key: 'ArrowDown' }); h.globalEvents.dispatch('blur');
stick.update(1); assert.equal(h.ctx.FLY.userAlt, 18);
""")


def test_home_feedback_uses_original_strict_gates_and_coach_priority():
    run_node(r"""
const h = harness(['70-sortie.js', '73-coach.js']), host = h.ctx.HOST;
const state = () => host.sortie.state().homeCheck;
h.ctx.FLY.alt = 3; h.run('updateSortieNav(.5)');
assert.equal(state().reason, 'stable'); assert.equal(state().stable, .5);
assert.equal(state().required, 1.5); assert.equal(state().ready, true);
const copied = state(); copied.stable = 99; assert.equal(state().stable, .5);
assert.ok(host.coachTip().includes('保持稳定 0.5/1.5 秒'));
assert.ok(h.UI('sortie-status').textContent.includes('保持稳定 0.5/1.5 秒'));
h.ctx.FLY.x = 8; h.run('updateSortieNav(.5)');
assert.equal(state().reason, 'outside'); assert.equal(state().stable, 0);
h.ctx.FLY.x = 0; h.ctx.FLY.alt = 4; h.run('updateSortieNav(.5)');
assert.equal(state().reason, 'altitude'); assert.equal(state().stable, 0);
h.ctx.FLY.alt = 3; h.ctx.FLY.state = 'up'; h.run('updateSortieNav(.5)');
assert.equal(state().reason, 'takeoff'); assert.equal(state().stable, 0);
h.ctx.FLY.state = 'hover'; h.ctx.FLY.x = 3; h.run('sortie.last = {x:0,z:0}; updateSortieNav(1)');
assert.equal(state().speed, 3); assert.equal(state().reason, 'speed'); assert.equal(state().stable, 0);
h.run('sortie.on = true; sortie.speed = 3; updateSortieNav(.5)');
assert.equal(state().reason, 'speed', '巡航速度门禁同样严格');
h.run('sortie.on = false; updateSortieNav(.5)');
assert.equal(state().stable, .5); assert.equal(h.run('sortieAwaitReturn(S._mission)'), true);
h.run('updateSortieNav(1)');
assert.equal(state().stable, 1.5); assert.equal(h.run('sortieAwaitReturn(S._mission)'), false);
h.run('sortie.homeStable = 1.499');
assert.ok(host.sortie.homeGuidance().includes('1.4/1.5 秒'), '未达门禁时不可四舍五入为已稳定');
assert.equal(h.run('sortieAwaitReturn(S._mission)'), true);
h.ctx.S._mission.returning = false; h.run('updateSortieNav(.5)');
assert.equal(state().ready, false); assert.equal(state().stable, 0);
delete h.ctx.S._mission.deployment; assert.equal(state(), null);
""")
