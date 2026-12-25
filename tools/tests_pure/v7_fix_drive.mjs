// v7-fix：v6 交接单遗留项的 node 真实求值回归（无浏览器）。
// 用法：node v7_fix_drive.mjs <用例名>；成功输出 JSON 指标，失败 exit 1。
// V7_ROOT 环境变量可指向另一份源码树（用于对基线 fbcae98 反向验证：新用例应全部失败）。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = process.env.V7_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = n => fs.readFileSync(path.join(root, 'src/app', n), 'utf8');
const loadThree = async () => import('data:text/javascript;base64,' +
  Buffer.from(fs.readFileSync(path.join(root, 'src/three.module.min.js'))).toString('base64'));
const cut = (text, begin, end) => {
  const i = text.indexOf(begin);
  assert.ok(i >= 0, '找不到起点 ' + begin);
  const j = text.indexOf(end, i + begin.length);
  assert.ok(j > i, '找不到终点 ' + end);
  return text.slice(i, j);
};
const TAU = Math.PI * 2;

// 假定时器：可控推进的 setTimeout/clearTimeout
function fakeTimers() {
  let now = 0, seq = 0;
  const q = new Map();
  return {
    setTimeout(fn, ms) { const id = ++seq; q.set(id, { fn, at: now + (ms || 0) }); return id; },
    clearTimeout(id) { q.delete(id); },
    advance(ms) {
      now += ms;
      for (const [id, t] of [...q]) if (t.at <= now) { q.delete(id); t.fn(); }
    },
    pending() { return q.size; },
  };
}

const CASES = {
  // ① 18-audio：setMix 拖动 250ms 防抖 + pagehide/visibilitychange 立即落盘，读回值不变
  audio_mix_debounce() {
    const store = new Map([['ah64_audio_mix_v1', JSON.stringify({ effects: 0.5, ambient: 0.4, music: 0.3, voice: 0.2 })]]);
    let writes = 0;
    const localStorage = {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { writes++; store.set(k, String(v)); },
    };
    const T = fakeTimers();
    const winL = {}, docL = {};
    const document = { visibilityState: 'visible', addEventListener: (t, f) => { (docL[t] ??= []).push(f); } };
    const window = { addEventListener: (t, f) => { (winL[t] ??= []).push(f); } };
    const ctx = vm.createContext({ localStorage, window, document, JSON, Math, Number, Object,
      setTimeout: T.setTimeout, clearTimeout: T.clearTimeout, mulberry32: () => () => 0.5 });
    vm.runInContext(read('18-audio.js') + '\n;globalThis.__RA = RotorAudio;', ctx);
    const a = new ctx.__RA();
    assert.deepEqual({ ...a.mix }, { effects: 0.5, ambient: 0.4, music: 0.3, voice: 0.2 }, '读档');
    // 模拟一次拖动：60 次 input，间隔 16ms（约 1 秒）
    for (let i = 0; i <= 60; i++) { assert.equal(a.setMix('music', i / 60), true); T.advance(16); }
    assert.equal(writes, 0, '拖动中不应每次 input 写盘');
    T.advance(249 - 16);
    assert.equal(writes, 0, '静止未满 250ms 不写');
    T.advance(1);
    assert.equal(writes, 1, '静止 250ms 合并写一次');
    assert.deepEqual(JSON.parse(store.get('ah64_audio_mix_v1')), { effects: 0.5, ambient: 0.4, music: 1, voice: 0.2 });
    // 非法值仍拒绝且不触发写盘
    assert.equal(a.setMix('unknown', 1), false); assert.equal(a.setMix('music', NaN), false);
    T.advance(1000); assert.equal(writes, 1);
    // pagehide：未到 250ms 也立即落盘，且之后定时器不再重复写
    a.setMix('effects', 0.33);
    assert.equal((winL.pagehide || []).length, 1, 'pagehide 只注册一次');
    assert.equal((docL.visibilitychange || []).length, 1, 'visibilitychange 只注册一次');
    winL.pagehide[0]();
    assert.equal(writes, 2, 'pagehide 立即写');
    assert.equal(T.pending(), 0, '落盘后清掉防抖定时器');
    T.advance(1000); assert.equal(writes, 2);
    // visibilitychange：仍可见时不写，转后台立即写
    a.setMix('voice', 0.71);
    docL.visibilitychange[0](); assert.equal(writes, 2, '仍可见不写');
    document.visibilityState = 'hidden'; docL.visibilitychange[0]();
    assert.equal(writes, 3, '转后台立即写');
    docL.visibilitychange[0](); assert.equal(writes, 3, '无改动不重复写');
    assert.equal(a.flushMix(), false);
    // 多次 setMix 后监听仍只有一份
    for (let i = 0; i < 5; i++) a.setMix('ambient', 0.1 * i);
    assert.equal(winL.pagehide.length, 1);
    T.advance(250); assert.equal(writes, 4);
    // 读回：新实例读到与内存一致的混音
    const b = new ctx.__RA();
    assert.deepEqual({ ...b.mix }, { ...a.mix }, '重载后读回值不变');
    return { writes, mix: { ...b.mix } };
  },

  // ② 05-config：windVec 复用暂存数组，数值与原公式逐位一致；可传 out
  wind_vec_reuse() {
    const ctx = vm.createContext({ Math, TAU });
    vm.runInContext(read('05-config.js') + '\n;globalThis.__wv = windVec; globalThis.__W = WIND;', ctx);
    const wv = ctx.__wv, W = ctx.__W;
    const ref = t => {
      const a = W.dir + Math.sin(t / W.swayT) * W.sway;
      const s = W.speed * (0.72 + 0.28 * Math.sin(t * TAU / W.gustT + 1.7));
      return [Math.sin(a) * s, Math.cos(a) * s];
    };
    const first = wv(0);
    for (let i = 0; i < 2000; i++) {
      const t = i * 0.37 - 50;
      const r = wv(t), e = ref(t);
      assert.equal(r, first, '每次返回同一暂存数组（零分配）');
      assert.equal(r[0], e[0]); assert.equal(r[1], e[1]);
    }
    const mine = [9, 9];
    const shared = [first[0], first[1]];
    assert.equal(wv(3.3, mine), mine, '传 out 写入 out 并返回它');
    assert.deepEqual(mine, ref(3.3));
    assert.deepEqual([first[0], first[1]], shared, '传 out 不碰共享暂存');
    // 调用方审计：全部当场解构/读取，没有任何持有返回值引用的写法
    const users = [];
    for (const f of fs.readdirSync(path.join(root, 'src/app'))) {
      const src = read(f);
      const re = /(.{0,40})windVec\(([^)]*)\)/g; let m;
      while ((m = re.exec(src))) {
        if (f === '05-config.js' || /^\s*\/\//.test(m[1]) || /\/\/.*$/.test(m[1])) continue;
        users.push(f + ': ' + m[0].trim());
        assert.ok(/(const|let)\s*\[|\]\s*=\s*$|const (_bw|wv) =\s*$/.test(m[1]), '调用方必须当场解构/读取：' + m[0]);
        assert.ok(!/this\.\w+\s*=\s*$/.test(m[1]), '不得把返回值存成成员：' + m[0]);
      }
    }
    // 70-loop 的 _bw、79-weather 的 wv 都在同一语句块内立刻读出数值
    const lp = read('70-loop.js');
    assert.ok(/const _bw = windVec\(S\.time\);\s*\n\s*_afOpt\.bx = _bw\[0\]; _afOpt\.bz = _bw\[1\];/.test(lp));
    return { calls: users.length, users };
  },

  // ③ 01-host：HOST.dialogs 关闭后还原 aria-modal / tabindex，无残留
  dialogs_restore_attrs() {
    const doc = { activeElement: null, body: null, documentElement: null };
    class El {
      constructor(id, tag = 'DIV') { this.id = id; this.tagName = tag; this.children = []; this.parent = null;
        this.isConnected = true; this.hidden = false; this.disabled = false; this.attrs = {}; this.style = { visibility: 'visible' }; }
      append(c) { c.parent = this; this.children.push(c); return c; }
      setAttribute(k, v) { this.attrs[k] = String(v); }
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
      hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); }
      removeAttribute(k) { delete this.attrs[k]; }
      get tabIndex() { const v = this.getAttribute('tabindex'); return v === null ? -1 : +v; }
      set tabIndex(v) { this.setAttribute('tabindex', v); }
      closest() { for (let e = this; e; e = e.parent) if (e.hidden) return e; return null; }
      getClientRects() { return this.isConnected && !this.closest() ? [{}] : []; }
      contains(o) { for (let e = o; e; e = e.parent) if (e === this) return true; return false; }
      querySelectorAll() { const all = []; const v = r => { for (const c of r.children) { if (!c.disabled && c.tagName === 'BUTTON') all.push(c); v(c); } }; v(this); return all; }
      focus() { doc.activeElement = this; }
      blur() { if (doc.activeElement === this) doc.activeElement = null; }
    }
    doc.body = new El('body', 'BODY');
    const micro = [];
    const ctx = vm.createContext({ document: doc, Date, Set, Map, Array, getComputedStyle: e => e.style,
      queueMicrotask: f => micro.push(f), setTimeout: () => 0, clearTimeout() {}, addEventListener() {} });
    vm.runInContext(read('01-host.js') + '\n;globalThis.__H = HOST;', ctx);
    const D = ctx.__H.dialogs;
    const flush = () => { while (micro.length) micro.shift()(); };
    const opener = doc.body.append(new El('btn-help', 'BUTTON')); opener.focus();
    // #hint：模板声明 aria-modal="false"（非模态抽屉）
    const hint = doc.body.append(new El('hint')); hint.setAttribute('aria-modal', 'false');
    const hintClose = hint.append(new El('hint-close', 'BUTTON'));
    for (let round = 0; round < 3; round++) {
      D.open(hint, {}); flush();
      assert.equal(hint.getAttribute('aria-modal'), 'true', '打开时声明模态');
      assert.equal(doc.activeElement, hintClose);
      D.close(hint);
      assert.equal(hint.getAttribute('aria-modal'), 'false', '关闭后还原为模板原值 false');
      assert.equal(doc.activeElement, opener, '焦点回到打开者');
    }
    // 无 aria-modal 属性的容器：关闭后属性被移除
    const plain = doc.body.append(new El('plain')); plain.append(new El('x', 'BUTTON'));
    D.open(plain, {}); flush(); assert.equal(plain.getAttribute('aria-modal'), 'true');
    D.close(plain); assert.equal(plain.hasAttribute('aria-modal'), false, '原本无属性 → 关闭后移除');
    // 无可聚焦控件：兜底把容器设 tabindex=-1，关闭后还原/移除
    const empty = doc.body.append(new El('empty'));
    D.open(empty, {}); flush();
    assert.equal(empty.getAttribute('tabindex'), '-1'); assert.equal(doc.activeElement, empty);
    D.close(empty);
    assert.equal(empty.hasAttribute('tabindex'), false, '兜底 tabindex 不残留');
    const tabbed = doc.body.append(new El('tabbed')); tabbed.setAttribute('tabindex', '0');
    D.open(tabbed, {}); flush(); D.close(tabbed);
    assert.equal(tabbed.getAttribute('tabindex'), '0', '原有 tabindex 原样还原');
    // 嵌套 + 非栈顶关闭：父层被关掉时（子层仍开）也要还原，不因提前 return 残留
    const map = doc.body.append(new El('levelmap')); map.setAttribute('aria-modal', 'true');
    const search = map.append(new El('lm-search', 'BUTTON'));
    const save = doc.body.append(new El('save-modal')); save.append(new El('sm-text', 'BUTTON'));
    const arcade = doc.body.append(new El('arcade')); arcade.setAttribute('aria-modal', 'false'); arcade.append(new El('ac', 'BUTTON'));
    D.open(map, {}); flush(); D.open(arcade, {}); flush(); D.open(save, {}); flush();
    assert.equal(D.top(), save);
    D.close(arcade);   // 非栈顶
    assert.equal(arcade.getAttribute('aria-modal'), 'false', '非栈顶关闭也还原');
    assert.equal(D.top(), save);
    D.close(save); assert.equal(save.hasAttribute('aria-modal'), false);
    assert.equal(doc.activeElement === search || map.contains(doc.activeElement), true, '回到父层');
    D.close(map); assert.equal(map.getAttribute('aria-modal'), 'true', '模板本就是 true 的保持 true');
    assert.equal(D.top(), null);
    // 70-sessionui 每次 sync 都对未激活层调 close：未在栈中的 close 不改属性
    D.close(hint); assert.equal(hint.getAttribute('aria-modal'), 'false');
    return { ok: true };
  },

  // ④ 70-killcam：结束时约 0.35s 平滑回切；复位/重试/离开游戏立即结束不残留
  async killcam_blend() {
    const THREE = await loadThree();
    const cls = new Set();
    const mkEl = () => ({ id: '', innerHTML: '', textContent: '', classList: { toggle() {} } });
    const document = { createElement: mkEl, head: { appendChild() {} }, body: { appendChild() {}, classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)) } } };
    const listeners = {};
    const camera = new THREE.PerspectiveCamera(34, 1.6, 0.05, 2000);
    const S = { _slowmo: 0, _mission: { phase: 'active' } };
    const appState = { mode: 'play' };
    const ctx = vm.createContext({ THREE, Math, HOST: {}, S, appState, W: { camera }, rig: { _groundH: () => 0 },
      apache: { root: { position: new THREE.Vector3(0, 6, -20) } }, document, navigator: {},
      performance: { now: () => 1e6 }, localStorage: { getItem: () => null },
      addEventListener: (t, f) => { (listeners[t] ??= []).push(f); } });
    vm.runInContext(read('70-killcam.js') + '\n;globalThis.__k = { KC, killcamTry, killcamEnd, killcamUpdate };', ctx);
    const { KC, killcamTry, killcamUpdate } = ctx.__k;
    const ORBIT_P = new THREE.Vector3(0, 9, -32), ORBIT_T = new THREE.Vector3(0, 6, -20);
    const orbitWrite = () => { camera.position.copy(ORBIT_P); camera.lookAt(ORBIT_T); };   // orbit 每帧照常写相机
    orbitWrite();
    const q0 = camera.quaternion.clone();
    const target = { pos: new THREE.Vector3(10, 0, 10), radius: 2 };
    const dt = 1 / 60;
    const runKill = () => {
      assert.equal(killcamTry(target, true), true);
      let frames = 0;
      while (KC.on && frames < 1000) { orbitWrite(); killcamUpdate(dt); frames++; }
      return frames;
    };
    // —— 自然到时：逐帧位移连续 ——
    runKill();
    const endPos = camera.position.clone();
    assert.equal(KC.blending, true, '到时后进入回切过渡');
    assert.equal(S._slowmo, 0, '慢动作立即解除'); assert.equal(cls.has('kc-on'), false, '黑边立即收起');
    const total = endPos.distanceTo(ORBIT_P);
    let prev = endPos.clone(), maxStep = 0, blendFrames = 0;
    while (KC.blending && blendFrames < 600) {
      orbitWrite(); killcamUpdate(dt); blendFrames++;
      maxStep = Math.max(maxStep, camera.position.distanceTo(prev)); prev.copy(camera.position);
    }
    const blendSec = blendFrames * dt;
    assert.ok(blendSec >= 0.3 - 1e-9 && blendSec <= 0.4 + dt, '过渡时长约 0.3–0.4s：' + blendSec);
    assert.ok(total > 5 && maxStep < total * 0.2, `单帧最大位移 ${maxStep.toFixed(3)} 远小于硬切距离 ${total.toFixed(3)}`);
    assert.ok(camera.position.distanceTo(ORBIT_P) < 1e-9, '过渡结束精确落在原视角');
    assert.ok(Math.abs(camera.quaternion.angleTo(q0)) < 1e-6);
    assert.equal(camera.fov, 34, 'fov 精确还原');
    orbitWrite(); killcamUpdate(dt);
    assert.ok(camera.position.distanceTo(ORBIT_P) < 1e-12, '过渡后不再改写相机');
    // —— 过渡中复位/重试：HOST.killcam.end() 立即结束 ——
    KC.last = -1e9; runKill();
    orbitWrite(); killcamUpdate(dt); orbitWrite(); killcamUpdate(dt);
    assert.equal(KC.blending, true);
    ctx.HOST.killcam.end();
    assert.equal(KC.blending, false, 'end() 收起过渡');
    assert.equal(camera.fov, 34, 'end() 立即还原 fov');
    orbitWrite(); killcamUpdate(dt);
    assert.ok(camera.position.distanceTo(ORBIT_P) < 1e-12, '复位后下一帧即原视角，无残留插值');
    // 70-mission 复位入口：kc.on=false 但仍在过渡时也要调用 end()
    const ms = read('70-mission.js');
    const fx = cut(ms, 'function _resetScenarioTransientFx()', 'function resetScenarioState()');
    let ended = 0;
    const kcStub = { on: false, blending: true, end() { ended++; } };
    new Function('S', 'narrative', 'HOST', fx + '\n_resetScenarioTransientFx();')({}, null, { killcam: kcStub });
    assert.equal(ended, 1, '任务复位在回切过渡中也立即结束特写');
    new Function('S', 'narrative', 'HOST', fx + '\n_resetScenarioTransientFx();')({}, null, { killcam: { on: false, blending: false, end() { ended++; } } });
    assert.equal(ended, 1, '空闲时不调用');
    // —— 离开游戏（菜单）中途：立即结束 ——
    KC.last = -1e9; runKill(); orbitWrite(); killcamUpdate(dt);
    appState.mode = 'menu'; orbitWrite(); killcamUpdate(dt);
    assert.equal(KC.blending, false); assert.equal(camera.fov, 34);
    assert.ok(camera.position.distanceTo(ORBIT_P) < 1e-12);
    appState.mode = 'play';
    // —— 按键跳过：同样走过渡，不硬切 ——
    KC.last = -1e9; assert.equal(killcamTry(target, true), true);
    for (let i = 0; i < 30; i++) { orbitWrite(); killcamUpdate(dt); }
    const skipPos = camera.position.clone();
    let consumed = 0;
    listeners.keydown[0]({ preventDefault() {}, stopImmediatePropagation() { consumed++; } });
    assert.equal(consumed, 1); assert.equal(KC.on, false); assert.equal(KC.blending, true);
    orbitWrite(); killcamUpdate(dt);
    assert.ok(camera.position.distanceTo(skipPos) < camera.position.distanceTo(ORBIT_P), '跳过后首帧仍贴近特写机位');
    // —— 过渡中又触发新特写：沿用原视角 fov0，结束后 fov 仍还原 34 ——
    KC.last = -1e9; assert.equal(killcamTry(target, true), true);
    assert.equal(KC.blending, false); assert.equal(KC.fov0, 34);
    while (KC.on) { orbitWrite(); killcamUpdate(dt); }
    while (KC.blending) { orbitWrite(); killcamUpdate(dt); }
    assert.equal(camera.fov, 34);
    return { blendSec, maxStep, hardCut: total };
  },

  // ⑤⑥ 40-post：辉光核归一 + 分档补偿；最终输出有序抖动
  post_bloom_energy() {
    const src = read('40-post.js');
    const head = cut(src, 'const BLUR_W_RAW', 'class Composer');
    const P = new Function(head + '\nreturn { BLUR_W_RAW, BLUR_W_SUM, BLUR_W, bloomGainComp };')();
    const sumOf = w => w[1] + 2 * w[0] + 2 * w[2];
    assert.ok(Math.abs(sumOf(P.BLUR_W) - 1) < 1e-12, '归一后单趟总能量 = 1');
    // 着色器里实际写入的 6 位小数权重（toFixed(6)）也满足 ≈1
    const fixed = P.BLUR_W.map(w => +w.toFixed(6));
    assert.ok(Math.abs(sumOf(fixed) - 1) < 3e-6, '着色器字面量权重和 ≈ 1：' + sumOf(fixed));
    // 核形不变（各 tap 比例不变 → 辉光半径不变）
    for (const [i, j] of [[0, 1], [2, 1], [2, 0]]) assert.ok(Math.abs(P.BLUR_W[i] / P.BLUR_W[j] - P.BLUR_W_RAW[i] / P.BLUR_W_RAW[j]) < 1e-12);
    // 着色器模板仍以 BLUR_W 生成 5 tap
    const blurFs = cut(src, 'this.blur = new FSQuad', 'this.copy = new FSQuad');
    assert.equal((blurFs.match(/\$\{BLUR_W\[\d\]\.toFixed\(6\)\}/g) || []).length, 5);
    // 真实卷积测能量：常亮场逐级横+纵模糊（钳边采样），测内部亮度
    const N = 48;
    const conv = (img, w, dx, dy) => {
      const out = new Float64Array(N * N);
      const at = (x, y) => img[Math.min(N - 1, Math.max(0, y)) * N + Math.min(N - 1, Math.max(0, x))];
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        out[y * N + x] = at(x, y) * w[1] + (at(x + dx, y + dy) + at(x - dx, y - dy)) * w[0]
          + (at(x + 2 * dx, y + 2 * dy) + at(x - 2 * dx, y - 2 * dy)) * w[2];
      }
      return out;
    };
    const levelEnergy = (w, levels) => {
      let img = new Float64Array(N * N).fill(1); const e = [];
      for (let i = 0; i < levels; i++) { img = conv(conv(img, w, 1, 0), w, 0, 1); e.push(img[(N >> 1) * N + (N >> 1)]); }
      return e;
    };
    const eOld = levelEnergy(P.BLUR_W_RAW, 4), eNew = levelEnergy(P.BLUR_W, 4);
    assert.ok(Math.abs(eOld[3] - Math.pow(P.BLUR_W_SUM, 8)) < 1e-12 && eOld[3] < 0.48 && eOld[3] > 0.46, '旧核 4 级后只剩约 47%');
    for (const e of eNew) assert.ok(Math.abs(e - 1) < 1e-12, '新核每级能量守恒');
    // 按 render() 里真实的 bloomScale 代码求值：旧（无补偿）与新（含补偿）视觉总量
    const scaleCode = cut(src, 'const top = Math.max(2, this.activeLevels);', 'for (let i = 1; i < top; i++) {\n        cu.tDiffuse');
    const scaleOf = (active, comp) => new Function('bloomGainComp', 'let bloomScale;\n' + scaleCode.replace(/this\.activeLevels/g, String(active)).replace(/this\.levels/g, '4') + '\nreturn { top, bloomScale };')(comp);
    const shares = {};
    for (const active of [2, 4]) {   // 0.75 档 levels=2；≥1 档 4
      const o = scaleOf(active, () => 1), n = scaleOf(active, P.bloomGainComp);
      assert.equal(o.top, n.top);
      let totOld = 0, totNew = 0; const sOld = [], sNew = [];
      for (let i = 0; i < o.top; i++) {
        const c = 1 / (i + 1);
        sOld.push(eOld[i] * c * o.bloomScale); sNew.push(eNew[i] * c * n.bloomScale);
        totOld += sOld[i]; totNew += sNew[i];
      }
      assert.ok(Math.abs(totNew / totOld - 1) < 1e-9, `档 levels=${active}：补偿后辉光总量与旧实现相等（比 ${totNew / totOld}）`);
      shares[active] = { old: sOld.map(v => +(v / totOld).toFixed(3)), new: sNew.map(v => +(v / totNew).toFixed(3)) };
    }
    return { sumRaw: P.BLUR_W_SUM, weights: fixed, oldLevelEnergy: eOld, comp4: P.bloomGainComp(4), comp2: P.bloomGainComp(2), shares };
  },

  post_dither() {
    const src = read('40-post.js');
    const fin = cut(src, 'this.final = new FSQuad', '  setQuality(');
    const fs_ = cut(fin, 'fragmentShader:', 'depthTest: false');
    assert.ok(/uniform float [^;]*\buDither\b/.test(fs_), 'final 着色器声明 uDither');
    assert.ok(/uDither:\s*\{\s*value:\s*0\.0\s*\}/.test(fin), 'uDither 默认 0');
    // 抖动在 sRGB 编码之后、写 gl_FragColor 之前（最终输出），且只出现在 final 着色器
    const iEnc = fs_.indexOf('vec3 srgb = mix('), iDith = fs_.indexOf('if (uDither > 0.5)'), iOut = fs_.indexOf('gl_FragColor = vec4(srgb, 1.0);');
    assert.ok(iEnc > 0 && iDith > iEnc && iOut > iDith, '抖动位于 sRGB 编码与最终输出之间');
    assert.equal((src.match(/bayer4\(/g) || []).length, 2, 'bayer 抖动只在 final 着色器（定义+调用各一次）');
    // 从着色器源码取出 bayer 公式与常量，在 JS 中真实求值
    const b2 = /float bayer2\(vec2 a\)\{ a = floor\(a\); return (.+?); \}/.exec(fs_);
    const b4 = /float bayer4\(vec2 a\)\{ return (.+?); \}/.exec(fs_);
    assert.ok(b2 && b4, '找到 bayer 函数');
    const fract = x => x - Math.floor(x);
    const bayer2 = new Function('fract', 'ax', 'ay', 'const a={x:Math.floor(ax),y:Math.floor(ay)}; return ' + b2[1] + ';').bind(null, fract);
    const bayer4 = (x, y) => new Function('bayer2', 'a', 'return ' + b4[1].replace(/bayer2\(0\.5 \* a\)/, 'bayer2(0.5*a.x,0.5*a.y)').replace(/bayer2\(a\)/, 'bayer2(a.x,a.y)') + ';')(bayer2, { x, y });
    const dm = /float dq = \(bayer4\(gl_FragCoord\.xy\) \+ ([\d.]+) - 0\.5\) \/ ([\d.]+);/.exec(fs_);
    const km = /vec3 dk = clamp\(min\(srgb, 1\.0 - srgb\) \* ([\d.]+), 0\.0, 1\.0\);/.exec(fs_);
    assert.ok(dm && km && /srgb \+= dq \* dk;/.test(fs_), '找到抖动公式');
    const off = +dm[1], den = +dm[2], kmul = +km[1];
    const dq = (x, y) => (bayer4(x + 0.5, y + 0.5) + off - 0.5) / den;   // gl_FragCoord 为像素中心
    // 4×4 内 16 个阈值恰为 {0..15}/16，偏移均值严格为 0、幅度 ≤ 0.5/255
    const tile = [];
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) tile.push(bayer4(x + 0.5, y + 0.5));
    assert.deepEqual([...tile].sort((a, b) => a - b), Array.from({ length: 16 }, (_, i) => i / 16));
    let sum = 0, maxAbs = 0;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const d = dq(x, y); sum += d; maxAbs = Math.max(maxAbs, Math.abs(d)); }
    assert.ok(Math.abs(sum) < 1e-15, '偏移均值为 0');
    assert.ok(maxAbs <= 0.5 / 255 + 1e-15 && maxAbs > 0.4 / 255, '幅度 ±0.5/255 量级：' + maxAbs * 255);
    // 亮度均值无偏：任意 c（含 0、1 与极暗/极亮）在 4×4 内均值 = c，且结果从不越界被截断
    const k = c => Math.min(1, Math.max(0, Math.min(c, 1 - c) * kmul));
    let maxBias = 0;
    for (const c of [0, 1, 1e-5, 0.3 / 255, 0.5 / 255, 1 / 255, 0.02, 0.2137, 0.5, 0.77, 1 - 0.4 / 255, 1 - 1e-5]) {
      let m = 0;
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        const v = c + dq(x, y) * k(c);
        assert.ok(v >= 0 && v <= 1, '不越界：c=' + c);
        m += v / 16;
      }
      maxBias = Math.max(maxBias, Math.abs(m - c));
    }
    assert.ok(maxBias < 1e-15, '均值无偏 ' + maxBias);
    // 色带：亚 LSB 斜率的天空渐变，8bit 量化后按 4×4 局部平均（人眼低通）比较误差
    const W = 512, H = 4, c0 = 0.31, c1 = 0.31 + 3 / 255;
    let eNo = 0, eDi = 0, n = 0;
    for (let bx = 0; bx < W; bx += 4) {
      let mNo = 0, mDi = 0, mTrue = 0;
      for (let y = 0; y < H; y++) for (let x = bx; x < bx + 4; x++) {
        const c = c0 + (c1 - c0) * (x + 0.5) / W;
        mTrue += c / 16; mNo += Math.round(c * 255) / 255 / 16;
        mDi += Math.round((c + dq(x, y) * k(c)) * 255) / 255 / 16;
      }
      eNo += (mNo - mTrue) ** 2; eDi += (mDi - mTrue) ** 2; n++;
    }
    const rmsNo = Math.sqrt(eNo / n) * 255, rmsDi = Math.sqrt(eDi / n) * 255;
    assert.ok(rmsDi < rmsNo * 0.35, `抖动后局部平均误差显著下降（${rmsNo.toFixed(3)} → ${rmsDi.toFixed(3)} LSB）`);
    // 门控：夜视（thermal）与 0.75 档关；setQuality 按 levels≥4 开
    const setter = /f\.uDither\.value = (.+?);/.exec(src);
    assert.ok(setter, '每帧设置 uDither');
    const gate = new Function('self', 'return ' + setter[1].replace(/this\./g, 'self.') + ';');
    assert.equal(gate({ ditherOn: true, thermal: 0 }), 1.0);
    assert.equal(gate({ ditherOn: true, thermal: 1 }), 0.0, '夜视/热成像不加抖动');
    assert.equal(gate({ ditherOn: false, thermal: 0 }), 0.0, '0.75 档不加抖动');
    const ctx = vm.createContext({ Math, TAU });
    vm.runInContext(read('05-config.js') + '\n;globalThis.__qp = qualityPreset;', ctx);
    assert.ok(/this\.ditherOn = P\.levels >= 4;/.test(cut(src, '  setQuality(', '_dropStaleRefs() {')));
    const on = q => ctx.__qp(q).levels >= 4;
    assert.deepEqual([0.75, 1, 1.5, 2].map(on), [false, true, true, true]);
    // uDither=0 时着色器整段跳过 → 输出与改前逐位一致
    const block = cut(fs_, 'if (uDither > 0.5) {', 'gl_FragColor = vec4(srgb, 1.0);');
    assert.ok(!/col\b|gl_FragColor/.test(block.replace('srgb', '')), '抖动块只改 srgb 自身');
    return { tile, maxAbs255: maxAbs * 255, rmsNo, rmsDi };
  },

  // ⑦ 79-weather：雨丝数量随画质 effects 缩放，切档无闪烁/无越界上传
  async rain_quality_scale() {
    const THREE = await loadThree();
    const ctx = vm.createContext({ THREE, HOST: {}, Float32Array, Math, rnd: () => 0.37, TAU,
      lerp: (a, b, k) => a + (b - a) * k, damp: (k, dt) => 1 - Math.pow(k, dt), clamp: (x, a, b) => Math.max(a, Math.min(b, x)) });
    vm.runInContext(read('05-config.js') + '\n' + read('79-weather.js'), ctx);
    const world = () => ({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(),
      skyMat: { uniforms: { uSand: { value: 0 }, uLflash: { value: 0 }, uSnow: { value: 0 } } } });
    const expect = q => Math.round(360 * ctx.qualityPreset(q).effects);
    // 默认/高档不变：360
    for (const q of [1, 1.5, 2]) {
      const w = ctx.HOST.makeWeather(null, world(), null, q);
      w.setWeather('rain'); w.update(1 / 60, 1);
      assert.equal(w.rain.count, 360); assert.equal(w.state().rainActive, 360);
    }
    const W = world(); W.camera.position.set(40, 12, -30);
    const w = ctx.HOST.makeWeather(null, W, null, 0.75);
    const lo = expect(0.75);
    assert.equal(lo, 198);
    const attr = w.rain.instanceMatrix, arr = attr.array;
    const arrRef = arr, rdRef = w._rd;
    w.setWeather('rain');
    arr.fill(4321, lo * 16); w._rp.fill(4321, lo * 3);
    w.update(1 / 60, 1);
    assert.equal(w.rain.count, lo); assert.equal(w.state().rainActive, lo);
    assert.equal(attr.updateRanges.length, 1); assert.equal(attr.updateRanges[0].count, lo * 16, '只上传活跃前缀');
    assert.ok(Array.from(arr.slice(0, lo * 16)).every(Number.isFinite));
    assert.ok(Array.from(arr.slice(lo * 16)).every(x => x === 4321), '低档不复制非活跃矩阵');
    assert.ok(Array.from(w._rp.slice(lo * 3)).every(x => x === 4321), '低档不模拟非活跃雨丝');
    // 雨中升档：count 写入时新矩阵必须已有效，且新雨丝在相机周围重生（不在旧散布处闪现）
    let count = w.rain.count;
    Object.defineProperty(w.rain, 'count', { get: () => count, set: n => {
      if (n > count) for (let i = count; i < n; i++) {
        assert.ok(Array.from(arr.slice(i * 16, i * 16 + 16)).every(Number.isFinite), '升档新实例矩阵有效');
        const dx = arr[i * 16 + 12] - W.camera.position.x, dz = arr[i * 16 + 14] - W.camera.position.z;
        assert.ok(Math.abs(dx) <= 23 && Math.abs(dz) <= 23, '升档新雨丝在相机周围重生');
      }
      count = n;
    } });
    w.setQuality(1);
    assert.equal(w.rain.count, lo, '切档本身不扩大 count（矩阵尚未写）');
    w.update(1 / 60, 1.02);
    assert.equal(w.rain.count, 360); assert.equal(attr.updateRanges[0].count, 360 * 16);
    // 雨中降档：count 立即收窄，下一帧只上传前缀
    w.setQuality(0.75);
    assert.equal(w.rain.count, lo, '降档立即收窄');
    w.update(1 / 60, 1.04);
    assert.equal(attr.updateRanges[0].count, lo * 16);
    assert.equal(w.rain.instanceMatrix, attr); assert.equal(attr.array, arrRef); assert.equal(w._rd, rdRef, '不重建资源');
    // 同档重复 setQuality 无副作用
    const snap = Array.from(w._rl);
    w.setQuality(0.75); assert.deepEqual(Array.from(w._rl), snap);
    // 非雨天切档不改 count（不可见时为 0）
    const w2 = ctx.HOST.makeWeather(null, world(), null, 1);
    w2.setQuality(0.75); assert.equal(w2.rain.count, 0); w2.setQuality(2); assert.equal(w2.rain.count, 0);
    w2.setWeather('rain'); w2.update(1 / 60, 3); assert.equal(w2.rain.count, 360);
    return { low: lo, high: 360 };
  },
};

const name = process.argv[2];
if (!CASES[name]) { console.error('未知用例 ' + name); process.exit(2); }
try {
  const r = await CASES[name]();
  console.log(JSON.stringify(r));
} catch (e) {
  console.error(e && e.stack || String(e));
  process.exit(1);
}
