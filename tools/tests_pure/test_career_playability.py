# -*- coding: utf-8 -*-
"""单机可玩性总监升级纯逻辑回归：98-career + 83/84/86/89 改装、协议、连击、无尽波次与三星差距指引。"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_career_module_upgrades_mutators_ranks_and_persistence():
    script = r"""
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const read = p => fs.readFileSync(p, 'utf8');

const store = {};
const storage = {
  getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
};

const HOST = {};
const ctx = vm.createContext({ HOST, Math, Number, Object, Array, JSON, Set, parseInt });
vm.runInContext(read('src/app/91-levels.js'), ctx);
vm.runInContext(read('src/app/98-career.js'), ctx);

// 1. 全新存档零行为漂移契约
const cr = HOST.makeCareer({ storage });
const defMods = cr.activeModifiers(0, false);
assert.deepEqual(JSON.parse(JSON.stringify(defMods)), {
  equipped: [],
  mutators: [],
  fuelRateMul: 1,
  flareBonus: 0,
  flareCoolMul: 1,
  dmgTakenMul: 1,
  spreadMul: 1,
  jamRiskMul: 1,
  rtbTimeMul: 1,
  farpHealBonus: 0,
  comboWindowAdd: 0,
  comboCapAdd: 0,
  forbidRtb: false,
  forceNight: false,
  aaRateMul: 1,
  scoreMul: 1,
});
assert.equal(cr.rankInfo(0).current.title, '见习飞行员');
assert.equal(cr.rankInfo(50).current.title, '守护者传奇');

// 2. 改装件解锁门槛、最大 2 槽与演练特权开放
assert.equal(cr.toggleUpgrade('aux_fuel', 0, false).ok, false);
assert.equal(cr.toggleUpgrade('aux_fuel', 6, false).ok, true);
assert.equal(cr.toggleUpgrade('chaff_pack', 12, false).ok, true);
const third = cr.toggleUpgrade('titanium_tub', 18, false);
assert.equal(third.ok, false, '超出 2 槽必须被拒绝');
assert.equal(cr.toggleUpgrade('farp_fast', 0, true).ok, false, '仍受 2 槽限制');
assert.equal(cr.toggleUpgrade('aux_fuel', 6, false).removed, true);
assert.equal(cr.toggleUpgrade('salvo_rack', 0, true).ok, true, '演练特权应允许试装高星数改装件');

const mods = cr.activeModifiers(36, false);
assert.deepEqual([...mods.equipped], ['chaff_pack', 'salvo_rack']);
assert.equal(mods.flareBonus, 4);
assert.equal(mods.flareCoolMul, 0.8);
assert.equal(mods.comboWindowAdd, 3);
assert.equal(mods.comboCapAdd, 0.3);

// 星数回落且无演练特权时自动失效已锁定改装件
const droppedMods = cr.activeModifiers(12, false);
assert.deepEqual([...droppedMods.equipped], ['chaff_pack']);
assert.equal(droppedMods.comboWindowAdd, 0);

// 演练特权关闭后，高阶改装不能继续占住未解锁的有效装备槽。
const staleLoadout = HOST.makeCareer({ storage: null });
assert.equal(staleLoadout.toggleUpgrade('chaff_pack', 0, true).ok, true);
assert.equal(staleLoadout.toggleUpgrade('salvo_rack', 0, true).ok, true);
assert.equal(staleLoadout.toggleUpgrade('aux_fuel', 6, false).ok, true,
  '被锁定的演练装备不能占满当前已解锁装备槽');
assert.deepEqual([...staleLoadout.state().equipped], ['aux_fuel']);

// 3. 战术挑战协议叠加与得分倍率封顶
cr.toggleMutator('iron_hull');
cr.toggleMutator('night_ops');
cr.toggleMutator('ace_aggro');
cr.toggleMutator('glass_cannon');
const fullMutMods = cr.activeModifiers(36, false);
assert.equal(fullMutMods.forbidRtb, true);
assert.equal(fullMutMods.forceNight, true);
assert.equal(fullMutMods.aaRateMul, 1.25);
assert.equal(fullMutMods.dmgTakenMul, 1.35);
assert.equal(fullMutMods.scoreMul, 2.6, '4 项协议叠加得分倍率封顶 2.60');
const training = cr.activeModifiers(36, false, true);
assert.deepEqual([...training.mutators], ['iron_hull', 'ace_aggro', 'glass_cannon']);
assert.equal(training.forceNight, false);
assert.equal(training.scoreMul, 2.19);
assert.deepEqual([...training.equipped], [...mods.equipped]);
assert.equal(cr.activeModifiers(36, false).forceNight, true, '训练结束后恢复夜间协议');

// 4. 持久化回读 + 损坏 JSON 容错降级
const crReload = HOST.makeCareer({ storage });
assert.deepEqual([...crReload.state().mutators], ['iron_hull', 'night_ops', 'ace_aggro', 'glass_cannon']);
const badStore = { getItem: () => '{broken_json', setItem() {} };
const crBad = HOST.makeCareer({ storage: badStore });
assert.equal(crBad.state().schema_version, 1);
assert.deepEqual([...crBad.state().equipped], []);

// 只读适配器可读入现有档案，但切换到内存降级后不能被后续外部写入覆盖。
let readOnlyRaw = JSON.stringify({ schema_version: 1, mutators: ['iron_hull'] });
const readOnlyStore = { getItem: () => readOnlyRaw };
const crReadOnly = HOST.makeCareer({ storage: readOnlyStore });
assert.deepEqual([...crReadOnly.state().mutators], ['iron_hull']);
crReadOnly.toggleMutator('night_ops');
readOnlyRaw = JSON.stringify({ schema_version: 1, mutators: [] });
assert.deepEqual([...crReadOnly.state().mutators], ['iron_hull', 'night_ops'],
  '只读存储不可让内存降级后的修改被外部档案刷新覆盖');

// 5. 无尽波次主题轮换、生涯战绩统计与三星差距指引
assert.equal(cr.endlessWaveTheme(1).name, '前沿侦察');
assert.equal(cr.endlessWaveTheme(5).env, 'night');
assert.equal(cr.endlessWaveTheme(5).weather, 'storm');
assert.equal(cr.endlessWaveTheme(7).id, cr.endlessWaveTheme(1).id);
assert.equal(cr.endlessWaveTheme(3, true).env, 'night', '夜间突防必须覆盖波次默认时段');
assert.equal(cr.endlessWaveTheme(4, true).weather, 'sand');
assert.equal(cr.endlessWaveTheme(3).env, 'dusk', '强制夜景不能修改原始主题');

const endRec = cr.recordSortieEnd({
  won: false, variant: 'endless', wave: 5, score: 12800,
  kills: 42, airKills: 6, radarKilled: true, comboMax: 7,
  ach: ['first_blood', 'ace'], stars: 18,
});
assert.equal(endRec.newEndlessBest, true);
assert.deepEqual([...endRec.newMedals], ['first_blood', 'ace']);
assert.equal(cr.state().stats.bestEndlessWave, 5);
assert.equal(cr.rankInfo(18).points, 28, '18★ + 5*2 = 28 积分');
assert.equal(cr.rankInfo(18).current.title, '王牌猎手');

const lvl21 = HOST.levels.byId('2-1');
const gap2 = cr.starGapAdvice(lvl21, { stars: 2, bonus: [{ label: '机体损伤不超过 3', ok: false }] }, 'B');
assert.equal(gap2.length, 2);
assert.match(gap2[0], /评级需达到 A 级/);
assert.match(gap2[1], /未完成附加目标/);
assert.equal(cr.starGapAdvice(lvl21, { stars: 3, bonus: [{ label: 'ok', ok: true }] }, 'A').length, 0);

// 6. 清波时即落盘，战报分别保留本局的波次和分数纪录。
const records = HOST.makeCareer({ storage: null });
records.noteEndlessWave(4, 5000);
const waveOnly = records.noteEndlessWave(5, 4300);
const scoreOnly = records.noteEndlessWave(3, 6000);
for (const [flags, wave, score, expected] of [[waveOnly, 5, 4300, [true, false]], [scoreOnly, 3, 6000, [false, true]]]) {
  assert.deepEqual([flags.newBestWave, flags.newBestScore], expected);
  const result = records.recordSortieEnd({ variant: 'endless', wave, score, ...flags });
  assert.deepEqual([result.newBestWave, result.newBestScore], expected);
  assert.equal(result.newEndlessBest, true);
}
assert.equal(records.recordSortieEnd({ variant: 'endless', wave: 5, score: 6000 }).newEndlessBest, false);
assert.equal(records.recordSortieEnd({ variant: 'standard', newBestScore: true, newBestWave: true }).newEndlessBest, false);

// 7. 旧标签页修改配置时保留另一页的战果，后续结算也保留最新配置。
const tabA = HOST.makeCareer({ storage });
const tabB = HOST.makeCareer({ storage });
tabA.recordSortieEnd({ won: true, score: 300, ach: ['combo5'] });
tabB.toggleMutator('night_ops');
tabA.recordSortieEnd({ score: 250 });
assert.equal(tabB.state().stats.totalScore, 13350);
assert.equal(tabB.state().stats.sorties, 3);
assert.ok(tabB.state().medals.includes('combo5'));
assert.equal(tabA.activeModifiers().forceNight, false);
tabB.noteEndlessWave(10, 4500);
assert.equal(tabA.rankInfo().points, 20);
const blocked = HOST.makeCareer({ storage: { getItem: () => store.ah64_career_v1, setItem() { throw Error('quota'); } } });
blocked.toggleMutator('night_ops');
blocked.recordSortieEnd({ score: 10 });
assert.equal(blocked.activeModifiers().forceNight, true);
assert.equal(blocked.state().stats.totalScore, 13360);
"""
    run = subprocess.run(["node", "-e", script], cwd=str(ROOT), capture_output=True, text=True, encoding="utf-8", timeout=20)
    assert run.returncode == 0, run.stderr


def test_career_modifiers_integrate_with_pure_subsystems():
    script = r"""
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const read = p => fs.readFileSync(p, 'utf8');

const HOST = { S: {} };
const toasts = [];
const ctx = vm.createContext({
  HOST,
  toast: m => toasts.push(m),
  localStorage: { getItem: () => null, setItem() {} },
  Math, Number, Object, Array, JSON, Set, parseInt, isFinite,
});
vm.runInContext(read('src/app/83-arcade.js'), ctx);
vm.runInContext(read('src/app/84-samwar.js'), ctx);
vm.runInContext(read('src/app/86-damage.js'), ctx);
vm.runInContext(read('src/app/89-resources.js'), ctx);
vm.runInContext(read('src/app/98-career.js'), ctx);

const cr = HOST.makeCareer({ storage: null });
cr.toggleUpgrade('aux_fuel', 36, false);
cr.toggleUpgrade('salvo_rack', 36, false);
cr.toggleMutator('ace_aggro');
const mods = cr.activeModifiers(36, false);

// 83-arcade: 连击窗口延长 (+3s)、上限提升 (+0.30 -> 2.05) 且 comboStatus 实时倒计时
const arc = HOST.makeArcade();
const m = { variant: 'standard', difficulty: 'standard', _careerMods: mods, _endlessWaveMul: 1 };
HOST.S._mission = m;
arc.onMissionStart();
for (let i = 0; i < 8; i++) {
  arc.update(i * 1.0);
  arc.onKill('tank', m);
}
const cs = arc.comboStatus();
assert.equal(cs.active, true);
assert.equal(cs.combo, 8);
assert.equal(cs.dur, 9);
assert.ok(Math.abs(cs.mul - 2.05) < 1e-6, '连击封顶应提升至 2.05');
assert.ok(arc.coeffs(m).aaRate > 0.75, 'ace_aggro 应提升 aaRate');
assert.ok(arc.coeffs(m).scoreMul >= 1.3, 'ace_aggro 应提升 scoreMul');

// 窗口衰减到期归 1
arc.update(20);
assert.equal(arc.comboStatus().active, false);
assert.equal(arc.comboStatus().combo, 1);

// 84-samwar: 扩容干扰弹 + 冷却缩减 + refillFlares
const sam = HOST.makeSamWar();
sam.setCareerMods({ flareBonus: 4, flareCoolMul: 0.8 });
assert.equal(sam.flares, 10);
sam.update({ dt: 0.05, aaOn: false, heli: { x: 0, y: 10, z: 0, vx: 0, vy: 0, vz: 0 }, sites: [], siteN: 0 });
assert.equal(sam.dispenseFlare(), true);
assert.equal(sam.flares, 9);
sam.refillFlares();
assert.equal(sam.flares, 10);

// 86-damage: dmgTakenMul 与 jamRiskMul
const dBase = HOST.makeDamage({ rng: () => 0.5 });
dBase.applyHit({ dmg: 20, dir: { x: 0, y: 1, z: 0 } });
const dScaled = HOST.makeDamage({ rng: () => 0.5 });
dScaled.setCareerMods({ dmgTakenMul: 1.35, jamRiskMul: 0.65 });
dScaled.applyHit({ dmg: 20, dir: { x: 0, y: 1, z: 0 } });
assert.ok(Math.abs(dScaled.sys.rotor - dBase.sys.rotor * 1.35) < 1e-3);

// 89-resources: 副油箱省油 + 禁补给 + 快修 + refillFuel
const res = HOST.makeResources();
res.start();
res.update({ dt: 10, active: true, strength: 0, homeDist: 20, alt: 10, stability: 1, variant: 'standard', fuelRateMul: 0.8 });
const expectedFuel = 100 - 0.22 * 0.8 * 10;
assert.ok(Math.abs(res.fuel - expectedFuel) < 1e-4);

// forbidRtb 阻止补给
res.update({ dt: 2, active: true, strength: 0, homeDist: 1, alt: 1, stability: 1, variant: 'standard', forbidRtb: true });
assert.equal(res.rtbOn, false);

// rtbTimeMul=0.6 使 1.8s 即完成补给
res.update({ dt: 1.8, active: true, strength: 0, homeDist: 1, alt: 1, stability: 1, variant: 'standard', rtbTimeMul: 0.6 });
assert.equal(res.resupplyN, 1);

res.update({ dt: 20, active: true, strength: 1, homeDist: 20, alt: 10, stability: 1, variant: 'standard' });
assert.ok(res.fuel < 90);
res.refillFuel();
assert.equal(res.fuel, 100);
"""
    run = subprocess.run(["node", "-e", script], cwd=str(ROOT), capture_output=True, text=True, encoding="utf-8", timeout=20)
    assert run.returncode == 0, run.stderr
