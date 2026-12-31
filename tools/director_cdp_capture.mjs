// 正式游戏路径视觉验收的 CDP 备用通道（无 Playwright 驱动依赖）。
// 先手工启动：chrome --headless=new --remote-debugging-port=9222 --user-data-dir=<独立目录>
// 用法：node tools/director_cdp_capture.mjs --out artifacts/director-release/baseline
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2);
const arg = (name, fallback = null) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : fallback; };
const OUT = path.resolve(arg('--out', 'artifacts/director-cdp'));
const CDP = arg('--cdp', 'http://127.0.0.1:9222');
const PORT = Number(arg('--port', '8643'));
const BASE = arg('--url', `http://127.0.0.1:${PORT}`);
const APP_URL = BASE.startsWith('file:')
  ? BASE.replace(/\/?$/, '/index.html') + '?launch=1&nocine=1&nocut=1'
  : BASE + '/?launch=1&nocine=1&nocut=1';
const INTERCEPT = BASE.startsWith('http://apache.local');
const ACCEPTANCE = argv.includes('--acceptance');
const SOAK_SECONDS = Math.max(5, Number(arg('--soak-seconds', '120')) || 120);
const DIST = path.join(ROOT, 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };
fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const WATCH = ['top', 'mission', 'sortie-nav', 'tac-radar', 'guide', 'sortie-feedback', 'mfire', 'mstick-l', 'mstick-r', 'views'];
const openTargets = new Set();

class Cdp {
  constructor(url) { this.ws = new WebSocket(url); this.id = 0; this.pending = new Map(); this.handlers = new Map(); this.errors = []; }
  async open() {
    await new Promise((resolve, reject) => { this.ws.onopen = resolve; this.ws.onerror = reject; });
    this.ws.onmessage = event => {
      const msg = JSON.parse(event.data);
      if (msg.id) {
        const p = this.pending.get(msg.id); if (!p) return;
        this.pending.delete(msg.id); msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') this.errors.push(msg.params.exceptionDetails.text + ': ' + (msg.params.exceptionDetails.exception?.description || ''));
      else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') this.errors.push(msg.params.entry.text);
      if (msg.method && this.handlers.has(msg.method)) this.handlers.get(msg.method)(msg.params, msg.sessionId);
    };
  }
  call(method, params = {}, sessionId) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
  on(method, fn) { this.handlers.set(method, fn); }
  close() { this.ws.close(); }
}

async function page(cdp, width, height, mobile = false) {
  const { targetId } = await cdp.call('Target.createTarget', { url: 'about:blank' });
  openTargets.add(targetId);
  const { sessionId } = await cdp.call('Target.attachToTarget', { targetId, flatten: true });
  const p = {
    targetId, sessionId,
    call: (method, params = {}) => cdp.call(method, params, sessionId),
    eval: async expression => {
      const r = await cdp.call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
  };
  await p.call('Page.enable'); await p.call('Runtime.enable'); await p.call('Log.enable');
  await p.call('Network.enable'); await p.call('Network.setCacheDisabled', { cacheDisabled: true });
  if (INTERCEPT) {
    await p.call('Fetch.enable', { patterns: [{ urlPattern: 'http://apache.local/*' }] });
    cdp.on('Fetch.requestPaused', (params, eventSession) => {
      if (eventSession !== sessionId) return;
      try {
        const url = new URL(params.request.url), rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
        const file = path.resolve(DIST, rel.endsWith('/') ? rel + 'index.html' : rel);
        if (!file.startsWith(DIST + path.sep) || !fs.statSync(file).isFile()) throw new Error('not found');
        const body = fs.readFileSync(file);
        p.call('Fetch.fulfillRequest', { requestId: params.requestId, responseCode: 200,
          responseHeaders: [{ name: 'Content-Type', value: MIME[path.extname(file)] || 'application/octet-stream' }, { name: 'Cache-Control', value: 'no-store' }],
          body: body.toString('base64') }).catch(() => {});
      } catch { p.call('Fetch.failRequest', { requestId: params.requestId, errorReason: 'FileNotFound' }).catch(() => {}); }
    });
  }
  await p.call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  await p.call('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 1 });
  return p;
}

async function waitFor(p, expression, timeout = 120000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await p.eval(`!!(${expression})`)) return;
    await sleep(150);
  }
  const diagnostic = await p.eval(`({url:location.href,title:document.title,text:document.body?.innerText?.slice(0,900),dbg:typeof __dbg,build:window.__BUILD_ID||null,ready:document.readyState})`).catch(e => ({ diagnosticError: String(e) }));
  throw new Error('等待超时: ' + expression + '\n' + JSON.stringify(diagnostic));
}
async function settle(p, frames = 3) {
  await p.eval(`new Promise(resolve=>{let n=${frames};const f=()=>--n<=0?resolve():requestAnimationFrame(f);requestAnimationFrame(f)})`);
}
async function click(p, selector, touch = false) {
  const point = await p.eval(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('找不到 ${selector}');const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  if (touch) {
    await p.call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: point.x, y: point.y, id: 1 }] });
    await p.call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await p.call('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
    await p.call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
  }
}
async function key(p, name, down = true) {
  const map = { t: ['KeyT', 84], g: ['KeyG', 71] };
  const [code, vk] = map[name];
  await p.call('Input.dispatchKeyEvent', { type: down ? 'keyDown' : 'keyUp', key: name, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, ...(down ? { text: name } : {}) });
}
async function ready(p) {
  await waitFor(p, `window.__dbg && __dbg.apache && __dbg.rig && __dbg.HOST?.uiSession && __dbg.startLevel`, 30000);
  await waitFor(p, `document.querySelector('#loading')?.classList.contains('done')`, 90000);
  await sleep(400); await settle(p);
  await p.eval(`(()=>{const d=__dbg;if(d.audio)d.audio.enabled=false;const q=document.querySelector('#sel-quality'),a=document.querySelector('#chk-qauto');
    if(a?.checked){a.checked=false;a.dispatchEvent(new Event('change',{bubbles:true}))}if(q){q.value='1';q.dispatchEvent(new Event('change',{bubbles:true}))}
    d.S._qManual=true;d.S._guide=0;d.S._train=0;document.querySelector('#hint-close')?.click();document.activeElement?.blur()})()`);
}
async function snapshot(p, label) {
  return p.eval(`(()=>{const d=__dbg,gl=d.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info'),nodes={};
    for(const id of ${JSON.stringify(WATCH)}){const el=document.getElementById(id);if(!el)continue;const cs=getComputedStyle(el),r=el.getBoundingClientRect();
      nodes[id]={visible:cs.display!=='none'&&cs.visibility!=='hidden'&&+cs.opacity>0&&r.width>0&&r.height>0,rect:[+r.x.toFixed(1),+r.y.toFixed(1),+r.width.toFixed(1),+r.height.toFixed(1)],font:cs.fontSize}}
    return {label:${JSON.stringify(label)},viewport:[innerWidth,innerHeight],build:window.__BUILD_ID||null,gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),
      scene:{app:d.S.app,mode:d.S.mode,level:d.S._mission?.levelId||null,phase:d.S._mission?.phase||null,env:d.S.env,weather:d.S.weather,terrain:d.W.terrainKey,flight:d.FLY.state,quality:d.S.quality,ammo:[d.rig.gunAmmo,d.rig.rocketAmmo,d.rig.hfAmmo]},
      render:{calls:d.renderer.info.render.calls,triangles:d.renderer.info.render.triangles,composerCalls:d.composer.drawCalls||0,geometries:d.renderer.info.memory.geometries,textures:d.renderer.info.memory.textures,drs:d.HOST.drs?.state?.()||null},nodes}})()`);
}
async function measure(p, ms = 1200) {
  return p.eval(`new Promise(resolve=>{const times=[];let start=0,last=0;const tick=t=>{if(!start){start=t;last=t}else{times.push(t-last);last=t}
    if(t-start>=${ms}){const s=times.slice().sort((a,b)=>a-b),pick=p=>s.length?s[Math.min(s.length-1,Math.floor((s.length-1)*p))]:null;
      resolve({frames:s.length,fps:s.length?1000*s.length/times.reduce((a,b)=>a+b,0):0,p50Ms:pick(.5),p95Ms:pick(.95),p99Ms:pick(.99)})}else requestAnimationFrame(tick)};requestAnimationFrame(tick)})`);
}
async function capture(p, name, records, fps = true) {
  const image = await p.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(image.data, 'base64'));
  const rec = await snapshot(p, name); rec.file = name + '.png'; if (fps) rec.frameTiming = await measure(p);
  records.push(rec); console.log('SHOT', name, JSON.stringify(rec.scene), JSON.stringify(rec.frameTiming || null));
}
async function takeoff(p, mobile = false) {
  if (mobile) await click(p, '#mf-fly', true);
  else { await p.eval(`document.querySelector('#btn-pause').focus()`); await key(p, 't'); await key(p, 't', false); }
  await p.eval(`(()=>{const c=()=>__dbg.FLY.state==='hover'&&__dbg.S._mission?.phase==='active';let t=__dbg.step(1/30,1/30);t+=__dbg.step(50,1/30,c);return c()})()`);
  // 2026-12-31：headless 长会话中 CDP 键盘派发偶发不达（页面状态正常但 RPM 0），
  // 30 分钟采样会在第 2 分钟死于此。兜底改点真实 #btn-fly 按钮（onclick 与键盘 T
  // 同一个 toggleFly），并在 evidence 的 actions 里如实记录 fallback。
  try {
    await waitFor(p, `__dbg.FLY.state==='hover' && __dbg.S._mission?.phase==='active'`, 5000);
  } catch (e) {
    if (mobile) throw e;
    const btn = await p.eval(`(()=>{const b=document.querySelector('#btn-fly');if(!b)throw Error('找不到 #btn-fly');b.click();return true})()`);
    await p.eval(`(()=>{const c=()=>__dbg.FLY.state==='hover'&&__dbg.S._mission?.phase==='active';__dbg.step(1/30,1/30);__dbg.step(50,1/30,c);return c()})()`);
    takeoff.fallback = btn;
  }
  await sleep(400); await settle(p);
}
async function enterLevel(p, id) {
  await p.eval(`(()=>{const d=__dbg;for(const l of d.HOST.levels.ready())d.progress.record(l.id,'S',3,{score:1000},'standard');d.startLevel(${JSON.stringify(id)});
    if(d.HOST.appMode.mapOpen)d.HOST.appMode.showLevelMap();if(d.HOST.uiSession.paused)d.HOST.uiSession.resume()})()`);
  await waitFor(p, `__dbg.S._mission?.levelId===${JSON.stringify(id)}`, 10000);
}
async function hoverAtObjective(p, distance, agl, orbitDistance = 32) {
  await p.eval(`(()=>{const d=__dbg,m=d.S._mission,dc=m.deployment.center,live=(d.targets?.targets||[]).filter(t=>t.alive!==false&&!t.dead&&Number.isFinite(t.pos?.x)&&Number.isFinite(t.pos?.z)).map(t=>t.pos);
    const c=live.length?live.reduce((best,t)=>Math.hypot(t.x-dc.x,t.z-dc.z)<Math.hypot(best.x-dc.x,best.z-dc.z)?t:best,live[0]):dc,f=d.FLY,x=c.x,z=c.z-${distance},g=d.HOST.groundHeightAt(x,z);
    d.S.running=true;d.S.spin=1;Object.assign(f,{state:'hover',x,z,alt:g+${agl},userAlt:g+${agl},yaw:0,pitch:0,roll:0,comp:0});d.S._alt=f.alt;d.S._autoTO=false;
    if(m.phase==='briefing')d.beginMission();const o=d.orbit,t=o.target.clone().set(x,f.alt,z);o.target.copy(t);o.tTarget.copy(t);
    Object.assign(o,{fly:null,auto:false,theta:Math.PI+.48,tTheta:Math.PI+.48,phi:1.13,tPhi:1.13,dist:${orbitDistance},tDist:${orbitDistance}});document.activeElement?.blur()})()`);
  await p.eval(`__dbg.step(.3,1/30)`); await settle(p);
}

async function memorySample(p) {
  const metrics = await p.call('Performance.getMetrics');
  const values = Object.fromEntries(metrics.metrics.map(m => [m.name, m.value]));
  const page = await p.eval(`({heap:performance.memory?performance.memory.usedJSHeapSize:null,
    geometries:__dbg.renderer.info.memory.geometries,textures:__dbg.renderer.info.memory.textures})`);
  return { jsHeapUsed: values.JSHeapUsedSize ?? page.heap, nodes: values.Nodes ?? null,
    documents: values.Documents ?? null, geometries: page.geometries, textures: page.textures };
}
async function runAcceptance(p, records, check, coldReadyMs) {
  // 标准 2-1 经既有 UI 入口切为夜间风暴，避免护航/雷达暴露等额外结算条件干扰渲染采样。
  await enterLevel(p, '2-1');
  await p.eval(`document.querySelector('#env-row [data-env="night"]').click();document.querySelector('#weather-row [data-weather="storm"]').click()`);
  await hoverAtObjective(p, 45, 14); await sleep(800); await settle(p);
  const result = { coldStart: { readyMs: coldReadyMs, scope: 'CDP 本地字节拦截、禁用缓存；不含公网传输' },
    soakSeconds: SOAK_SECONDS, level: '2-1 / night+storm', guard: '每 2 秒清零伤害累计并补满燃油，仅保持渲染场景；不用于玩法或结算验收' };
  await p.eval(`(()=>{__dbg.S._qManual=false;__dbg.S._qAutoOff=false;__dbg.S._qCool=0;__dbg.HOST.drs.setEnabled(true);__dbg.HOST.drs.reset(true)})()`);
  result.memoryBefore = await memorySample(p);
  result.drsBefore = await p.eval(`__dbg.HOST.drs?.state?.()||null`);
  await p.eval(`window.__directorSoakGuard=setInterval(()=>{if(__dbg.targets)__dbg.targets._heliDmg=0;if(__dbg.resources)__dbg.resources.refillFuel();const m=__dbg.S._mission;if(m&&m.phase==='active'&&Number.isFinite(m.t0))m.t0=__dbg.S.time;const t=m?._tact;if(t?.lowRadar){t.lowRadar.exposure=0;t.lowRadar.detected=false;t.failed=false;t.failReason=null}},2000)`);
  try {
    const normalSeconds = SOAK_SECONDS >= 20 ? SOAK_SECONDS - 12 : SOAK_SECONDS;
    result.frameTiming = await measure(p, normalSeconds * 1000);
    if (SOAK_SECONDS >= 20) {
      await p.call('Emulation.setCPUThrottlingRate', { rate: 4 });
      result.stressFrameTiming = await measure(p, 12000);
      result.drsStress = await p.eval(`__dbg.HOST.drs?.state?.()||null`);
    }
    await sleep(500); await settle(p);
    result.memoryAfter = await memorySample(p);
    result.sceneAfter = await p.eval(`({phase:__dbg.S._mission?.phase||null,frozen:!!__dbg.S._mission?.frozen,failedReason:__dbg.S._mission?.failedReason||null,flight:__dbg.FLY.state})`);
    result.drsAfter = await p.eval(`__dbg.HOST.drs?.state?.()||null`);
    const heapGrowth = result.memoryBefore.jsHeapUsed > 0 ? result.memoryAfter.jsHeapUsed / result.memoryBefore.jsHeapUsed - 1 : null;
    result.heapGrowth = heapGrowth;
    check('120 秒级夜间风暴帧时间门槛', result.frameTiming.p95Ms <= 18.5 && result.frameTiming.p99Ms <= 25 && result.sceneAfter.phase === 'active', result.frameTiming);
    check('DRS 持续采样且缩放保持合法范围', !!result.drsAfter && result.drsAfter.p95Ms > 0 && result.drsAfter.samples > result.drsBefore.samples &&
      result.drsAfter.scale >= result.drsAfter.min && result.drsAfter.scale <= result.drsAfter.max, { before: result.drsBefore, stress: result.drsStress || null, after: result.drsAfter });
  } finally {
    await p.eval(`if(window.__directorSoakGuard){clearInterval(window.__directorSoakGuard);delete window.__directorSoakGuard}`).catch(() => {});
    await p.call('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => {});
  }
  result.context = { supported: false };
  const supported = await p.eval(`(()=>{const ext=__dbg.renderer.getContext().getExtension('WEBGL_lose_context');if(!ext)return false;window.__directorContextExt=ext;ext.loseContext();return true})()`);
  result.context.supported = supported;
  if (supported) {
    await sleep(700);
    result.context.lost = await p.eval(`__dbg.renderer.getContext().isContextLost()`);
    await p.eval(`window.__directorContextExt.restoreContext()`);
    await waitFor(p, `!__dbg.renderer.getContext().isContextLost()`, 15000);
    await sleep(1600); await settle(p, 6);
    result.context.restored = await p.eval(`!__dbg.renderer.getContext().isContextLost()`);
    result.context.scene = await p.eval(`({app:__dbg.S.app,phase:__dbg.S._mission?.phase||null,loadingDone:document.querySelector('#loading').classList.contains('done')})`);
    check('WebGL 上下文丢失后恢复真实渲染', result.context.lost && result.context.restored && result.context.scene.phase === 'active', result.context);
    await capture(p, 'desktop-context-restored', records);
    result.memoryRestored = await memorySample(p);
  }
  return result;
}

let server;
if (!arg('--url', null)) {
  const dist = path.join(ROOT, 'dist');
  const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };
  server = http.createServer((req, res) => {
    try {
      const url = new URL(req.url, BASE), rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
      const file = path.resolve(dist, rel.endsWith('/') ? rel + 'index.html' : rel);
      if (!file.startsWith(dist + path.sep) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Content-Length': fs.statSync(file).size, 'Cache-Control': 'no-store' });
      fs.createReadStream(file).pipe(res);
    } catch { res.writeHead(404); res.end('not found'); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(PORT, '127.0.0.1', resolve); });
}
const version = await (await fetch(CDP + '/json/version')).json();
const cdp = new Cdp(version.webSocketDebuggerUrl); await cdp.open();
const records = [], actions = [], checks = [];
let acceptance = null;
const check = (name, pass, detail = null) => { checks.push({ name, pass: !!pass, detail }); console.log('CHECK', name, pass ? 'PASS' : 'FAIL', detail || ''); };
try {
  const p = await page(cdp, 1440, 900);
  const coldStartedAt = Date.now();
  await p.call('Page.navigate', { url: APP_URL }); await ready(p);
  const coldReadyMs = Date.now() - coldStartedAt;
  await capture(p, 'desktop-menu', records, false);
  await click(p, '#ln-continue'); await waitFor(p, `__dbg.S._mission?.levelId==='1-1'&&__dbg.S._mission.phase==='briefing'`, 10000);
  await capture(p, 'desktop-briefing', records, false);
  await takeoff(p); actions.push({ input: 'keyboard.t', result: '1-1 hover active', ...(takeoff.fallback ? { fallback: '#btn-fly click' } : {}) });
  const hud = await p.eval(`(()=>{const panel=document.querySelector('#panel'),primary=document.querySelector('#mission-primary'),diff=document.querySelector('#mission-difficulties'),supp=document.querySelector('#hud .hud-supplemental');
    window.__directorPrimary=primary;return {panelHidden:panel.classList.contains('hide'),panelAria:document.querySelector('#btn-panel').getAttribute('aria-expanded'),
      primary:primary?.textContent||'',difficultyHidden:getComputedStyle(diff).display==='none',supplementalHidden:getComputedStyle(supp).display==='none',bodyMission:document.body.classList.contains('mission-active')}})()`);
  check('桌面 active 自动收起控制面板', hud.panelHidden && hud.panelAria === 'false', hud);
  check('战斗 HUD 隐藏难度与补充遥测', hud.difficultyHidden && hud.supplementalHidden && hud.bodyMission, hud);
  await p.eval(`__dbg.step(.6,1/30)`);
  check('任务卡固定节点不被计时刷新替换', await p.eval(`window.__directorPrimary===document.querySelector('#mission-primary')`));
  await capture(p, 'desktop-takeoff', records);
  await enterLevel(p, '3-3'); await hoverAtObjective(p, 50, 16); await sleep(2200); await settle(p);
  const before = await p.eval('__dbg.rig.gunAmmo'); await key(p, 'g'); await sleep(350); await settle(p, 2); const after = await p.eval('__dbg.rig.gunAmmo'); await key(p, 'g', false);
  actions.push({ input: 'keyboard.g', before, after, spent: before - after });
  await capture(p, 'desktop-urban-active', records);
  await enterLevel(p, '5-5'); await hoverAtObjective(p, 55, 15); await sleep(2200); await settle(p); await capture(p, 'desktop-night-active', records);
  if (ACCEPTANCE) acceptance = await runAcceptance(p, records, check, coldReadyMs);
  await cdp.call('Target.closeTarget', { targetId: p.targetId });

  const m = await page(cdp, 390, 844, true);
  await m.call('Page.navigate', { url: APP_URL }); await ready(m);
  await click(m, '#ln-continue', true); await waitFor(m, `__dbg.S._mission?.levelId==='1-1'&&__dbg.S._mission.phase==='briefing'`, 10000);
  await takeoff(m, true); actions.push({ input: 'touch.mf-fly', result: '1-1 hover active' });
  await capture(m, 'mobile-portrait-active', records);
  await m.call('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: true }); await settle(m, 5);
  const mb = await m.eval('__dbg.rig.gunAmmo'); await click(m, '#mf-gun', true); await m.eval('__dbg.step(.15,1/30)'); const ma = await m.eval('__dbg.rig.gunAmmo');
  actions.push({ input: 'touch.mf-gun', before: mb, after: ma, spent: mb - ma });
  const mobileLayout = await m.eval(`(()=>{const ids=['#mf-gun','#mf-fly','#btn-pause'],targets=ids.map(s=>{const e=document.querySelector(s),r=e.getBoundingClientRect();return {selector:s,width:r.width,height:r.height,visible:getComputedStyle(e).display!=='none'}});
    const panel=document.querySelector('#mission'),pr=panel.getBoundingClientRect(),primary=document.querySelector('#mission-primary').getBoundingClientRect();
    const rows=[...document.querySelectorAll('#mission .mission-stats .mrow')].filter(e=>getComputedStyle(e).display!=='none').map(e=>{const r=e.getBoundingClientRect();return {text:e.textContent,top:r.top,bottom:r.bottom}});
    return {targets,panel:{top:pr.top,bottom:pr.bottom,height:pr.height,scroll:panel.scrollHeight,client:panel.clientHeight},primary:{top:primary.top,bottom:primary.bottom},rows}})()`);
  check('横屏关键触控目标至少 44px', mobileLayout.targets.every(t => t.visible && t.width >= 44 && t.height >= 44), mobileLayout.targets);
  check('横屏主目标和常驻进度不被面板裁切', mobileLayout.primary.bottom <= mobileLayout.panel.bottom && mobileLayout.rows.every(r => r.bottom <= mobileLayout.panel.bottom + 1), mobileLayout);
  await capture(m, 'mobile-landscape-active', records);
  await cdp.call('Target.closeTarget', { targetId: m.targetId });
} finally {
  for (const targetId of openTargets) {
    try { await cdp.call('Target.closeTarget', { targetId }); } catch {}
  }
  const evidence = { schema: 1, capturedAt: new Date().toISOString(), base: BASE, records, actions, checks, acceptance, errors: cdp.errors,
    notes: 'CDP 真实键鼠/触屏事件；战斗截图以诊断接口固定关卡、位置和画质。Chromium 触屏仿真不等于实体手机。' };
  fs.writeFileSync(path.join(OUT, 'evidence.json'), JSON.stringify(evidence, null, 2));
  cdp.close(); if (server) server.close();
}
console.log('DONE', OUT, 'records', records.length, 'errors', cdp.errors.length);
if (cdp.errors.length || checks.some(c => !c.pass) || actions.some(a => a.spent !== undefined && a.spent <= 0)) process.exitCode = 1;
