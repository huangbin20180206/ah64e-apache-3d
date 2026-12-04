'use strict';
// 真实 HUD 函数 + 字符串化 dataset 桩：覆盖航电重启与稳定帧写入次数。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.resolve(__dirname, '../..');
const elements = new Map();
function element(id) {
  if (!elements.has(id)) {
    let value = '';
    const el = { writes: 0, style: {}, classList: { toggle() {}, contains() { return false; } }, parentElement: { style: {} } };
    el.dataset = new Proxy({}, { set(o, k, v) { o[k] = String(v); return true; } });
    Object.defineProperty(el, 'textContent', { get() { return value; }, set(v) { value = String(v); el.writes++; } });
    elements.set(id, el);
  }
  return elements.get(id);
}
const effects = { hudFail: false, hudDead: false };
const ctx = {
  THREE: { Vector3: class {} }, UI: element, HOST: {},
  S: { _fa: 0, _ft: 0, _qAutoOff: true, mode: 'show', running: true },
  FLY: { state: 'hover', alt: 20 }, U2M: 2.27, composer: {}, rig: null,
  targets: { _threat: 2 }, arcade: { score: 250, combo: 1 },
  samwar: { phase: 'lock', flares: 10 }, narrative: { radarAlive: () => true },
  damageSys: { fx: () => effects, levels: () => ({ rotor: 0, engine: 0, weapons: 0, avionics: 0 }) },
  resources: null, fp: null,
  document: { pointerLockElement: null, getElementById: element }, toast() {},
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'src/app/94-nightvision.js'), 'utf8'), ctx);
ctx.nightVision = ctx.HOST.makeNightVision();
vm.runInContext(fs.readFileSync(path.join(root, 'src/app/70-hud.js'), 'utf8'), ctx);
function tick() { ctx._tickHud(0.5, 1, 100); }
function readings() { return ['hud-alt', 'hud-threat', 'hud-rwr', 'hud-mx'].map(id => element(id).textContent); }
const out = {};
tick();
out.before = readings();
out.recoveries = [];
for (const key of ['hudFail', 'hudDead']) {
  effects[key] = true;
  tick();
  const failed = readings();
  const writes = ['hud-threat', 'hud-rwr'].map(id => element(id).writes);
  tick();
  const stableFailureWrites = ['hud-threat', 'hud-rwr'].map((id, i) => element(id).writes - writes[i]);
  effects[key] = false;
  tick();
  out.recoveries.push({ key, failed, recovered: readings(), stableFailureWrites });
}
const scoreEl = element('hud-score');
const beforeScore = scoreEl.writes;
for (let i = 0; i < 10; i++) tick();
out.stableScoreWrites = scoreEl.writes - beforeScore;
ctx.arcade.score = 350;
tick();
out.changedScore = { text: scoreEl.textContent, writes: scoreEl.writes - beforeScore };
// 模式读取不得触发复制整个热表的 state()；真实传感器保留快照 API。
out.nvModes = [];
let snapshots = 0;
const originalState = ctx.nightVision.state.bind(ctx.nightVision);
ctx.nightVision.state = () => { snapshots++; return originalState(); };
for (const mode of ['off', 'flir', 'whitehot', 'blackhot', 'off']) {
  ctx.nightVision.setMode(mode);
  ctx._tickModeChip();
  out.nvModes.push({ text: element('nv-mode').textContent, display: element('nv-mode').style.display });
}
out.nvSnapshots = snapshots;
// 旧注册对象继续走 state() 回退通道。
ctx.nightVision = { state: () => ({ mode: 'whitehot' }) };
ctx._tickModeChip();
out.legacyNv = element('nv-mode').textContent;
// 直接使用真实键位模型，飞行状态不变时仍刷新按钮与提示。
vm.runInContext(fs.readFileSync(path.join(root, 'src/app/96-keybindings.js'), 'utf8'), ctx);
ctx.HOST.keyBindings = ctx.HOST.makeKeyBindings();
ctx.HOST.keyBindings.bind('takeoff', 'KeyB');
ctx.HOST.keyBindings.bind('fpv', 'KeyH');
ctx.HOST.keyBindings.bind('rotor', 'KeyM');
tick();
out.reboundHover = [element('btn-fly').textContent, element('btn-fp').textContent, element('guide').textContent];
ctx.FLY.state = 'ground'; ctx.S.running = false; ctx.S._guide = 1;
tick();
out.reboundIntroRotor = element('guide').textContent;
ctx.S.running = true; ctx.S._guide = 2;
tick();
out.reboundIntroTakeoff = element('guide').textContent;
ctx.S._guide = 0; ctx.S.spin = 1;
tick();
out.reboundGround = element('guide').textContent;
const touchCtx = vm.createContext(Object.assign({}, ctx, { matchMedia: () => ({ matches: true }) }));
vm.runInContext(fs.readFileSync(path.join(root, 'src/app/70-hud.js'), 'utf8'), touchCtx);
touchCtx._tickHud(0.5, 1, 100);
out.touchGuide = element('guide').textContent;
process.stdout.write(JSON.stringify(out));
