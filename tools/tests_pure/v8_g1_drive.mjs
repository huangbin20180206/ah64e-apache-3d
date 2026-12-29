// v8-g1：资源加载弱网/失败降级、首屏慢网提示、音频下载超时重试、停机坪占位替换、靶机换壳释放
// 真实源码 + 真实 three 的 node 回归（无浏览器）。用法：node v8_g1_drive.mjs <用例名>；
// 成功输出 JSON 指标，失败 exit 1。V8_ROOT 可指向另一份源码树（对基线 v7-merge 反向验证：应失败）。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = process.env.V8_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = n => fs.readFileSync(path.join(root, 'src/app', n), 'utf8');
const loadThree = async () => import('data:text/javascript;base64,' +
  Buffer.from(fs.readFileSync(path.join(root, 'src/three.module.min.js'))).toString('base64'));

// 可控推进的假定时器
function fakeTimers() {
  let now = 0, seq = 0;
  const q = new Map();
  const api = {
    setTimeout(fn, ms) { const id = ++seq; q.set(id, { fn, at: now + (ms || 0) }); return id; },
    clearTimeout(id) { q.delete(id); },
    now: () => now,
    async advance(ms, step = 50) {
      const end = now + ms;
      while (now < end) {
        now = Math.min(end, now + step);
        for (const [id, t] of [...q].sort((a, b) => a[1].at - b[1].at)) if (t.at <= now && q.has(id)) { q.delete(id); t.fn(); }
        for (let i = 0; i < 5; i++) await Promise.resolve();
      }
    },
    pending: () => q.size,
  };
  return api;
}

// 最小 DOM：#loading 载入层 + 可追加子节点
function fakeDom() {
  const mk = tag => {
    const el = { tagName: tag.toUpperCase(), children: [], style: {}, dataset: {}, attrs: {}, textContent: '', parent: null,
      _cls: new Set(),
      setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] ?? null; },
      appendChild(c) { c.parent = this; this.children.push(c); return c; },
      remove() { if (this.parent) { const a = this.parent.children; a.splice(a.indexOf(this), 1); this.parent = null; } },
      querySelector(sel) { const t = sel.toUpperCase(); const walk = n => { for (const c of n.children) { if (c.tagName === t) return c; const r = walk(c); if (r) return r; } return null; }; return walk(this); },
    };
    el.classList = { add: c => el._cls.add(c), remove: c => el._cls.delete(c), contains: c => el._cls.has(c) };
    return el;
  };
  const loading = mk('div');
  const doc = { createElement: mk, getElementById: id => (id === 'loading' ? loading : null) };
  return { doc, loading };
}

// 在 vm 里求值真实 01-host.js（含 HOST.assets 与 GLTFLoader 包装），底层加载器按脚本返回结果
function hostEnv(script) {
  const T = fakeTimers(), D = fakeDom(), toasts = [], calls = [];
  class BaseLoader {
    load(url, onLoad, onProgress, onError) {
      const plan = script[url] || ['ok'];
      const i = calls.filter(c => c === url).length; calls.push(url);
      const step = plan[Math.min(i, plan.length - 1)];
      if (step === 'hang') return;
      if (typeof step === 'object' && step.progress) { onProgress({ loaded: step.progress, total: 0 }); return; }
      Promise.resolve().then(() => {
        if (step === 'ok') onLoad({ scene: { url } });
        else if (step === 'net') onError(new TypeError('Failed to fetch'));
        else if (step === '404') { const e = new Error('fetch for "' + url + '" responded with 404: Not Found'); e.response = { status: 404 }; onError(e); }
        else if (step === '503') { const e = new Error('503'); e.response = { status: 503 }; onError(e); }
        else if (step === 'parse') onError(new SyntaxError('Unexpected token in JSON'));
      });
    }
  }
  const THREE = { GLTFLoader: BaseLoader };
  const ctx = vm.createContext({ THREE, document: D.doc, console: { warn() {}, log() {}, error() {} },
    setTimeout: T.setTimeout, clearTimeout: T.clearTimeout, performance: { now: T.now }, Date, Math, Promise,
    Map, Set, Array, Object, String, Number, RegExp, Error, TypeError, SyntaxError, JSON, queueMicrotask,
    location: { reload() { ctx.__reloaded = (ctx.__reloaded || 0) + 1; } } });
  vm.runInContext(read('01-host.js') + '\n;globalThis.__HOST = HOST; globalThis.toast = (m, ms) => __toasts.push([m, ms]);', Object.assign(ctx, { __toasts: toasts }));
  // toast 是 01-host 的顶层函数声明：在 vm 全局上替换为记录器
  return { T, D, ctx, HOST: ctx.__HOST, THREE: ctx.THREE, toasts, calls };
}
function loadVia(env, url) {
  const r = { ok: 0, err: 0, errObj: null, prog: 0 };
  new env.THREE.GLTFLoader().load(url, () => r.ok++, () => r.prog++, e => { r.err++; r.errObj = e; });
  return r;
}

const CASES = {
  // ① 网络类失败退避重试；404 / 解析错误不重试；最终失败才回调并登记
  async glb_retry_policy() {
    const env = hostEnv({
      'a.glb': ['net', 'net', 'ok'],      // 两次断流后成功
      'b.glb': ['404'],                   // 确定性失败
      'c.glb': ['parse'],                 // 解析错误
      'd.glb': ['503', 'net', 'net'],     // 重试耗尽
    });
    assert.ok(env.THREE.GLTFLoader.__v8Retry, '01-host 应包装 THREE.GLTFLoader');
    const a = loadVia(env, 'a.glb'), b = loadVia(env, 'b.glb'), c = loadVia(env, 'c.glb'), d = loadVia(env, 'd.glb');
    await env.T.advance(10);
    assert.equal(b.err, 1, '404 立即失败'); assert.equal(c.err, 1, '解析错误立即失败');
    assert.equal(env.calls.filter(u => u === 'b.glb').length, 1, '404 不重试');
    assert.equal(env.calls.filter(u => u === 'c.glb').length, 1, '解析错误不重试');
    assert.equal(a.ok + a.err, 0, '第一次断流后等待重试，不回调调用方');
    await env.T.advance(1200);
    assert.equal(env.calls.filter(u => u === 'a.glb').length, 2, '1.2s 后第 1 次重试');
    await env.T.advance(4000);
    assert.equal(a.ok, 1); assert.equal(a.err, 0, '重试成功不报错');
    assert.equal(env.calls.filter(u => u === 'a.glb').length, 3);
    assert.equal(d.err, 1, '重试耗尽后回调 onError 一次');
    assert.equal(env.calls.filter(u => u === 'd.glb').length, 3, '首发 + 2 次重试');
    const s = env.HOST.assets.snapshot();
    assert.deepEqual(JSON.parse(JSON.stringify(s.failed.map(f => f.url).sort())), ['b.glb', 'c.glb', 'd.glb']);
    assert.equal(s.recovered, 1); assert.equal(s.retried, 4);
    return { snapshot: s };
  },

  // ② 失败聚合成一条可见提示：载入层在时延后；60s 内不重复；无新增不再提示；音频只登记
  async glb_fail_notify() {
    const env = hostEnv({ 'x1.glb': ['404'], 'x2.glb': ['404'], 'x3.glb': ['parse'], 'x4.glb': ['404'] });
    loadVia(env, 'x1.glb'); loadVia(env, 'x2.glb'); loadVia(env, 'x3.glb');
    env.HOST.assets.fail('assets/audio/engine.wav', 'audio');
    await env.T.advance(5000);
    assert.equal(env.toasts.length, 0, '载入层还在时不弹提示');
    env.D.loading.classList.add('done');
    await env.T.advance(2100);
    assert.equal(env.toasts.length, 1, '进入画面后合并成 1 条');
    assert.match(env.toasts[0][0], /3 个模型未能下载/, '音频不计入可见数：' + env.toasts[0][0]);
    await env.T.advance(30000);
    assert.equal(env.toasts.length, 1, '无新增失败不重复');
    loadVia(env, 'x4.glb');
    await env.T.advance(20000);
    assert.equal(env.toasts.length, 1, '60s 内不再打扰');
    await env.T.advance(15000);
    assert.equal(env.toasts.length, 2, '间隔满后补报新增');
    assert.match(env.toasts[1][0], /4 个模型/);
    // 载入层错误态：不排队、不提示（错误提示优先）
    const env2 = hostEnv({ 'y.glb': ['404'] });
    env2.D.loading.dataset.error = '出错：GLB 载入失败';
    loadVia(env2, 'y.glb');
    await env2.T.advance(20000);
    assert.equal(env2.toasts.length, 0); assert.equal(env2.T.pending(), 0, '错误态下不留轮询定时器');
    return { toasts: env.toasts.map(t => t[0]) };
  },

  // ③ 首屏关键模型慢网提示：12s“网络较慢 + 已下载量”，45s 给“重新载入”，完成后移除；非关键模型不提示
  async critical_slow_hint() {
    const env = hostEnv({ 'assets/apache_v2.glb': [{ progress: 1572864 }], 'assets/targets/tank.glb': ['hang'] });
    const r = loadVia(env, 'assets/apache_v2.glb');
    loadVia(env, 'assets/targets/tank.glb');
    assert.equal(r.prog, 1, '进度回调照常透传');
    await env.T.advance(11000);
    const hint = () => env.D.loading.children.find(c => c.className === 'load-net');
    assert.equal(hint(), undefined, '12s 前不提示');
    await env.T.advance(1500);
    assert.ok(hint(), '12s 后出现慢网提示');
    assert.match(hint().textContent, /网络较慢.*1\.5 MB/, hint().textContent);
    assert.equal(hint().attrs.role, 'status');
    await env.T.advance(33000);
    assert.match(hint().textContent, /下载时间过长/);
    const btn = hint().querySelector('button');
    assert.ok(btn && /重新载入/.test(btn.textContent), '45s 后提供重新载入');
    btn.onclick(); assert.equal(env.ctx.__reloaded, 1);
    // 完成 → 移除（模拟机体下载完成：直接走包装层成功路径）
    const env2 = hostEnv({ 'assets/apache_v2.glb': ['hang'] });
    const ids = [];
    const A = env2.HOST.assets;
    ids.push(A.begin('assets/apache_v2.glb'));
    await env2.T.advance(13000);
    assert.ok(env2.D.loading.children.some(c => c.className === 'load-net'));
    A.end(ids[0]);
    assert.ok(!env2.D.loading.children.some(c => c.className === 'load-net'), '完成后移除提示');
    assert.equal(env2.T.pending(), 0, '计时器清理');
    // 载入层已淡出：不提示
    const env3 = hostEnv({ 'assets/apache_v2.glb': ['hang'] });
    env3.D.loading.classList.add('done');
    loadVia(env3, 'assets/apache_v2.glb');
    await env3.T.advance(50000);
    assert.equal(env3.D.loading.children.length, 0);
    return { hint: hint().textContent };
  },

  // ④ 音频下载：断流重试 1 次、404 不重试、挂起请求 15s 超时中止并计入 sampFailed
  async audio_fetch_timeout_retry() {
    const T = fakeTimers();
    let script = [], fetches = 0;
    const fetch = (url, opt) => {
      const step = script[Math.min(fetches, script.length - 1)]; fetches++;
      if (step === 'ok') return Promise.resolve({ ok: true, status: 200, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) });
      if (step === '404') return Promise.resolve({ ok: false, status: 404 });
      if (step === 'net') return Promise.reject(new TypeError('Failed to fetch'));
      // hang：直到 signal 中止
      return new Promise((_, rej) => { if (opt && opt.signal) opt.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))); });
    };
    const ctx = vm.createContext({ fetch, AbortController, setTimeout: T.setTimeout, clearTimeout: T.clearTimeout,
      localStorage: { getItem: () => null, setItem() {} }, window: { addEventListener() {} }, document: { addEventListener() {} },
      JSON, Math, Number, Object, Promise, ArrayBuffer, Error, TypeError, mulberry32: () => () => 0.5 });
    vm.runInContext(read('18-audio.js') + '\n;globalThis.__RA = RotorAudio;', ctx);
    const a = new ctx.__RA();
    const run = async (s, ms) => { script = s; fetches = 0; let out = 'pending';
      a._fetchBuf('u').then(b => { out = 'ok:' + b.byteLength; }, e => { out = 'err:' + (e.status || e.name); });
      await T.advance(ms); return { out, fetches }; };
    assert.deepEqual(await run(['net', 'ok'], 1700), { out: 'ok:8', fetches: 2 }, '断流 1.5s 后重试成功');
    assert.deepEqual(await run(['404'], 3000), { out: 'err:404', fetches: 1 }, '404 不重试');
    assert.deepEqual(await run(['net', 'net'], 3000), { out: 'err:TypeError', fetches: 2 }, '只重试 1 次');
    const h1 = await run(['hang', 'hang'], 14900);
    assert.deepEqual(h1, { out: 'pending', fetches: 1 }, '15s 前不放弃');
    await T.advance(200 + 1500 + 15000 + 100);
    assert.equal(fetches, 2, '超时中止后重试一次');
    assert.equal(T.pending(), 0, '计时器无残留');
    // 集成：样本加载最终失败只计 1 次 sampFailed，成功不计
    const ctx2 = ctx; a.started = true; a.samples = {}; a.ctx = { decodeAudioData: b => Promise.resolve({ b }) };
    a._sampLoop = () => {};
    script = ['hang']; fetches = 0;
    a._loadSample('engine');
    await T.advance(15000 + 1500 + 15000 + 200);
    assert.equal(a.sampFailed, 1, '挂起请求最终计入 sampFailed');
    script = ['net', 'ok']; fetches = 0;
    a._loadSample('wind');
    await T.advance(2000);
    assert.ok(a.samples.wind, '断流重试后样本到位'); assert.equal(a.sampFailed, 1);
    return { retries: a.fetchRetries };
  },

  // ⑤ 停机坪真模型：只到一件时保持占位、不叠加；两件到齐才整体替换并释放占位几何；树图集失败登记
  async apron_partial_load() {
    const THREE0 = await loadThree();
    const stats = {};
    const document = { createElement: () => { const cv = { width: 64, height: 64 };
      cv.getContext = () => new Proxy({ getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(128) }),
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), createRadialGradient: () => ({ addColorStop() {} }),
        createLinearGradient: () => ({ addColorStop() {} }), createPattern: () => ({ setTransform() {} }) },
      { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' ? () => { stats[k] = (stats[k] || 0) + 1; } : undefined)), set: (t, k, v) => { t[k] = v; return true; } });
      return cv; } };
    const ENV_PRESETS = new Function('THREE', 'DEG', read('20-scene.js') + ';return ENV_PRESETS;')(THREE0, Math.PI / 180);
    const build = (okUrls, treeOk) => {
      const pend = [];
      const fakeGlb = () => { const g = new THREE0.Group(); g.add(new THREE0.Mesh(new THREE0.BoxGeometry(4, 2, 4), new THREE0.MeshStandardMaterial())); return { scene: g }; };
      const T3 = { ...THREE0,
        TextureLoader: class { load(_u, ok, _p, err) { pend.push(() => (treeOk ? ok(new THREE0.Texture()) : err && err(new Error('x')))); } },
        GLTFLoader: class { load(u, ok, _p, err) { pend.push(() => (okUrls.includes(u) ? ok(fakeGlb()) : err && err(new Error('net')))); } } };
      const fails = [];
      const HOST = { S: {}, assets: { fail: (u, k) => fails.push([u, k]) } };
      let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
      const fn = new Function('THREE', 'document', 'HOST', 'ENV_PRESETS', 'GROUND_Y', 'clamp', 'lerp', 'rnd',
        read('31-scenery.js') + '\nreturn buildWorldScenery;')(T3, document, HOST, ENV_PRESETS, 0, clamp, lerp, (a = 1, b) => (b === undefined ? r() * a : a + r() * (b - a)));
      const W = { scene: new THREE0.Scene(), farMat: new THREE0.MeshStandardMaterial() };
      const S = fn(W);
      const fb = S.apron.getObjectByName('scn-apron-fb'), real = S.apron.getObjectByName('scn-apron-real');
      let disposed = 0; fb.geometry.addEventListener('dispose', () => disposed++);
      for (const p of pend) p();
      return { S, fb, real, fails, disposed: () => disposed };
    };
    // 只到仓库：真模型整体不可见，占位仍在
    const one = build(['assets/targets/warehouse.glb'], true);
    assert.equal(one.real.children.length, 1, '已加载的一件挂上');
    assert.equal(one.real.visible, false, '只到一件时真模型组不可见（不与占位叠加）');
    assert.ok(one.fb.visible && one.fb.parent === one.S.apron, '占位保留');
    assert.equal(one.disposed(), 0);
    // 两件到齐：真模型可见、占位摘下并释放
    const both = build(['assets/targets/warehouse.glb', 'assets/targets/fuel.glb'], false);
    assert.equal(both.real.visible, true, '两件到齐后整体可见');
    assert.equal(both.fb.parent, null, '占位摘下'); assert.equal(both.disposed(), 1, '占位几何释放');
    assert.deepEqual(both.fails, [['assets/scenery/trees.webp', 'texture']], '树图集失败登记到资源健康');
    assert.equal(both.S.trees.isInstancedMesh || both.S.trees.name !== 'scn-trees', true, '树图集失败保留兜底树');
    return { ok: true };
  },

  // ⑥ 沙赫德靶机换壳：被换下的程序化机体几何/材质全部 dispose
  async shahed_swap_dispose() {
    const THREE0 = await loadThree();
    let cb = null;
    const T3 = { ...THREE0, GLTFLoader: class { load(u, ok) { if (/shahed/.test(u)) cb = ok; } } };
    const document = { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
    const U = new Function('THREE', 'document', read('00-utils.js') + '\nreturn { disposeObject3D, disposeMergeInputs, mergeGeos, canvas2d, tex, rnd, DEG, PI, TAU };')(T3, document);
    const tm = read('16-targetmodels.js');
    const addBox = new Function('THREE', tm.slice(tm.indexOf('function addBox('), tm.indexOf('\n}\n', tm.indexOf('function addBox(')) + 3) + '\nreturn addBox;')(T3);
    const AirTargets = new Function('THREE', 'DEG', 'PI', 'TAU', 'canvas2d', 'disposeObject3D', 'disposeMergeInputs', 'mergeGeos', 'rnd', 'tex',
      'HOST', 'duneH', 'addBox', 'mergeTargetStatics', 'G_U', read('26-airtargets.js') + '\nreturn AirTargets;')(
      T3, U.DEG, U.PI, U.TAU, U.canvas2d, U.disposeObject3D, U.disposeMergeInputs, U.mergeGeos, U.rnd, U.tex,
      {}, () => 0, addBox, () => null, 9.8);
    const at = new AirTargets(new THREE0.Scene());
    const p = at.list.find(t => t.type === 'plane');
    const geos = new Set(), mats = new Set();
    p.g.traverse(o => { if (o.isMesh) { geos.add(o.geometry); mats.add(o.material); } });
    // 以去重集合计数：同一材质被多个网格共享时 disposeObject3D 可能触发多次 dispose 事件
    const gdS = new Set(), mdS = new Set();
    for (const g of geos) g.addEventListener('dispose', () => gdS.add(g));
    for (const m of mats) m.addEventListener('dispose', () => mdS.add(m));
    assert.ok(cb, '应发起 shahed.glb 加载');
    const glb = new THREE0.Group(); glb.add(new THREE0.Mesh(new THREE0.BoxGeometry(1, 0.2, 1.9), new THREE0.MeshStandardMaterial()));
    cb({ scene: glb });
    assert.equal(gdS.size, geos.size, '程序化几何全部释放 ' + gdS.size + '/' + geos.size);
    assert.equal(mdS.size, mats.size, '程序化材质全部释放 ' + mdS.size + '/' + mats.size);
    assert.equal(p.label, '沙赫德-136 无人机');
    return { geos: geos.size, mats: mats.size };
  },
};

const name = process.argv[2];
if (!CASES[name]) { console.error('未知用例：' + name + '；可选 ' + Object.keys(CASES).join(', ')); process.exit(2); }
try {
  const out = await CASES[name]();
  console.log(JSON.stringify({ ok: true, case: name, ...out }));
} catch (e) {
  console.error(e && e.stack || e);
  process.exit(1);
}
