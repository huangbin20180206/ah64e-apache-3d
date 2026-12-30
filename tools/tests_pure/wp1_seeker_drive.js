// ============================================================
// wp1_seeker_drive.js — WP1 导引分型 / RWR / 键位兼容纯测驱动
// ============================================================
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.join(__dirname, '..', '..');
const SAM_SRC = fs.readFileSync(path.join(ROOT, 'src/app/84-samwar.js'), 'utf8');

function makeSam(opts, split) {
  const HOST = {};
  new Function('HOST', SAM_SRC + '\n; HOST.__samCfg = SAMCFG;')(HOST);
  if (split != null) HOST.__samCfg.SEEKER_SPLIT = split;
  return { mod: HOST.makeSamWar(opts || {}), cfg: HOST.__samCfg };
}
function mkEnv(over) {
  return Object.assign({ dt: 0.01, aaOn: false,
    heli: { x: 100, y: 14, z: 100, vx: 0, vy: 0, vz: 0 },
    sites: [], siteN: 0, aaRate: 1, aaDmg: 1, heading: 0 }, over || {});
}
function probe(seeker, kind, rng, split = true) {
  const { mod } = makeSam({ rng: () => rng }, split);
  const env = mkEnv();
  const m = mod.missiles[0];
  Object.assign(m, { on: true, x: 0, y: 14.6, z: 0, dx: 0, dy: 0, dz: 1,
    v: 1, t: 0, decoyed: false, lost: false, hasLos: false, seeker, decoyKind: '' });
  const decoy = { on: true, x: 0, y: 14.3, z: 5, vx: 0, vy: 0, vz: 0, t: 0 };
  if (kind === 'flare') mod._flare = decoy;
  else mod._chaff = decoy;
  mod.update(env);
  return { decoyed: m.decoyed, decoyKind: m.decoyKind };
}
function compatibilityTrace() {
  const { mod } = makeSam({ seed: 20260917, rng: () => 0.1 }, false);
  const env = { dt: 0.05, aaOn: true,
    heli: { x: 0, y: 14, z: 0, vx: 0, vy: 0, vz: 0 },
    sites: [], siteN: 0, aaRate: 1, aaDmg: 1 };
  mod._fireFrom({ x: 0, y: 0.8, z: 42 }, env);
  env.aaOn = false;
  const frames = [];
  for (let i = 0; i < 400; i++) {
    if (i === 24) mod.dispenseFlare();
    mod.update(env);
    frames.push({ phase: mod.phase, launchN: mod.launchN, flares: mod.flares,
      missile: mod.missiles.map(m => [m.on, m.x, m.y, m.z, m.dx, m.dy, m.dz,
        m.v, m.t, m.decoyed, m.lost]),
      flare: mod._flare && [mod._flare.on, mod._flare.x, mod._flare.y, mod._flare.z,
        mod._flare.vx, mod._flare.vy, mod._flare.vz, mod._flare.t],
      hit: mod.hitPending && [mod.hitPending.x, mod.hitPending.y, mod.hitPending.z, mod.hitPending.dmg] });
  }
  return { hash: crypto.createHash('sha256').update(JSON.stringify(frames)).digest('hex'),
    frames: frames.length, decoyed: frames.some(f => f.missile.some(m => m[9])), hit: !!mod.hitPending };
}
function legacyBindings() {
  const hostSource = fs.readFileSync(path.join(ROOT, 'src/app/01-host.js'), 'utf8');
  const HOST = new Function(hostSource + '\nreturn HOST;')();
  const kbSource = fs.readFileSync(path.join(ROOT, 'src/app/96-keybindings.js'), 'utf8');
  new Function('HOST', kbSource)(HOST);
  const saved = { version: 1, bindings: { rotor: 'Digit1', chaff: 'KeyJ', flare: 'KeyY' } };
  const store = { getItem() { return JSON.stringify(saved); }, setItem() {} };
  const model = HOST.makeKeyBindings({ storage: store });
  return { rotor: model.get('rotor'), chaff: model.get('chaff'), flare: model.get('flare'),
    radarChaff: model.get('radarChaff'), count: model.list().length,
    radarChaffLabel: model.label('radarChaff') };
}
function legacyBindingConflict() {
  const hostSource = fs.readFileSync(path.join(ROOT, 'src/app/01-host.js'), 'utf8');
  const HOST = new Function(hostSource + '\nreturn HOST;')();
  const kbSource = fs.readFileSync(path.join(ROOT, 'src/app/96-keybindings.js'), 'utf8');
  new Function('HOST', kbSource)(HOST);
  const saved = { version: 1, bindings: { rotor: 'Digit1', chaff: 'KeyJ', flare: 'Semicolon' } };
  const store = { getItem() { return JSON.stringify(saved); }, setItem() {} };
  const model = HOST.makeKeyBindings({ storage: store });
  return { rotor: model.get('rotor'), chaff: model.get('chaff'), flare: model.get('flare'),
    radarChaff: model.get('radarChaff') };
}
function evaluateThreat(sam) {
  const HOST = {};
  const tfSource = fs.readFileSync(path.join(ROOT, 'src/app/97-threatfeedback.js'), 'utf8');
  new Function('HOST', 'U2M', tfSource)(HOST, 2.27);
  return HOST.threatFeedback.evaluate({ time: 1, sam, air: null, drone: null }).top;
}
function rwr() {
  const { mod } = makeSam({ seed: 20260917 });
  const env = mkEnv({ heli: { x: 0, y: 14, z: 0, vx: 0, vy: 0, vz: 0 }, heading: 0 });
  mod.update(env);
  const m = mod.missiles[0];
  Object.assign(m, { on: true, x: 20, y: 14.6, z: 0, dx: -1, dy: 0, dz: 0,
    v: 21, t: 1, decoyed: false, lost: false, seeker: 'radar', decoyKind: '' });
  mod.phase = 'launch';
  const sam = mod.threatView();
  const top = evaluateThreat(sam);
  return { seeker: sam.seeker, nearestClock: sam.nearestClock, kind: top.kind,
    eventSeeker: top.seeker || '', eventClock: top.clock || 0,
    label: top.label, action: top.action };
}
function rwrLock() {
  const { mod } = makeSam({ seed: 20260917 });
  const env = mkEnv({ heli: { x: 0, y: 14, z: 0, vx: 0, vy: 0, vz: 0 }, heading: 0 });
  mod.update(env);
  mod.site = { x: 20, y: 0.8, z: 0, id: 'ir-site', seeker: 'ir' };
  mod.phase = 'lock';
  const sam = mod.threatView();
  const top = evaluateThreat(sam);
  return { seeker: sam.seeker, siteSeeker: sam.siteSeeker, nearestClock: sam.nearestClock,
    eventSeeker: top.seeker || '', eventClock: top.clock || 0, label: top.label, action: top.action };
}
function gamepad() {
  const HOST = {};
  const gpSource = fs.readFileSync(path.join(ROOT, 'src/app/94-gamepad-core.js'), 'utf8')
    + '\n' + fs.readFileSync(path.join(ROOT, 'src/app/95-gamepad.js'), 'utf8');
  new Function('HOST', gpSource)(HOST);
  const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
  buttons[11] = { pressed: true, value: 1 };
  const g = HOST.makeGamepad({});
  const first = g.poll([{ connected: true, axes: [0, 0, 0, 0], buttons }], 0);
  const held = g.poll([{ connected: true, axes: [0, 0, 0, 0], buttons }], 16);
  return { first: first.intents, held: held.intents };
}
const cases = {
  seeker() {
    return {
      irFlare: probe('ir', 'flare', 0.5), irChaff: probe('ir', 'chaff', 0.5),
      radarFlare: probe('radar', 'flare', 0.5), radarChaff: probe('radar', 'chaff', 0.5),
      mismatchStillPossible: probe('radar', 'flare', 0.05),
      legacyIgnoresSplit: probe('radar', 'flare', 0.5, false),
      launchIr: (() => { const { mod } = makeSam(); const env = mkEnv();
        mod._fireFrom({ x: 0, y: 0.8, z: 42, seeker: 'ir' }, env);
        return { seeker: mod.missiles[0].seeker, launchSeeker: mod.lastLaunchSeeker }; })(),
      missingSeekerDefaultsRadar: (() => { const { mod } = makeSam(); const env = mkEnv();
        mod._fireFrom({ x: 0, y: 0.8, z: 42 }, env); return mod.missiles[0].seeker; })(),
    };
  },
  compatibilityTrace,
  ammo() {
    const { mod } = makeSam();
    mod.update(mkEnv());
    const flare1 = mod.dispenseFlare(), flare2 = mod.dispenseFlare();
    const chaff1 = mod.dispenseChaff(), chaff2 = mod.dispenseChaff();
    return { flare1, flare2, chaff1, chaff2, flares: mod.flares, chaffs: mod.chaffs };
  },
  bindings: legacyBindings,
  legacyBindingConflict,
  rwr,
  rwrLock,
  gamepad,
};
const name = process.argv[2];
if (!name || !cases[name]) { console.error('usage: node wp1_seeker_drive.js <' + Object.keys(cases).join('|') + '>'); process.exit(2); }
console.log(JSON.stringify(cases[name]()));
