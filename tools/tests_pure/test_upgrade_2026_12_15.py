# -*- coding: utf-8 -*-
"""2026-12-15 五维深度升级与优化纯逻辑回归测试。"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _run_node(script: str, is_esm: bool = False):
    cmd = ["node", "--input-type=module", "-"] if is_esm else ["node", "-e", script]
    res = subprocess.run(
        cmd,
        input=script if is_esm else None,
        cwd=ROOT,
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=30,
    )
    assert res.returncode == 0, res.stdout + res.stderr


def test_panel_shift_zero_layout_thrash_with_observers():
    _run_node(r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const js = fs.readFileSync('src/app/70-loop.js', 'utf8');
const seg = js.slice(js.indexOf('const _PS ='), js.indexOf('function _frame('));
let rectCalls = 0, roCb = null, moCb = null;
const panel = { classList: { contains: () => false }, getBoundingClientRect: () => { rectCalls++; return { width: 280, left: 744 }; } };
const body = { classList: { contains: () => false } };
const ctx = {
  innerWidth: 1024, innerHeight: 768,
  S: { app: 'show' }, fp: { active: false },
  W: { camera: { setViewOffset() {}, clearViewOffset() {} } },
  addEventListener() {},
  document: { body, getElementById: id => id === 'panel' ? panel : null },
  ResizeObserver: class { constructor(cb) { roCb = cb; } observe() {} },
  MutationObserver: class { constructor(cb) { moCb = cb; } observe() {} },
};
vm.runInContext(seg, vm.createContext(ctx));
ctx._panelShift(0.016);
assert.equal(rectCalls, 1, '首次初始化只量一次布局');
for (let i = 0; i < 120; i++) ctx._panelShift(0.05);
assert.equal(rectCalls, 1, '有 Observer 时稳态 6 秒连续帧不得再次触发布局读取');
moCb();
ctx._panelShift(0.016);
assert.equal(rectCalls, 2, 'DOM 属性变化触发 MutationObserver 后立即重算');
roCb();
ctx._panelShift(0.016);
assert.equal(rectCalls, 3, 'ResizeObserver 回调触发后立即重算');
""")


def test_targetprops_cross_prop_batching_with_three():
    _run_node(r"""
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const THREE = await import('data:text/javascript;base64,' + fs.readFileSync('src/three.module.min.js').toString('base64'));
const utils = fs.readFileSync('src/app/00-utils.js', 'utf8');
const models = fs.readFileSync('src/app/16-targetmodels.js', 'utf8');
const props = fs.readFileSync('src/app/16-targetprops.js', 'utf8');
const mergeHelper = models.slice(models.indexOf('function mergeTargetStatics('), models.indexOf('// ---------- P5-G1 真实残骸'));
const sharedMat = new THREE.MeshStandardMaterial({ color: 0x887766, transparent: true, opacity: 0.9 });
const fakeSrc = new THREE.Group();
fakeSrc.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), sharedMat));
const ctx = vm.createContext({
  THREE, PI: Math.PI, TAU: Math.PI * 2, U2M_INV: 1 / 2.27, Promise, Set, Map, Array, Math, console,
  performance: { now: () => 1000 },
  scorchTexture: () => null,
});
ctx.THREE = { ...THREE, GLTFLoader: class { load(_u, ok) { ok({ scene: fakeSrc }); } } };
vm.runInContext(utils + '\n' + mergeHelper + '\n' + props, ctx);
const parent = new THREE.Group();
ctx.placeProps(parent, [['fueltank', 10, 0, 0], ['fueltank', 14, 0, 1.1], ['fueltank', 18, 0, 0.5]]);
await new Promise(r => setTimeout(r, 20));
const batch = parent.getObjectByName('props-static-batch');
assert.ok(batch, '静态道具应进入统一 props-static-batch 容器');
let meshes = 0;
batch.traverse(o => { if (o.isMesh) meshes++; });
assert.equal(meshes, 1, '3 个同款 opaque 储油罐跨件合批后应仅为 1 个 Draw Call');
""", is_esm=True)


def test_scenery_and_ground_shader_guards_and_atmo():
    _run_node(r"""
const fs = require('node:fs'), assert = require('node:assert/strict');
const sc = fs.readFileSync('src/app/31-scenery.js', 'utf8');
assert.ok(sc.includes("normal_fragment_begin") && sc.includes("console.warn('[scenery]"), '树面片注入需带锚点缺失告警');
const wd = fs.readFileSync('src/app/30-world.js', 'utf8');
assert.ok(wd.includes('ground_atmo_v1') && wd.includes('uGroundMacroAmt') && wd.includes('uGroundScatter'), '远景地面应含防平铺与前向散射注入');
const env = fs.readFileSync('src/app/32-envpreset.js', 'utf8');
assert.ok(env.includes('W.groundAtmo') && env.includes('dusk: 0.42'), '预设切换需同步远景空气透视参数');
""")


def test_flir_all_entities_and_wreck_cooling():
    _run_node(r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const makeMat = () => {
  const m = { userData: {}, emissiveIntensity: 0.1, emissiveMap: null,
    emissive: { v: 0x101010, getHex() { return this.v; }, setRGB() { this.v = 0xffffff; }, setHex(x) { this.v = x; } } };
  return m;
};
const wrapObj = m => ({ visible: true, traverse(fn) { fn({ isMesh: true, material: m }); } });
const mInf = makeMat(), mAir = makeMat(), mEnemy = makeMat(), mNar = makeMat(), mWreck = makeMat();
const wreck = wrapObj(mWreck);
const deadTarget = { alive: false, burn: 12, burn0: 24, wreck, group: { visible: false } };
const ctx = {
  HOST: { nvSources: {
    infantry: { meshes: { alive: wrapObj(mInf) } },
    air: { list: [{ alive: true, g: wrapObj(mAir) }] },
    enemyVis: { units: [{ g: wrapObj(mEnemy) }] },
    narrative: { group: wrapObj(mNar) },
  } },
  composer: {}, S: { env: 'night', weather: 'none' }, ENV_PRESETS: { night: { hemi: 0.14 } },
  apache: { root: { position: { x: 0, y: 8, z: 0 } } },
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  targets: { targets: [deadTarget], town: null, canyon: null },
};
vm.createContext(ctx);
for (const f of ['94-nightvision.js', '70-nightops.js', '70-battlefield.js']) {
  let src = fs.readFileSync('src/app/' + f, 'utf8');
  if (f === '70-battlefield.js') src = src.split('function _gamepadIntent(')[0];
  vm.runInContext(src, ctx);
}
ctx.nightVision = ctx.HOST.nightVision = ctx.HOST.makeNightVision();
ctx.nightVision.setMode('flir');
ctx._tickNightVision(0.016);
assert.equal(ctx.composer.thermal, 1);
assert.equal(ctx.composer.thermalMode, 2, 'FLIR 档应置 thermalMode=2');
for (const [name, mat] of [['步兵', mInf], ['空中靶机', mAir], ['敌机', mEnemy], ['基地设施', mNar], ['燃烧残骸', mWreck]]) {
  assert.equal(mat.emissive.getHex(), 0xffffff, name + ' 应被标记热源');
}
deadTarget.burn = 0;
ctx._tickNightVision(0.016);
assert.equal(mWreck.emissive.getHex(), 0x101010, '残骸熄灭冷却后应自动恢复暗态');
ctx.nightVision.setMode('off');
ctx._tickNightVision(0.016);
assert.equal(mInf.emissive.getHex(), 0x101010, '关闭夜视后步兵热态应完整还原');
""")


def test_explosion_impact_feedback_and_reduced_motion():
    _run_node(r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const start = fs.readFileSync('src/app/70-start.js', 'utf8');
const body = start.slice(start.indexOf('rig.onExplosionImpact ='), start.indexOf('rig.onBattlefieldRumble ='));
const runCase = (reduced, allow) => {
  const ctx = {
    rig: {}, HOST: { killcam: { allow, on: false } }, apache: { root: { position: { x: 0, y: 4, z: 0 } } },
    S: { mode: 'mission', _reducedMotion: reduced, _shake: 0, _flash: 0, _hitstop: 0 },
  };
  vm.runInContext(body, vm.createContext(ctx));
  ctx.rig.onExplosionImpact(0, 0, 10, 3);
  return ctx.S;
};
const normal = runCase(false, true);
assert.ok(normal._shake > 0.5 && normal._flash > 0 && normal._hitstop > 0, '标准模式下地狱火近爆应触发震屏、微闪与受控顿帧');
const rm = runCase(true, true);
assert.equal(rm._hitstop, 0, '降低动态模式下禁用顿帧');
assert.equal(rm._flash, 0, '降低动态模式下禁用闪白');
assert.ok(rm._shake <= normal._shake * 0.26, '降低动态模式下震屏至少衰减至 25%');
const wd = runCase(false, false);
assert.equal(wd._hitstop, 0, 'webdriver 下禁用顿帧');
""")


def test_tactical_radar_range_sam_missile_and_lock():
    _run_node(r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const hud = fs.readFileSync('src/app/70-hud.js', 'utf8');
const seg = hud.slice(hud.indexOf('let _radarTimer = 0;'), hud.indexOf('// 2026-11-07：本函数由 _frame'));
const nodes = { 'tac-radar': { style: {} }, 'tac-radar-range': { textContent: '270m' }, 'tac-radar-cnt': {}, 'tac-radar-info': { style: {} } };
const ops = [];
const ctx2d = {
  clearRect() {}, beginPath() {}, closePath() {}, arc() { ops.push('arc'); }, moveTo() {}, lineTo() {},
  fill() {}, stroke() { ops.push('stroke'); }, fillRect() {}, strokeRect() {}, fillText() {},
  save() {}, restore() {}, setLineDash(v) { if (v && v.length) ops.push('dash'); },
};
nodes['tac-radar-cv'] = { getContext: () => ctx2d };
const ctx = {
  HOST: {}, S: { mode: 'mission', running: true, radarPhase: 0 }, U2M: 2.27, FLY: { yaw: 0 },
  apache: { root: { position: { x: 0, y: 10, z: 0 } } },
  targets: { enabled: true, targets: [{ alive: true, type: 'sam', pos: { x: 20, z: 30 } }] },
  samwar: { state: () => ({ activeMissiles: [{ x: 10, z: 25 }] }) },
  fp: { lockedTarget: { pos: { x: 20, z: 30 } } },
  air: null, enemyAir: null, narrative: null, rescue: null,
  _radarCv: null, _radarCtx: null,
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  toast() {}, UI: id => nodes[id] || null,
};
vm.runInContext(seg, vm.createContext(ctx));
assert.equal(ctx.HOST.cycleRadarRange(), 220, '270m 后应切换到 499m (220u)');
assert.equal(nodes['tac-radar-range'].textContent, '499m');
assert.equal(ctx.HOST.cycleRadarRange(), 80, '499m 后应切换到 182m (80u)');
assert.equal(ctx.HOST.cycleRadarRange(), 120, '182m 后回到 272m (120u)');
ctx.updateTacticalRadar(0.1);
assert.ok(ops.includes('dash'), '应绘制 SAM 防空虚线包线圈');
assert.ok(ops.includes('arc'), '应绘制在空导弹与圆环');
""")


def test_flight_assist_hover_braking_and_vrs_guard():
    _run_node(r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const src = fs.readFileSync('src/app/46-fpview.js', 'utf8');
const step = (assist) => {
  const ctx = {
    HOST: { S: { flightAssist: assist, _airflow: { x: 4, z: 0, gust: 0.5 }, _leanP: 0, _leanR: 0 }, groundHeightAt: () => 0, makeHeldInputs: () => ({ state: {} }) },
    FLY: { x: 0, z: 0, alt: 20, yaw: 0, pitch: 0, roll: 0, vrs: false, vrsBuffet: 0, ige: 1, auto: false },
    FLY_BOUND: 200, keys: { q: true }, addEventListener() {},
    document: { pointerLockElement: {}, addEventListener() {} },
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)), PI: Math.PI,
    toast() {}, rnd: () => 0.5, performance: { now: () => 0 },
  };
  vm.runInContext(src + '\nthis.FPView = FPView;', vm.createContext(ctx));
  const fp = Object.assign(Object.create(ctx.FPView.prototype), {
    active: true, vYaw: 0, vPitch: 0, spd: 12, vSide: 0, vy: -5, SPD_MAX: 16, SPD_REV: 6, _syncCapture() {},
  });
  for (let i = 0; i < 30; i++) fp.updateFlight(1 / 30);
  return { spd: fp.spd, x: ctx.FLY.x, vrs: ctx.FLY.vrs, vy: fp.vy };
};
const sim = step(false);
const ast = step(true);
assert.ok(ast.spd < sim.spd * 0.35, '稳飞辅助松杆 1 秒应比拟真模式更迅速刹停');
assert.ok(Math.abs(ast.x) < Math.abs(sim.x) * 0.4, '稳飞辅助侧风漂移应大幅减小');
assert.equal(ast.vrs, false, '稳飞辅助下应抑制涡环失速触发');
assert.ok(ast.vy >= -2.31, '稳飞辅助下沉率应受限防失速');
""")
