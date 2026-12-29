// levels_drive.js — 91-levels + 92-progress 纯逻辑驱动（node 桩，无浏览器）
'use strict';
const fs = require('fs');
const path = require('path');
const APP = path.join(__dirname, '..', '..', 'src', 'app');
const HOST = {};
new Function('HOST', fs.readFileSync(path.join(APP, '91-levels.js'), 'utf8') + '\n' +
  fs.readFileSync(path.join(APP, '92-progress.js'), 'utf8'))(HOST);
const MV = fs.readFileSync(path.join(APP, '70-mission.js'), 'utf8').match(/const MISSION_VARIANTS = \{([\s\S]*?)\n\};/)[1];
const VARIANTS = [...MV.matchAll(/^\s{2}(\w+):\s*\{/gm)].map(m => m[1]);
const TACTICAL_VARIANTS = ['convoy_escort', 'multi_rescue', 'low_radar_run'];
const continuitySource = fs.readFileSync(path.join(APP, '70-mission.js'), 'utf8')
  .match(/function missionContinuityResult\(m\) \{[\s\S]*?\n\}/)[0];
const confirmedState = { radarAlive: false, strikes: [{ key: 'sam', alive: false }] };
const continuityMission = { levelId: '3-1', variant: 'sead_strike' };
function mem(init) {
  const m = Object.assign({}, init || {}), writes = [];
  return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); writes.push([k, String(v)]); }, m, writes };
}
const LV = HOST.levels;
const out = {};
// 直接执行生产完整函数，冻结的成功/失败任务必须在任何写档与目标检查前返回。
const completeSource = fs.readFileSync(path.join(APP, '70-mission.js'), 'utf8')
  .match(/function completeMission\(\) \{[\s\S]*?\n\}/)[0];
out.frozenCompletion = ['done', 'failed'].map(phase => {
  const mission = { levelId: '3-1', variant: 'sead_strike', phase, frozen: true, done: phase === 'done' };
  const state = { _mission: mission }, before = JSON.stringify(mission);
  let writes = 0;
  const complete = new Function('S', 'progress', 'campaign', completeSource + ';return completeMission;')(state,
    { record: () => writes++ }, { complete: () => writes++ });
  complete(); complete();
  return { phase, writes, sameMission: state._mission === mission, unchanged: JSON.stringify(mission) === before };
});
// Execute the actual production result collector, without duplicating its implementation.
out.continuityCollector = [
  ['confirmed', continuityMission, { state: () => confirmedState }],
  ['missing-mission', null, { state: () => confirmedState }],
  ['wrong-level', { ...continuityMission, levelId: '3-3' }, { state: () => confirmedState }],
  ['wrong-variant', { ...continuityMission, variant: 'standard' }, { state: () => confirmedState }],
  ['missing-observer', continuityMission, null],
  ['missing-method', continuityMission, {}],
  ['missing-state', continuityMission, { state: () => null }],
  ['throwing-state', continuityMission, { state: () => { throw Error('unavailable'); } }],
  ['missing-sam', continuityMission, { state: () => ({ radarAlive: false, strikes: [] }) }],
  ['non-array-strikes', continuityMission, { state: () => ({ radarAlive: false, strikes: { key: 'sam', alive: false } }) }],
  ['radar-active', continuityMission, { state: () => ({ ...confirmedState, radarAlive: true }) }],
  ['radar-zero', continuityMission, { state: () => ({ ...confirmedState, radarAlive: 0 }) }],
  ['radar-missing', continuityMission, { state: () => ({ strikes: confirmedState.strikes }) }],
  ['sam-active', continuityMission, { state: () => ({ radarAlive: false, strikes: [{ key: 'sam', alive: true }] }) }],
  ['sam-zero', continuityMission, { state: () => ({ radarAlive: false, strikes: [{ key: 'sam', alive: 0 }] }) }],
  ['sam-missing-alive', continuityMission, { state: () => ({ radarAlive: false, strikes: [{ key: 'sam' }] }) }],
].map(([name, mission, observer]) => ({ name, result: new Function('narrative', continuitySource +
  ';return missionContinuityResult;')(observer)(mission) }));
out.table = LV.list.map(L => ({ id: L.id, ch: L.chapter, ready: L.ready, variant: L.variant || null,
  okVariant: !L.ready || VARIANTS.includes(L.variant) || TACTICAL_VARIANTS.includes(L.variant), nObj: (L.objectives || []).length, nBonus: (L.bonus || []).length }));
out.variants = VARIANTS;
out.coveredVariants = [...new Set(LV.ready().map(L => L.variant))].sort();
const L21 = LV.byId('2-1'), L41 = LV.byId('4-1');
out.stars = [LV.stars(L21, 'C', true), LV.stars(L21, 'B', true), LV.stars(L21, 'A', false), LV.stars(L21, 'A', true),
  LV.stars(L21, 'S', true), LV.stars(L41, 'A', true), LV.stars(L41, 'S', true), LV.stars(L21, '', true)];
out.bonus = LV.bonus(L21, { damage: 3 }).map(b => b.ok).concat(LV.bonus(L21, { damage: 4 }).map(b => b.ok),
  LV.bonus(LV.byId('2-2'), { elapsed: 179 }).map(b => b.ok), LV.bonus(LV.byId('2-2'), { elapsed: 180 }).map(b => b.ok),
  LV.bonus(LV.byId('4-1'), { wallStrikes: 1 }).map(b => b.ok), LV.bonus(LV.byId('4-2'), { elapsed: 179 }).map(b => b.ok));
out.bonus2 = LV.bonus(LV.byId('1-3'), { gunUsed: 0, rkUsed: 0 }).map(b => b.ok).concat(LV.bonus(LV.byId('1-3'), { gunUsed: 5 }).map(b => b.ok));
out.course = LV.objectives(LV.byId('1-1'), { course: { stage: 3, hoverT: 4.2 } }).map(o => [o.ok, o.prog])
  .concat(LV.objectives(LV.byId('1-1'), { course: { stage: 5, hoverT: 0 } }).map(o => [o.ok, o.prog]));
out.fin = [1, 2, 3, 4].map(st => LV.objectives(LV.byId('4-3'), { finStage: st, alive: 7, finAir: 2 }).map(o => [o.ok, o.prog]));
out.obj = LV.objectives(LV.byId('3-1'), { alive: 0, total: 10, seadDone: false }).map(o => o.ok)
  .concat(LV.objectives(LV.byId('3-2'), { airKills: 7 }).map(o => o.prog));
out.escort = LV.objectives(LV.byId('5-5'), { convoyDone: false, convoyPct: 42.4 })
  .concat(LV.objectives(LV.byId('5-5'), { convoyDone: true, convoyPct: 100 }));
out.rescueChain = LV.objectives(LV.byId('5-2'), { rescueDelivered: 2 })
  .concat(LV.objectives(LV.byId('5-2'), { rescueDelivered: 3 }));
out.lowRadarLevel = LV.objectives(LV.byId('4-2'), { lowRadarReached: false, lowRadarFailed: false, lowRadarExposure: 0.32 })
  .concat(LV.objectives(LV.byId('4-2'), { lowRadarReached: true, lowRadarFailed: false, lowRadarExposure: 0.32 }));
// 新档解锁链
let s = mem(); let P = HOST.makeProgress({ storage: s, levels: LV });
out.fresh = LV.list.map(L => P.isUnlocked(L.id));
out.freshIntel = { schema: P.save_data.schema_version, intel: P.campaignIntel('3-1'), campaignIntel: P.save_data.campaignIntel };
const r1 = P.record('2-1', 'C', 100, { damage: 0 }, 'standard');
out.afterC = { stars: r1.stars, unlockedNext: r1.unlockedNext, next: r1.next, open22: P.isUnlocked('2-2'), open23: P.isUnlocked('2-3') };
const r2 = P.record('2-1', 'A', 50, { damage: 1 }, 'veteran');
out.afterA = { stars: r2.stars, best: P.rec('2-1'), unlockedNext: r2.unlockedNext };
out.persisted = JSON.parse(s.m.ah64_progress).levels['2-1'];
out.totals = P.totals();
out.before11 = [P.isUnlocked('2-1'), P.isUnlocked('1-2')];
P.record('1-1', 'B', 0, { elapsed: 200 }, 'standard');
out.after11 = [P.isUnlocked('2-1'), P.isUnlocked('1-2'), P.isUnlocked('1-3')];
out.next42 = (P.nextOf('4-2') || {}).id || null; out.next43 = (P.nextOf('4-3') || {}).id || null; out.next55 = P.nextOf('5-5');
// 第五章解锁语义：4-3 通关 → 5-1 解锁，5-2 仍锁定（沿 ready 序列逐关解锁）
P.record('4-3', 'B', 0, {}, 'standard');
out.open51 = P.isUnlocked('5-1'); out.open52 = P.isUnlocked('5-2');
// 重新载入（持久化）
P = HOST.makeProgress({ storage: s, levels: LV }); out.reload = P.rec('2-1').stars;
// 迁移 v1
s = mem({ ah64_campaign: JSON.stringify({ schema_version: 1, unlocked: 3, levels: [
  { bestScore: 900, bestGrade: 'A', ach: [], totalDmg: 0 }, { bestScore: 400, bestGrade: 'B', ach: [], totalDmg: 0 },
  { bestScore: 0, bestGrade: '', ach: [], totalDmg: 0 }, { bestScore: 1200, bestGrade: 'S', ach: [], totalDmg: 0 },
  { bestScore: 0, bestGrade: '', ach: [], totalDmg: 0 }, { bestScore: 0, bestGrade: '', ach: [], totalDmg: 0 } ] }) });
P = HOST.makeProgress({ storage: s, levels: LV });
out.mig = { l21: P.rec('2-1'), l22: P.rec('2-2'), l23: P.rec('2-3'), open23: P.isUnlocked('2-3'), open31: P.isUnlocked('3-1'),
  written: !!s.m.ah64_progress, v1kept: !!s.m.ah64_campaign, from: P.save_data.migratedFrom,
  schema: P.save_data.schema_version, campaignIntel: P.save_data.campaignIntel, intel: P.campaignIntel('3-1') };
// Schema 2 -> 3 migration preserves every supported progress/unlock field and defaults continuity to unknown.
const oldV2 = { schema_version: 2, levels: {
  '2-3': { stars: 2, bestGrade: 'A', bestScore: 810, clears: 3, diff: 'veteran' },
  '3-1': { stars: 1, bestGrade: 'B', bestScore: 510, clears: 1, diff: 'standard' },
}, extraUnlocked: ['3-1'], migratedFrom: 1, allUnlocked: false };
const v2Store = mem({ ah64_progress: JSON.stringify(oldV2) });
P = HOST.makeProgress({ storage: v2Store, levels: LV });
const v2Written = JSON.parse(v2Store.m.ah64_progress);
out.v2Migration = { schema: P.save_data.schema_version, levels: P.save_data.levels,
  extraUnlocked: P.save_data.extraUnlocked, migratedFrom: P.save_data.migratedFrom,
  allUnlocked: P.save_data.allUnlocked, open31: P.isUnlocked('3-1'), open32: P.isUnlocked('3-2'),
  intel: P.campaignIntel('3-1'), writtenSchema: v2Written.schema_version,
  writtenIntel: v2Written.campaignIntel, writes: v2Store.writes.filter(([k]) => k === 'ah64_progress').length,
  // v8-g4：迁移前原串另存备份键（只写一次）
  v2Backup: v2Store.m.ah64_progress_v2_backup || null };
const v2AllUnlocked = HOST.makeProgress({ storage: mem({ ah64_progress: JSON.stringify({ ...oldV2, allUnlocked: true }) }), levels: LV });
out.v2AllUnlocked = { value: v2AllUnlocked.save_data.allUnlocked, isAllUnlocked: v2AllUnlocked.isAllUnlocked(),
  lastReadyUnlocked: v2AllUnlocked.isUnlocked('5-5') };
// Strict sanitize: only the confirmed 3-1 record is accepted; invalid versions, false facts and other sources are dropped.
const validIntelStore = mem({ ah64_progress: JSON.stringify({ schema_version: 3, levels: {}, extraUnlocked: [],
  migratedFrom: null, allUnlocked: false, campaignIntel: {
    '3-1': { version: 1, radarSuppressed: true },
    '3-2': { version: 1, radarSuppressed: true },
    '4-1': { version: 1, radarSuppressed: true },
  } }) });
const validIntelP = HOST.makeProgress({ storage: validIntelStore, levels: LV });
const intelCopy = validIntelP.campaignIntel('3-1');
if (intelCopy) intelCopy.radarSuppressed = false;
out.intelSanitize = { known: validIntelP.campaignIntel('3-1'), wrongSource: validIntelP.campaignIntel('3-2'),
  stored: validIntelP.save_data.campaignIntel };
const invalidIntelP = HOST.makeProgress({ storage: mem({ ah64_progress: JSON.stringify({ schema_version: 3, levels: {},
  extraUnlocked: [], migratedFrom: null, allUnlocked: false, campaignIntel: {
    '3-1': { version: 1, radarSuppressed: false }, '3-2': { version: 2, radarSuppressed: true },
    '4-1': { version: 1, radarSuppressed: true },
  } }) }), levels: LV });
out.invalidIntelSanitize = { intel: invalidIntelP.campaignIntel('3-1'), stored: invalidIntelP.save_data.campaignIntel };
out.invalidIntelValues = [
  ['future-version', { version: 2, radarSuppressed: true }],
  ['string-version', { version: '1', radarSuppressed: true }],
  ['string-fact', { version: 1, radarSuppressed: 'true' }],
  ['numeric-fact', { version: 1, radarSuppressed: 1 }],
  ['null', null], ['array', []], ['string', 'confirmed'],
].map(([name, value]) => {
  const progress = HOST.makeProgress({ storage: mem({ ah64_progress: JSON.stringify({ schema_version: 3,
    levels: {}, campaignIntel: { '3-1': value } }) }), levels: LV });
  return { name, intel: progress.campaignIntel('3-1'), stored: progress.save_data.campaignIntel };
});
// A valid fact is written in the same single storage transaction as the 3-1 level result. Missing/foreign facts cannot replace it.
const resultStore = mem({ ah64_progress: JSON.stringify({ schema_version: 3, levels: {
  '2-3': { stars: 1, bestGrade: 'B', bestScore: 0, clears: 1, diff: 'standard' },
}, extraUnlocked: [], migratedFrom: null, allUnlocked: false, campaignIntel: {} }) });
P = HOST.makeProgress({ storage: resultStore, levels: LV });
const writesBeforeRecord = resultStore.writes.length;
P.record('3-1', 'A', 900, { damage: 0 }, 'standard', { version: 1, radarSuppressed: true });
const recordWrites = resultStore.writes.slice(writesBeforeRecord).map(([key, raw]) => [key, JSON.parse(raw)]);
const transaction = recordWrites.length === 1 ? recordWrites[0][1] : null;
const first3_1 = P.rec('3-1');
P.record('3-1', 'C', 10, { damage: 4 }, 'standard', null);
P.record('3-2', 'A', 20, {}, 'standard', { version: 1, radarSuppressed: true });
out.intelRecord = { writes: recordWrites.length, sameProgressKey: recordWrites[0] && recordWrites[0][0] === 'ah64_progress',
  transactionHasLevel: !!(transaction && transaction.levels['3-1']),
  transactionIntel: transaction && transaction.campaignIntel, first3_1,
  afterMissingAndForeignFacts: P.save_data.campaignIntel, clearsAfterRepeatedRecords: P.rec('3-1').clears };
P.reset();
out.intelReset = { intel: P.campaignIntel('3-1'), levels: P.save_data.levels,
  persisted: JSON.parse(resultStore.m.ah64_progress) };
// Export/import and reload retain v3 intelligence; importing schema 2 upgrades it with unknown intelligence.
const exportStore = mem({ ah64_progress: JSON.stringify({ schema_version: 3, levels: {
  '3-1': { stars: 2, bestGrade: 'A', bestScore: 900, clears: 1, diff: 'standard' },
}, extraUnlocked: [], migratedFrom: null, allUnlocked: false,
  campaignIntel: { '3-1': { version: 1, radarSuppressed: true } } }) });
const exportP = HOST.makeProgress({ storage: exportStore, levels: LV });
const importStore = mem();
const importP = HOST.makeProgress({ storage: importStore, levels: LV });
const continuityImportOk = importP.importData(exportP.exportCode());
const reloadedP = HOST.makeProgress({ storage: importStore, levels: LV });
const v2ImportStore = mem();
const v2ImportP = HOST.makeProgress({ storage: v2ImportStore, levels: LV });
const continuityV2ImportOk = v2ImportP.importData(JSON.stringify(oldV2));
out.intelTransfer = { importOk: continuityImportOk, importedSchema: importP.save_data.schema_version,
  imported: importP.campaignIntel('3-1'), reload: reloadedP.campaignIntel('3-1'),
  importedLevel: importP.rec('3-1'), v2ImportOk: continuityV2ImportOk, v2ImportedSchema: v2ImportP.save_data.schema_version,
  v2Intel: v2ImportP.campaignIntel('3-1'), v2Open32: v2ImportP.isUnlocked('3-2') };
// Unsupported versions must not enter the legacy array migration or replace an existing valid save.
out.invalidVersionImports = [9, 0, null, '1', false].map(version => {
  const storage = mem({ ah64_progress: exportP.exportJson() });
  const progress = HOST.makeProgress({ storage, levels: LV });
  const before = progress.exportJson(), persistedBefore = storage.m.ah64_progress;
  const writesBefore = storage.writes.length;
  const accepted = progress.importData(JSON.stringify({ schema_version: version, unlocked: 6,
    levels: [{ bestGrade: 'S', bestScore: 99999 }] }));
  return { version, accepted, memoryUnchanged: progress.exportJson() === before,
    persistedUnchanged: storage.m.ah64_progress === persistedBefore,
    writes: storage.writes.slice(writesBefore).filter(([k]) => k === 'ah64_progress').length, intel: progress.campaignIntel('3-1') };
});
out.legacyImports = [1, undefined].map(version => {
  const storage = mem(), progress = HOST.makeProgress({ storage, levels: LV });
  const accepted = progress.importData(JSON.stringify({ schema_version: version, unlocked: 2,
    levels: [{ bestGrade: 'A', bestScore: 456 }] }));
  return { kind: version === 1 ? 'schema1' : 'unversioned', accepted, schema: progress.save_data.schema_version,
    score: progress.rec('2-1').bestScore, open22: progress.isUnlocked('2-2'),
    intel: progress.campaignIntel('3-1'), writes: storage.writes.filter(([k]) => k === 'ah64_progress').length };
});
// 旧键自动加载也必须校验版本，不能仅凭数组形状把未来档转成战果。
out.legacyKeyLoads = [9, 0, null, '1', false, 1, undefined].map(version => {
  const raw = JSON.stringify({ schema_version: version, unlocked: 6,
    levels: [{ bestGrade: 'A', bestScore: 999 }] });
  const storage = mem({ ah64_campaign: raw });
  const progress = HOST.makeProgress({ storage, levels: LV });
  return { kind: version === undefined ? 'unversioned' : String(version) + ':' + typeof version,
    totals: progress.totals(), score: progress.rec('2-1').bestScore, open31: progress.isUnlocked('3-1'),
    intel: progress.campaignIntel('3-1'), oldKeyPreserved: storage.m.ah64_campaign === raw,
    migratedFrom: progress.save_data.migratedFrom };
});
// 损坏 / 未来版本
const corruptP = HOST.makeProgress({ storage: mem({ ah64_progress: '{bad' }), levels: LV });
out.corrupt = corruptP.totals().stars; out.corruptIntel = corruptP.campaignIntel('3-1');
const futureP = HOST.makeProgress({ storage: mem({ ah64_progress: JSON.stringify({ schema_version: 9, levels: { '2-1': { stars: 3 } } }) }), levels: LV });
out.future = futureP.rec('2-1').stars; out.futureIntel = futureP.campaignIntel('3-1');
out.throwing = HOST.makeProgress({ storage: { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } }, levels: LV }).record('2-1', 'B', 1, {}, '').stars;
// 演练特权与存档导出/导入
let pTest = HOST.makeProgress({ storage: mem(), levels: LV });
const beforeToggle = pTest.isUnlocked('4-3');
pTest.toggleAllUnlocked();
const duringToggle = pTest.isUnlocked('4-3');
pTest.toggleAllUnlocked();
const afterToggle = pTest.isUnlocked('4-3');
pTest.record('3-1', 'S', 888, {}, 'standard');
const exported = pTest.exportCode();
let pImport = HOST.makeProgress({ storage: mem(), levels: LV });
const importOk = pImport.importData(exported);
out.saveSystem = {
  beforeToggle,
  duringToggle,
  afterToggle,
  importOk,
  importedStars: pImport.rec('3-1').stars,
  importedScore: pImport.rec('3-1').bestScore,
};
console.log(JSON.stringify(out));
