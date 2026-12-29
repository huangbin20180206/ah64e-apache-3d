// v8_g4_drive.js — v8-g4 发布前复审：存档备份/导入撤销、数值边界的纯逻辑驱动（node vm 真实求值源码）
// 用法：node v8_g4_drive.js <case>；V8_ROOT 可指向另一份源码做反向验证
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = process.env.V8_ROOT || path.join(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(ROOT, 'src', 'app', f), 'utf8');
const mem = init => {
  const m = Object.assign({}, init || {});
  return { m, getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } };
};
const out = {};
const c = process.argv[2];
if (c === 'progress') {
  const HOST = {};
  new Function('HOST', read('91-levels.js') + '\n' + read('92-progress.js'))(HOST);
  const st = mem();
  const p = HOST.makeProgress({ storage: st });
  p.record('1-1', 'S', 900, {}, 'standard');
  const wrong = JSON.stringify({ schema_version: 3, levels: {} });
  out.imported = p.importData(wrong);
  out.lostAfterImport = !String(st.m.ah64_progress).includes('900');
  out.hasBackup = typeof p.hasImportBackup === 'function' && p.hasImportBackup();
  out.restored = typeof p.restoreBeforeImport === 'function' && p.restoreBeforeImport();
  out.scoreBack = String(st.m.ah64_progress || '').includes('900');
  // 篡改评级 / 难度 / 分数
  const st2 = mem({ ah64_progress: JSON.stringify({ schema_version: 3, levels: { '2-1': { stars: 2, bestGrade: 'constructor', bestScore: 5, clears: 1, diff: 'x'.repeat(500) } } }) });
  const p2 = HOST.makeProgress({ storage: st2 });
  const lv = p2.save_data.levels['2-1'] || {};
  out.badGrade = lv.bestGrade; out.badDiffLen = String(lv.diff || '').length;
  p2.record('2-1', 'toString', Infinity, {}, 'veteran');
  const lv2 = p2.save_data.levels['2-1'];
  out.recGrade = lv2.bestGrade; out.recScore = lv2.bestScore;
  // 写盘失败时导入应标记未持久化
  const st3 = mem(); const p3 = HOST.makeProgress({ storage: st3 });
  st3.setItem = () => { throw new Error('QuotaExceededError'); };
  out.importQuota = p3.importData(JSON.stringify({ schema_version: 3, levels: {} }));
  out.persisted = p3.lastImport ? p3.lastImport.persisted : 'missing';
} else if (c === 'career') {
  const HOST = {};
  new Function('HOST', read('98-career.js'))(HOST);
  const raw = JSON.stringify({ schema_version: 99, xp: 12345 });
  const st = mem({ ah64_career_v1: raw });
  const cr = HOST.makeCareer({ storage: st });
  out.backup = st.m.ah64_career_unreadable === raw;
  const st2 = mem({ ah64_career_v1: '{broken' }); HOST.makeCareer({ storage: st2 });
  out.backupBroken = st2.m.ah64_career_unreadable === '{broken';
  out.state = typeof cr.storageState === 'function' ? cr.storageState().state : 'missing';
  out.stateNull = typeof cr.storageState === 'function' ? HOST.makeCareer({ storage: null }).storageState().state : 'missing';
} else if (c === 'keys') {
  const HOST = new Function(read('01-host.js') + '\nreturn HOST;')();
  new Function('HOST', read('96-keybindings.js'))(HOST);
  const future = JSON.stringify({ version: 2, bindings: { gun: 'KeyM' } });
  const st = mem({ ah64_keyboard_bindings_v1: future });
  HOST.makeKeyBindings({ storage: st });
  out.futureBacked = st.m.ah64_keyboard_bindings_v1_unreadable === future;
  const dup = JSON.stringify({ version: 1, bindings: { gun: 'KeyM', rocket: 'KeyM' } });
  const st2 = mem({ ah64_keyboard_bindings_v1: dup });
  HOST.makeKeyBindings({ storage: st2 });
  out.dupBacked = st2.m.ah64_keyboard_bindings_v1_unreadable === dup;
} else if (c === 'dt') {
  const HOST = {};
  new Function('HOST', read('84-samwar.js') + '\n' + read('87-enemyair.js') + '\n' + read('89-resources.js'))(HOST);
  const ea = HOST.makeEnemyAir();
  const env = { dt: 0.05, heli: { x: 30, y: 14, z: 60 }, stability: 1, aim: null, aaRate: 1, aaDmg: 1, res: 1, active: true, anchor: { x: 0, z: 42 } };
  ea.spawn({ x: 0, z: 42 });
  for (let i = 0; i < 30; i++) ea.update(env);
  out.enemyNaNBefore = JSON.stringify(ea.units.map(u => [u.x, u.y, u.z])).includes('null');
  ea.update(Object.assign({}, env, { dt: Infinity }));
  for (let i = 0; i < 5; i++) ea.update(env);
  const units = (ea.units || ea.list || []).concat ? (ea.units || ea.list || []) : [];
  out.enemyNaN = JSON.stringify(units.map(u => [u.x, u.y, u.z])).includes('null');
  out.enemyCount = units.length;
  const rs = HOST.makeResources();
  const base = { dt: 0.05, active: true, strength: 0, homeDist: 50, alt: 14, stability: 1, variant: 'standard' };
  rs.update(base);
  rs.update(Object.assign({}, base, { dt: 0, fuelRateMul: Infinity }));
  rs.update(Object.assign({}, base, { dt: -5 }));
  out.fuel = rs.fuel; out.fuelFinite = Number.isFinite(rs.fuel);
}
console.log(JSON.stringify(out));
