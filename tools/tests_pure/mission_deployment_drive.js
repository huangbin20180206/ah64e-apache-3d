// 直接加载真实任务帧源码，以受控宿主验证出动与返航门禁。
'use strict';
const fs = require('fs');
const path = require('path');
const source = fs.readFileSync(path.join(__dirname, '../../src/app/70-missiontick.js'), 'utf8');
function harness(variant = 'standard', deployment = true) {
  const calls = { begin: 0, complete: 0, spawn: 0, finale: 0, reset: 0, failures: [], hints: [] };
  const env = {
    S: { mode: 'mission', time: 10, _mission: { variant, phase: 'briefing', frozen: false, t0: 1, deployment: deployment ? {} : null } },
    FLY: { state: 'ground', x: 0, z: 0, alt: 0, yaw: 0, HOVER: 10 },
    HOST: {}, MISSION_VARIANTS: { standard: {}, air_superiority: {}, finale: {}, endless: {}, train_flight: { train: true } },
    targets: { baseCenter: { x: 0, z: 1000 }, aliveCount: 1, _heliDmg: 0, targets: [], reset() { calls.reset++; }, hasPendingDamage: () => false },
    apache: { root: { position: { x: 0, y: 0, z: 0 } } },
    narrative: null, betty: null, arcade: null, rig: null, resources: { ammoDry: () => false, state: () => ({ fuel: 100 }) },
    air: null, infantry: null, fp: null, rescue: null, course: null, W: { terrainKey: 'desert' }, CANYON_HOVER: 6,
    beginMission() { calls.begin++; env.S._mission.phase = 'active'; env.S._mission.t0 = env.S.time; },
    completeMission() { calls.complete++; if (env.allowHome) { env.S._mission.phase = 'done'; env.S._mission.frozen = true; } },
    failMission(reason) { calls.failures.push(reason); env.S._mission.phase = 'failed'; env.S._mission.frozen = true; },
    variantGoalMet: () => env.goalMet !== false, missionTimeout: () => 300,
    updateMissionPanel() {}, showMissionBriefing() {}, _tickLevelThreat() {},
    _tickResources() { return env.resources.state().fuel <= 0; },
    _tickFinale() { calls.finale++; }, _airWaveCleared: () => true, _airSupAnchor: () => ({ x: 0, z: 1000 }),
    enemyAir: { units: [], spawn() { calls.spawn++; } },
    toast(s) { calls.hints.push(s); }, radioSay() {}, updateTargetHUD() {}, UI: () => null,
  };
  const tick = new Function('env', 'with(env) {' + source + ';return { mission: _tickMission, maps: _tickMissionMaps }; }')(env);
  return { env, calls, tick };
}
const out = {};
{
  const h = harness(); h.tick.mission(.6); out.ground = { begin: h.calls.begin, phase: h.env.S._mission.phase };
  h.env.FLY.state = 'up'; h.tick.mission(.6); h.tick.mission(.6);
  out.takeoff = { begin: h.calls.begin, phase: h.env.S._mission.phase, baseFound: !!h.env.S._baseFound };
}
{
  const h = harness(); h.env.FLY.state = 'hover'; h.env.HOST.cutsceneState = { isOn: () => true };
  h.tick.mission(.6); out.cutsceneHeld = h.calls.begin;
  h.env.HOST.cutsceneState = { isOn: () => false }; h.tick.mission(.6); out.cutsceneReleased = h.calls.begin;
}
{
  const h = harness(); h.env.targets.aliveCount = 0; h.tick.mission(.6);
  out.briefingClear = { complete: h.calls.complete, phase: h.env.S._mission.phase };
}
{
  const h = harness('standard', false); h.env.FLY.state = 'hover'; h.tick.mission(.6);
  out.legacyFar = h.calls.begin; h.env.apache.root.position.z = 990; h.tick.mission(.6);
  out.legacyNear = { begin: h.calls.begin, found: h.env.S._baseFound };
}
{
  const h = harness('train_flight', false); h.env.FLY.state = 'hover'; h.tick.mission(.6); out.training = h.calls.begin;
}
out.returning = {};
for (const variant of ['standard', 'air_superiority', 'finale', 'timed_rescue', 'sead_strike']) {
  const h = harness(variant); Object.assign(h.env.S._mission, { phase: 'active', returning: true }); h.env.goalMet = false;
  h.tick.mission(.6); h.tick.mission(.6); const waiting = h.env.S._mission.phase;
  h.env.allowHome = true; h.tick.mission(.6); h.tick.mission(.6);
  out.returning[variant] = { complete: h.calls.complete, spawn: h.calls.spawn, finale: h.calls.finale, reset: h.calls.reset, waiting, phase: h.env.S._mission.phase };
}
out.returnFailures = {};
for (const reason of ['timeout', 'damage', 'fuel']) {
  const h = harness('finale'); Object.assign(h.env.S._mission, { phase: 'active', returning: true });
  if (reason === 'timeout') h.env.S.time = 500;
  if (reason === 'damage') h.env.targets._heliDmg = 12;
  if (reason === 'fuel') h.env.resources.state = () => ({ fuel: 0 });
  h.env.allowHome = true; h.tick.mission(.6);
  out.returnFailures[reason] = { failures: h.calls.failures, complete: h.calls.complete };
}
{
  const h = harness('air_superiority'); Object.assign(h.env.S._mission, { phase: 'active' }); h.env.goalMet = false;
  h.tick.mission(.6); out.airWave = h.calls.spawn;
}
{
  const h = harness('endless', false); h.env.S._mission.phase = 'active'; h.env.targets.aliveCount = 0;
  h.tick.mission(.6); out.endless = { wave: h.env.S._mission.wave, spawn: h.calls.spawn, reset: h.calls.reset, complete: h.calls.complete };
}
out.canyon = {};
for (const deployment of [true, false]) {
  const h = harness('canyon_run', deployment);
  const cy = { active: true, needSpawn: true, spawn: { x: 23, z: -44, yaw: .5 }, exposure: 0, radarsAlive: 0, radars: [] };
  h.env.targets.canyon = cy; h.tick.maps(.6);
  out.canyon[deployment ? 'deployed' : 'legacy'] = { x: h.env.FLY.x, z: h.env.FLY.z, needSpawn: cy.needSpawn };
}
process.stdout.write(JSON.stringify(out));
