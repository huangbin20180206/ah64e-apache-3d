'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.resolve(__dirname, '../..');
const src = f => fs.readFileSync(path.join(root, 'src/app', f), 'utf8');
async function main() {
  const { pathToFileURL } = require('url');
  const THREE = await import(pathToFileURL(path.join(root, 'src/three.module.min.js')).href);
  const noop = () => {};
  const variant = process.argv[2] || 'air_superiority';
  const c = { THREE, HOST: {}, BASE_C: { x: 0, z: 42 },
    S: { mode: 'mission', _baseFound: true, time: 30, _stability: 1, _mission: { variant, phase: variant === 'done' ? 'done' : 'active', frozen: variant === 'done', t0: 1, _airKills: 0 } },
    FLY: { state: 'hover' }, apache: { root: { position: new THREE.Vector3(0,14,0), quaternion: new THREE.Quaternion() } },
    rig: { gunAmmo: 100, rocketAmmo: 20, hfAmmo: 2 }, targets: { _heliDmg: 0, aliveCount: variant === 'endless' ? 0 : 2, targets: [], reset: noop },
    fp: null, keys: {}, resources: { fuel: 100, ammoDry: () => false, willFuelOut: () => false },
    _kills: 0, audio: null, music: null, enemyVis: null, arcade: null, betty: null,
    killFeed: noop, toast: noop, radioSay: noop, air: null, infantry: null, updateTargetHUD: noop, updateMissionPanel: noop, _tickLevelThreat: noop,
    completeMission() { c.S._mission.phase = 'done'; c.S._mission.frozen = true; },
    failMission: noop,
  };
  vm.createContext(c);
  for (const f of ['84-samwar.js','87-enemyair.js','70-mission.js','70-combat.js','70-missiontick.js']) vm.runInContext(src(f), c);
  c.updateMissionPanel = noop; c._tickLevelThreat = noop;
  c.enemyAir = c.HOST.makeEnemyAir({ rng: () => 0.99 });
  c.enemyAir.spawn({ x: 0, z: 42 });
  for (const u of c.enemyAir.units) c.enemyAir.hitTest({ x: u.x, y: u.y, z: u.z }, 99);
  const before = { queued: c.enemyAir._kq.length, down: c.enemyAir.units.filter(u => u.phase === 'down').length };
  c._tickEnemyAir(0.016);
  const consumedOne = { queued: c.enemyAir._kq.length, airKills: c.S._mission._airKills, airDowns: c.S._mission._airDowns || 0, kills: c._kills };
  // 下一帧正好跨越任务面板0.5秒检查点；真实70-loop先mission后enemyAir。
  c.S._mission._t = 0.49;
  c._tickMission(0.016);
  c._tickEnemyAir(0.016);
  console.log(JSON.stringify({ before, consumedOne, after: { queued: c.enemyAir._kq.length, airKills: c.S._mission._airKills, airDowns: c.S._mission._airDowns || 0, kills: c._kills, live: c.enemyAir.units.filter(u => u.on).length } }, null, 2));
}
main().catch(e => { console.error(e); process.exitCode = 1; });
