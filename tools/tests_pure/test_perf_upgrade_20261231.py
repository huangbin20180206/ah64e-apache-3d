# -*- coding: utf-8 -*-
"""2026-12-31 性能与渲染工作包 WP4 纯逻辑回归（node 执行真实源码片段，无浏览器）。

覆盖：
  C1 最终 dpr 上限 ≤2（DPR×画质档倍率先钳制、再叠 DRS）
  C2 applyQuality 不再重置 S._drsScale；DRS 计数拆分为 total/session
  C4 HUD 多普勒/雷达读 samwar.missiles 池（零分配、不调 state()）；威胁反馈 id 集合双缓冲
  C6 触屏（pointer:coarse）默认画质 0.75、桌面 1
  D  剩余 4 处反向 smoothstep 翻正且语义等价
"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _node(script: str):
    res = subprocess.run(["node", "-e", script], cwd=ROOT, capture_output=True, text=True,
                         encoding="utf-8", timeout=60)
    assert res.returncode == 0, res.stdout + res.stderr


def test_final_dpr_never_exceeds_2_and_drs_still_scales():
    _node(r"""
const fs = require('node:fs'), assert = require('node:assert/strict');
const app = fs.readFileSync('src/app/70-app.js', 'utf8');
const cfg = fs.readFileSync('src/app/05-config.js', 'utf8');
const preset = new Function(
  cfg.slice(cfg.indexOf('const QUALITY_PRESETS'), cfg.indexOf('function applySceneAniso'))
  + ';return { QUALITY_PRESETS, qualityPreset };')();
const seg = app.slice(app.indexOf('function resize() {'), app.indexOf("addEventListener('resize', resize);"));
assert.ok(seg.includes('setPixelRatio') && seg.includes('composer.setSize'), 'resize 片段截取失败');
function run(dev, q, drs, w, h) {
  const calls = [];
  const renderer = { setPixelRatio(v) { calls.push(['dpr', v]); }, setSize() {} };
  const W = { camera: { updateProjectionMatrix() {} } };
  const composer = { setSize(pw, ph) { calls.push(['size', pw, ph]); } };
  const S = { quality: q, _drsScale: drs };
  const resize = new Function('innerWidth', 'innerHeight', 'devicePixelRatio', 'S', 'qualityPreset',
    'renderer', 'W', 'composer', seg + '; return resize;')(w, h, dev, S, preset.qualityPreset, renderer, W, composer);
  resize();
  return { dpr: calls.find(c => c[0] === 'dpr')[1], size: calls.find(c => c[0] === 'size') };
}
// [设备 DPR, 画质档, DRS, 期望 dpr]：DPR×档倍率先钳到 2，再乘 DRS
const cases = [
  [2, 2, 1, 2], [2, 1.5, 1, 2], [2, 1, 1, 2], [2, 0.75, 1, 1.5],
  [1, 2, 1, 1.5], [1, 1.5, 1, 1.25], [1, 1, 1, 1], [1, 0.75, 1, 0.75],
  [2, 2, 0.65, 1.3], [3, 2, 1, 2], [3, 1, 1, 2],
];
for (const [dev, q, drs, want] of cases) {
  const r = run(dev, q, drs, 1920, 1080);
  assert.ok(Math.abs(r.dpr - want) < 1e-9, `dpr(${dev},${q},${drs}) = ${r.dpr}，期望 ${want}`);
  assert.ok(r.dpr <= 2 + 1e-9, '最终 dpr 不得超过 2');
  assert.equal(r.size[1], Math.floor(1920 * want)); assert.equal(r.size[2], Math.floor(1080 * want));
}
// 桌面 DPR=1 下四档仍严格递增（test_edge_cases 依赖 0.75<1<2）
const d1 = ['0.75', '1', '1.5', '2'].map(q => run(1, q, 1, 1280, 800).dpr);
assert.ok(d1[0] < d1[1] && d1[1] < d1[2] && d1[2] < d1[3], 'DPR=1 档位 dpr 应递增: ' + d1);
""")


def test_apply_quality_does_not_reset_drs_scale():
    _node(r"""
const fs = require('node:fs'), assert = require('node:assert/strict');
const app = fs.readFileSync('src/app/70-app.js', 'utf8');
const cfg = fs.readFileSync('src/app/05-config.js', 'utf8');
const { qualityPreset } = new Function(
  cfg.slice(cfg.indexOf('const QUALITY_PRESETS'), cfg.indexOf('function applySceneAniso'))
  + ';return { qualityPreset };')();
const start = app.indexOf('function applyQuality(q) {');
const end = app.indexOf('\n}\n', start) + 3;
const seg = app.slice(start, end);
assert.ok(seg.includes('applySceneAniso'), 'applyQuality 片段截取失败');
const st = {};
const S = { _drsScale: 0.8 };
const applyQuality = new Function('S', 'qualityPreset', 'composer', 'resize', 'washfx', 'weather', 'W', 'refl',
  'applySceneAniso', 'renderer', 'dp', seg + '; return applyQuality;')(
  S, qualityPreset,
  { setQuality(q) { st.composerQ = q; } },
  () => { st.resizes = (st.resizes || 0) + 1; },
  { setQualityEffects(v) { st.effects = v; } },
  { setQuality(q) { st.weatherQ = q; } },
  { setShadowQuality() { st.shadow = 1; }, scene: {} },
  { setUpdateRate(v) { st.refl = v; } },
  (r, s, a) => { st.aniso = a; }, {}, { setQuality(q) { st.dpQ = q; } });
applyQuality(0.75);
assert.equal(S.quality, 0.75);
assert.equal(S._drsScale, 0.8, 'applyQuality 不得重置 DRS 缩放（防降档→分辨率回跳振荡）');
assert.equal(st.composerQ, 0.75); assert.equal(st.weatherQ, 0.75); assert.equal(st.dpQ, 0.75);
assert.ok(st.resizes >= 1 && st.effects === qualityPreset(0.75).effects);
// 再次切到 1.5 档，DRS 仍保留
applyQuality(1.5);
assert.equal(S._drsScale, 0.8);
assert.equal(st.composerQ, 1.5);
// 源码层面不再出现 S._drsScale = 1
assert.ok(!/S\._drsScale\s*=\s*1\s*;/.test(seg), 'applyQuality 源码仍含 S._drsScale = 1');
""")


def test_drs_counters_split_total_and_session():
    _node(r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const hud = fs.readFileSync('src/app/70-hud.js', 'utf8');
const seg = hud.slice(hud.indexOf('const _DRS ='), hud.indexOf('function _syncThreatHud('));
let resizes = 0;
const S = { app: 'play', quality: 1, _drsScale: 1, _qCool: 0, _qManual: false, _qAutoOff: false };
const HOST = { resize() { resizes++; } };
const ctx = vm.createContext({ S, HOST, navigator: { webdriver: false }, UI: () => ({}),
  applyQuality: () => {}, toast: () => {}, Float32Array, Math, Number });
vm.runInContext(seg, ctx);
assert.equal(HOST.drs.state().resizes, 0);
assert.equal(HOST.drs.state().sessionResizes, 0);
assert.equal(HOST.drs.setScale(0.8), true);
assert.equal(HOST.drs.setScale(0.9), true);
let st = HOST.drs.state();
assert.equal(st.resizes, 2); assert.equal(st.totalResizes, 2); assert.equal(st.sessionResizes, 2);
assert.equal(resizes, 2);
// reset：session 归零后由复位自身的回 1.0 产生 1 次；total 继续累加不清
HOST.drs.reset(true);
st = HOST.drs.state();
assert.equal(st.scale, 1);
assert.equal(st.resizes, 3); assert.equal(st.totalResizes, 3); assert.equal(st.sessionResizes, 1);
// 再次缩放：total/session 都加 1
HOST.drs.setScale(0.95);
st = HOST.drs.state();
assert.equal(st.resizes, 4); assert.equal(st.sessionResizes, 2);
""")


def test_hud_doppler_and_radar_read_missile_pool_without_state_alloc():
    _node(r"""
const fs = require('node:fs'), assert = require('node:assert/strict');
const hud = fs.readFileSync('src/app/70-hud.js', 'utf8');
// ---- 多普勒块：有 missiles 池时不调用 state()，同一枚导弹只播报一次 ----
const a = hud.indexOf('// 导弹多普勒：');
const b = hud.indexOf('// 座舱损伤视觉', a);
assert.ok(a > 0 && b > a, '找不到多普勒代码块');
const seg = hud.slice(a, b);
const apache = { root: { position: { x: 0, y: 0, z: 0 } } };
const run = (audio, samwar) => new Function('audio', 'samwar', 'apache', seg)(audio, samwar, apache);
let sfx = 0;
const audio = { playSfx(type) { if (type === 'doppler') sfx++; } };
let stateCalls = 0;
const missiles = [
  { on: true, x: 0, y: 0, z: 10, decoyed: false, lost: false },
  { on: false, x: 0, y: 0, z: 5, decoyed: false, lost: false },
];
const pool = { missiles, state() { stateCalls++; throw new Error('有导弹池时不应调用 state()'); } };
for (let i = 0; i < 5; i++) run(audio, pool);
assert.equal(sfx, 1, '同一枚导弹只应播报一次 doppler');
assert.equal(stateCalls, 0, '有导弹池时不得调用 state()');
// 回收（!on）后清 _dop，下一次发射可再次播报
missiles[0].on = false; run(audio, pool);
assert.equal(missiles[0]._dop, false, '回收后应清 _dop');
missiles[0].on = true; run(audio, pool);
assert.equal(sfx, 2, '下一枚导弹进入范围应再次播报');
// 被诱骗/失锁的导弹不播报
missiles[0].on = false; run(audio, pool); missiles[0].on = true; missiles[0].decoyed = true; run(audio, pool);
assert.equal(sfx, 2, '已诱骗导弹不应播报');
// 距离 ≥60 不播报
missiles[0].decoyed = false; missiles[0]._dop = false; missiles[0].z = 61; run(audio, pool);
assert.equal(sfx, 2, '范围外不应播报');
// 旧桩只有 state()：兼容回退
let legacyCalls = 0;
const legacy = { state() { legacyCalls++; return { activeMissiles: [{ x: 0, y: 0, z: 10 }] }; } };
missiles.length = 0;
run(audio, legacy);
assert.equal(legacyCalls, 1);
assert.equal(sfx, 3);
// ---- 雷达块：旧桩回退 state() 仍绘制来袭弹；静态守卫确保池分支存在 ----
assert.ok(hud.includes('const _pool = Array.isArray(samwar.missiles) ? samwar.missiles : null;'), '雷达未优先读导弹池');
assert.ok(/if \(_pool && \(!ms\.on \|\| ms\.decoyed \|\| ms\.lost\)\) continue;/.test(hud), '雷达池分支需按 activeList 同口径过滤');
""")


def test_threat_feedback_reuses_id_set_buffers_and_keeps_contract():
    _node(r"""
const fs = require('node:fs'), assert = require('node:assert/strict');
const HOST = {};
new Function('HOST', 'U2M', fs.readFileSync('src/app/97-threatfeedback.js', 'utf8'))(HOST, 2.27);
const tf = HOST.makeThreatFeedback({ cueCool: 3 });
const lock = { time: 1, sam: { phase: 'lock', missiles: 0, activeMissiles: 0, launchN: 0 }, air: null };
const s1 = tf.evaluate(lock);
assert.equal(s1.top.id, 'sam_lock');
assert.equal(tf.consumeCue().cue, 'sam_lock');
const a0 = tf._activeIds, b0 = tf._nextIds;
const s2 = tf.evaluate({ ...lock, time: 1.2 });
assert.ok(s2 === tf.peek(), 'evaluate 应返回本帧快照本体');
assert.ok(tf._activeIds === b0 && tf._nextIds === a0, '活跃 id 集合应双缓冲轮换复用，不每帧新建');
assert.equal(tf.consumeCue(), null, '持续威胁不得重复播报');
const s3 = tf.evaluate({ time: 2, sam: { phase: 'idle', missiles: 0, activeMissiles: 0, launchN: 0 }, air: null });
assert.equal(s3.cleared, true);
assert.equal(tf.consumeCue(), null);
const s4 = tf.evaluate({ ...lock, time: 5 });
assert.equal(tf.consumeCue().cue, 'sam_lock', '威胁消失且过冷却后再现应重新播报');
// state() 仍返回独立副本（顶层与条目均不与内部快照同址）
const st = tf.state();
assert.ok(st !== tf.peek() && st.top !== tf.peek().top, 'state() 必须返回独立副本');
const act = tf.evaluate({ time: 6, sam: { phase: 'lock', missiles: 1, activeMissiles: 1, nearest: 10, launchN: 1 }, air: null });
const copy = tf.state();
assert.ok(Array.isArray(copy.active) && copy.active.length === act.active.length);
assert.ok(copy.active[0] !== act.active[0], 'active 条目也必须复制');
// reset 后仍可继续评估且不串旧 id
tf.reset();
assert.equal(tf.state().top.id, 'clear');
const s5 = tf.evaluate({ ...lock, time: 9 });
assert.equal(s5.top.id, 'sam_lock');
assert.equal(tf.consumeCue().cue, 'sam_lock');
""")


def test_coarse_pointer_defaults_to_low_quality():
    src = (ROOT / "src" / "app" / "70-app.js").read_text(encoding="utf-8")
    assert "matchMedia('(pointer:coarse)').matches) ? 0.75 : 1" in src, '触屏默认档应为 0.75'
    assert "quality: _startQuality" in src
    assert "deviceMemory" not in src and "saveData" not in src, '不得用 deviceMemory/saveData 改变桌面默认档'


def test_remaining_reversed_smoothstep_equivalent_and_flipped():
    _node(r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const utils = fs.readFileSync('src/app/00-utils.js', 'utf8');
const utilsSmooth = utils.slice(utils.indexOf('const smoothstep ='), utils.indexOf('\n', utils.indexOf('const smoothstep =')));
const valley = fs.readFileSync('src/app/16-valley.js', 'utf8');
const maskSrc = valley.slice(valley.indexOf('function canyonMask(z)'), valley.indexOf('\n', valley.indexOf('function canyonMask(z)')));
const ctx = vm.createContext({ clamp: (v, a, b) => Math.max(a, Math.min(b, v)) });
vm.runInContext(utilsSmooth + '\n' + maskSrc + '\nthis.canyonMask = canyonMask; this.smoothstep = smoothstep;', ctx);
assert.ok(valley.includes('function canyonMask(z) { return 1 - smoothstep(-16.5, -11, z); }'), 'canyonMask 未翻正');
for (let z = -22; z <= -4; z += 0.1) {
  const oldV = ctx.smoothstep(-11, -16.5, z);
  const newV = ctx.canyonMask(z);
  assert.ok(Math.abs(oldV - newV) < 1e-12, `canyonMask(${z}) 语义漂移 ${oldV} vs ${newV}`);
}
const world = fs.readFileSync('src/app/30-world.js', 'utf8');
assert.ok(world.includes('1.0 - smoothstep(6.5, 9.0, r)') && !world.includes('smoothstep(9.0, 6.5, r)'));
assert.ok(world.includes('1.0 - smoothstep(1.5, 14.5, washD)') && !world.includes('smoothstep(14.5, 1.5, washD)'));
const post = fs.readFileSync('src/app/40-post.js', 'utf8');
assert.ok(post.includes('1.0 - smoothstep(gr * 0.22, gr, gd)') && !post.includes('smoothstep(gr, gr * 0.22, gd)'));
const wash = fs.readFileSync('src/app/23-washmedia.js', 'utf8');
assert.ok(wash.includes('1.0 - smoothstep(1.2, 13.0 * altK, r)') && !wash.includes('smoothstep(13.0 * altK, 1.2, r)'));
// GLSL smoothstep 等价性数值抽检（altK≥1 由 FLY.alt≥0 保证，13*altK>1.2）
const ss = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
for (const alt of [0, 2, 8, 20, 40]) {
  const altK = 1 + alt * 0.15;
  for (let r = 0; r <= 90; r += 0.5) {
    assert.ok(Math.abs(ss(13.0 * altK, 1.2, r) - (1 - ss(1.2, 13.0 * altK, r))) < 1e-12);
  }
}
""")


def test_visual_fixes_whitelist_is_empty_now():
    # 既有纯测里的历史白名单已清空：反向字面量断言为「无任何残留」
    src = (ROOT / "tools" / "tests_pure" / "test_visual_fixes_20261231.py").read_text(encoding="utf-8")
    assert "legacy = {" not in src
    assert 'assert out["reversedLiterals"] == []' in src
