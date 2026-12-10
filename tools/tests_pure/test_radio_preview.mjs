import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

// 定向验证：公开无线电只显示字幕，保留任务事件与时序，不触碰音频。
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const source = fs.readFileSync(path.join(ROOT, 'src/app/70-radio.js'), 'utf8');
let now = 100;
let requests = 0;
function element() {
  const classes = new Set();
  return { innerHTML: '', setAttribute() {}, appendChild() {},
    classList: { add: k => classes.add(k), remove: k => classes.delete(k), contains: k => classes.has(k) } };
}
for (const pref of [null, '0', '1']) {
  const context = {
    HOST: {}, appState: { mode: 'show' }, S: { _mission: null }, samwar: { phase: 'idle' },
    performance: { now: () => now * 1000 },
    document: { head: element(), body: element(), createElement: element },
    localStorage: { getItem: () => pref },
    fetch() { requests++; throw Error('公开无线电不得请求资源'); },
    audio: new Proxy({}, { get() { throw Error('字幕不得访问音频系统'); } }),
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  const { radioSay, radioTick, HOST, appState, S, samwar } = context;
  assert.equal(radioSay('start'), false);
  appState.mode = 'play';
  assert.equal(radioSay('start'), false);
  S._mission = { phase: 'active' };
  assert.equal(radioSay('unknown'), false);
  now = 100;
  assert.equal(radioSay('start'), true);
  assert.match(HOST.radio.el.innerHTML, /指挥所/);
  assert.equal(radioSay('kill'), false);
  assert.equal(radioSay('done'), true);
  assert.match(HOST.radio.el.innerHTML, /返航/);
  assert.equal(radioSay('fail'), false);
  now = 120;
  radioTick(20);
  assert.equal(HOST.radio.el.classList.contains('on'), false);
  assert.equal(radioSay('kill'), true);
  const firstKill = HOST.radio.el.innerHTML;
  now = 124;
  assert.equal(radioSay('kill'), false);
  now = 126;
  assert.equal(radioSay('kill'), true);
  assert.notEqual(HOST.radio.el.innerHTML, firstKill);
  now = 140;
  samwar.phase = 'lock';
  radioTick(1);
  assert.match(HOST.radio.el.innerHTML, /雷达锁定/);
  appState.mode = 'show';
  radioTick(0.1);
  assert.equal(HOST.radio.el.classList.contains('on'), false);
}
assert.equal(requests, 0);

// 执行真实构建中的无线电复制片段，模拟本地仍有全部原件和全新 checkout 两种情况。
const build = fs.readFileSync(path.join(ROOT, 'build.mjs'), 'utf8');
const start = build.indexOf('// 公开 Preview：无线电仅保留字幕');
const end = build.indexOf('// AI 生成的高质量', start);
assert.ok(start >= 0 && end > start);
const copyRadio = new Function('fs', 'path', 'ROOT', 'DIST', build.slice(start, end));
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'apache-radio-preview-'));
try {
  const src = path.join(scratch, 'assets/audio/radio');
  fs.mkdirSync(src, { recursive: true });
  fs.writeFileSync(path.join(src, 'NOTE.txt'), '字幕模式');
  const names = ['air1','civ1','civ2','done1','done2','fail1','hit1','hit2','inf1','kill1','kill2','kill3','kill4','lock1','multi1','multi2','start1','start2'];
  for (const name of names) fs.writeFileSync(path.join(src, name + '.mp3'), '本地原件');
  for (const local of [true, false]) {
    if (!local) for (const name of names) fs.unlinkSync(path.join(src, name + '.mp3'));
    const dist = path.join(scratch, local ? 'with-local-audio' : 'clean-checkout');
    copyRadio(fs, path, scratch, dist);
    assert.deepEqual(fs.readdirSync(path.join(dist, 'assets/audio/radio')), ['NOTE.txt']);
  }
} finally { fs.rmSync(scratch, { recursive: true, force: true }); }
console.log('无线电定向验证通过：字幕/任务门控/优先级/冷却/轮换/淡出/SAM/零音频请求/两种构建输入');
