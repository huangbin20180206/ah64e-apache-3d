// v9 设计四项（Kyle 2026-12-27 定）：FARP 刷弹药奖分、暂停离开确认、无尽清波播报、结算最高/最佳去重
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const grab = (src, re, what) => { const m = src.match(re); assert.ok(m, what + ' must stay directly testable'); return m[0]; };
const mission = fs.readFileSync('src/app/70-mission.js', 'utf8');

// 1. 结算剩余弹药只认出击带出的弹药
const ctx = vm.createContext({ rig: null });
vm.runInContext(grab(mission, /function missionAmmoUsed\([\s\S]*?\n\}/, 'missionAmmoUsed') + '\n'
  + grab(mission, /function missionAmmoLeftScored\([\s\S]*?\n\}/, 'missionAmmoLeftScored')
  + '; globalThis.left = missionAmmoLeftScored;', ctx);
const m = { gun0: 700, rk0: 38, hf0: 8, shotsBy: { 1: 600, 2: 38, 3: 8 } };
let r = ctx.left(m, { gunAmmo: 700, rocketAmmo: 38, hfAmmo: 8 });       // 回 FARP 补满后结算
assert.deepEqual([r.gun, r.rk, r.hf, r.total], [100, 0, 0, 100], 'FARP refill must not inflate scored ammo');
r = ctx.left(m, { gunAmmo: 100, rocketAmmo: 0, hfAmmo: 0 });            // 未补给：与旧口径一致
assert.equal(r.total, 100);
r = ctx.left({ gun0: 700, rk0: 38, hf0: 8, shotsBy: { 1: 50, 2: 0, 3: 0 } }, { gunAmmo: 650, rocketAmmo: 38, hfAmmo: 8 });
assert.equal(r.total, 650 + 38 + 8, 'untouched sortie ammo still scores in full');
r = ctx.left({ gun0: 0, rk0: 0, hf0: 0, shotsBy: { 1: 0, 2: 0, 3: 0 } }, { gunAmmo: NaN, rocketAmmo: -3, hfAmmo: 5 });
assert.equal(r.total, 0, 'bad inputs and unmounted weapons must not score');
assert.match(mission, /const ammoLeft = missionAmmoLeftScored\(m, rig\)\.total;/, 'settlement must use the scored ammo helper');

// 2. 暂停菜单离开需二次确认
const sess = fs.readFileSync('src/app/70-sessionui.js', 'utf8');
const sctx = vm.createContext({});
vm.runInContext(['sessionLeaveNeedsConfirm', 'sessionArmLeave', 'sessionDisarmLeave']
  .map(n => grab(sess, new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}'), n)).join('\n')
  + '; globalThis.need = sessionLeaveNeedsConfirm; globalThis.arm = sessionArmLeave; globalThis.disarm = sessionDisarmLeave;', sctx);
assert.equal(sctx.need({ _mission: { phase: 'active' } }), true);
assert.equal(sctx.need({ _mission: { phase: 'done', done: true, frozen: true } }), false, 'finished missions leave at once');
assert.equal(sctx.need({ _mission: { phase: 'briefing' } }), false);
assert.equal(sctx.need({ _mission: null }), false);
const mkBtn = () => ({ innerHTML: '返回主菜单 <span>⌂</span>', attrs: {}, cls: new Set(),
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
  setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; },
  classList: null });
const btn = mkBtn(); btn.classList = { add: c => btn.cls.add(c), remove: c => btn.cls.delete(c) };
const st = { armedBtn: null, armedAt: 0, label: '' };
assert.equal(sctx.arm(btn, '返回主菜单', st, 1000), false, 'first press only arms');
assert.match(btn.innerHTML, /确认放弃本局/);
assert.equal(btn.attrs['aria-live'], 'assertive');
assert.equal(sctx.arm(btn, '返回主菜单', st, 3000), true, 'second press within 4 s leaves');
assert.equal(btn.innerHTML, '返回主菜单 <span>⌂</span>', 'label restored after confirming');
assert.equal(sctx.arm(btn, '返回主菜单', st, 10000), false);
assert.equal(sctx.arm(btn, '返回主菜单', st, 15000), false, 'a stale arm (>4 s) must ask again');
sctx.disarm(st); assert.equal(btn.innerHTML, '返回主菜单 <span>⌂</span>');
assert.match(sess, /bind\('session-home', \(\) => \{ if \(!confirmLeave\(/);
assert.match(sess, /if \(!confirmLeave\('session-map'/);
// HUD ⌂（图标按钮）：不改图标，只换高亮与无障碍名，复原后与原值一致
const icon = mkBtn(); icon.innerHTML = '⌂'; icon.attrs = { 'aria-label': '返回主菜单', title: '主菜单' };
icon.classList = { add: c => icon.cls.add(c), remove: c => icon.cls.delete(c) };
const st2 = { armedBtn: null, armedAt: 0, label: '' };
assert.equal(sctx.arm(icon, '返回主菜单', st2, 0, true), false);
assert.equal(icon.innerHTML, '⌂', 'icon must keep its glyph while armed');
assert.match(icon.attrs['aria-label'], /确认放弃本局/);
assert.ok(icon.cls.has('session-confirm'));
assert.equal(sctx.arm(icon, '返回主菜单', st2, 2000, true), true);
assert.deepEqual(icon.attrs, { 'aria-label': '返回主菜单', title: '主菜单' }, 'icon attributes restored');
assert.ok(!icon.cls.has('session-confirm'));
assert.match(sess, /return \{ init, sync, open, resume, confirmLeave,/);
const appmode = fs.readFileSync('src/app/70-appmode.js', 'utf8');
assert.match(appmode, /HOST\.uiSession\.confirmLeave\('btn-home', '返回主菜单', true\)\) return;\s*setAppMode\('menu'\)/,
  'HUD home button must confirm before discarding a live mission');

// 3. 无尽清波专用播报
const radio = fs.readFileSync('src/app/70-radio.js', 'utf8');
const rctx = vm.createContext({});
vm.runInContext(grab(radio, /const RADIO_LINES = \{[\s\S]*?\n\};/, 'RADIO_LINES') + '; globalThis.L = RADIO_LINES;', rctx);
assert.ok(rctx.L.wave && rctx.L.wave.txt.length >= 1, 'endless wave line must exist');
for (const t of rctx.L.wave.txt) assert.doesNotMatch(t, /返航/, 'wave-clear must not tell the pilot to RTB');
const tick = fs.readFileSync('src/app/70-missiontick.js', 'utf8');
assert.match(tick, /radioSay\('wave'\)/);
assert.doesNotMatch(tick, /radioSay\('done'\)/, 'endless wave clear must not reuse the mission-done line');

// 4. 结算“最高分/最佳”去重
assert.match(mission, /_missionLevel\(\) && progress\s*\?\s*'<div class="mrow"><span>总分<\/span>/, 'level runs show total only');
assert.match(mission, /<span>总分 \/ 本难度最高分<\/span>/, 'free runs keep the difficulty high score');
assert.equal((mission.match(/<span>本关最佳<\/span>/g) || []).length, 2);
assert.doesNotMatch(mission, /<span>最佳<\/span>/);
console.log('v9 design regression checks PASS');
