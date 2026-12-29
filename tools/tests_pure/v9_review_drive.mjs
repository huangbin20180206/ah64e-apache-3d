// v9 复审补强的纯测：启动后运行错误提示条、GLB 下载“无进展”超时
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

// ---------- 1. 启动完成后的运行错误：不盖加载层，但给出可关闭的小提示 ----------
const html = fs.readFileSync('src/template.html', 'utf8');
const match = html.match(/window\.__showErr = function \([\w, ]+\) \{[\s\S]*?\n\};/);
assert.ok(match, 'template must expose __showErr');
function mkEl(tag) {
  return { tag, id: '', hidden: false, style: {}, attrs: {}, children: [], textContent: '', className: '',
    setAttribute(k, v) { this.attrs[k] = v; }, appendChild(c) { this.children.push(c); c.parentNode = this; },
    querySelector(sel) { const cls = sel.replace(/^\./, ''); const walk = n => { for (const c of n.children) { if (c.className === cls) return c; const r = walk(c); if (r) return r; } return null; }; return walk(this); } };
}
const body = mkEl('body'), loading = mkEl('div'), loadTxt = mkEl('span');
loading.dataset = { startupReady: 'true' };
loading.classList = { remove() { throw Error('post-start error must not touch loading'); } };
loadTxt.textContent = 'loading';
const byId = id => id === 'loading' ? loading : id === 'load-txt' ? loadTxt
  : (body.children.find(c => c.id === id) || null);
const document = { title: 'AH-64E', body, getElementById: byId, createElement: mkEl };
const logged = [];
const ctx = vm.createContext({ window: { addEventListener() {} }, document, location: { reload() {} },
  console: { error(...a) { logged.push(a); } } });
vm.runInContext(match[0], ctx);
ctx.window.__showErr('TypeError: boom');
ctx.window.__showErr('ReferenceError: x');
ctx.window.__showErr('ResizeObserver loop completed with undelivered notifications');
const box = body.children.find(c => c.id === 'rt-err');
assert.ok(box, 'post-start runtime error must show a non-blocking badge for testers');
assert.equal(body.children.filter(c => c.id === 'rt-err').length, 1, 'badge must be reused, not stacked');
assert.equal(box.attrs.role, 'status');
const line = box.querySelector('.rt-err-txt');
assert.match(line.textContent, /运行出错 2 次/, 'badge must count real errors and ignore benign ResizeObserver noise');
assert.match(line.textContent, /ReferenceError: x/, 'badge must show the latest message');
assert.equal(logged.length, 3, 'every error must still be logged');
assert.equal(loadTxt.textContent, 'loading');
assert.equal(document.title, 'AH-64E');
assert.equal(loading.dataset.error, undefined);
const closeBtn = box.children.find(c => c.tag === 'button');
closeBtn.onclick(); assert.equal(box.hidden, true, 'badge must be dismissable');
ctx.window.__showErr('again'); assert.equal(box.hidden, false, 'a new error re-shows the badge');

// ---------- 2. GLB 队列超时按“无进展”计：持续收数据不超时，停住才超时 ----------
execFileSync('node', ['build.mjs'], { stdio: 'ignore' });
const dist = fs.readFileSync('dist/index.html', 'utf8');
const qs = dist.indexOf('const _gqTimeoutMs'), qe = dist.indexOf('\nTHREE.GLTFLoader = class extends GLTFLoader', qs);
assert.ok(qs >= 0 && qe > qs);
let now = 0; const timers = new Map(); let tid = 0;
const chunks = [];
let pull = null;
const fakeReader = { read() { return new Promise(r => { pull = r; }); } };
const qctx = vm.createContext({
  AbortController: class { constructor() { this.signal = {}; } abort() { if (pull) pull({ done: true }); } },
  fetch() { return Promise.resolve({ ok: true, headers: { get: () => '30' }, body: { getReader: () => fakeReader } }); },
  setTimeout(fn, ms) { timers.set(++tid, { fn, at: now + ms }); return tid; },
  clearTimeout(id) { timers.delete(id); },
  navigator: { connection: { effectiveType: '4g' } }, URL, document: { baseURI: 'https://e.test/' }, location: { href: 'https://e.test/' },
});
vm.runInContext('const _gqNet = () => 4;\n' + dist.slice(qs, qe) + '; globalThis.load = _gqFetchParse;', qctx);
const advance = async ms => { now += ms; for (const [id, t] of [...timers]) if (t.at <= now) { timers.delete(id); t.fn(); } await new Promise(r => setImmediate(r)); };
const errs = [], loaded = [];
qctx.load({ parse(buf, base, ok) { ok({ bytes: buf.byteLength }); } }, 'assets/slow.glb', g => loaded.push(g), null, e => errs.push(e));
await new Promise(r => setImmediate(r));
for (let i = 0; i < 3; i++) {           // 每 50 秒来 10 字节，总计 150 秒 > 60 秒上限
  await advance(50000);
  pull({ done: false, value: new Uint8Array(10) });
  await new Promise(r => setImmediate(r));
}
assert.equal(errs.length, 0, 'a slow but progressing download must not be killed by a total-time cap');
pull({ done: true });
await new Promise(r => setImmediate(r)); await new Promise(r => setImmediate(r));
assert.equal(loaded.length, 1); assert.equal(loaded[0].bytes, 30);
// 停住不再来数据 → 60 秒后超时
qctx.load({ parse() { throw Error('no parse'); } }, 'assets/hung.glb', null, null, e => errs.push(e));
await new Promise(r => setImmediate(r));
await advance(59000); assert.equal(errs.length, 0);
await advance(2000);
assert.equal(errs.length, 1, 'a stalled download must time out once');
assert.equal(errs[0].code, 'GLB_QUEUE_TIMEOUT');
console.log('v9 review regression checks PASS');
