// v4_replay_drive.js — 70-replay 纯逻辑 + 桩宿主仿真：输出 JSON 供 test_v4_replay.py 断言
'use strict';
const fs = require('fs'), path = require('path');
const { mkDom, THREE, mkCamera } = require('./v4_stubs.js');
const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'app', '70-replay.js'), 'utf8');

function load(opts = {}) {
  const dom = mkDom();
  dom.def('replay-ov', 'replay-cap', 'btn-replay-skip', 'mission-body');
  const log = { pose: [], kcEnd: 0, puffs: 0 };
  const camSeq = { owner: opts.owner || null,
    request(k) { if (this.owner && this.owner !== k) return false; this.owner = k; return true; },
    release(k) { if (this.owner === k) this.owner = null; } };
  const HOST = { camSeq };
  const S = { time: 100, _mission: { phase: 'active', t0: 40 } };
  const W = { camera: mkCamera() };
  const apache = { root: { position: { x: 0, y: 12, z: 0 } } };
  const rig = { _groundH: () => 0, _puff: () => { log.puffs++; } };
  const FLY = { yaw: 0.3 };
  const appState = { mode: 'play' };
  const listeners = {};
  const addEventListener = (n, f, cap) => { (listeners[n] = listeners[n] || []).push(f); };
  const store = {};
  const localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  const navigator = { webdriver: !!opts.webdriver };
  let r = 0.37; const rnd = () => (r = (r * 9301 + 49297) % 233280 / 233280);
  const killcamPose = (o, e) => log.pose.push(+e.toFixed(3));
  const killcamEnd = () => { log.kcEnd++; };
  const f = new Function('HOST', 'UI', 'S', 'W', 'apache', 'rig', 'FLY', 'appState', 'THREE', 'U2M', 'rnd',
    'document', 'addEventListener', 'localStorage', 'navigator', 'killcamPose', 'killcamEnd',
    SRC + '\nreturn { replayScore, replayRecordInto, replayPick, replayCaption, replayRecord, replayStart, replayStop, replayClear, replayOffer, replayUpdate, RP, RP_MAX, RP_PICK, RP_GAP, RP_FAR };');
  const M = f(HOST, dom.UI, S, W, apache, rig, FLY, appState, THREE, 2.27, rnd,
    dom.document, addEventListener, localStorage, navigator, killcamPose, killcamEnd);
  return { M, dom, log, S, W, apache, HOST, listeners, store, appState,
    run(sec, step = 1 / 30) { for (let t = 0; t < sec - 1e-9; t += step) M.replayUpdate(step); },
    kill(x, z, o = {}, t = {}) { M.replayRecord({ pos: { x, y: t.y || 0, z }, type: t.type || 'tank', label: t.label || '坦克', radius: 2, _chain: t.chain }, o); } };
}

const out = {};
{
  const { M } = load();
  const sc = s => M.replayScore(s);
  out.score = {
    plain: sc({ type: 'truck', dist: 20 }), tank: sc({ type: 'tank', dist: 20 }), barrel: sc({ type: 'barrel', dist: 20 }),
    chain: sc({ type: 'truck', chain: true, dist: 20 }), double: sc({ type: 'truck', streak: 2, dist: 20 }),
    triple: sc({ type: 'truck', streak: 3, dist: 20 }), far65: sc({ type: 'truck', dist: 65 }), far500: sc({ type: 'truck', dist: 500 }),
    final: sc({ type: 'truck', final: true, dist: 20 }),
  };
  // 上限：30 条普通 + 1 条最后一击（先入表、低分）→ 保留 24 条且最后一击在
  const list = [];
  M.replayRecordInto(list, { t: 1, type: 'barrel', final: true, dist: 5 }, 24);
  const evicted = [];
  for (let i = 0; i < 30; i++) {
    const e = M.replayRecordInto(list, { t: 10 + i, type: i % 3 ? 'truck' : 'tank', dist: 10 + i * 3 }, 24);
    if (e) evicted.push(e.t);
  }
  out.cap = { n: list.length, hasFinal: list.some(s => s.final), evicted, minKept: Math.min(...list.filter(s => !s.final).map(s => s.score)),
    maxEvicted: Math.max(...evicted.map(t => M.replayScore({ type: (t - 10) % 3 ? 'truck' : 'tank', dist: 10 + (t - 10) * 3 }))) };
  // 选段：同一波连杀（2.5s 内）只取最高分；结果按时间升序；最多 3 段
  const L = [];
  const add = s => M.replayRecordInto(L, s, 24);
  add({ t: 5, type: 'truck', dist: 20 });
  add({ t: 30, type: 'tank', streak: 1, dist: 20 });
  add({ t: 31, type: 'tank', streak: 2, dist: 20 });
  add({ t: 32, type: 'tank', streak: 3, dist: 20 });
  add({ t: 60, type: 'truck', dist: 90 });
  add({ t: 90, type: 'tank', final: true, dist: 30 });
  add({ t: 91, type: 'barrel', chain: true, dist: 30 });
  out.pick = M.replayPick(L, 3, 2.5).map(s => s.t);
  out.pick1 = M.replayPick(L.slice(0, 1), 3, 2.5).map(s => s.t);
  out.pickEmpty = M.replayPick([], 3, 2.5).length;
  out.caption = {
    final: M.replayCaption({ final: true, streak: 1, label: '坦克', w: 3, dist: 30 }),
    triple: M.replayCaption({ streak: 3, label: '卡车', w: 2, dist: 20 }),
    far: M.replayCaption({ streak: 1, label: '卡车', w: 3, dist: 60 }),
    plain: M.replayCaption({ streak: 1, label: '油桶', w: 1, dist: 10 }),
    noWeapon: M.replayCaption({ streak: 1, label: '敌方武装直升机', w: 0, dist: 40 }),
  };
  out.consts = { max: M.RP_MAX, pick: M.RP_PICK, gap: M.RP_GAP, far: M.RP_FAR };
}
{
  // 记录门控 + 快照字段 + 清空
  const E = load();
  const { M, S } = E;
  E.kill(30, 40, { streak: 1, w: 3 });
  const snap = Object.assign({}, M.RP.list[0]);
  S._mission.phase = 'briefing'; E.kill(1, 1, {});
  S._mission.phase = 'done'; E.kill(1, 1, {});
  E.appState.mode = 'show'; S._mission.phase = 'active'; E.kill(1, 1, {});
  E.appState.mode = 'play';
  const gated = M.RP.list.length;
  for (let i = 0; i < 40; i++) { S.time += 1; E.kill(10 + i, 0, { streak: 1, w: 1 }); }
  const capped = M.RP.list.length, n = M.RP.n;
  M.replayClear();
  out.record = { snap, gated, capped, n, afterClear: M.RP.list.length, nAfter: M.RP.n };
}
{
  // 播放流程：三段、相机所有权、跳过（按钮 / Esc）、结算外自停
  const E = load();
  const { M, S, HOST, log } = E;
  S.time = 50; E.kill(20, 0, { streak: 1, w: 1 });
  S.time = 60; E.kill(-80, 0, { streak: 1, w: 3 });                 // 80u 远距 → 先射手视角
  S.time = 61; E.kill(-82, 4, { streak: 2, w: 3 });
  S.time = 90; E.kill(5, 5, { streak: 1, final: true, w: 2 });
  S._mission.phase = 'done';
  M.replayOffer();
  const offer = { rows: E.dom.els['mission-body'].children.length, txt: E.dom.els['mission-body'].children[0].children[0].textContent, autoT: M.RP.autoT };
  E.run(1.3);                                                       // 1.2s 后自动开播
  const started = { on: M.RP.on, owner: HOST.camSeq.owner, segs: M.RP.segs.map(s => s.t), kcEnd: log.kcEnd,
    ov: E.dom.els['replay-ov'].classList.contains('on'), cap: E.dom.els['replay-cap'].innerHTML, puffs: log.puffs };
  const fovSet = [];
  // 第 2 段（远距）：射手视角 fov 20→16
  let guard = 0;
  while (M.RP.on && M.RP.i < 1 && guard++ < 400) M.replayUpdate(1 / 30);
  E.run(0.3); fovSet.push(E.W.camera.fov);
  let seg = [];
  guard = 0;
  while (M.RP.on && guard++ < 600) { const i = M.RP.i; M.replayUpdate(1 / 30); if (seg[seg.length - 1] !== i) seg.push(i); }
  const ended = { on: M.RP.on, owner: HOST.camSeq.owner, fov: E.W.camera.fov, ov: E.dom.els['replay-ov'].classList.contains('on'),
    segOrder: seg, frames: guard, poseMax: Math.max(...log.pose) };
  // 跳过按钮
  M.replayStart(); const b0 = M.RP.on; E.dom.els['btn-replay-skip'].click(); const afterBtn = M.RP.on;
  // Esc（手柄 Start 合成同一事件）
  M.replayStart();
  let stopped = 0, prevented = 0;
  const ev = { key: 'Escape', code: 'Escape', preventDefault() { prevented++; }, stopImmediatePropagation() { stopped++; } };
  E.listeners.keydown.forEach(fn => fn(ev));
  const afterEsc = M.RP.on;
  const evOther = { key: 'a', preventDefault() { prevented += 10; }, stopImmediatePropagation() { stopped += 10; } };
  E.listeners.keydown.forEach(fn => fn(evOther));
  // 相机被占用 → 拒绝开播
  HOST.camSeq.owner = 'cutscene'; const refused = M.replayStart(); HOST.camSeq.owner = null;
  // 开新局（phase 回到 active）→ 自停
  M.replayStart(); S._mission.phase = 'active'; M.replayUpdate(1 / 30); const newRound = M.RP.on;
  out.play = { offer, started, fovSet, ended, b0, afterBtn, afterEsc, stopped, prevented, refused, newRound };
}
{
  // 自动化（webdriver）/ 关闭开关：不自动播；无快照不出按钮
  const E = load({ webdriver: true });
  E.kill(10, 10, {}); E.S._mission.phase = 'done'; E.M.replayOffer(); E.run(2);
  const E2 = load(); E2.store.ah64_killcam = '0';
  E2.kill(10, 10, {}); E2.S._mission.phase = 'done'; E2.M.replayOffer(); E2.run(2);
  const E3 = load(); E3.S._mission.phase = 'done'; E3.M.replayOffer();
  out.auto = { webdriver: E.M.RP.on, webdriverBtn: E.dom.els['mission-body'].children.length, prefOff: E2.M.RP.on,
    empty: E3.dom.els['mission-body'].children.length };
}
process.stdout.write(JSON.stringify(out));
