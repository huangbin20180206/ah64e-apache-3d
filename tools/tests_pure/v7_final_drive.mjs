// v7-final：v7-auto 发现的 FARP 文案缺陷的 node 真实求值回归（无浏览器）。
// 用法：node v7_final_drive.mjs <用例名>；成功输出 JSON 指标，失败 exit 1。
// V7_ROOT 可指向另一份源码树（对修复前的树反向验证：用例应失败）。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = process.env.V7_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = n => fs.readFileSync(path.join(root, 'src/app', n), 'utf8');
const cut = (text, begin, end) => {
  const i = text.indexOf(begin);
  assert.ok(i >= 0, '找不到起点 ' + begin);
  const j = text.indexOf(end, i + begin.length);
  assert.ok(j > i, '找不到终点 ' + end);
  return text.slice(i, j);
};

const CASES = {
  // 真实 89-resources 补给状态机 + 真实 70-hud updateFarpHud：在坪上稳定悬停直到补满，
  // 补给完成后继续悬停，提示条不得再写「悬停 N 秒完成补给」，应写「补给完成」；离开窗口再回来恢复正常提示。
  farp_done_text() {
    const els = {};
    const mk = id => (els[id] = { id, textContent: '', style: { display: 'none', width: '' },
      classList: { s: new Set(), add(c) { this.s.add(c); }, remove(c) { this.s.delete(c); }, contains(c) { return this.s.has(c); } } });
    ['farp-hud', 'farp-hud-txt', 'farp-hud-fill'].forEach(mk);
    const HOST = {};
    const ctx = vm.createContext({ HOST, Math, Object, Number });
    vm.runInContext(read('89-resources.js'), ctx);
    const resources = HOST.makeResources();
    resources.start();
    const hud = read('70-hud.js');
    const src = cut(hud, 'const _farpCache = {', '// ---------- 实时连击动量条');
    const fpHelpers = cut(read('46-fpview.js'), 'function fpAmmoBase(', '\nfunction fpHeadingTapeLayout');
    const FLY = { state: 'hover', x: 1.5, z: 0, yaw: 0 };
    const S = { mode: 'mission', _mission: { frozen: false, variant: 'standard', deployment: { home: { x: 0, z: 0 } } } };
    const rig = { gunAmmo: 1200, rocketAmmo: 38, hfAmmo: 8 };
    const hctx = vm.createContext({ UI: id => els[id] || null, S, HOST: {}, resources, targets: { _heliDmg: 0 }, rig, FLY,
      U2M: 10, Math });
    vm.runInContext(fpHelpers + '\n' + src + '\n;globalThis.__upd = updateFarpHud;', hctx);
    const env = dt => ({ dt, active: true, strength: 0, homeDist: Math.hypot(FLY.x, FLY.z), alt: 2, stability: 1, variant: 'standard' });
    const texts = [];
    let t = 0, sawProgress = false, doneAt = -1;
    for (let i = 0; i < 120; i++) {          // 6 秒，每帧 0.05s
      resources.update(env(0.05)); hctx.__upd(); t += 0.05;
      const txt = els['farp-hud-txt'].textContent;
      if (els['farp-hud'].classList.contains('rtb-active')) sawProgress = true;
      if (doneAt < 0 && resources.state().resupplied) doneAt = t;
      texts.push(txt);
    }
    assert.ok(sawProgress, '应先出现补给进度');
    assert.ok(doneAt > 0 && doneAt < 3.2, '约 3 秒补满');
    const after = texts.slice(Math.ceil(doneAt / 0.05) + 1);
    assert.ok(after.length > 40, '补满后继续悬停 >2 秒');
    for (const x of after) {
      assert.ok(!/悬停.*秒完成补给/.test(x), '补满后仍悬停不得提示悬停补给：' + x);
      assert.ok(x.includes('补给完成'), '补满后应提示补给完成：' + x);
    }
    assert.equal(resources.state().resupplyN, 1, '停坪不重复补给');
    assert.equal(els['farp-hud'].style.display, 'block');
    // fast() 零分配通道同样暴露锁存
    assert.equal(resources.fast().rtbLatch, true);
    // 升空离开补给窗口（高度 > RTB_ALT）后锁存解除，回到坪上低空时恢复「悬停 N 秒完成补给」
    resources.update(Object.assign(env(0.05), { alt: 6 })); hctx.__upd();
    const leftTxt = els['farp-hud-txt'].textContent;
    assert.match(leftTxt, /悬停 3 秒完成补给/, '离开窗口后恢复正常提示：' + leftTxt);
    // 未锁存、在地面（非悬停）仍为原文案
    FLY.state = 'landed'; hctx.__upd();
    assert.equal(els['farp-hud-txt'].textContent, 'FARP 准备补给中');
    return { doneAt: +doneAt.toFixed(2), afterFrames: after.length, doneText: after[0], leftTxt };
  },
};

const name = process.argv[2];
if (!CASES[name]) { console.error('未知用例 ' + name + '；可用：' + Object.keys(CASES).join(', ')); process.exit(2); }
try {
  console.log(JSON.stringify(CASES[name]()));
} catch (e) {
  console.error(e && e.stack || String(e));
  process.exit(1);
}
