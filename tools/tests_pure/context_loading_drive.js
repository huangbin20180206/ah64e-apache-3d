'use strict';
// 在受控帧队列中运行真实启动与显卡恢复代码，重现加载回调覆盖错误的竞态。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.resolve(__dirname, '../..');
const app = fs.readFileSync(path.join(root, 'src/app/70-app.js'), 'utf8');
const start = fs.readFileSync(path.join(root, 'src/app/70-start.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'src/template.html'), 'utf8');
function part(source, from, to) {
  const a = source.indexOf(from), b = source.indexOf(to, a + from.length);
  if (a < 0 || b < 0) throw new Error('真实源码片段缺失：' + from);
  return source.slice(a, b);
}
const errorSource = part(html, 'window.__showErr = function', "window.addEventListener('error'");
const contextSource = part(app, 'let _ctxLost = false;', '\nconst W =');
const progressSource = part(start, 'const loadFill =', '\nfunction boot()');
const startupSource = part(start, 'let _go = false;', '\n  try {');
function fixture() {
  const nodes = new Map(), handlers = new Map(), frames = [], timers = new Map();
  let nextTimer = 0, loops = 0, resizes = 0;
  function element(id) {
    const classes = new Set();
    const attrs = {};
    const el = { id, textContent: '', style: {}, dataset: {}, attrs,
      classList: { add: v => classes.add(v), remove: v => classes.delete(v), contains: v => classes.has(v) },
      setAttribute: (name, value) => { attrs[name] = String(value); },
      removeAttribute: name => { delete attrs[name]; },
      addEventListener: (name, fn) => handlers.set(name, fn),
      appendChild(child) { child.parentNode = el; nodes.set(child.id, child); },
      remove() { nodes.delete(el.id); } };
    if (id) nodes.set(id, el);
    return el;
  }
  ['gl', 'load-fill', 'load-txt', 'loading'].forEach(element);
  nodes.get('load-txt').parentNode = nodes.get('loading');
  const ctx = { UI: id => nodes.get(id) || null, canvas: nodes.get('gl'), window: {},
    document: { title: 'AH-64E APACHE', getElementById: id => nodes.get(id) || null,
      createElement: () => element('') }, location: { reload() {} },
    clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
    requestAnimationFrame: fn => frames.push(fn), loop: () => { loops++; }, resize: () => { resizes++; },
    setTimeout(fn, ms) { const id = ++nextTimer; timers.set(id, { fn, ms }); return id; },
    clearTimeout: id => timers.delete(id) };
  vm.createContext(ctx);
  vm.runInContext(errorSource + '\n' + contextSource + '\n' + progressSource, ctx);
  const api = {
    start() { vm.runInContext('(function () { ' + startupSource + '\n_start(); })()', ctx); },
    lose() { handlers.get('webglcontextlost')({ preventDefault() {} }); },
    restore() { handlers.get('webglcontextrestored')(); },
    frame() { const active = frames.splice(0); active.forEach(fn => fn()); },
    fade() { for (const [id, timer] of [...timers]) if (timer.ms === 260) { timers.delete(id); timer.fn(); } },
    progress() { vm.runInContext("prog(.5, '仍在载入')", ctx); },
    fatal() { ctx.window.__showErr('独立资源错误'); },
    snapshot() { return { text: nodes.get('load-txt').textContent, done: nodes.get('loading').classList.contains('done'),
      title: ctx.document.title, color: nodes.get('load-txt').style.color || '', reload: nodes.has('load-reload'),
      role: nodes.get('load-txt').attrs.role || null, live: nodes.get('load-txt').attrs['aria-live'] || null,
      loops, resizes }; }
  };
  return api;
}
const out = {};
for (const phase of ['before_start', 'between_frames', 'before_fade']) {
  const f = fixture();
  if (phase !== 'before_start') f.start();
  if (phase === 'between_frames' || phase === 'before_fade') f.frame();
  if (phase === 'before_fade') f.frame();
  f.lose();
  if (phase === 'before_start') f.start();
  f.frame(); f.frame(); f.fade();
  out[phase] = f.snapshot();
}
{ const f = fixture(); f.lose(); f.progress(); out.progress_while_lost = f.snapshot(); }
{
  const f = fixture(); f.lose(); f.restore(); out.restore_before_start = f.snapshot();
  f.start(); f.frame(); f.frame(); f.fade(); out.finish_after_early_restore = f.snapshot();
}
{
  const f = fixture(); f.start(); f.frame(); f.lose(); f.frame(); f.fade(); f.restore();
  out.restore_pending_frame = f.snapshot();
  f.frame(); f.frame(); f.fade(); out.finish_after_restore = f.snapshot();
}
{
  const f = fixture(); f.start(); f.frame(); f.frame(); f.lose(); f.restore(); f.fade();
  out.rapid_restore_before_frames = f.snapshot();
  f.frame(); f.fade(); out.rapid_restore_after_one_frame = f.snapshot();
  f.frame(); f.fade(); out.finish_after_rapid_restore = f.snapshot();
}
{
  const f = fixture(); f.start(); f.lose(); f.fatal(); f.restore(); f.frame(); f.frame(); f.fade();
  out.fatal_survives_restore = f.snapshot();
}
{
  const f = fixture(); f.start(); f.frame(); f.lose(); f.restore(); f.frame(); f.fade();
  out.startup_frame_survives_restore = f.snapshot();
  f.frame(); f.fade(); out.finish_after_stale_startup_frame = f.snapshot();
}
{
  const f = fixture(); f.start(); f.frame(); f.frame(); f.lose(); f.restore(); f.frame();
  f.lose(); f.restore(); f.frame(); f.fade(); out.restore_frame_survives_new_loss = f.snapshot();
  f.frame(); f.fade(); out.finish_after_stale_restore_frame = f.snapshot();
}
{
  const f = fixture(); f.lose(); f.start(); f.frame(); f.restore(); f.frame(); f.fade();
  out.started_while_lost = f.snapshot();
  f.frame(); f.fade(); out.finish_after_start_while_lost = f.snapshot();
}
process.stdout.write(JSON.stringify(out));
