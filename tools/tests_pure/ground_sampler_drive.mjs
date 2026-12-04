// 与真实Three三角网格射线交点比较，防止解析沙丘高程与可见地面不一致。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const lib = fs.readFileSync(path.join(root, 'src/three.module.min.js'), 'utf8');
const THREE = await import('data:text/javascript;base64,' + Buffer.from(lib).toString('base64'));
const read = name => fs.readFileSync(path.join(root, 'src/app', name), 'utf8');
const { smin, smoothstep } = new Function(read('00-utils.js') + '\nreturn {smin,smoothstep};')();
const WIND = new Function('TAU', read('05-config.js') + '\nreturn WIND;')(Math.PI * 2);
const { duneH, duneFarH } = new Function('THREE', 'WIND', 'TAU', 'smin', 'smoothstep',
  read('15-terrain.js') + '\nreturn {duneH,duneFarH};')(THREE, WIND, Math.PI * 2, smin, smoothstep);
const pad = new THREE.Mesh(new THREE.RingGeometry(0, 15, 128, 24), new THREE.MeshBasicMaterial());
pad.rotation.x = -Math.PI / 2;
const pa = pad.geometry.attributes.position;
for (let i = 0; i < pa.count; i++) pa.setZ(i, duneH(pa.getX(i), -pa.getY(i)));
const far = new THREE.Mesh(new THREE.PlaneGeometry(470, 470, 220, 220), new THREE.MeshBasicMaterial());
far.geometry.rotateX(-Math.PI / 2);
const fa = far.geometry.attributes.position;
for (let i = 0; i < fa.count; i++) fa.setY(i, duneFarH(fa.getX(i), fa.getZ(i)) - 0.004);
pad.updateMatrixWorld(true); far.updateMatrixWorld(true);
const factory = new Function('PI', read('30-world.js') +
  '\nreturn typeof makeGroundHeightSampler === "function" ? makeGroundHeightSampler : null;')(Math.PI);
let key = 'desert';
const sampler = factory && factory(pad, far, () => key);
// 修复前直接消费原武器采样接口，获得真实行为红灯。
const Rig = new Function('duneFarH', read('65-weapons.js') + '\nreturn WeaponRig;')(duneFarH);
const rig = Object.assign(Object.create(Rig.prototype), {terrainKey: 'desert'});
const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
const points = [[8, -3.5], [26.5, -35], [0, 0], [110, 110]];
for (const r of [6, 8, 11.1, 14.3, 32.1, 36, 42, 47.8]) {
  for (let j = 0; j < 24; j++) { const a = j * Math.PI / 12 + 0.017; points.push([r * Math.cos(a), r * Math.sin(a)]); }
}
let nearError = 0, farError = 0;
for (const [x, z] of points) {
  ray.ray.origin.set(x, 100, z);
  const hits = ray.intersectObjects([pad, far], false);
  const expected = Math.max(0, hits.length ? hits[0].point.y : 0);
  const actual = sampler ? sampler(x, z) : rig._groundH(x, z);
  if (Math.hypot(x, z) < 16) nearError = Math.max(nearError, Math.abs(actual - expected));
  else farError = Math.max(farError, Math.abs(actual - expected));
}
key = 'pad';
const flat = sampler ? sampler(8, -3.5) : 0;
key = 'desert'; far.visible = false;
const hidden = sampler ? sampler(26.5, -35) : null;
process.stdout.write(JSON.stringify({points: points.length, nearError, farError, flat, hidden, shared: !!factory}));
