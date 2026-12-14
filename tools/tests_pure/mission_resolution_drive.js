// 真实任务 tick 与武器/靶场状态：最后一发和延迟殉爆必须结算后再判弹尽。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const noop = () => {};
const S = { time: 30, mode: 'mission', _mission: {
  variant: 'standard', phase: 'active', frozen: false, t0: 1,
} };
const ctx = vm.createContext({
  S, HOST: {}, THREE: { Vector3: class {} },
  MISSION_VARIANTS: { standard: {} }, FLY: { state: 'hover' },
  updateMissionPanel: noop, _tickLevelThreat: noop,
  missionTimeout: () => 900, variantGoalMet: () => true,
  completeMission: () => { S._mission.phase = 'done'; S._mission.frozen = true; },
  failMission: reason => { S._mission.phase = 'failed'; S._mission.failedReason = reason; },
  resources: { ammoDry: (g, r, h) => g <= 0 && r <= 0 && h <= 0 },
  arcade: null, air: null, infantry: null, enemyAir: null, rig: null, betty: null,
  toast: noop, radioSay: noop, _applyMissionTheme: noop,
});
for (const [file, expose] of [
  ['65-weapons.js', 'this.WeaponRig = WeaponRig'],
  ['16-targets.js', 'this.TargetRange = TargetRange'],
  ['70-missiontick.js', 'this.tick = _tickMission'],
]) vm.runInContext(fs.readFileSync(path.join(root, 'src/app', file), 'utf8') + '\n' + expose, ctx);
const targets = Object.assign(Object.create(ctx.TargetRange.prototype), {
  targets: [{ alive: true }], _heliDmg: 0, _fuelBooms: [],
});
const rig = Object.assign(Object.create(ctx.WeaponRig.prototype), {
  gunAmmo: 0, rocketAmmo: 0, hfAmmo: 0, tracers: [], rockets: [], flying: [], targets,
  // 视觉残留不能延长弹尽判定。
  ricochetTracers: [{ m: { visible: true }, life: 1 }],
  puffs: [{ m: { visible: true }, life: 20 }],
});
ctx.targets = targets; ctx.rig = rig;
const which = process.argv[2];
let recordedWave = null;
if (which === 'tracer' || which === 'hit' || which === 'miss' || which === 'timeout' || which === 'damage') {
  rig.tracers.push({ m: { visible: true }, life: 0.7 });
} else if (which === 'rocket') rig.rockets.push({ g: { visible: true }, life: 2 });
else if (which === 'hellfire') rig.flying.push({ g: { visible: true }, t: 0.7 });
else if (which === 'chain') targets._fuelBooms.push({ t: 0.4 });
else if (which === 'expired') {
  rig.tracers.push({ m: { visible: true }, life: 0 });
  rig.rockets.push({ g: { visible: false }, life: 2 });
} else if (which.startsWith('endless')) {
  S._mission.variant = 'endless'; ctx.toast = noop; ctx._airWaveCleared = () => false;
  if (which !== 'endless') S._mission._careerMods = { forbidRtb: true };
  if (which === 'endless_drop') S._mission._pendingDropWave = S._mission.wave = 2;
  if (which === 'endless_fuel_clear') {
    S._mission.wave = 4; ctx._tickResources = (dt, preview) => preview && dt === 0.5;
    targets.targets[0].alive = false; targets.reset = noop;
    ctx._airWaveCleared = () => true;
    ctx.arcade = { score: 0, addBonus: noop };
    ctx.HOST.career = { endlessWaveTheme: () => null, noteEndlessWave: wave => { recordedWave = wave; return { newBestWave: true }; } };
  }
} else if (which !== 'empty') throw new Error('未知用例 ' + which);
if (which === 'timeout') S.time = 902;
if (which === 'damage') targets._heliDmg = 12;
ctx.tick(0.5);
const first = S._mission.phase;
if (which === 'hit') { targets.targets[0].alive = false; rig.tracers[0].m.visible = false; ctx.tick(0.5); }
if (which === 'miss') { rig.tracers[0].m.visible = false; ctx.tick(0.5); }
if (which === 'chain' && first === 'active') { targets._fuelBooms.length = 0; targets.targets[0].alive = false; ctx.tick(0.5); }
process.stdout.write(JSON.stringify({ first, phase: S._mission.phase, reason: S._mission.failedReason || null,
  wave: S._mission.wave || null, recordedWave }));
