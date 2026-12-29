'use strict';
// 真实任务源码的装填、累计用弹与结算回归；只替换 DOM/渲染边界。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { pathToFileURL } = require('url');
const root = path.resolve(__dirname, '../..');
const src = f => fs.readFileSync(path.join(root, 'src/app', f), 'utf8');
const missionSrc = src('70-mission.js');
const bindSrc = src('72-uibind.js');
const startSrc = src('70-start.js');
function setup(variant = 'standard', phase = 'active') {
  const ui = new Map(), messages = [], capture = {};
  const UI = id => {
    if (!ui.has(id)) ui.set(id, { checked: true, style: {}, innerHTML: '', textContent: '',
      classList: { add() {}, remove() {} }, insertAdjacentHTML(_p, s) { this.innerHTML += s; }, appendChild() {} });
    return ui.get(id);
  };
  const c = { HOST: {}, BASE_C: { x: 0, z: 42 }, UI,
    S: { time: 60, _mission: { variant, phase, frozen: false, t0: 0, gun0: 1200, rk0: 38, hf0: 8, hits: 0, difficulty: 'standard' } },
    GUN: { AMMO: 1200 }, ROCKET: { AMMO: 38 },
    rig: { gunAmmo: 1200, rocketAmmo: 38, hfAmmo: 8, hfList: [], launched: new Set() },
    targets: { _heliDmg: 0, totalCount: 10, aliveCount: 0, _hitPow: 1 },
    resources: { state: () => ({ fuel: 100 }), ammoDry: (g,r,h) => g <= 0 && r <= 0 && h <= 0 },
    radioSay() {}, toast: s => messages.push(s), hitMark() {}, audio: null, betty: null, music: null,
    arcade: null, campaign: null, progress: null, infantry: null, damageSys: null, rescue: null,
    document: { getElementById: () => ({}), createElement() { throw Error('无渲染边界'); } },
  };
  vm.createContext(c);
  vm.runInContext(src('88-gradecore.js') + '\n' + src('90-campaign.js'), c);
  const gradeModule = c.HOST.makeCampaign({ storage: null });
  c.campaign = { grade(ctx) { capture.gradeCtx = { ...ctx }; return gradeModule.grade(ctx); } };
  vm.runInContext(src('65-weapons.js') + ';globalThis.W = WeaponRig;', c);
  c.rig.reload = c.W.prototype.reload;
  c.rig._resetFireCycle = c.W.prototype._resetFireCycle;
  vm.runInContext(missionSrc, c);
  c.HOST.serviceActions = { action(name) { return name === 'reload' ? c.HOST.requestWeaponReload() : false; }, sync() {} };
  vm.runInContext(src('70-sortie.js'), c);
  // 安装生产中的事件回调，避免测试自行实现射击/命中计数。
  for (const name of ['onShot', 'onEffectiveHit']) {
    const mark = '  rig.' + name + ' = ';
    const i = startSrc.indexOf(mark);
    if (i >= 0) vm.runInContext(startSrc.slice(i, startSrc.indexOf('\n', i)).trim(), c);
  }
  const hitStart = startSrc.indexOf('  rig.onHitMark = ');
  const hitEnd = startSrc.indexOf('  // P8：机体受击反馈', hitStart);
  vm.runInContext(startSrc.slice(hitStart, hitEnd), c);
  const init = () => {
    c.S._mission.phase = 'briefing';
    c.FLY = { state: 'ground' };
    c.targets.targets = [];
    c.updateMissionPanel = () => {};
    c.beginMission();
  };
  const shot = weapon => {
    const k = { gun: 'gunAmmo', rk: 'rocketAmmo', hf: 'hfAmmo' }[weapon];
    c.rig[k]--;
    if (c.rig.onShot) c.rig.onShot(weapon);
  };
  const hit = power => { if (c.rig.onEffectiveHit) c.rig.onEffectiveHit(power); };
  return { c, UI, messages, capture, init, shot, hit };
}
const cases = {
  preparation_settlement() {
    const result = [];
    for (const id of ['2-1', '3-1']) {
      const x = setup(), c = x.c;
      c.BASE_C = new Function(src('05-config.js') + ';return BASE_C;')();
      vm.runInContext(src('91-levels.js') + src('69-operations.js'), c);
      const m = c.S._mission;
      m.preparation = c.HOST.operations.preparation(c.HOST.levels.byId(id), { routeId: 'direct', loadoutId: 'unguided' });
      m.gun0 = m.rk0 = m.hf0 = null;
      c.applyVariantAmmo(); x.init();
      for (let i = 0; i < 600; i++) x.shot('gun');
      c.arcade = { state: () => ({ comboMax: 1, unlocked: [] }), stats: () => ({ killsBy: {}, killScore: 0 }),
        score: 100, timeoutMul: () => 1, onMissionDone(opts) { x.capture.arcade = { ...opts }; return 0; }, hi: () => 100, diffName: () => '标准' };
      c.completeMission();
      result.push({ id, baseline: [m.gun0, m.rk0, m.hf0], ammoLeft: x.capture.arcade.ammoLeft, ammoLeftPct: x.capture.arcade.ammoLeftPct });
    }
    return result;
  },
  reload_routes() {
    const result = [];
    for (const variant of ['standard', 'limited_ammo']) for (const phase of ['briefing', 'active', 'done', 'failed']) {
      const x = setup(variant, phase), { c } = x;
      c.rig.gunAmmo = 17; c.rig.rocketAmmo = 2; c.rig.hfAmmo = 1;
      const start = bindSrc.indexOf("  UI('btn-v').onclick = "), end = bindSrc.indexOf('  // 靶场：', start);
      vm.runInContext(bindSrc.slice(start, end), c);
      x.UI('btn-v').onclick();
      result.push({ variant, phase, ammo: [c.rig.gunAmmo, c.rig.rocketAmmo, c.rig.hfAmmo], message: x.messages.at(-1) });
    }
    return result;
  },
  show_reload() {
    const x = setup(); x.c.S._mission = null;
    const start = bindSrc.indexOf("  UI('btn-v').onclick = "), end = bindSrc.indexOf('  // 靶场：', start);
    vm.runInContext(bindSrc.slice(start, end), x.c);
    x.c.rig.gunAmmo = 1; x.UI('btn-v').onclick();
    return { ammo: [x.c.rig.gunAmmo,x.c.rig.rocketAmmo,x.c.rig.hfAmmo], message: x.messages.at(-1) };
  },
  all_routes_share_rule() {
    return { directReload: (bindSrc.match(/rig[.]reload/g) || []).length,
      sharedRoutes: (bindSrc.match(/serviceActions[.]action\(['"]reload['"]\)/g) || []).length };
  },
  cumulative() {
    const x = setup(); x.init();
    for (const k of ['gun','gun','rk','hf']) x.shot(k);
    x.c.targets.onHitFx(false); x.hit(2); x.hit(3);
    x.c.applyVariantAmmo();
    for (const k of ['gun','rk','rk','hf']) x.shot(k);
    x.c.applyVariantAmmo();
    for (const k of ['gun','rk','hf']) x.shot(k);
    x.c.targets.onHitFx(false); x.hit(2); x.hit(3);
    x.c.S._mission.levelId = 'audit'; x.c.S._mission.levelIdx = 0;
    x.c.HOST.levels = { byId: () => ({ id: 'audit' }) };
    x.c.HOST.onLevelResult = () => {};
    x.c.progress = { rec: () => ({ bestScore: 0 }), record(id, grade, score, ctx) { x.capture.progress = { id, grade, score, ctx }; return null; } };
    Object.assign(x.c.campaign, { complete(i, ctx) { x.capture.campaign = { i, ctx }; } });
    x.c.arcade = { state: () => ({ comboMax: 1, unlocked: [] }), stats: () => ({ killsBy: {}, killScore: 0 }),
      score: 100, timeoutMul: () => 1, onMissionDone(opts) { x.capture.arcade = { ...opts }; return 0; }, hi: () => 100, diffName: () => '标准' };
    x.c.completeMission();
    return { stats: x.c.S._mission.shotsBy || null, hits: x.c.S._mission.hits, gradeCtx: x.capture.gradeCtx,
      progress: x.capture.progress, campaign: x.capture.campaign, arcade: x.capture.arcade, html: x.UI('mission-body').innerHTML };
  },
  sead_primary_follows_completed_objective() {
    const x = setup('sead_strike'), c = x.c, m = c.S._mission;
    m.levelId = '3-1';
    c.HOST.levels = { byId: () => ({ objectives: [
      { type: 'sead', label: '摧毁雷达站与防空发射车' },
      { type: 'destroy_all', label: '清剿全部地面目标' },
    ] }) };
    c.narrative = { state: () => ({ radarAlive: false, strikes: [{ key: 'sam', alive: false }] }) };
    return { primary: c._missionPrimary(m, 4) };
  },
  air_accuracy() {
    const x = setup('air_superiority'); x.init();
    for (let i = 0; i < 48; i++) { x.shot('gun'); x.hit(1); }
    x.c.S._mission._airKills = 6;
    x.c.completeMission();
    return { hits: x.c.S._mission.hits, gradeCtx: x.capture.gradeCtx, html: x.UI('mission-body').innerHTML };
  },
  phase_gates() {
    const x = setup(); x.init();
    for (const phase of ['briefing', 'done', 'failed']) { x.c.S._mission.phase = phase; x.shot('gun'); x.hit(1); x.c.targets.onHitFx(false); }
    x.c.S._mission.phase = 'active'; x.c.S._mission.frozen = true; x.shot('rk'); x.hit(2); x.c.targets.onHitFx(false);
    return { stats: x.c.S._mission.shotsBy || null, hits: x.c.S._mission.hits };
  },
  async weapon_events() {
    // 使用仓库 THREE 数学/场景类，无 renderer、canvas 或 GPU。
    const THREE = await import(pathToFileURL(path.join(root, 'src/three.module.min.js')).href);
    const x = setup(), c = x.c; x.init();
    Object.assign(c, { THREE, PI: Math.PI, TAU: Math.PI * 2, G_U: 4.31, rnd: () => 0.5 });
    for (const k of ['HF_FWD','_W_MZL','_W_DIR','_W_AIM','_W_TO','_HF_TO']) c[k] = new THREE.Vector3(0,0,1);
    Object.assign(c.GUN, { RPM: 625 });
    Object.assign(c.ROCKET, { V0: 50, VMAX: 150, ACC: 200, RIPPLE_SEC: 0.16 });
    const mesh = () => new THREE.Mesh(new THREE.BoxGeometry(0.1,0.1,0.1), new THREE.MeshBasicMaterial());
    const r = Object.assign(Object.create(c.W.prototype), c.rig); c.rig = r;
    r._triggers = { state: { gun: false, rocket: false }, clearKey(k) { this.state[k] = false; } };
    Object.assign(r, { apache: { root: new THREE.Group() }, scene: new THREE.Group(), muzzle: new THREE.Vector3(),
      hfList: [mesh()], hfGeo: {}, hfMat: {}, rockets: [], tracers: [], flashes: [], flying: [],
      frags: [], shocks: [], puffs: [], rkMuzzles: [new THREE.Vector3(), new THREE.Vector3()],
      _rkSide: 0, _gt: 0, _rkT: 0, gunOn: false, rocketOn: false, _kick: 0,
      _tracer() {}, _flash() {}, _ejectShell() {}, _puff() {}, explosion() {},
      _updateRicochetTracers() {}, _updateImpactFx() {}, _groundH: () => 0 });
    r.apache.root.position.y = 10;
    for (const k of ['body','nose','fin','wing']) { r.hfGeo[k] = new THREE.BoxGeometry(0.1,0.1,0.1); r.hfMat[k] = new THREE.MeshBasicMaterial(); }
    const rocket = () => { const g = new THREE.Group(); g.position.y = 10; g.visible = false; return { g, dir: new THREE.Vector3(0,0,1), life: 2, vel: 100, spin: 0, smoke: 0 }; };
    r.rockets = [rocket()];
    r.shoot(); r.launchRocket(); r.launchHf();
    r._jam = true; r.shoot(); r._jam = false;
    r.gunAmmo = 0; r.shoot(); r.launchRocket(); r.launchHf();
    r.reload(true);
    const shots = { ...c.S._mission.shotsBy };
    c.S._mission.hits = 0; c.S._mission.hitsBy = { 1: 0, 2: 0, 3: 0 };
    for (const power of [1,2,3]) for (const kind of ['ground','airTargets','enemyAir','narrative']) {
      r.tracers = []; r.rockets = []; r.flying = [];
      r.targets = null; r.airTargets = null; r.enemyAir = null; r.narrative = null;
      if (kind === 'ground') {
        c.targets._hitPow = power;
        r.targets = { enabled: true, hitTest() { c.targets.onHitFx(false); return true; },
          hitTestDir() { c.targets.onHitFx(false); return { type: 'truck' }; } };
      } else r[kind] = { enabled: true, hitTest: () => true };
      if (power === 1) { const m = mesh(); m.position.y = 10; r.tracers = [{ m, dir: new THREE.Vector3(0,0,1), vel: 100, life: 2 }]; }
      if (power === 2) { const a = rocket(); a.g.visible = true; r.rockets = [a]; }
      if (power === 3) { const g = new THREE.Group(); g.position.y = 10; r.flying = [{ g, dir: new THREE.Vector3(0,0,1), v: 100, t: 0, smoke: 0 }]; }
      r.update(0.05, { quaternion: new THREE.Quaternion() }, 0, 0);
    }
    return { shots, hits: c.S._mission.hits, hitsBy: c.S._mission.hitsBy };
  },
};
const which = process.argv[2];
if (!cases[which]) throw Error('未知用例 ' + which);
Promise.resolve(cases[which]()).then(out => console.log(JSON.stringify(out))).catch(e => { console.error(e); process.exitCode = 1; });
