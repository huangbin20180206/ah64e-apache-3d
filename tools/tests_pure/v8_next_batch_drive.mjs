import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const html = fs.readFileSync('src/template.html', 'utf8');
const match = html.match(/window\.__showErr = function \([\w, ]+\) \{[\s\S]*?\n\};/);
assert.ok(match, 'template must expose its startup error presenter');

function run(done, force = false) {
  const events = [], loading = {
    dataset: done ? { startupReady: 'true' } : {},
    classList: {
      contains(name) { return name === 'done' && done; },
      remove(name) { events.push(['remove', name]); },
    },
    appendChild(node) { events.push(['append', node.id]); },
  };
  const text = { textContent: 'loading', style: {}, setAttribute(k, v) { events.push(['attr', k, v]); }, parentNode: loading };
  const document = {
    title: 'AH-64E',
    getElementById(id) { return id === 'load-txt' ? text : id === 'loading' ? loading : null; },
    createElement() { return { style: {}, setAttribute() {} }; },
  };
  const window = { addEventListener() {} };
  const errors = [];
  const context = { window, document, location: { reload() {} }, console: { error(...args) { errors.push(args); } } };
  vm.createContext(context);
  vm.runInContext(match[0], context);
  context.window.__showErr('probe', force);
  return { text: text.textContent, title: document.title, error: loading.dataset.error, removed: events.some(e => e[0] === 'remove'), errors };
}

const late = run(true);
assert.equal(late.text, 'loading', 'post-start runtime errors must leave gameplay visible');
assert.equal(late.error, undefined, 'post-start errors must not turn loading into an error screen');
assert.equal(late.title, 'AH-64E', 'post-start errors must not replace the page title');
assert.equal(late.errors.length, 1, 'post-start runtime errors must remain logged');

const forced = run(true, true);
assert.equal(forced.text.endsWith('probe'), true, 'blocking context errors may still use the recovery screen');
assert.equal(forced.error, 'probe');

const startSrc = fs.readFileSync('src/app/70-start.js', 'utf8');
const progressMatch = startSrc.match(/function _startupModelProgress\([\s\S]*?\n\}/);
assert.ok(progressMatch, 'startup must provide a progress fallback when Content-Length is missing');
const progressContext = vm.createContext({});
vm.runInContext(progressMatch[0] + '; globalThis.calc = _startupModelProgress;', progressContext);
assert.ok(Math.abs(progressContext.calc(512, 0, 2048) - 0.335) < 1e-10, 'loaded bytes must advance progress when total is absent');
assert.equal(progressContext.calc(4096, 2048, 2048), 0.8, 'known totals must clamp to the post-download boundary');
assert.equal(progressContext.calc(0, 0, 2048), null, 'empty progress events must leave progress unchanged');
assert.match(startSrc, /async function finish\(\)/, 'startup assembly must yield back to the browser between stages');
assert.ok((startSrc.match(/await _yieldStartupStep\(/g) || []).length >= 2, 'startup assembly must expose staged progress while yielding');
const warmupMatch = startSrc.match(/async function _warmupHiddenShaders\([\s\S]*?\n\}/);
assert.ok(warmupMatch, 'hidden shader warmup must be asynchronous and directly testable');
const hiddenLayer = { visible: false };
const warmupContext = vm.createContext({ W: { duneFar: hiddenLayer }, scenery: null, rig: null, weather: null,
  HOST: {}, performance: { now: () => 1 }, console: { warn() {} } });
vm.runInContext(warmupMatch[0] + '; globalThis.warm = _warmupHiddenShaders;', warmupContext);
const warmScene = {}, warmCamera = {}, warmEvents = [];
const warmPasses = Object.fromEntries(['bright', 'blur', 'copy', 'godRays', 'dofPass', 'final']
  .map(key => [key, { scene: {}, cam: {} }]));
await warmupContext.warm({ compile() { warmEvents.push('compile'); return new Set([{}, {}]); } },
  warmScene, warmCamera, warmPasses, async index => { warmEvents.push('yield:' + index); return true; });
assert.equal(warmEvents.length, 14, 'each main/post-process compile must yield before synchronous driver work');
for (let i = 0; i < 7; i++) assert.deepEqual(warmEvents.slice(i * 2, i * 2 + 2), ['yield:' + i, 'compile']);
assert.equal(hiddenLayer.visible, false, 'hidden scene content must be restored after staged warmup');

const loopSrc = fs.readFileSync('src/app/70-loop.js', 'utf8');
const recoverMatch = loopSrc.match(/function _recoverFlightNaN\(\) \{[\s\S]*?\n\}/);
assert.ok(recoverMatch, 'flight recovery function must remain directly testable');
const FLY = { alt: 4, x: 1, z: 2, yaw: 0.4, pitch: 0.1, roll: -0.1, userAlt: null, state: 'hover', fp: false };
const S = { _alt: 4, _fx: 1, _fz: 2, _leanP: 0.1, _leanR: -0.1, _bankR: 0, _sink: 0 };
const orbit = { dist: NaN, theta: 0.72, phi: 1.16, tDist: NaN, tTheta: 0.72, tPhi: 1.16,
  tTarget: { x: 1, y: 2, z: 3, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
  target: { x: 1, y: 2, z: 3, set(x, y, z) { this.x = x; this.y = y; this.z = z; } } };
const recoverCtx = vm.createContext({ FLY, S, orbit, fp: null, console: { error() {} } });
vm.runInContext(recoverMatch[0] + '; globalThis.recover = _recoverFlightNaN;', recoverCtx);
assert.equal(recoverCtx.recover(), true, 'invalid orbit distance must trigger camera recovery');
assert.equal(orbit.dist, 13.5, 'orbit current distance must return to a safe default');
assert.equal(orbit.tDist, 13.5, 'orbit target distance must return to a safe default');
assert.equal(FLY.state, 'hover', 'camera-only corruption must not reset the flight state');

const uiSrc = fs.readFileSync('src/app/72-uibind.js', 'utf8');
const sensMatch = uiSrc.match(/const FPV_SENS_KEY[\s\S]*?(?=\nfunction bindUI\()/);
assert.ok(sensMatch, 'FPV sensitivity persistence helpers must be directly testable');
const sensStorage = new Map();
const sensCtx = vm.createContext({ localStorage: {
  getItem(key) { return sensStorage.has(key) ? sensStorage.get(key) : null; },
  setItem(key, value) { sensStorage.set(key, String(value)); },
} });
vm.runInContext(sensMatch[0] + '; globalThis.getSens = loadFpvSensitivity; globalThis.saveSens = persistFpvSensitivity;', sensCtx);
assert.equal(sensCtx.getSens(), 1, 'unset sensitivity must retain the default');
sensStorage.set('ah64_fpv_sensitivity', '0.1');
assert.equal(sensCtx.getSens(), 0.5, 'persisted sensitivity must clamp to the minimum');
sensStorage.set('ah64_fpv_sensitivity', '9');
assert.equal(sensCtx.getSens(), 2, 'persisted sensitivity must clamp to the maximum');
sensStorage.set('ah64_fpv_sensitivity', 'not-a-number');
assert.equal(sensCtx.getSens(), 1, 'invalid persisted sensitivity must fall back to the default');
sensCtx.saveSens(1.6);
assert.equal(sensStorage.get('ah64_fpv_sensitivity'), '1.6', 'updated sensitivity must persist');

const playSrc = fs.readFileSync('src/app/70-play.js', 'utf8');
const importMessageMatch = playSrc.match(/function saveImportMessage\([\s\S]*?\n\}/);
assert.ok(importMessageMatch, 'save import UI must expose a persisted-aware success message');
const saveImportContext = vm.createContext({});
vm.runInContext(importMessageMatch[0] + '; globalThis.message = saveImportMessage;', saveImportContext);
assert.match(saveImportContext.message({ lastImport: { persisted: true } }, '战役存档'), /成功并已保存/);
assert.match(saveImportContext.message({ lastImport: { persisted: false } }, '战役存档'), /本次会话.*撤销导入/);
assert.match(playSrc, /restoreBeforeImport\(\)/, 'campaign sidebar must wire an undo action');
assert.match(playSrc, /lm-sb-undo-import/, 'undo action must be visible in save tools');

const careerStatusMatch = playSrc.match(/function careerStorageStatus\([\s\S]*?\n\}/);
assert.ok(careerStatusMatch, 'career storage status must have a small testable adapter');
vm.runInContext(careerStatusMatch[0] + '; globalThis.status = careerStorageStatus;', saveImportContext);
assert.deepEqual(JSON.parse(JSON.stringify(saveImportContext.status({
  storageState() { return { state: 'error', message: '本地写入失败' }; },
}))), { state: 'error', message: '本地写入失败' });
assert.match(playSrc, /careerStorageStatus\(careerObj\)/, 'career status adapter must feed the sidebar');

const hudSrc = fs.readFileSync('src/app/70-hud.js', 'utf8');
const farpAmmoMatch = hudSrc.match(/function farpLowAmmo\([\s\S]*?\n\}/);
assert.ok(farpAmmoMatch, 'FARP low-ammo decision must be directly testable');
const fpSrc = fs.readFileSync('src/app/46-fpview.js', 'utf8');
const fpAmmoHelpers = ['fpAmmoBase', 'fpAmmoLowColor'].map(name => fpSrc.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n\\}`))[0]);
const farpCtx = vm.createContext({ _farpAmmoBase: {} });
vm.runInContext([...fpAmmoHelpers, farpAmmoMatch[0], 'globalThis.low = farpLowAmmo;'].join('\n'), farpCtx);
assert.equal(farpCtx.low({ gunAmmo: 150, rocketAmmo: 20, hfAmmo: 5 }, { gun0: 700, rk0: 38, hf0: 8 }), false,
  'FARP must use this sortie baseline, matching the FPV 20 percent threshold');
assert.equal(farpCtx.low({ gunAmmo: 139, rocketAmmo: 20, hfAmmo: 5 }, { gun0: 700, rk0: 38, hf0: 8 }), true);
assert.equal(farpCtx.low({ gunAmmo: 0, rocketAmmo: 0, hfAmmo: 0 }, { gun0: 0, rk0: 0, hf0: 0 }), false,
  'unmounted ammunition must not trigger a low-ammo warning');

const buildSrc = fs.readFileSync('build.mjs', 'utf8');
assert.match(buildSrc, /AbortController/, 'queued GLB fetches must be abortable');
assert.match(buildSrc, /GLB_QUEUE_TIMEOUT/, 'queue timeout must be distinguishable from retryable network failures');
assert.match(buildSrc, /loader\.parse\(/, 'queued fetches must still use the GLTFLoader parser');
execFileSync('node', ['build.mjs'], { cwd: process.cwd(), stdio: 'ignore' });
const distHtml = fs.readFileSync('dist/index.html', 'utf8');
const queueStart = distHtml.indexOf('const _gqTimeoutMs');
const queueEnd = distHtml.indexOf('\nTHREE.GLTFLoader = class extends GLTFLoader', queueStart);
assert.ok(queueStart >= 0 && queueEnd > queueStart, 'production loader timeout helper must be present in the built page');
const timeoutFns = [], controllers = [], queueErrors = [];
class FakeAbortController {
  constructor() { this.signal = { reason: null, onabort: null }; controllers.push(this); }
  abort(reason) { this.signal.reason = reason; this.signal.onabort?.(); }
}
const queueCtx = vm.createContext({
  AbortController: FakeAbortController,
  fetch(_url, { signal }) { return new Promise((_resolve, reject) => { signal.onabort = () => reject(signal.reason); }); },
  setTimeout(fn, ms) { timeoutFns.push({ fn, ms }); return timeoutFns.length; },
  clearTimeout() {}, navigator: { connection: { effectiveType: '4g' } },
  document: { baseURI: 'https://example.test/' }, location: { href: 'https://example.test/' },
});
const queueCode = distHtml.slice(queueStart, queueEnd);
vm.runInContext('const _gqNet = () => navigator.connection.effectiveType === "slow-2g" || navigator.connection.effectiveType === "2g" ? 1 : 4;\n'
  + queueCode + '; globalThis.load = _gqFetchParse; globalThis.timeoutMs = _gqTimeoutMs;', queueCtx);
assert.equal(queueCtx.timeoutMs(), 60000, 'ordinary network requests must have a bounded timeout');
queueCtx.load({ parse() { throw Error('parse should not run for a stalled fetch'); } }, 'assets/hung.glb', null, null, error => queueErrors.push(error));
assert.equal(timeoutFns[0].ms, 60000);
timeoutFns[0].fn();
await Promise.resolve();
assert.equal(queueErrors.length, 1, 'a timed-out request must release through one error callback');
assert.equal(queueErrors[0].code, 'GLB_QUEUE_TIMEOUT');
queueCtx.navigator.connection.effectiveType = '2g';
assert.equal(queueCtx.timeoutMs(), 120000, '2G requests must get a longer but finite timeout');
queueCtx.navigator.connection.effectiveType = 'slow-2g';
assert.equal(queueCtx.timeoutMs(), 180000, 'slow-2G requests must get a longer but finite timeout');
const hostSrc = fs.readFileSync('src/app/01-host.js', 'utf8');
const retryableMatch = hostSrc.match(/api\.retryable = e => \{[\s\S]*?\n  \};/);
assert.ok(retryableMatch, 'resource retry policy must remain directly testable');
const retryableCtx = vm.createContext({ api: {} });
vm.runInContext(retryableMatch[0] + '; globalThis.retryable = api.retryable;', retryableCtx);
assert.equal(retryableCtx.retryable({ code: 'GLB_QUEUE_TIMEOUT', message: 'timeout' }), false,
  'queue timeout must not trigger a multi-minute retry cycle');

const armSrc = fs.readFileSync('src/app/71-armory.js', 'utf8');
assert.match(armSrc, /aria-posinset/, 'armory options must announce their list position');
assert.match(armSrc, /aria-setsize/, 'armory options must announce the list size');
const armActiveMatch = armSrc.match(/function _armSetActiveOption\([\s\S]*?\n\}/);
assert.ok(armActiveMatch, 'armory listbox selection must be directly testable');
const armOptions = [{ id: 'arm-option-1', attrs: {}, getAttribute(k) { return this.attrs[k] ?? null; }, setAttribute(k, v) { this.attrs[k] = v; } },
  { id: 'arm-option-2', attrs: {}, getAttribute(k) { return this.attrs[k] ?? null; }, setAttribute(k, v) { this.attrs[k] = v; } }];
const armWheel = { attrs: {}, getAttribute(k) { return this.attrs[k] ?? null; }, setAttribute(k, v) { this.attrs[k] = v; } };
const armCtx = vm.createContext({ ARM: { el: { querySelector(sel) { return sel === '.arm-wheel' ? armWheel : null; },
  querySelectorAll() { return armOptions; } } } });
vm.runInContext(armActiveMatch[0] + '; globalThis.activate = _armSetActiveOption;', armCtx);
armCtx.activate(1);
assert.equal(armWheel.attrs['aria-activedescendant'], 'arm-option-2');
assert.equal(armOptions[0].attrs['aria-selected'], 'false');
assert.equal(armOptions[1].attrs['aria-selected'], 'true');

const keySrc = fs.readFileSync('src/app/96-keybindings.js', 'utf8');
const keyCtx = vm.createContext({ HOST: {} });
vm.runInContext(keySrc + '; globalThis.defaults = KEY_BINDING_DEFAULTS; globalThis.display = keyBindingDisplay;', keyCtx);
const readme = fs.readFileSync('README.md', 'utf8');
const keySection = readme.split('## 键位')[1]?.split('## 约定')[0] || '';
const keyCells = [...keySection.matchAll(/^\|([^|]+)\|/gm)].map(match => match[1].trim());
for (const code of Object.values(keyCtx.defaults)) {
  const display = keyCtx.display(code);
  const found = keyCells.some(cell => display === '空格' ? cell.includes(display)
    : new RegExp('(?:^|[^A-Z])' + display + '(?:$|[^A-Z])').test(cell));
  assert.ok(found, 'README default key table is missing ' + display);
}
const missionSrc = fs.readFileSync('src/app/70-mission.js', 'utf8');
// v10：上游 340f3a1 改为固定节点 + _missionPanelText 按 textContent 比对写入，取代 _setMissionPanelHtml。
const missionWriteMatch = missionSrc.match(/function _missionPanelText\([\s\S]*?\n\}/);
assert.ok(missionWriteMatch, 'mission panel writes must have a small change-aware helper');
const missionEl = { text: '', writes: 0, classList: { add() {}, remove() {} }, offsetWidth: 0,
  get textContent() { return this.text; }, set textContent(v) { this.text = v; this.writes++; } };
const missionCtx = vm.createContext({ setTimeout() { return 0; }, clearTimeout() {}, String,
  UI(id) { return id === 'mission-stat-a-value' ? missionEl : null; } });
vm.runInContext(missionWriteMatch[0] + '; globalThis.writePanel = _missionPanelText;', missionCtx);
missionCtx.writePanel('mission-stat-a-value', '1:00');
missionCtx.writePanel('mission-stat-a-value', '1:00');
missionCtx.writePanel('mission-stat-a-value', '0:59');
assert.equal(missionEl.writes, 2, 'unchanged mission text must not rewrite the panel DOM');
const updatePanelMatch = missionSrc.match(/function updateMissionPanel\([\s\S]*?\n\}/);
assert.ok(updatePanelMatch);
assert.match(updatePanelMatch[0], /_missionPanelStat\(/);
// 唯一的 innerHTML 写入（目标明细）必须先比对再写
for (const line of updatePanelMatch[0].split('\n').filter(l => /\.innerHTML\s*=(?!=)/.test(l)))
  assert.match(line, /if \((\w+)\.innerHTML !== (\w+)\) \1\.innerHTML = \2/, 'live mission panel branches must all use the guarded writer');
const changelog = fs.readFileSync('CHANGELOG.md', 'utf8');
for (const version of ['v5', 'v6', 'v7', 'v8']) assert.match(changelog, new RegExp('## ' + version + ' \\u00b7'));
console.log('v8 next batch regression checks PASS');
