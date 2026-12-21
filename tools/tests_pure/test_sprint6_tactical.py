# -*- coding: utf-8 -*-
"""Sprint 6 三大新任务玩法纯逻辑回归（无浏览器）：
1) 车队护航 convoy_escort：伏兵消耗车队完好度、抵达终点成功、完好度归零失败、三星门槛；
2) 多人质协同撤离 multi_rescue：3 人依次送抵、reset 清零；
3) 低空雷达盲区突防 low_radar_run：盲区内高于安全高度累积暴露、衰减、暴露满失败、到终点成功；
4) 源码契约：接入 70-mission/70-missiontick/83-arcade/98-career、失败原因文案、生命周目清零。
"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _run_node(script: str):
    res = subprocess.run(["node", "-e", script], cwd=ROOT, capture_output=True,
                         text=True, encoding="utf-8", timeout=30)
    assert res.returncode == 0, res.stdout + res.stderr


def test_convoy_escort_chain_and_stars():
    _run_node(r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const HOST = {};
const ctx = vm.createContext({ HOST, Math, Number, Object, Array, isFinite });
vm.runInContext(fs.readFileSync('src/app/10-tactical.js', 'utf8'), ctx);
const t = HOST.makeTactical('convoy_escort', { offset: { x: 0, z: 0 } });
// 远处存活目标不应凭全局存活数隔空伤害车队；近距伏兵仍按既有 DPS 造成损伤。
const remote = HOST.makeTactical('convoy_escort', { offset: null });
let remoteState = remote.update(2, { enemyTargets: [
  { alive: true, pos: { x: 200, z: 200 } },
  { alive: true, hidden: true, pos: { x: -10, z: 40 } },
  { alive: true, benched: true, pos: { x: -10, z: 40 } },
] });
assert.equal(remoteState.convoy.hp, 100, '远处/隐藏/未部署目标不应攻击车队');
assert.equal(remoteState.convoy.underFire, false);
const nearby = HOST.makeTactical('convoy_escort', { offset: null });
const nearState = nearby.update(2, { enemyTargets: [
  { alive: true, pos: { x: -10, z: 44 } },
  { alive: true, pos: { x: 200, z: 200 } },
  { alive: false, pos: { x: -10, z: 40 } },
] });
assert.equal(nearState.convoy.hp, 92, '仅一名近距存活伏兵应造成 2 秒伤害');
assert.equal(nearState.convoy.underFire, true);
// 无敌军：车队推进，完好度 100，约 50 秒到终点，三星
let st = t.update(1, { aliveEnemies: 0 });
assert.equal(st.convoy.pct, 100);
assert.equal(st.convoy.arrived, false);
assert.equal(t.goalMet(), false);
for (let i = 0; i < 60; i++) t.update(1, { aliveEnemies: 0 });
st = t.state();
assert.equal(st.convoy.arrived, true, '约 50 秒后车队应抵达终点');
assert.equal(t.goalMet(), true);
assert.equal(t.stars().stars, 3, '无伤抵达应三星');
// 有伏兵持续消耗：hp 下降、完好度跌破门槛降星
const t2 = HOST.makeTactical('convoy_escort', { offset: { x: 10, z: 20 } });
t2.update(5, { aliveEnemies: 2 });
const s2 = t2.state();
assert.ok(s2.convoy.hp < 100, '伏兵存活应消耗车队完好度');
assert.equal(s2.convoy.underFire, true);
// 偏移平移：起点/终点随任务部署偏移
assert.equal(s2.convoy.x !== undefined, true);
// 完好度归零 → 失败
const t3 = HOST.makeTactical('convoy_escort', { offset: null });
for (let i = 0; i < 20; i++) t3.update(1, { aliveEnemies: 10 });
assert.equal(t3.state().failed, true);
assert.equal(t3.failReason, 'convoy');
assert.equal(t3.goalMet(), false);
assert.equal(t3.stars().stars, 0);
// reset 清零（任务重开）
t3.reset();
assert.equal(t3.state().convoy.hp, 100);
assert.equal(t3.state().failed, false);
assert.equal(t3.state().convoy.arrived, false);
// 三星门槛：完好度 90%+ → 3★；70-90% → 2★
const t4 = HOST.makeTactical('convoy_escort', { offset: null });
t4.update(1, { aliveEnemies: 2 });          // 掉 8 点 → 92%
for (let i = 0; i < 60; i++) t4.update(1, { aliveEnemies: 0 });
assert.equal(t4.stars().stars, 3, '完好度 92% 应三星');
""")
print('convoy ok')


def test_multi_rescue_deliver_and_reset():
    _run_node(r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const HOST = {};
const ctx = vm.createContext({ HOST, Math, Number, Object, Array, isFinite });
vm.runInContext(fs.readFileSync('src/app/10-tactical.js', 'utf8'), ctx);
const t = HOST.makeTactical('multi_rescue', { offset: null });
let st = t.state();
assert.equal(st.hostages.length, 3);
assert.equal(st.delivered, 0);
assert.ok(st.hostages.every(h => h.state === 'waiting'));
assert.equal(t.currentHostage().i, 0);
assert.equal(t.goalMet(), false);
assert.equal(t.rescueDelivered(), 1);
assert.equal(t.state().delivered, 1);
assert.equal(t.currentHostage().i, 1);
t.update(10, {});                // 计时推进
assert.equal(t.rescueDelivered(), 2);
assert.equal(t.rescueDelivered(), -1, '第三人送抵后返回 -1');
assert.equal(t.state().delivered, 3);
assert.equal(t.goalMet(), true);
assert.equal(t.currentHostage(), null);
// 用时 ≤ 180s → 2★；≤ 120s → 3★（此处 10s → 3★）
assert.equal(t.stars().stars, 3);
// 超时三星降级
const t2 = HOST.makeTactical('multi_rescue', { offset: null });
t2.update(200, {});
t2.rescueDelivered(); t2.rescueDelivered(); t2.rescueDelivered();
assert.equal(t2.goalMet(), true);
assert.equal(t2.stars().stars, 1, '超过 180 秒不满足 2★ 时间条件');
// reset 清零
t2.reset();
assert.equal(t2.state().delivered, 0);
assert.equal(t2.state().hostages.every(h => h.state === 'waiting'), true);
""")
print('rescue ok')


def test_low_radar_run_exposure_and_goal():
    _run_node(r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const HOST = {};
const ctx = vm.createContext({ HOST, Math, Number, Object, Array, isFinite });
vm.runInContext(fs.readFileSync('src/app/10-tactical.js', 'utf8'), ctx);
const t = HOST.makeTactical('low_radar_run', { offset: null });
// 圈外：不累积、不衰减
t.update(1, { heli: { x: -200, z: 0 }, agl: 30 });
assert.equal(t.state().lowRadar.inZone, false);
assert.equal(t.state().lowRadar.exposure, 0);
// 圈内低空（≤8u）：安全、不累积
t.update(2, { heli: { x: 0, z: 82 }, agl: 4 });
assert.equal(t.state().lowRadar.inZone, true);
assert.equal(t.state().lowRadar.exposure, 0);
// 圈内高于安全高度：累积；离开盲区高度后衰减
t.update(1, { heli: { x: 0, z: 82 }, agl: 20 });
const e1 = t.state().lowRadar.exposure;
assert.ok(e1 > 0 && e1 < 0.5, '暴露应缓慢累积');
t.update(1, { heli: { x: 0, z: 82 }, agl: 2 });
assert.ok(t.state().lowRadar.exposure < e1, '回到安全高度应衰减');
// 持续暴露满 1.0 → 被雷达发现失败
for (let i = 0; i < 10; i++) t.update(0.5, { heli: { x: 0, z: 82 }, agl: 25 });
assert.equal(t.state().failed, true);
assert.equal(t.failReason, 'detected');
assert.equal(t.state().lowRadar.detected, true);
assert.equal(t.goalMet(), false);
// 新局：低空穿越抵达终点 → 成功；零暴露三星
const t2 = HOST.makeTactical('low_radar_run', { offset: null });
t2.update(1, { heli: { x: 0, z: 82 }, agl: 5 });
t2.update(1, { heli: { x: 0, z: 124 }, agl: 5 });
assert.equal(t2.state().lowRadar.reached, true);
assert.equal(t2.goalMet(), true);
assert.equal(t2.stars().stars, 3, '零暴露抵达应三星');
// 定暴露 ≤0.5 但 >0.2 → 2★
const t3 = HOST.makeTactical('low_radar_run', { offset: null });
t3.update(1, { heli: { x: 0, z: 82 }, agl: 25 });   // exposure≈0.42
t3.update(1, { heli: { x: 0, z: 124 }, agl: 4 });
assert.equal(t3.state().lowRadar.reached, true);
assert.equal(t3.stars().stars, 2, '最大暴露 0.42 应降为 2★');
// 战役航线必须先进入显式入口；从基地的转场线段或直接到终点不能偷过检查点。
const route = HOST.makeTactical('low_radar_run', { offset:{x:120,z:940}, tactical:{
  routeStart:{x:0,z:0},routeStartRadius:12,checkpoints:[{x:0,z:34},{x:14,z:76}] } });
route.update(.1,{heli:{x:0,z:0},agl:4});
assert.equal(route.state().lowRadar.routeStarted,false,'友军基地与战区偏移不能自动开启突防航线');
route.update(.1,{heli:{x:120,z:1064},agl:4});
assert.equal(route.state().lowRadar.checkpoint,0,'直达终点不能跳过全部低空航点');
assert.equal(route.goalMet(),false);
route.update(.1,{heli:{x:120,z:940},agl:4});
assert.equal(route.state().lowRadar.routeStarted,true,'进入部署区航线入口后开始顺序计数');
assert.equal(route.state().lowRadar.checkpoint,0,'航线入口不能自动算作第一个检查点');
route.update(.1,{heli:{x:120,z:974},agl:4});
assert.equal(route.state().lowRadar.checkpoint,1);
route.update(.1,{heli:{x:134,z:1016},agl:4});
assert.equal(route.state().lowRadar.checkpoint,2);
route.update(.1,{heli:{x:120,z:1064},agl:4});
assert.equal(route.goalMet(),true,'按序通过入口和两个航点后允许抵达终点');
// reset 清零
t3.reset();
assert.equal(t3.state().lowRadar.exposure, 0);
assert.equal(t3.state().lowRadar.reached, false);
""")
print('lowradar ok')


def test_sprint6_source_contracts():
    app = ROOT / "src" / "app"
    read = lambda n: (app / n).read_text(encoding="utf-8")
    m = read("70-mission.js")
    for k in ("convoy_escort", "multi_rescue", "low_radar_run"):
        assert "MISSION_VARIANTS." + k in m, k
    assert "HOST.makeTactical" in m
    assert "m._tact.goalMet" in m
    assert "玩法三星" in m and "tactStars" in m
    assert "Math.min(100, Math.round(m.hits / shots * 100))" in m, '命中率钳制口径保持不变'
    assert "reason === 'convoy'" in m and "reason === 'detected'" in m
    tk = read("70-missiontick.js")
    assert "tact.update(dt, env)" in tk
    assert "env.enemyTargets = targets ? targets.targets : null" in tk, '护航伤害应使用敌方目标位置，而非全局存活数'
    assert "tact.rescueDelivered()" in tk
    assert "tactM.failed" in tk
    assert "!S._mission._tact" in tk, '全歼分支应排除新玩法'
    ar = read("83-arcade.js")
    assert "opts.tactStars" in ar and "tactStars * 150" in ar
    ca = read("98-career.js")
    assert "tacticalClears" in ca and "tacticalBestStars" in ca
    u = read("72-uibind.js")
    assert "tactFx = null" in u and "get tactical()" in u
    hud = read("70-hud.js")
    assert "_tickTacticalHud" in hud and "tactical-hud" in hud
    tpl = (ROOT / "src" / "template.html").read_text(encoding="utf-8")
    assert 'id="tactical-hud"' in tpl and 'id="tac-radar-cv"' in tpl
    # 新玩法变体不进 test_single_source 解析的字面量块（挂在块外，与 endless 同模式）
    block = m[m.index("const MISSION_VARIANTS = {"):]
    block = block[:block.index("\n};")]
    assert "convoy_escort" not in block and "multi_rescue" not in block and "low_radar_run" not in block


def test_campaign_tactical_staging_and_route():
    _run_node(r"""
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const HOST={},ctx=vm.createContext({HOST,Math,Number,Object,Array,isFinite});
vm.runInContext(fs.readFileSync('src/app/10-tactical.js','utf8'),ctx);
const escort=HOST.makeTactical('convoy_escort',{offset:{x:180,z:1000},tactical:{waitForEscort:true}});
const enemy={alive:true,type:'tank',pos:{x:170,z:1040}};
escort.update(35,{heli:{x:0,z:0},enemyTargets:[enemy]});
assert.equal(escort.state().convoy.hp,100,'未接应前不得在远方偷偷损失车队');
assert.equal(escort.state().convoy.progress,0);
assert.equal(escort.state().convoy.started,false);
escort.update(1,{heli:{x:170,z:1000},enemyTargets:[enemy]});
assert.equal(escort.state().convoy.started,true);
assert.ok(escort.state().convoy.hp<100);
const barrel={alive:true,type:'barrel',pos:{x:170,z:1040}};
const hp=escort.state().convoy.hp;
escort.update(1,{heli:{x:170,z:1000},enemyTargets:[barrel]});
assert.equal(escort.state().convoy.hp,hp,'油桶不是可开火伏兵');
escort.update(60,{heli:{x:170,z:1000},enemyTargets:[]});
assert.equal(escort.goalMet(),true);
escort.update(30,{enemyTargets:[{...enemy,pos:{x:170,z:1150}}]});
assert.equal(escort.state().convoy.hp,hp,'已抵达的车队应退出交火');
escort.reset();assert.equal(escort.state().convoy.started,false);
const route=HOST.makeTactical('low_radar_run',{offset:{x:120,z:940},tactical:{checkpoints:[{x:0,z:34},{x:14,z:76}]}});
route.lowRadar.center={x:120,z:1022};
route.update(1,{heli:{x:120,z:1064},agl:4});
assert.equal(route.goalMet(),false,'不能绕过整条航路直接触发终点');
route.update(0.1,{heli:{x:120,z:974},agl:12});
assert.equal(route.state().lowRadar.checkpoint,0,'高空掠过不计安全航点');
route.update(0.1,{heli:{x:120,z:974},agl:4});
route.update(0.1,{heli:{x:134,z:1016},agl:4});
assert.equal(route.state().lowRadar.checkpoint,2);
route.update(0.1,{heli:{x:120,z:1064},agl:12});assert.equal(route.goalMet(),false);
route.update(0.1,{heli:{x:120,z:1064},agl:4});assert.equal(route.goalMet(),true);
const rescue=HOST.makeTactical('multi_rescue',{offset:{x:-150,z:1020},tactical:{rescuePoints:[{x:0,z:42},{x:-8,z:34},{x:8,z:48}]}});
assert.equal(rescue.currentHostage().x,-150);assert.equal(rescue.currentHostage().z,1062);
rescue.rescueDelivered();assert.equal(rescue.currentHostage().x,-158);
""")
