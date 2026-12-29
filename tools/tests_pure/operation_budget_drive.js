// 直接执行出动、计时、过场与燃油源码；只替换渲染和存储边界。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = name => fs.readFileSync(path.join(__dirname, '../../src/app', name), 'utf8');
const noop = () => {};
function setup(id = '2-2', deployed = true, search = '') {
  const nodes = new Map(), captured = {};
  const UI = key => {
    if (!nodes.has(key)) nodes.set(key, { style: {}, innerHTML: '', classList: { add: noop, remove: noop },
      insertAdjacentHTML(_at, html) { this.innerHTML += html; }, appendChild: noop });
    return nodes.get(key);
  };
  const c = { HOST: {}, BASE_C: { x: 0, z: 75 }, THREE: { Vector3: class {} }, UI,
    S: { mode: 'mission', time: 100, _stability: 1 },
    FLY: { state: 'ground', x: 0, z: 0, alt: 0, yaw: 0, HOVER: 10 },
    apache: { root: { position: { x: 0, y: 10, z: 0 } } },
    GUN: { AMMO: 1200 }, ROCKET: { AMMO: 38 },
    rig: { gunAmmo: 1190, rocketAmmo: 38, hfAmmo: 8, hasPendingDamage: () => false },
    targets: { enabled: false, targets: [], totalCount: 6, aliveCount: 0, _heliDmg: 0,
      baseCenter: { x: 0, z: 1000 }, hasPendingDamage: () => false },
    fp: null, keys: {}, rescue: { state: 'delivered' }, course: null, air: null,
    narrative: null, infantry: null, damageSys: null, betty: null, music: null, audio: null,
    document: { body: { classList: { remove: noop, add: noop } }, head: { appendChild: noop },
      // 过场注册后台可见性清理；本夹具不派发文档生命周期事件。
      addEventListener: noop,
      getElementById: () => ({}), createElement(tag) {
        if (tag === 'style') return {};
        throw Error('测试不创建画布');
      } },
    localStorage: { getItem: () => null, setItem: noop }, location: { search },
    addEventListener: noop, cancelAnimationFrame: noop, setView: noop, toast: noop, radioSay: noop,
  };
  vm.createContext(c);
  for (const f of ['91-levels.js', '69-operations.js', '83-arcade.js', '89-resources.js', '88-gradecore.js', '90-campaign.js',
    '70-mission.js', '70-sortie.js', '70-combat.js', '70-missiontick.js']) vm.runInContext(src(f), c, { filename: f });
  const level = c.HOST.levels.byId(id);
  const deployment = deployed ? c.HOST.operations.make(level) : null;
  c.S._mission = { variant: level.variant, levelId: id, difficulty: 'standard', phase: 'briefing', frozen: false,
    t0: null, gun0: 1200, rk0: 38, hf0: 8, hits: 10, deployment };
  c.HOST.S = c.S;
  c.arcade = c.HOST.makeArcade();
  const grade = c.HOST.makeCampaign({ storage: null });
  c.campaign = { grade(ctx) { captured.grade = { ...ctx }; return grade.grade(ctx); } };
  const done = c.arcade.onMissionDone.bind(c.arcade);
  c.arcade.onMissionDone = opts => { captured.arcade = { ...opts }; return done(opts); };
  c.resources = c.HOST.makeResources();
  c.progress = { rec: () => ({ bestScore: 0 }), record(_id, grade, _score, ctx) {
    captured.progress = { ...ctx, grade, bonus: c.HOST.levels.bonus(level, ctx) }; return null;
  } };
  // 面板和战报不参与本测试；计时、结算和燃油函数保持真实实现。
  c.updateMissionPanel = noop; c._appendDebrief = noop; c._tickLevelThreat = noop;
  const run = code => vm.runInContext(code, c);
  return { c, level, deployment, captured, UI, run };
}
const out = {};
{
  const h = setup();
  out.allowances = h.c.HOST.levels.list.map(l => { const d = h.c.HOST.operations.make(l); return { id: l.id,
    training: d.training, allowance: d.ratingAllowance, cruiseSpeed: d.cruiseSpeed,
    outbound: Math.hypot(d.rally.x, d.rally.z), finalLeg: Math.hypot(d.center.x-d.rally.x, d.center.z-d.rally.z) }; });
  const d = h.deployment, initial = d.ratingAllowance;
  out.fixed = [];
  for (const elapsed of [0, initial-1, initial+150, initial+450]) {
    h.c.S.time = elapsed+100; h.c.FLY.x += 500; h.c.FLY.z -= 300;
    h.c.S._mission.returning = true; h.c.S._mission.objectivesAt = 100+elapsed/2;
    out.fixed.push({ elapsed, scored: h.c.missionScoredTime(h.c.S._mission, elapsed), allowance: d.ratingAllowance });
  }
  out.scoredLegacy = [null, {}, { deployment: {} }, { deployment: { training: true, ratingAllowance: 100 } }]
    .map(m => h.c.missionScoredTime(m, 200));
}
out.starts = {};
for (const route of ['normal', 'skip', 'nocut']) {
  const h = setup('2-1', true, route === 'nocut' ? '?nocut=1' : '');
  vm.runInContext(src('82-cutscene.js'), h.c, { filename: '82-cutscene.js' });
  h.c.hideBriefingModal = noop;
  if (route === 'nocut') h.c.HOST.cutsceneState.maybe('mission', 1);
  else { h.run("cutscene.on = true; cutscene.preset = 'mission'; cutscene.t = 10; cutscene.reason = '';");
    if (route === 'normal') h.c.startTransitIngress(); else h.c.cutEnd(true); }
  h.c.S.time = 250; h.c._tickMission(.6); h.c._tickResources(10);
  const parked = { phase: h.c.S._mission.phase, t0: h.c.S._mission.t0, fuel: h.c.resources.fuel };
  h.c.FLY.state = 'up'; h.c._tickMission(.6);
  const airborne = { phase: h.c.S._mission.phase, t0: h.c.S._mission.t0 };
  h.c.S.time = 260; h.c._tickMission(.6);
  out.starts[route] = { parked, airborne, repeatedT0: h.c.S._mission.t0 };
}
{
  const h = setup('2-1', false); h.c.beginMission();
  out.legacyGroundStart = { phase: h.c.S._mission.phase, t0: h.c.S._mission.t0 };
}
out.settlements = {};
for (const [name, id, deployed] of [['deployed','2-2',true], ['finale','4-3',true],
  ['legacy','2-2',false], ['legacy_finale','4-3',false], ['training','1-4',true]]) {
  const h = setup(id, deployed), m = h.c.S._mission;
  m.phase = 'active'; m.t0 = 100; m.returning = true; m._fin = 4;
  h.c.S.time = 400; h.run('sortie.homeStable = 2;'); h.c.completeMission();
  out.settlements[name] = { phase: m.phase, allowance: h.deployment ? h.deployment.ratingAllowance : 0,
    ...h.captured, html: h.UI('mission-body').innerHTML };
}
out.bonusBoundary = [];
for (const scored of [179, 180]) {
  const h = setup(), m = h.c.S._mission;
  Object.assign(m, { phase: 'active', t0: 100, returning: true });
  h.c.S.time = 100+h.deployment.ratingAllowance+scored;
  h.run('sortie.homeStable = 2;'); h.c.completeMission();
  out.bonusBoundary.push({ total: h.captured.progress.totalElapsed,
    scored: h.captured.progress.elapsed, ok: h.captured.progress.bonus[0].ok });
}
out.fuel = {};
for (const mode of ['orbit','fpv','cruise']) for (const speed of [0,7,18,36]) {
  const h = setup('2-1'); h.c.S._mission.phase = 'active'; h.c.S._mission.t0 = 100;
  h.c.apache.root.position.z = 300;
  h.c.fp = mode === 'fpv' ? { active: true, spd: speed, vSide: 0, vy: 0 } : null;
  h.c.keys.arrowup = mode === 'orbit' && speed > 0;
  h.run('sortie.motion = '+speed+'; sortie.on = '+(mode === 'cruise')+';');
  for (let n=0; n<200; n++) h.c._tickResources(.05);
  out.fuel[mode+'_'+speed] = h.c.resources.fuel;
}
out.legacyFuel = {};
for (const mode of ['hover','orbit','fpv']) {
  const h = setup('2-1', false); h.c.S._mission.phase = 'active'; h.c.apache.root.position.z = 300;
  h.c.keys.arrowup = mode === 'orbit';
  h.c.fp = mode === 'fpv' ? { active: true, spd: 5, vSide: 0, vy: 0 } : null;
  for (let n=0; n<200; n++) h.c._tickResources(.05);
  out.legacyFuel[mode] = h.c.resources.fuel;
}
out.timeout = {};
for (const returning of [false,true]) {
  const h = setup('2-1'); const m=h.c.S._mission; m.phase='active'; m.t0=100; m.returning=returning;
  h.c.targets.aliveCount = 1; h.c.failMission = reason => { m.phase='failed'; m.failedReason=reason; };
  const limit=h.c.missionTimeout(); h.c.S.time=100+limit-.1; h.c._tickMission(.6); const before=m.phase;
  h.c.S.time=100+limit+.1; h.c._tickMission(.6);
  out.timeout[returning?'returning':'combat']={ before, phase:m.phase, reason:m.failedReason, limit,
    scored:h.c.missionScoredTime(m,h.c.S.time-m.t0) };
}
process.stdout.write(JSON.stringify(out));
