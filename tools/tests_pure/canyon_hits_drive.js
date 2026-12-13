// 真实峡谷结构命中回归：只替代显示反馈，不构造渲染器。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const explosions = [];
const ctx = vm.createContext({
  HOST: {}, THREE: { Vector3: class {} },
  window: { __rigFx: { explosion: (...args) => explosions.push(args) } },
});
for (const [file, expose] of [['16-targets.js', 'this.TargetRange = TargetRange'],
  ['16-valley.js', 'this.CanyonRun = CanyonRun']]) {
  vm.runInContext(fs.readFileSync(path.join(root, 'src/app', file), 'utf8') + '\n' + expose, ctx, { filename: file });
}
const which = process.argv[2];
const power = { first: 1, gun: 1, rocket: 2, hellfire: 3 }[which];
if (!power) throw new Error('未知用例 ' + which);
const radar = { type: 'radar_site', label: '崖顶雷达站',
  x: 1, y: 10, z: 1, w: 2.6, d: 2, h: 3, hp: 3, hp0: 3, alive: true,
  group: { visible: true, rotation: {}, traverse() {} },
  base: { material: { color: { setHex() {} } } },
};
let hits = 0, radarDown = 0, vehicleDestroy = 0;
const canyon = Object.assign(Object.create(ctx.CanyonRun.prototype), {
  active: true, radars: [radar], exposure: 1, _locked: true,
  onRadarDown: () => radarDown++,
});
const range = Object.assign(Object.create(ctx.TargetRange.prototype), {
  enabled: true, canyon, targets: [], onHitFx: () => hits++,
  // 材质闪光由浏览器覆盖；保留真实命中、伤害与销毁方法。
  flashHit() {},
});
const destroy = range.destroy;
range.destroy = function (...args) { vehicleDestroy++; return destroy.apply(this, args); };
const rows = [];
let error = null;
const count = which === 'first' ? 1 : { 1: 9, 2: 2, 3: 1 }[power];
for (let shot = 1; shot <= count; shot++) {
  try {
    const p = { x: radar.x, y: radar.y + 1, z: radar.z };
    // 机炮逐段碰撞走 hitTestDir；火箭和地狱火保持现有 hitTest 入口。
    const hit = power === 1 ? range.hitTestDir(p, power, { x: 0, y: 0, z: 1 }) : range.hitTest(p, power);
    rows.push({ shot, hp: radar.hp, alive: radar.alive, hits, type: hit && hit.type });
  } catch (e) { error = e.stack; break; }
}
process.stdout.write(JSON.stringify({ rows, hits, radarDown, vehicleDestroy,
  alive: radar.alive, hp: radar.hp, radarsAlive: canyon.radarsAlive,
  exposure: canyon.exposure, locked: canyon._locked, explosions, error }));
