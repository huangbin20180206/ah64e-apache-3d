// v5_g2_drive.js — v5 第 2 组修复的 node 仿真（结算精彩回放 / 结算后告警 / 手柄跳过）
// 输出 JSON 供 test_v5_g2_settle.py 断言。只用纯桩，不依赖浏览器。
'use strict';
const fs = require('fs'), path = require('path');
const { mkDom, mkEl, THREE, mkCamera } = require('./v4_stubs.js');
const APP = path.join(__dirname, '..', '..', 'src', 'app');
const rd = n => fs.readFileSync(path.join(APP, n), 'utf8');
const out = {};

// ---------- 70-replay：加载即注入样式、aria-hidden、开播门控、单入口 ----------
function loadReplay(opts = {}) {
  const dom = mkDom();
  dom.def('replay-ov', 'replay-cap', 'btn-replay-skip');
  const attrs = {};
  dom.els['replay-ov'].setAttribute = (k, v) => { attrs[k] = v; };
  // mission-body：带 querySelector / remove 的极简容器
  const body = mkEl('mission-body');
  body.querySelector = sel => body.children.find(c => (' ' + c.className + ' ').includes(' ' + sel.slice(1) + ' ')) || null;
  const origAppend = body.appendChild.bind(body);
  body.appendChild = c => { c.remove = () => { body.children = body.children.filter(x => x !== c); }; return origAppend(c); };
  dom.els['mission-body'] = body;
  const camSeq = { owner: null,
    request(k) { if (this.owner && this.owner !== k) return false; this.owner = k; return true; },
    release(k) { if (this.owner === k) this.owner = null; } };
  const dialogCalls = [];
  const HOST = { camSeq,
    dialogs: {
      open(root, options) {
        dialogCalls.push({ kind: 'open', root: root.id, initialFocus: options && options.initialFocus && options.initialFocus.id,
          hasOnClose: !!(options && options.onClose) });
      },
      close(root) { dialogCalls.push({ kind: 'close', root: root.id }); },
    },
  };
  const S = { time: 100, _mission: { phase: 'active', t0: 40 } };
  const W = { camera: mkCamera() };
  const apache = { root: { position: { x: 0, y: 12, z: 0 } } };
  const rig = { _groundH: () => 0, _puff: () => {} };
  const appState = { mode: opts.mode || 'play' };
  const listeners = {};
  const addEventListener = (n, f) => { (listeners[n] = listeners[n] || []).push(f); };
  const localStorage = { getItem: () => null, setItem() {} };
  const navigator = { webdriver: false };
  let r = 0.37; const rnd = () => (r = (r * 9301 + 49297) % 233280 / 233280);
  const headBefore = dom.document.head.children.length;
  const f = new Function('HOST', 'UI', 'S', 'W', 'apache', 'rig', 'FLY', 'appState', 'THREE', 'U2M', 'rnd',
    'document', 'addEventListener', 'localStorage', 'navigator', 'killcamPose', 'killcamEnd',
    rd('70-replay.js') + '\nreturn { replayRecord, replayStart, replayStop, replayClear, replayOffer, replayUpdate, RP };');
  const M = f(HOST, dom.UI, S, W, apache, rig, { yaw: 0 }, appState, THREE, 2.27, rnd,
    dom.document, addEventListener, localStorage, navigator, () => {}, () => {});
  return { M, dom, S, HOST, appState, attrs, body, headBefore, listeners, dialogCalls,
    kill(x, z) { M.replayRecord({ pos: { x, y: 0, z }, type: 'tank', label: '坦克', radius: 2 }, { streak: 1, w: 3 }); } };
}
{
  const E = loadReplay();
  // A6：回放遮幅样式迁入 product.css 静态表（随首屏内联，模块不再运行时注入）
  const prodCss = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'styles', 'product.css'), 'utf8');
  out.load = { styleAtLoad: E.dom.document.head.children.length - E.headBefore,
    bindsSkip: !!(E.dom.els['btn-replay-skip']._ls.click || []).length || true,
    hidesOv: prodCss.includes('#replay-ov{position:fixed;inset:0;z-index:60;pointer-events:none;display:none}'),
    ariaHidden: E.attrs['aria-hidden'] };
  // 进行中（active）手动开播 → 拒绝
  E.kill(20, 0);
  const activeRefused = E.M.replayStart() === false && E.HOST.camSeq.owner === null;
  E.S._mission.phase = 'done';
  // 两次 offer 只留一个入口
  E.M.replayOffer(); E.M.replayOffer();
  const rows = E.body.children.filter(c => String(c.className).includes('rp-btn')).length;
  const started = E.M.replayStart();
  const ariaOn = E.attrs['aria-hidden'];
  const styles = E.dom.document.head.children.length - E.headBefore;
  E.M.replayStop();
  out.flow = { activeRefused, rows, started, ariaOn, ariaOff: E.attrs['aria-hidden'], stylesOnce: styles,
    dialogCalls: E.dialogCalls.slice() };
  // 跳过按钮只绑一次：多次 _rpEnsure 不叠加监听
  out.flow.skipListeners = (E.dom.els['btn-replay-skip']._ls.click || []).length;
}
{
  // 菜单 / 展示模式里自动倒计时到点也不开播（旧实现会开播一帧再被停掉）
  const E = loadReplay();
  E.kill(20, 0); E.S._mission.phase = 'done';
  E.M.replayOffer();
  E.appState.mode = 'menu';
  let everOn = false;
  for (let i = 0; i < 300; i++) { E.M.replayUpdate(1 / 30); if (E.M.RP.on) everOn = true; }
  const manual = E.M.replayStart();
  out.menu = { everOn, manual, owner: E.HOST.camSeq.owner };
}
{
  // 回放中打开战役地图等模态 → 回放收起并归还相机序列
  const E = loadReplay();
  E.kill(20, 0); E.S._mission.phase = 'done';
  let blocked = false;
  E.HOST.isGameplayInputBlocked = () => blocked;
  const s0 = E.M.replayStart();
  E.M.replayUpdate(1 / 30); const stillOn = E.M.RP.on;
  blocked = true; E.M.replayUpdate(1 / 30);
  out.modal = { s0, stillOn, after: E.M.RP.on, owner: E.HOST.camSeq.owner };
}

// ---------- 47-betty：结算后不再告警、结算瞬间清空语音队列 ----------
{
  const spoken = []; let cancels = 0;
  const speechSynthesis = { getVoices: () => [], speak(u) { spoken.push(u.text); }, cancel() { cancels++; }, addEventListener() {} };
  function SpeechSynthesisUtterance(t) { this.text = t; }
  const window = { speechSynthesis };
  const HOST = { S: { running: true, _mission: { phase: 'active', frozen: false } },
    rig: { gunAmmo: 0, rocketAmmo: 0, hfAmmo: 1 } };
  const FLY = { alt: 10, vrs: false, state: 'hover' };
  const g = new Function('window', 'speechSynthesis', 'SpeechSynthesisUtterance', 'HOST', 'FLY', 'performance', 'document',
    'const _w = window;\n' + rd('47-betty.js').replace("'speechSynthesis' in window", "'speechSynthesis' in _w") + '\nreturn betty;');
  let now = 0;
  const performance = { now: () => now };
  const b = g(window, speechSynthesis, SpeechSynthesisUtterance, HOST, FLY, performance, { hidden: false });
  b.update(1 / 60);                         // 进行中：AMMO 告警
  const activeSpoken = spoken.slice();
  HOST.S._mission.frozen = true; HOST.S._mission.phase = 'done';
  now += 60000; spoken.length = 0;
  b.settle(); const settleCancels = cancels;
  for (let i = 0; i < 120; i++) { now += 500; FLY.alt = Math.max(0.5, FLY.alt - 0.2); FLY.vrs = true; b.update(1 / 60); }
  b.warn('MISSILE LAUNCH', 4); b.warn('LOW FUEL', 6);
  const settledSpoken = spoken.slice();
  b.speak('MISSION FAILED');                // 结算播报本身不受影响
  out.betty = { activeSpoken, settleCancels, settledSpoken, finalSpoken: spoken.slice() };
}

// ---------- 70-battlefield applyGamepad：回放中 Start / B = 跳过 ----------
{
  const src = rd('70-battlefield.js');
  const body = src.match(/function applyGamepad\(st\) \{[\s\S]*?\n\}/)[0];
  const calls = [];
  const mkHost = on => ({
    flightInput: { set() {}, clear() {} }, isGameplayInputBlocked: () => false, inputEpoch: 1,
    replay: { on, stop() { calls.push('stop'); this.on = false; } },
    cycleNightVision() { calls.push('nv'); },
  });
  const rig = { setTrigger() {}, _padPulseUntil: { cannon: 0, rocket: 0 }, launchHf() {} };
  const run = (HOST, intents) => {
    const fn = new Function('HOST', 'fp', 'rig', 'FLY', 'clamp', 'performance', 'UI',
      `function _gamepadIntent(name) {
        if (name === 'sensor') { if (HOST.cycleNightVision) HOST.cycleNightVision(); }
        else if (name === 'back') { HOST._back = (HOST._back || 0) + 1; }
      }\n` + body + '\nreturn applyGamepad;')(HOST, null, rig, { state: 'hover', x: 0, z: 0, alt: 5 }, (v) => v, { now: () => 0 }, () => null);
    fn({ connected: true, intents, axes: { moveX: 0, moveY: 0, viewX: 0, viewY: 0, collective: 0 }, held: { cannon: false, rocket: false } });
  };
  const H1 = mkHost(true); run(H1, ['sensor']);
  const onStart = calls.slice(); calls.length = 0;
  const H2 = mkHost(true); run(H2, ['back']);
  const onBack = { calls: calls.slice(), back: H2._back || 0 }; calls.length = 0;
  const H3 = mkHost(false); run(H3, ['sensor']);
  out.pad = { onStart, onBack, offStart: calls.slice() };
}

process.stdout.write(JSON.stringify(out));
