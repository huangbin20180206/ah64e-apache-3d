# -*- coding: utf-8 -*-
"""Stage 1 移植回归纯测：覆盖从 main(bc74160) 移植到当前分支的高危修复与静态契约。"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_stage1_hark_port_contracts():
    script = r"""
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const read = p => fs.readFileSync(p, 'utf8');

// 1. 84-samwar.js：单弹机动累计 _evade 超过 EVADE_ON(0.25)、保留小数 aaDmg、摧毁发射位计 lockBrokenN
{
  const HOST = {};
  const ctx = vm.createContext({ HOST, Math, Number, Object, Array });
  vm.runInContext(read('src/app/84-samwar.js'), ctx);
  const mod = HOST.makeSamWar({ seed: 20260917 });
  const env = {
    dt: 0.05,
    aaOn: true,
    requireSiteValidation: true,
    heli: { x: 0, y: 14, z: 0, vx: 0, vy: 0, vz: 0 },
    sites: [{ id: 's1', x: 0, y: 0.8, z: 42 }],
    siteN: 1,
    aaRate: 1,
    aaDmg: 0.7,
  };
  let t = 0;
  for (let i = 0; i < 600 && mod.launchN === 0; i++) { mod.update(env); t += env.dt; }
  assert.equal(mod.launchN, 1);
  // 连续横向高速机动 → 单枚导弹下 _evade 必须能突破 0.25
  let maxEvade = 0;
  for (let i = 0; i < 30; i++) {
    const a = (i + 1) * 0.15;
    env.heli.x = 4 * Math.sin(a);
    env.heli.z = 4 * (1 - Math.cos(a));
    env.heli.vx = 12 * Math.cos(a);
    env.heli.vz = 12 * Math.sin(a);
    mod.update(env);
    maxEvade = Math.max(maxEvade, mod.state().evade);
  }
  assert.ok(maxEvade > 0.25, '单枚导弹下 _evade 应突破 EVADE_ON(0.25)，实际 ' + maxEvade);

  // 小数 aaDmg=0.7 应保留 2 位小数（4 * 0.7 = 2.8）
  const modHit = HOST.makeSamWar({ seed: 20260917 });
  const envHit = {
    dt: 0.05, aaOn: true,
    heli: { x: 0, y: 14, z: 0, vx: 0, vy: 0, vz: 0 },
    sites: [{ id: 's1', x: 0, y: 0.8, z: 42 }],
    siteN: 1, aaRate: 1, aaDmg: 0.7,
  };
  for (let i = 0; i < 1200 && !modHit.hitPending; i++) modHit.update(envHit);
  assert.equal(modHit.hitPending.dmg, 2.8);

  // track 阶段目标被摧毁 → 退回 idle 并累计 lockBrokenN
  const modBrk = HOST.makeSamWar({ seed: 20260917 });
  const envBrk = {
    dt: 0.05, aaOn: true, requireSiteValidation: true,
    heli: { x: 0, y: 14, z: 0, vx: 0, vy: 0, vz: 0 },
    sites: [{ id: 's1', x: 0, y: 0.8, z: 42 }],
    siteN: 1, aaRate: 1, aaDmg: 1,
  };
  for (let i = 0; i < 200 && modBrk.phase !== 'track'; i++) modBrk.update(envBrk);
  assert.equal(modBrk.phase, 'track');
  envBrk.siteN = 0;
  modBrk.update(envBrk);
  assert.equal(modBrk.phase, 'idle');
  assert.equal(modBrk.state().lockBrokenN, 1);
}

// 2. 87-enemyair.js：超出 VISION_LOSE 不开火、小数 aaDmg、24~32u 攻击站位、withdrawN/escaped/egressing/killable
{
  const HOST = {};
  const ctx = vm.createContext({ HOST, Math, Number, Object, Array });
  vm.runInContext(read('src/app/87-enemyair.js'), ctx);
  const mod = HOST.makeEnemyAir({ rng: () => 0.01, seed: 1 });
  mod.spawn({ x: 0, z: 42 });
  const env = { dt: 0.05, heli: { x: 30, y: 14, z: 60 }, stability: 1, aim: null, aaRate: 1, aaDmg: 0.7, res: 1 };
  // 驱动进入 attack
  for (let i = 0; i < 200 && mod.units[0].phase !== 'attack'; i++) mod.update(env);
  assert.equal(mod.units[0].phase, 'attack');
  // 继续更新观察站位收敛在 22~34u 之间（不再塌陷到 ~8u）
  for (let i = 0; i < 120; i++) { mod.update(env); mod.hitPending = null; }
  const u0 = mod.units[0];
  const dist = Math.hypot(u0.x - env.heli.x, u0.y - env.heli.y, u0.z - env.heli.z);
  assert.ok(dist >= 22 && dist <= 34, '攻击站位应收敛在保持带附近，实际 ' + dist.toFixed(2));

  // _fire 直接测试：dist > VISION_LOSE(66) 不开火；正常距离下保留小数 dmg=0.7
  const gBefore = u0.gunN;
  u0.gunT = 10;
  mod._fire(u0, env, 80, 1);
  assert.equal(u0.gunN, gBefore, '超 VISION_LOSE 不得开火消耗弹药');
  mod.hitPending = null;
  u0.gunT = 10;
  mod._fire(u0, env, 26, 1);
  assert.equal(mod.hitPending.dmg, 0.7);

  // 重创进入 withdraw → withdrawN / egressing / escaped / killable
  mod.hitTest({ x: u0.x, y: u0.y, z: u0.z }, 6);
  mod.update(env);
  assert.equal(u0.phase, 'withdraw');
  assert.equal(mod.state().withdrawN, 1);
  assert.equal(mod.state().egressing, 1);
  assert.equal(mod.state().killable, 2);
  for (let i = 0; i < 300 && u0.on; i++) mod.update(env);
  assert.equal(u0.on, false);
  assert.equal(mod.state().escaped, 1);
  assert.equal(mod.state().egressing, 0);
  assert.equal(mod.state().killable, 1);
}

// 3. 88-enemyvis.js：新波上线中止旧坠毁并补爆炸、复位 rotation.z；clearVisual 复位 rotation.z
{
  const explosions = [];
  class Vector3 { constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;} set(x,y,z){this.x=x;this.y=y;this.z=z;return this;} normalize(){return this;} }
  const HOST = {};
  const ctx = vm.createContext({
    HOST, Math, Number, Object, Array, G_U: 9.8, rnd: () => 0.5, PI: Math.PI,
    THREE: { Vector3 },
  });
  vm.runInContext(read('src/app/88-enemyvis.js') + '; this.EnemyVis = EnemyVis;', ctx);
  const g0 = { visible: true, position: { x: 10, y: 8, z: 20, set(x,y,z){this.x=x;this.y=y;this.z=z;} }, rotation: { x: 0.4, y: 0.2, z: 1.1 } };
  const g1 = { visible: false, position: { x: 0, y: 0, z: 0, set(x,y,z){this.x=x;this.y=y;this.z=z;} }, rotation: { x: 0, y: 0, z: 0.9 } };
  const enemyAir = {
    units: [
      { i: 0, on: true, phase: 'patrol', x: 1, y: 18, z: 2, hx: 0, hy: 0, hz: 1 },
      { i: 1, on: false, phase: 'down', x: 0, y: 0, z: 0, hx: 0, hy: 0, hz: 1 },
    ],
    fireEvent: null,
  };
  const vis = Object.assign(Object.create(ctx.EnemyVis.prototype), {
    enemyAir,
    fx: { explosion: (...args) => explosions.push(args), _puff() {} },
    units: [
      { g: g0, rotor: { rotation: { y: 0, z: 0 } }, axis: 'y', spin: 0, tail: null },
      { g: g1, rotor: { rotation: { y: 0, z: 0 } }, axis: 'y', spin: 0, tail: null },
    ],
    tracers: [],
    crashes: [
      { on: true, t: 1, x: 10, y: 8, z: 20, vy: -1, g: g0 },
      { on: false, t: 0, x: 0, y: 0, z: 0, vy: 0, g: null },
    ],
    _live: 0,
  });
  vis.update(0.05);
  assert.equal(vis.crashes[0].on, false, '新机上线应强制结束旧坠毁槽');
  assert.equal(explosions.length, 1, '新机上线应在旧坠毁点补一次爆炸');
  assert.equal(g0.rotation.z, 0, 'live 态应复位 rotation.z');
  g1.rotation.z = 0.8;
  vis.clearVisual();
  assert.equal(g1.rotation.z, 0, 'clearVisual 应复位 rotation.z');
}

// 4. 89-resources.js：补给中不耗油、停坪锁存单次补给、离窗解锁、noteRefill 累计正差值
{
  const HOST = {};
  const ctx = vm.createContext({ HOST, Math, Number, Object, Array });
  vm.runInContext(read('src/app/89-resources.js'), ctx);
  const mod = HOST.makeResources();
  // 先耗油至仅剩 0.1%（若补给期间仍耗油，0.1% 会在 3s 完成前触发 fuelOut）
  mod.fuel = 0.1;
  const rtbEnv = { dt: 0.05, active: true, strength: 1, homeDist: 2, alt: 1, stability: 1, variant: 'standard' };
  for (let i = 0; i < 60; i++) mod.update(rtbEnv);
  assert.equal(mod.state().out, false, '补给窗口内不得继续耗油导致 fuelOut');
  assert.equal(mod.state().resupplied, true);
  assert.equal(mod.state().resupplyN, 1);
  assert.equal(mod.state().rtbLatch, true);
  assert.equal(mod.state().fuel, 100);
  // 停坪不动继续 4 秒：不得再次补给，也不耗油
  mod.events.length = 0;
  for (let i = 0; i < 80; i++) mod.update(rtbEnv);
  assert.equal(mod.state().resupplyN, 1, '停坪锁存期间不得无限循环补给');
  assert.equal(mod.events.length, 0);
  // 飞离窗口解锁
  mod.update({ dt: 0.05, active: true, strength: 0, homeDist: 30, alt: 14, stability: 1, variant: 'standard' });
  assert.equal(mod.state().rtbLatch, false);
  // noteRefill 仅累加正差值
  mod.noteRefill(900, 30, 8, 1200, 38, 6);
  assert.deepEqual(Object.assign({}, mod.state().refilled), { gun: 300, rk: 8, hf: 0 });
}

// 5. 90-campaign.js：localStorage getter 抛错内存降级、dmg 1位小数、kept.by 中文、损坏存档备份
{
  const HOST = {};
  const throwingGlobal = {};
  Object.defineProperty(throwingGlobal, 'localStorage', {
    get() { throw new Error('SecurityError'); },
  });
  const ctx1 = vm.createContext({ HOST, globalThis: throwingGlobal, Math, Number, Object, Array, Set, JSON, parseInt });
  vm.runInContext(read('src/app/88-gradecore.js') + '\n' + read('src/app/90-campaign.js'), ctx1);
  const c1 = HOST.makeCampaign();
  assert.equal(c1.unlockedCount(), 1);
  const gr = c1.grade({ elapsed: 100, acc: 0.6, fuelPct: 100, ammoDry: false, damage: 4.19999999, comboMax: 5, difficulty: 'standard' });
  const dmgRow = gr.detail.find(d => d.label === '机体损伤');
  const comboRow = gr.detail.find(d => d.label === '最高连击');
  assert.equal(dmgRow.value, '4.2');
  assert.ok(comboRow.impact.includes('抵消损伤降档'), comboRow.impact);

  const mem = { ah64_campaign: '{corrupt-json' };
  const fakeStorage = {
    getItem: k => (k in mem ? mem[k] : null),
    setItem: (k, v) => { mem[k] = String(v); },
  };
  const c2 = HOST.makeCampaign({ storage: fakeStorage });
  assert.equal(c2.unlockedCount(), 1);
  assert.equal(mem.ah64_campaign_bak, '{corrupt-json');
}

// 6. 83-arcade.js：持久成就不重弹、addBonus 结算后补落最高分、分段读档容错
{
  const store = {
    ah64_arcade_achv: '{"bad":1}',
    ah64_arcade_achv_persist: JSON.stringify(['all_variants']),
    ah64_arcade_hi_standard: '1234',
  };
  const toasts = [];
  const fakeLS = {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
  };
  const HOST = { S: null, levels: null };
  const ctx = vm.createContext({
    HOST, localStorage: fakeLS, toast: m => toasts.push(m),
    Math, Number, Object, Array, JSON, parseInt,
  });
  vm.runInContext(read('src/app/83-arcade.js'), ctx);
  const arc = HOST.makeArcade();
  assert.equal(arc.hi('standard'), 1234, 'ah64_arcade_achv 损坏不得阻塞读取最高分');
  arc.onMissionStart();
  arc._grant('all_variants', true);
  assert.equal(toasts.length, 0, '跨局持久成就已解锁时新局不得重复 toast');
  arc.onKill('tank');
  arc.onMissionDone({ difficulty: 'standard', variant: 'standard', elapsed: 60, missionTimeout: 300, damage: 0, ammoLeft: 100, ammoLeftPct: 80, grade: 'S' });
  const hiBefore = arc.hi('standard');
  arc.addBonus(150);
  assert.equal(arc.hi('standard'), hiBefore + 150, '结算后 addBonus 应同步更新最高分');
}

// 7. 静态契约：72-uibind.js 无 window pointerup 停火监听器；build.mjs 用 fileURLToPath
{
  const uiSrc = read('src/app/72-uibind.js');
  assert.doesNotMatch(uiSrc, /addEventListener\(['"]pointerup['"]\s*,\s*(gunRelease|rkRelease)\)/);
  assert.match(uiSrc, /setPointerCapture/);

  const buildSrc = read('build.mjs');
  assert.match(buildSrc, /fileURLToPath/);
}

console.log('stage1_hark_port OK');
"""
    r = subprocess.run(
        ["node", "-e", script],
        cwd=ROOT,
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=30,
    )
    assert r.returncode == 0, f"stage1纯测失败:\n{r.stderr}\n{r.stdout}"
    assert "stage1_hark_port OK" in r.stdout
