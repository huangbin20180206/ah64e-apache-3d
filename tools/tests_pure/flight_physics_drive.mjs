import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const THREE = await import(pathToFileURL(path.join(root, 'src/three.module.min.js')).href);
function make() {
  const el = { style: {}, dataset: {}, classList: { toggle() {}, remove() {}, add() {}, contains() { return false; } } };
  const c = { THREE, console, Math, performance: { now: () => c.now * 1000 }, now: 0,
    document: { pointerLockElement: {}, addEventListener() {}, getElementById: () => el },
    addEventListener() {}, setTimeout() {}, clearTimeout() {}, navigator: {}, window: {},
  };
  vm.createContext(c);
  for (const f of ['00-utils.js', '01-host.js', '05-config.js', '07-airflow.js', '15-terrain.js', '16-valley.js', '45-flight.js', '46-fpview.js', '86-damage.js'])
    vm.runInContext(fs.readFileSync(path.join(root, 'src/app', f), 'utf8'), c, { filename: f });
  const api = vm.runInContext('({HOST,FLY,FPView,CanyonRun,canyonHeight,duneH,duneFarH,flyUpdate,AirflowModel,U2M,G_U})', c);
  api.HOST.S = { _pen: { speedMul: 1, yawMul: 1 }, _reducedMotion: true };
  const heli = { root: new THREE.Object3D() };
  const fp = Object.assign(Object.create(api.FPView.prototype), {
    active: true, apache: heli, W: { camera: new THREE.PerspectiveCamera() },
    SPD_MAX: 16, SPD_REV: 6, vYaw: 0, vPitch: 0, spd: 0, vy: 0, vSide: 0,
    eye: new THREE.Vector3(), _eyeW: new THREE.Vector3(), _fwd: new THREE.Vector3(),
    _up: new THREE.Vector3(), _look: new THREE.Vector3(), _hudT: -1e9,
    _syncCapture() {}, updateLockHud() {}, rig: null,
  });
  api.FLY.state = 'hover'; api.FLY.fp = true; api.FLY.alt = 14;
  const canyon = new api.CanyonRun(null, { _heliDmg: 0 });
  function tick(dt) {
    c.now += dt;
    api.flyUpdate(dt);
    if (canyon.active) canyon.collide(api.FLY, dt);
    heli.root.position.set(api.FLY.x, api.FLY.alt + api.FLY.comp, api.FLY.z);
    heli.root.rotation.set(api.FLY.pitch, api.FLY.yaw, api.FLY.roll, 'YXZ');
    if (fp.active) fp.update(dt);
  }
  return { c, ...api, fp, canyon, tick };
}

const out = { landing: [], takeoff: [], ascent: [], owners: [] };
for (const [name, x, z, canyon] of [
  ['flat', 7, 11, false], ['spawn', 36, -56, true], ['plateau', 55, -65, true],
]) {
  const a = make(); a.fp.active = false; a.FLY.fp = false; a.canyon.active = canyon;
  a.HOST.groundHeightAt = canyon ? a.canyonHeight : () => 0;
  Object.assign(a.FLY, { state: 'down', x, z, yaw: 0.25, alt: 14, userAlt: 7 });
  for (let i = 0; i < 60 * 120; i++) a.tick(1 / 60);
  out.landing.push({ name, state: a.FLY.state, x: a.FLY.x, z: a.FLY.z,
    yaw: a.FLY.yaw, alt: a.FLY.alt, ground: a.HOST.groundHeightAt(x, z),
    userAlt: a.FLY.userAlt, strikes: a.canyon.strikes });
  a.FLY.HOVER = canyon ? 4.5 : 14; a.FLY.state = 'up'; a.FLY.userAlt = null;
  for (let i = 0; i < 60 * 20; i++) a.tick(1 / 60);
  out.takeoff.push({ name, state: a.FLY.state, agl: a.FLY.alt - a.HOST.groundHeightAt(x, z),
    target: a.FLY.HOVER });
}
for (const owner of ['route', 'cutscene']) {
  const a = make(); a.fp.active = false; a.FLY.fp = false;
  let reads = 0;
  a.HOST.groundHeightAt = () => { reads++; return 12; };
  if (owner === 'route') { a.HOST.routeState = { on: true }; a.FLY.auto = true; }
  else a.HOST.cutsceneState = { isOn: () => true };
  Object.assign(a.FLY, { state: 'up', alt: 2, HOVER: 14 });
  a.tick(1 / 60);
  out.owners.push({ owner, alt: a.FLY.alt, reads });
}
{
  const a = make(); a.fp.active = false; a.FLY.fp = false;
  a.HOST.groundHeightAt = () => 5; a.FLY.userAlt = 8; a.tick(1 / 60);
  out.userHeight = { alt: a.FLY.alt, userAlt: a.FLY.userAlt };
}
{
  const a = make(); a.FLY.alt = 2; a.fp.spd = 16;
  a.HOST.groundHeightAt = (x, z) => z > 0 ? 10 : 0;
  a.tick(1 / 60);
  out.movedGround = { z: a.FLY.z, alt: a.FLY.alt };
}
for (const damage of [{ rotor: 0, engine: 0, mitigate: false },
  { rotor: 75, engine: 75, mitigate: false }, { rotor: 75, engine: 75, mitigate: true }]) {
  for (const direction of ['r', 'q']) {
    const a = make(), d = a.HOST.makeDamage({ rng: () => 0.5 });
    d.sys.rotor = damage.rotor; d.sys.engine = damage.engine;
    d.mitigate = damage.mitigate; d.recompute(); a.HOST.S._dmgFx = d.fx();
    a.HOST.flightInput.set('probe', direction, true);
    const initial = a.FLY.alt;
    for (let i = 0; i < 60; i++) a.tick(1 / 60);
    out.ascent.push({ damage, direction, deltaAlt: a.FLY.alt - initial,
      lift: d.fx().liftMul * d.fx().powerCap });
  }
}
{
  const a = make(); a.HOST.groundHeightAt = (x, z) => Math.max(a.duneH(x, z), a.duneFarH(x, z));
  Object.assign(a.FLY, { x: 26.5, z: -35, alt: 2 }); a.tick(1 / 60);
  out.sand = { alt: a.FLY.alt, ground: a.HOST.groundHeightAt(a.FLY.x, a.FLY.z) };
}
for (const ground of [0, 10]) {
  const a = make(); a.HOST.groundHeightAt = () => ground;
  a.FLY.alt = ground + 2; a.tick(1 / 60);
  (out.ige || (out.ige = [])).push(a.FLY.ige);
}
{
  const a = make(); a.fp.active = false; a.FLY.fp = false;
  a.HOST.groundHeightAt = x => x > 0 ? 6 : 0;
  Object.assign(a.FLY, {state:'up',x:0,alt:13.99}); a.tick(1/60);
  a.FLY.x = 1; a.tick(1/60);
  out.hoverHold = {alt:a.FLY.alt, ground:a.HOST.groundHeightAt(1,0)};
}
console.log(JSON.stringify(out));

