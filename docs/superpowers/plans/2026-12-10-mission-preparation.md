# 任务准备战术取舍实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development（推荐）或 superpowers:executing-plans 逐项实施。由主负责人分派、审查接口和证据，统一运行定向构建及浏览器专项。

**Goal:** 让2-1、3-1的路线与载荷选择实际生效，并保持本局状态与跨局偏好隔离。

**Architecture:** HOST.operations提供能力/验证/快照接口；m.preparation是本局唯一准备事实源。部署、武备、弹药、补给及简报共享它；改选不重启任务或场景。

**Tech Stack:** 原生JavaScript单IIFE、DOM/CSS、Node生产源码驱动纯测、Python/Playwright单项专项。

**Spec:** [任务准备战术取舍规格](../specs/2026-12-10-mission-preparation-decisions.md)。

## 最终状态与证据索引

2026-12-10：第二阶段在批准范围内交付完成。run-09专项与独立终审均PASS，规格/质量PASS，Critical 0 / Important 0 / Minor 0；48项定向纯测通过。第三至第五阶段未获编码授权。结论不外推全量门禁、实体设备、性能或玩家收益认证。

[证据账本](../../../.superpowers/sdd/2026-12-10-mission-preparation/delivery-evidence.md)记录命令、身份、逐需求JSON路径、轨迹及失败链；[独立终审](../../../.superpowers/sdd/2026-12-10-mission-preparation/final-review.md)与[逐值核验](../../../.superpowers/sdd/2026-12-10-mission-preparation/final-verification.json)已归档。

下文代码块保留实施时设计草案，当前接口以模块契约/终审为准；统一锁还检查生产 `_autoTO`。Task 2临时 `onLoadoutChange` 已被Task 3移除。执行清单逐项核定；仍未勾选的先失败/RED项表示早期流程原始日志未完整登记，不表示当前产品失败。Task 5过场事务另有真实RED/GREEN原件。

## 全局约束

- 试点仅2-1、3-1，路线direct/flank和载荷hellfire/unguided独立选择，默认direct+hellfire。
- 基础载荷1200/38/8；无HF按每辆坦克补偿2火箭：2-1为1200/42/0，3-1为1200/44/0。不代表等价战力。
- 保留原rally、home、敌军、任务/返航门禁及ratingAllowance=106/113秒。侧向只增加经由点、航程更长，不承诺防空/油耗/评级收益。
- 不新增武器、敌军、玩法变体或存档字段；重试、切关回默认；旧HF偏好不得污染试点默认。
- 仅ground+briefing+未frozen+无相机/任务过场/launch可改。起飞开始立即锁定，即使phase尚为briefing；active、结算、返航后落地均锁定。
- 改选不能调用startMission/resetScenarioState/resetSortie/applyOperationSpace；保持m、round、scene、enemies、resources、cutscene、t0、shotsBy、hits的引用和值。路线变化不reload，载荷实际变化才reload。
- 试点机炮/火箭必须实际挂载；机炮/火箭/HF旧开关锁定，所有wp路径都遵循快照。退出恢复进入前checked/disabled。
- 用户只禁止全量门禁。禁止npm test、npm run check、完整pytest、tools/run_tests.ps1全量清单；本计划定向构建不需额外审批。
- 用户已确认按推荐方案继续；本轮进入编码实施。按任务运行定向检查和功能专项；不执行全量门禁，除非用户另行要求。

## 文件与统一接口

| 文件 | 职责 |
|---|---|
| src/app/69-operations.js | 能力查询、严格校验、快照、部署route副本 |
| src/app/70-mission.js | 快照生命周期、改选守卫、有效载荷、武备偏好 |
| src/app/70-sortie.js | 地形需求高度、侧向剩余点、直达兼容 |
| src/app/70-combat.js | 本局有效上限与返场补给 |
| src/app/70-operationui.js | 独立选项、实际数值、代价、焦点/滚动/事件 |
| src/app/72-uibind.js | wp全路径、起飞锁、setMode/resetRange恢复 |
| src/styles/product.css | 44px命中、焦点、窄屏/滚动 |
| src/app/82-cutscene.js | 正常过场开始/结束/取消同事务同步既有准备锁 |
| docs/module-contracts.md | 新增HOST契约与所有者 |
| tools/tests_pure/mission_preparation_drive.js（新增） | 生产源码执行与JSON证据，不仿写算法 |
| tools/tests_pure/test_mission_preparation.py（新增） | 八组合、锁、默认、身份逐值断言 |
| tools/tests_pure/sortie_drive.js、test_sortie.py | 路线helper与实际巡航 |
| tools/tests_pure/mission_ammo_drive.js、test_mission_ammo.py | 装填/wp/补给/基线 |
| tools/tests/test_mission_preparation.py（新增） | 本轮bundle、四视口、生产地形/武备验收 |

template.html仅确需新增容器才改；70-play/70-appmode仅退出链确有需要才改，无关文件不重构。

~~~js
HOST.operations.supportsPreparation(level) // boolean，2-1/3-1
HOST.operations.validPreparation(level,{routeId,loadoutId}) // 严格交互校验
HOST.operations.preparation(level,selection) // 非试点null；开局非法值归默认
HOST.operations.make(level,preparation) // 旧单参数兼容
startMission(variant,levelIdx,levelId,choice) // choice可省略
HOST.missionPreparation = {
  locked:missionPreparationLocked, update:updateMissionPreparation,
  ammo:missionPreparationAmmo, syncWeapons:syncMissionPreparationWeapons,
  restoreWeapons:restoreMissionPreparationWeapons, // (oldMission=S._mission)
};
HOST.operationUI.briefing(level,deployment,preparation,locked,onSelect,effectiveAmmo)
// onSelect(routeId,loadoutId)=>boolean；旧两参数兼容
HOST.operationUI.syncPreparationLock(locked) // 只更新现有控件的禁用状态
HOST.operationUI.capturePreparationState() // 内容替换前保存焦点与滚动
HOST.operationUI.restorePreparationState(state)
sortieDesiredAltitude(point,position,groundAt) // 内部纯计算
sortiePointReached(point,position,groundAt) // 巡航和裁剪共用到点判据
sortieRemainingRoute(deployment,homeward,position) // 新路点数组
~~~

快照为{routeId,loadoutId,ammo:{gun,rocket,hellfire},route:[{x,z,alt}]}；ammo是基础方案，实际量统一由HOST.missionPreparation.ammo(m)计算。route唯一形态home@26→W@26?→rally@26；deployment.route深拷贝，d.home.alt仍0，返航逆序后最后home显式改alt3。alt26/3为现有巡航相对地面需求标记，不是世界高度。

## Task 1：能力、快照与八组合

**Files:** 69-operations.js；新增准备纯测两文件。
**Consumes:** HOST.levels、level.sortie/layout.units。
**Produces:** 四个operations接口、互不共享可变数组/弹药对象。

- [ ] 新增Node驱动加载真实91-levels和69-operations；先写如下断言，运行准备单项看到缺接口失败，不能把语法错误作为有效红测。

~~~js
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),HOST={};
const config=fs.readFileSync(path.join(root,'src/app/05-config.js'),'utf8');
const base=new Function(config+';return BASE_C;')();
const levels=fs.readFileSync(path.join(root,'src/app/91-levels.js'),'utf8');
new Function('HOST',levels)(HOST);
const operations=fs.readFileSync(path.join(root,'src/app/69-operations.js'),'utf8');
new Function('HOST','BASE_C',operations)(HOST,base);
const rows=[];
for(const id of ['2-1','3-1']) {
  const level=HOST.levels.byId(id);
  for(const routeId of ['direct','flank']) for(const loadoutId of ['hellfire','unguided']) {
    const p=HOST.operations.preparation(level,{routeId,loadoutId}),d=HOST.operations.make(level,p);
    const expected=loadoutId==='hellfire'?[1200,38,8]:[1200,id==='2-1'?42:44,0];
    assert.deepEqual([p.ammo.gun,p.ammo.rocket,p.ammo.hellfire],expected);
    assert.equal(d.ratingAllowance,id==='2-1'?106:113);
    assert.equal(p.route.length,routeId==='direct'?2:3);
    assert.deepEqual(d.route,p.route);assert.notEqual(d.route,p.route);assert.notEqual(d.route[0],p.route[0]);
    const copy=HOST.operations.preparation(level,{routeId,loadoutId});
    p.route[0].x=999;p.ammo.rocket=999;
    assert.equal(copy.route[0].x,0);assert.equal(copy.ammo.rocket,expected[1]);
    rows.push({id,routeId,loadoutId,ammo:copy.ammo,route:copy.route,allowance:d.ratingAllowance});
  }
  assert.equal(HOST.operations.validPreparation(level,{routeId:'bad',loadoutId:'hellfire'}),false);
  assert.equal(HOST.operations.validPreparation(level,{routeId:'direct',loadoutId:'bad'}),false);
  const fallback=HOST.operations.preparation(level,{routeId:'bad',loadoutId:'bad'});
  assert.equal(fallback.routeId,'direct');assert.equal(fallback.loadoutId,'hellfire');
}
assert.equal(HOST.operations.supportsPreparation(null),false);
assert.equal(HOST.operations.preparation(HOST.levels.byId('2-2'),{}),null);
process.stdout.write(JSON.stringify({rows}));
~~~

初始Python文件，后续扩展同一fixture：

~~~python
import json
from pathlib import Path
import subprocess
import pytest

@pytest.fixture(scope='module')
def evidence():
    run=subprocess.run(['node',str(Path(__file__).with_name('mission_preparation_drive.js'))],
                       capture_output=True,text=True,encoding='utf-8',timeout=30,check=True)
    return json.loads(run.stdout)

def test_eight_values(evidence):
    rows=evidence['rows']
    assert len(rows)==8
    assert {(r['id'],r['routeId'],r['loadoutId']) for r in rows}=={
        (i,r,l) for i in ('2-1','3-1') for r in ('direct','flank') for l in ('hellfire','unguided')}
    for r in rows:
        expected={'gun':1200,'rocket':38,'hellfire':8}
        if r['loadoutId']=='unguided':
            expected={'gun':1200,'rocket':42 if r['id']=='2-1' else 44,'hellfire':0}
        assert r['ammo']==expected
        assert r['allowance']==(106 if r['id']=='2-1' else 113)
        assert r['route'][0]=={'x':0,'z':0,'alt':26}
~~~

- [x] 在69-operations对象前定义表；添加下述成员，不引用未定义buildRoute或跨层常量。

~~~js
const MISSION_PREPARATION={
  '2-1':{flank:{x:-180.141,z:604.544}},
  '3-1':{flank:{x:-35.613,z:744.791}},
};
// 下列方法加入HOST.operations对象
supportsPreparation(level) {
  return !!(level&&level.sortie&&Object.hasOwn(MISSION_PREPARATION,level.id));
},
validPreparation(level,selection) {
  return this.supportsPreparation(level)&&!!selection
    &&['direct','flank'].includes(selection.routeId)
    &&['hellfire','unguided'].includes(selection.loadoutId);
},
preparation(level,selection={}) {
  if(!this.supportsPreparation(level)) return null;
  selection=selection||{};
  const routeId=selection.routeId==='flank'?'flank':'direct';
  const loadoutId=selection.loadoutId==='unguided'?'unguided':'hellfire';
  const d=this.make(level),tanks=(level.layout?.units||[]).filter(u=>u.type==='tank').length;
  const ammo=loadoutId==='unguided'?{gun:1200,rocket:38+2*tanks,hellfire:0}:{gun:1200,rocket:38,hellfire:8};
  const route=[{x:d.home.x,z:d.home.z,alt:26}];
  if(routeId==='flank') route.push({...MISSION_PREPARATION[level.id].flank,alt:26});
  route.push({x:d.rally.x,z:d.rally.z,alt:26});
  return {routeId,loadoutId,ammo,route};
},
~~~

make(level,preparation)只替换原route字段：

~~~js
route:preparation?preparation.route.map(p=>({...p}))
  :[{x:0,z:0,alt:26},{x:rally.x,z:rally.z,alt:26}],
~~~

make不反向调用preparation。rally沿用原实算值，2-1约(-80.99,617.547)、3-1约(64.011,736.128)，断言误差0.001，不用舍入值覆盖原数据。
- [x] 补中点严格值和快照/deployment/源关卡不共享断言，执行uv run --with pytest pytest -q tools/tests_pure/test_mission_preparation.py tools/tests_pure/test_operation_data.py。
- [x] 主负责人审查评分/几何/存档没有改变。

## Task 2：生命周期和身份保持

**Files:** 70-mission.js、准备驱动/Python、docs/module-contracts.md。
**Consumes:** Task1接口。
**Produces:** 四参数startMission、HOST.missionPreparation和严格改选。

- [ ] 仿mission_ammo_drive.js加载生产源码，记录reset/space/reload/render次数，不能测试内重写业务。先加入值级断言并执行准备单项确认失败：

~~~python
def test_same_sortie(evidence):
    c=evidence['sameSortie']
    assert c['accepted'] is True
    assert all(c[k] for k in ['sameMission','sameScene','sameEnemies','sameResources','sameCutscene','sameShotsBy'])
    assert c['roundBefore']==c['roundAfter']
    assert c['t0Before']==c['t0After'] and c['hitsBefore']==c['hitsAfter']
    assert c['resetCalls']==c['spaceCalls']==c['startCalls']==0
    assert c['routeOnlyReloads']==0 and c['loadoutReloads']==1

def test_lock(evidence):
    assert [c['name'] for c in evidence['locked']]==[
        'up','hover','down','active','frozen','returnLanded','camera','launch','badRoute','badLoadout']
    for c in evidence['locked']:
        assert c['accepted'] is False and c['unchanged'] is True
        assert c['reloads']==c['renderCalls']==c['resetCalls']==0

def test_default_isolation(evidence):
    assert evidence['defaults']==[
        ['2-1','direct','hellfire',1200,38,8],['3-1','direct','hellfire',1200,38,8],
        ['2-1','direct','hellfire',1200,38,8]]
    assert evidence['retry']==['direct','hellfire',1200,38,8]
~~~

same*严格引用比较；unchanged同时比较部署/弹药/checkbox/资源/轮次/镜头/统计，不只JSON。launch使用生产起飞入口同一周期，不能注入从未被生产写入的伪锁。
- [x] startMission新增choice：创建新任务前读取旧m；若旧m和新任务都是试点，将旧m._preparationWeaponPreference对象原样迁移到新m后再sync，不先restore强制值；首次进入试点才从当前checked/disabled捕获。retry/startLevel不传旧choice，创建本关默认快照；只有新任务非试点才restore(oldMission)，试点重试/切试点继续迁移原备份。
- [x] 使用以下守卫和更新；跨文件经HOST暴露并登记契约。

~~~js
function missionPreparationLocked() {
  const m=S._mission,cs=HOST.cutsceneState;
  const isCutOn=cs?(cs.isOn?cs.isOn():cs.state?!!cs.state().on:!!cs.on):false;
  return !m||!m.preparation||m.frozen||m.phase!=='briefing'||FLY.state!=='ground'
    ||isCutOn||!!(HOST.camSeq&&HOST.camSeq.owner);
}
function updateMissionPreparation(routeId,loadoutId) {
  if(missionPreparationLocked()) return false;
  const m=S._mission,level=_missionLevel();
  if(!HOST.operations.validPreparation(level,{routeId,loadoutId})) return false;
  if(m.preparation.routeId===routeId&&m.preparation.loadoutId===loadoutId) return true;
  const loadoutChanged=m.preparation.loadoutId!==loadoutId;
  const next=HOST.operations.preparation(level,{routeId,loadoutId});
  m.preparation=next;m.deployment.route=next.route.map(p=>({...p}));
  HOST.missionPreparation.syncWeapons();
  if(loadoutChanged) applyVariantAmmo();
  showMissionBriefing();return true;
}
~~~

起飞事务在可重入UI动作之前进入FLY.state='up'并同步disabled；若现有launch状态更早，守卫读该实际状态，不添加空写入者。过场结束解锁，phase/frozen/离地刷新锁，不每帧重建DOM。保持deployment本体，仅替换route。
- [x] 执行uv run --with pytest pytest -q tools/tests_pure/test_mission_preparation.py tools/tests_pure/test_mission_deployment.py tools/tests_pure/test_mission_ammo.py。

## Task 3：有效载荷、武备偏好、补给

**Files:** 70-mission.js、72-uibind.js、70-combat.js、弹药/准备驱动及Python。
**Consumes:** preparation.ammo基础上限、真实reload/wp/onShot路径。
**Produces:** 单一有效量、HUD/rig/nodes一致、退出偏好恢复。

- [ ] 先写两关无HF最终1200/42/0、1200/44/0；HF节点全隐藏且launchHf=false；标准1200/38/8。以旧gun/rocket/HF checked=false、disabled=true/false进入，验证试点机炮/火箭可见且实际射击，所有wp四开关不能改HF或复活launched节点。执行单项看到预期失败。
- [x] 定义有效量：仅快照分支产生方案有效量，旧分支保留原checkbox/半弹行为；装填、简报、返场满载统一使用该接口，beginMission记录装填后的实际rig值。

~~~js
function missionPreparationAmmo(m) {
  if(!m||!m.preparation) return null;
  const a={...m.preparation.ammo};
  if(m.variant==='limited_ammo') {a.gun=Math.floor(a.gun/2);a.rocket=Math.floor(a.rocket/2);}
  return a;
}
// applyVariantAmmo内，保留原无快照路径、limited_ammo及HUD缓存失效：
const m=S._mission,a=HOST.missionPreparation.ammo(m),ck=UI('chk-hellfire');
rig.reload(a?a.hellfire>0:(ck?ck.checked:true));
if(a) {rig.gunAmmo=a.gun;rig.rocketAmmo=a.rocket;rig.hfAmmo=a.hellfire;}
else if(m&&m.variant==='limited_ammo') {
  rig.gunAmmo=Math.floor(GUN.AMMO/2);rig.rocketAmmo=Math.floor(ROCKET.AMMO/2);
}
S._ga=-1;S._rk=-1;S._ha=-1;
~~~

reload(false)原实现仍赋8，覆盖hfAmmo=0不能省。兼容limited_ammo+unguided有效600/21/0、600/22/0，标准HF方案600/19/8；不扩大产品可选范围。
- [x] 定义一次备份/恢复，挂在m上，不写存档：

~~~js
function syncMissionPreparationWeapons() {
  const m=S._mission;if(!m||!m.preparation) return;
  if(!m._preparationWeaponPreference) {
    m._preparationWeaponPreference={};
    for(const id of ['chk-hellfire','chk-rocket','chk-gun']) {
      const ck=UI(id);if(ck) m._preparationWeaponPreference[id]={checked:ck.checked,disabled:ck.disabled};
    }
  }
  for(const id of ['chk-hellfire','chk-rocket','chk-gun']) {
    const ck=UI(id);if(ck) {ck.checked=id==='chk-hellfire'?m.preparation.ammo.hellfire>0:true;ck.disabled=true;}
  }
  if(apache) apache.setWeapons({hellfire:m.preparation.ammo.hellfire>0,rockets:true,gun:true,radar:UI('chk-radar').checked});
  if(rig) for(const n of rig.launched) n.visible=false;
}
function restoreMissionPreparationWeapons(m=S._mission) {
  if(!m||!m._preparationWeaponPreference) return;
  for(const [id,old] of Object.entries(m._preparationWeaponPreference)) {
    const ck=UI(id);if(ck) {ck.checked=old.checked;ck.disabled=old.disabled;}
  }
  if(apache) apache.setWeapons({hellfire:UI('chk-hellfire').checked,rockets:UI('chk-rocket').checked,
    gun:UI('chk-gun').checked,radar:UI('chk-radar').checked});
  if(rig) for(const n of rig.launched) n.visible=false;
  delete m._preparationWeaponPreference;
}
~~~

初始化沿用现有apache/rig就绪顺序。wp所有开关共用：

~~~js
const prep=S._mission&&S._mission.preparation;
apache.setWeapons({hellfire:prep?prep.ammo.hellfire>0:UI('chk-hellfire').checked,
  rockets:prep?true:UI('chk-rocket').checked,gun:prep?true:UI('chk-gun').checked,
  radar:UI('chk-radar').checked});
if(rig) for(const n of rig.launched) n.visible=false;
~~~

WeaponRig.update受barrel/pod.visible限制，不能只改ammo。程序派发旧change同样不能突破快照。
- [x] 释放出口：setMode的mission→其它模式已走resetRange，show/menu经70-appmode→HOST.setPlayMode也走同一链，不加第二清理链。resetRange开头捕获oldMission=S._mission，沿用原reset，S._mission=null之后调用HOST.missionPreparation.restoreWeapons(oldMission)。startMission在新m赋值/旧checkbox装填初始化之前处理旧m：非试点或离开任务调用restore(oldMission)；试点→试点只迁移oldMission._preparationWeaponPreference对象，不恢复强制值，也不再次捕获。不要把restore放进resetScenarioState，因为start也会调用它。
- [x] 70-combat原needRtb只替换弹药上限，燃油/损伤/limited_ammo保留；上限为HOST.missionPreparation.ammo(S._mission)||{gun:1200,rocket:38,hellfire:8}。补给调用同一applyVariantAmmo，不写gun0/rk0/hf0/shotsBy/hits/t0。
- [x] 真实beginMission/onShot/补给驱动：2枪+1火箭后补给，shotsBy={1:2,2:1,3:0}、missionAmmoUsed={gun:2,rk:1,hf:0,total:3}；基线和最终载荷分别1200/42/0或44/0。满载fuel100/damage0不因HF0误触发；扣1任一有载武器、fuel99、damage1分别触发；limited_ammo禁补给。余弹分母为实际初始总量。三开关所有出口恢复原checked/disabled。
- [x] 执行uv run --with pytest pytest -q tools/tests_pure/test_mission_ammo.py tools/tests_pure/test_mission_preparation.py。

## Task 4：路线接入与地形

**Files:** 70-sortie.js、sortie_drive.js/test_sortie.py。
**Consumes:** deployment.route、生产groundHeightAt。
**Produces:** 三个内部helper，原巡航/门禁保持。

- [ ] harness返回真实helper；先写下列边界断言，运行sortie单项确认缺接口失败。
- [x] 抽共享需求高度，添加有向最近段路点选择；直达/legacy严格保留原径向-10分支。

~~~js
function sortieDesiredAltitude(p,position,groundAt) {
  const dx=p.x-position.x,dz=p.z-position.z,dist=Math.hypot(dx,dz);
  let ahead=groundAt(position.x,position.z);
  for(const n of [12,36,72]) {
    const f=Math.min(n,dist)/Math.max(.001,dist);
    ahead=Math.max(ahead,groundAt(position.x+dx*f,position.z+dz*f));
  }
  return ahead+(p.alt<4&&dist<16?3:26);
}
function sortiePointReached(p,position,groundAt) {
  return Math.hypot(position.x-p.x,position.z-p.z)<.6
    &&Math.abs(position.alt-sortieDesiredAltitude(p,position,groundAt))<.8;
}
function sortieRemainingRoute(d,homeward,position) {
  const original=(d.route||[]).map(p=>({...p}));
  if(original.length<3) {
    const points=homeward?[{x:d.rally.x,z:d.rally.z,alt:26},{x:d.home.x,z:d.home.z,alt:3}]
      :[{x:d.rally.x,z:d.rally.z,alt:26}];
    if(homeward&&Math.hypot(position.x,position.z)<Math.hypot(d.rally.x,d.rally.z)-10) points.shift();
    return points;
  }
  const points=homeward?original.reverse():original;
  if(homeward) points[points.length-1].alt=3;
  const groundAt=HOST.groundHeightAt||(()=>0);
  let best=null;
  for(let i=0;i<points.length-1;i++) {
    const a=points[i],b=points[i+1],dx=b.x-a.x,dz=b.z-a.z,len=dx*dx+dz*dz;
    if(len<=1e-12) continue; // 零长段不参与投影
    const t=Math.max(0,Math.min(1,((position.x-a.x)*dx+(position.z-a.z)*dz)/len));
    const distance2=(position.x-a.x-t*dx)**2+(position.z-a.z-t*dz)**2;
    if(!best||distance2<best.distance2-1e-9) best={i,t,distance2};
  }
  if(!best) return [points[points.length-1]]; // 全部零长时保留最终目标
  // t≈0且该段起点尚未真正抵达时保留起点；t≈1但终点高度/距离未满足也保留终点。
  let startIndex=best.i+1;
  if(best.t<=1e-9&&!sortiePointReached(points[best.i],position,groundAt)) startIndex=best.i;
  const remaining=points.slice(startIndex),next=remaining[0];
  if(next&&sortiePointReached(next,position,groundAt)) remaining.shift();
   // 出发时连续home只是路线锚；即使停放高度为0，也消费所有相同home前缀，不产生爬升回访。
   while(!homeward&&remaining.length>1&&remaining[0].x===d.home.x&&remaining[0].z===d.home.z) remaining.shift();
  return remaining.length?remaining:[points[points.length-1]];
}
~~~

等距保留沿折线方向先出现的入段；不得用严格累计s丢掉投影端点。未实际满足dist<.6且高度差<.8必须保留下一端点。最后点保留给原完成逻辑更新rallyReached/homeRequested。

toggleSortieCruise读helper，删除旧构点与独立shift避免重复；updateSortieCruise使用共享需求高度并保持ahead/climb同值，可从desired减去当前需求偏移还原ahead：

~~~js
const desired=sortieDesiredAltitude(p,FLY,groundAt);
const ahead=desired-(p.alt<4&&dist<16?3:26);
const climb=clamp((FLY.alt-ahead-3)/12,0,1);
// 保持移动前dist/desired、移动后FLY.alt的原到点时序，不在移动后重算高度。
// 原arrival条件仍为dist<.6 && Math.abs(FLY.alt-desired)<.8；裁剪helper使用同阈值。
~~~

- [x] 值级生产helper测试：

~~~js
check('有向侧向路线严格保留未到端点',()=>{
  const h=harness();
  const d={home:{x:0,z:0},rally:{x:100,z:100},route:[
    {x:0,z:0,alt:26},{x:0,z:100,alt:26},{x:100,z:100,alt:26}]};
  const coords=(p,back)=>h.sortieRemainingRoute(d,back,p).map(q=>[q.x,q.z,q.alt]);
  assert.deepEqual(coords({x:150,z:100,alt:26},true),[[100,100,26],[0,100,26],[0,0,3]]);
  assert.deepEqual(coords({x:100,z:150,alt:26},false),[[100,100,26]]);
  assert.deepEqual(coords({x:0,z:130,alt:26},false),[[0,100,26],[100,100,26]]);
  assert.deepEqual(coords({x:0,z:100,alt:20},false),[[0,100,26],[100,100,26]]);
  assert.deepEqual(coords({x:0,z:100,alt:26},false),[[100,100,26]]);
  assert.deepEqual(coords({x:0,z:50,alt:26},true),[[0,0,3]]);
  for(const dz of [.6+1e-6,.6-1e-6])
    assert.deepEqual(coords({x:0,z:100-dz,alt:26},false),dz>.6?[[0,100,26],[100,100,26]]:[[100,100,26]]);
  for(const dh of [.8+1e-6,.8-1e-6])
    assert.deepEqual(coords({x:0,z:100,alt:26-dh},false),dh>.8?[[0,100,26],[100,100,26]]:[[100,100,26]]);
  assert.deepEqual(coords({x:100,z:100,alt:20},true),[[100,100,26],[0,100,26],[0,0,3]]);
  assert.deepEqual(coords({x:100,z:100,alt:26},true),[[0,100,26],[0,0,3]]);
  assert.deepEqual(coords({x:0,z:0,alt:0},false),[[0,100,26],[100,100,26]]);
  const zero={...d,route:[{x:0,z:0,alt:26},{x:0,z:0,alt:26},{x:100,z:0,alt:26}]};
  assert.deepEqual(h.sortieRemainingRoute(zero,false,{x:0,z:0,alt:26}).map(q=>[q.x,q.z,q.alt]),[[100,0,26]]);
  const allZero={...d,route:[{x:0,z:0,alt:26},{x:0,z:0,alt:26},{x:0,z:0,alt:26}]};
  assert.deepEqual(h.sortieRemainingRoute(allZero,false,{x:0,z:0,alt:26}).map(q=>[q.x,q.z,q.alt]),[[0,0,26]]);
  return {cases:15};
});
~~~

补direct阈值两侧/等号、自交等距、零长段；连续重复home分别以alt=0/26测试，均从W/R开始。零长段不制造虚假进度，只有非零段可成为最近入段（全为零长时保留最终目标）；十进制边界用±1e-6避免舍入误判。
- [x] 两关direct/flank均实际逐帧出发/返航；记录点序/到点时间/误差和最大步进（30Hz、速度上限36时<=1.21u）。保留开火/操纵/相机/后台接管与原home门禁：distance<8、AGL<4、speed<3、稳定1.5秒。
- [x] 执行uv run --with pytest pytest -q tools/tests_pure/test_sortie.py tools/tests_pure/test_operation_data.py。
- [x] 能力边界：最近段仅为再次接通时几何候选，没有访问史，不能保证任意离线手动偏航绝不回头；重新接入按当前位置最近有向段规划。模拟地形不能证明生产战区净空。

## Task 5：界面与可达性

**Files:** 70-operationui.js、70-mission.js、product.css、准备纯测/浏览器脚本。
**Consumes:** preparation、统一locked/update、有效ammo。
**Produces:** 两组独立选择、实际载荷、代价和不干扰驾驶的交互。

- [ ] DOM契约先失败：两fieldset各两radio、checked来自快照、一次change只回调一次完整双ID、锁时disabled、其它关无控件。
- [x] 扩briefing签名，onSelect默认()=>false；仅有preparation时创建。沿用node()/textContent：

~~~js
const prepBox=node('section','mission-preparation');prepBox.dataset.preparation='true';
for(const [key,title,options] of [
  ['routeId','出击路线',[['direct','直达'],['flank','侧向经由']]],
  ['loadoutId','武器挂载',[['hellfire','地狱火'],['unguided','无地狱火 · 补偿火箭']]],
]) {
  const group=node('fieldset','preparation-group');group.appendChild(node('legend','',title));
  for(const [id,label] of options) {
    const wrap=node('label','preparation-option'),input=node('input');input.type='radio';
    input.name=key==='routeId'?'mission-prep-route':'mission-prep-loadout';
    input.value=id;input.checked=preparation[key]===id;input.disabled=!!locked;
    input.addEventListener('change',()=>{
      if(!input.checked||input.disabled) return;
      onSelect(key==='routeId'?id:preparation.routeId,key==='loadoutId'?id:preparation.loadoutId);
    });
    wrap.append(input,node('span','',label));group.appendChild(wrap);
  }
  prepBox.appendChild(group);
}
~~~

旧准备容器渲染前删除；showMissionBriefing传统一locked/update；数量读有效ammo，UI不仿算补偿/半弹、不reload。
- [x] 显示机炮/火箭/HF有效量；无HF补偿解释2辆×2=+4或3辆×2=+6；侧向提示更长、不保证规避防空。距离/时间若显示必须标估算。
- [x] 隔离pointer/touch/key冒泡但保留radio默认键盘；保存activeElement name/value和scrollTop，渲染后恢复；无目标时回准备区可聚焦锚。不得产生开火/起飞副作用。
- [x] CSS label最小44px、可见focus-within、checked/disabled清晰；320px单列、宽屏双列、文字换行、简报overflow-y:auto，所有选项/确认入口滚动可达。无新资源或长动画，reduced-motion无新增动画。锁状态变更刷新而非每帧重建。
- [x] 执行uv run --with pytest pytest -q tools/tests_pure/test_mission_preparation.py。

## Task 6：本轮构建与浏览器专项

**Files:** 新增tools/tests/test_mission_preparation.py；独立run证据目录。
**Consumes:** 最终源码、pw_harness.py、serve_dist.py。
**Produces:** 本轮bundle身份、八组合、四视口、净空/补给/偏好恢复、截图hash与未测边界。

- [x] 主负责人先运行定向纯测：

~~~powershell
uv run --with pytest pytest -q tools/tests_pure/test_mission_preparation.py tools/tests_pure/test_mission_preparation_lifecycle.py tools/tests_pure/test_mission_preparation_weapons.py tools/tests_pure/test_mission_preparation_ui.py tools/tests_pure/test_operation_data.py tools/tests_pure/test_sortie.py tools/tests_pure/test_mission_ammo.py tools/tests_pure/test_mission_deployment.py
~~~

- [x] 主负责人对最终源码运行本功能构建/产物语法/差异检查；不是全量门禁，无额外构建审批：

~~~powershell
node build.mjs
node --check dist/app-check.mjs
git diff --check
Get-FileHash -Algorithm SHA256 -LiteralPath src/app/69-operations.js,src/app/70-mission.js,src/app/70-sortie.js,src/app/70-combat.js,src/app/70-operationui.js,src/app/72-uibind.js,src/styles/product.css,dist/index.html,dist/app-check.mjs,tools/tests/test_mission_preparation.py
~~~

实际修改template/play/appmode也加入hash；保存命令/退出码/hash。build失败停止验收，不用旧dist测新功能。
- [x] build成功后专用终端开服务，另一个终端执行单项；run-01已存在则递增，禁止覆盖：

~~~powershell
python tools/serve_dist.py --port 8642 --root dist
~~~

~~~powershell
$env:APACHE_TEST_PORT='8642'
$env:APACHE_TEST_URL='http://localhost:8642/?nocine=1&nocut=1'
$env:APACHE_TEST_OUT=Join-Path (Get-Location) 'artifacts/military-player/20261210/mission-preparation/run-01'
$env:APACHE_PW_RESULT=Join-Path $env:APACHE_TEST_OUT 'last_result.json'
uv run --with playwright python tools/tests/test_mission_preparation.py
~~~

不借用身份不明的旧端口；结束按本次PID/终端回收，不停止他人服务。
- [x] 复用pw_harness.guarded_main收pageerror/console.error，有错误FAIL。启动时HTTP index字节hash对比本次dist；结束确认源码/测试/dist hash没变：

~~~python
import hashlib
from pathlib import Path
from urllib.parse import urlsplit,urlunsplit

def sha(data):
    return hashlib.sha256(data).hexdigest()

def verify_served_identity(page,base_url,root):
    p=urlsplit(base_url)
    url=urlunsplit((p.scheme,p.netloc,'/index.html','',''))
    response=page.request.get(url)
    assert response.status==200
    served=sha(response.body())
    local=sha((Path(root)/'dist/index.html').read_bytes())
    assert served==local,'HTTP bundle differs from current dist'
    return {'url':url,'httpIndexSha256':served,'distIndexSha256':local}
~~~

脚本依现有单项使用真实harness签名。JSON保存revision/dirty、源码/测试/dist/HTTP hash、截图hash、逐项结果和未测项；每图关联viewport/关卡/选项/实际快照。
- [x] 四视口320×568、390×844、667×375、844×390真实点击/触摸，检查44px命中、滚动可达、焦点、无横向溢出、不遮HUD/触控条、不传播为开火/起飞。两关八组合比较快照/deployment/rig/HUD/nodes，不只文案。必要新增只读debug遥测按既有宿主，不新增生产可写后门。
- [x] 两关direct/flank出发/返航逐步记录x/z/worldAlt、真实groundHeightAt、AGL、速度、点序/时间、scrape/strike和逐帧位移。最小AGL>=3u（记录浮点容差）；scrape/strike或连续性异常即FAIL。分别验证原home距离/高度/速度/稳定时间门禁，不提前结算；不能用模拟地形或到达成功替代净空。
- [x] 真实返场：无HF恢复1200/42/0或44/0，节点隐藏、launchHf=false、基线/shotsBy不变；标准恢复1200/38/8。旧四wp不能复活/卸载HF，试点gun/rocket真实发射，已发导弹不复活。
- [x] 起飞/active/frozen/返航落地禁改；重试/2-1→3-1→2-1/旧档默认；其它关无准备控件和新存档字段。setMode/resetRange/非试点/展示/训练恢复三个旧checked/disabled；正常过场入口另抽查过场锁、结束解锁、改选不重启过场。
- [x] H.step_until仅说明生产逻辑模拟推进，不证明FPS/实机性能。无损净空仅限上述固定试点，任意手动偏航/其它战区/真实设备/玩家胜率和油耗收益未测。
- [x] 最后代码修改早于成功build，build早于服务和脚本。验收后改源码则重建并重采受影响证据，不沿用旧截图；结束回收服务。

正常过场窄修：cutStart在owner请求成功且on=true后；cutCancel在owner释放/view恢复后；cutEnd在owner释放及原spawn/beginMission后，三处guarded复用统一locked/sync，不改变过场节奏和任务规则。run-08失败由run-09 stage7闭合。

## 交付审查

- [x] 每条规格对应任务与值级证据；HOST接口一致，无未定义helper/集合或无生产写入的锁。
- [x] 八组合、同局身份/锁、默认/偏好恢复、生产航迹/净空/归队/补给、四视口与构建身份齐备。
- [x] 区分静态估算/纯测模拟/浏览器生产逻辑；未测性能收益不宣称完成。
- [x] 由负责人按subagent分工实施并审查；仅运行本计划列明的定向纯测、构建和浏览器专项；不执行全量门禁。
