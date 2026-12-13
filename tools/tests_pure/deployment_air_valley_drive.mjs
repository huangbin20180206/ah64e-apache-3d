// 战役部署的出生、空域和峡谷坐标契约，直接驱动生产源码。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = name => fs.readFileSync(path.join(root, 'src/app', name), 'utf8');
const THREE = await import('data:text/javascript;base64,' + Buffer.from(fs.readFileSync(path.join(root, 'src/three.module.min.js'))).toString('base64'));
const smoothstep = (a,b,x) => { const t=Math.max(0,Math.min(1,(x-a)/(b-a))); return t*t*(3-2*t); };
const S = {_mission:{variant:'standard',deployment:{home:{x:0,z:0,alt:0,yaw:0.3},bounds:{minX:-200,maxX:200,minZ:-110,maxZ:1100}}}};
const HOST={S,groundHeightAt:()=>12};
const failures=[];
function check(name,run) {try{run();}catch(e){failures.push(name+': '+e.message);}}
check('home_spawn',()=>{
 const src=read('82-cutscene.js');
 const chunk=src.slice(src.indexOf('function computeMissionCoords()'),src.indexOf('// 2026-11-08 P2-2'));
 const FLY={};
 const api=new Function('S','FLY','BASE_C','cutscene','buildMissionTour',chunk+';return {computeMissionCoords,applyMissionSpawn};')(S,FLY,{z:75},{},()=>({list:[]}));
 assert.deepEqual(api.computeMissionCoords().ingress,{...S._mission.deployment.home,isHome:true});
 api.applyMissionSpawn();
 assert.equal(FLY.state,'ground');assert.equal(FLY.alt,0);assert.equal(FLY.z,0);assert.equal(FLY.yaw,0.3);
 const transit=src.slice(src.indexOf('function startTransitIngress()'),src.indexOf('// 启动过场'));
 let began=0;
 const flow=new Function('S','FLY','UI','cutscene','hideBriefingModal','applyMissionSpawn','cutEnd','beginMission','setView','toast',transit+';return {startTransitIngress,finishTransitIngress};')
  (S,FLY,()=>null,{},()=>{},api.applyMissionSpawn,()=>{},()=>began++,()=>{},()=>{});
 for(const action of [flow.startTransitIngress,flow.finishTransitIngress]){FLY.z=900;FLY.state='hover';action();assert.equal(FLY.z,0);assert.equal(FLY.state,'ground');}
 assert.equal(began,2);
 const nocut=src.slice(src.indexOf('(function initCut()'));
 const testHost={cutsceneState:{state:()=>({})}};
 new Function('HOST','S','location','applyMissionSpawn',nocut)(testHost,S,{search:'?nocut=1'},api.applyMissionSpawn);
 FLY.z=900;testHost.cutsceneState.maybe('mission');assert.equal(FLY.z,0);assert.equal(FLY.state,'ground');
});
check('training_air_hidden',()=>{
 const Air=new Function('THREE','HOST',read('26-airtargets.js')+';return AirTargets;')(THREE,HOST);
 const t={type:'drone',alive:true,hp:1,radius:1,g:new THREE.Group(),pos:new THREE.Vector3(0,7,18),base:new THREE.Vector3(0,7,18),rotors:[],phase:0};
 const air=Object.assign(Object.create(Air.prototype),{list:[t],wrecks:[]});
 air.update(0.1,0,new THREE.Vector3());
 assert.equal(t.off,true);assert.equal(t.g.visible,false);
 assert.equal(air.hitTest(t.pos,1),null);
 S._mission.variant='train_gun';air.update(0.1,0);assert.equal(t.off,false);assert.equal(t.g.visible,true);
 S._mission.variant='standard';
});
check('enemy_air_space_and_return',()=>{
 new Function('HOST',read('84-samwar.js')+'\n'+read('87-enemyair.js'))(HOST);
 const air=HOST.makeEnemyAir({rng:()=>0.99});air.spawn({x:0,z:900});
 const env={dt:0.05,safe:true,heli:{x:0,y:14,z:0},stability:1};
 const u=air.units[0];u.phase='search';u.x=10;u.z=905;u.y=20;
 air.update(env);const before={x:u.x,y:u.y,z:u.z};air.update(env);
 assert.ok(Math.hypot(u.x-before.x,u.y-before.y,u.z-before.z)<=12*env.dt+1e-7,'返巡逻不能瞬移');
 u.phase='attack';u.x=500;u.z=900;air._clampPos(u);
 assert.ok(u.x<=200 && u.z>800,'边界必须围绕新锚点');
 let minY=Infinity;
 for(let i=0;i<200;i++){air.update(env);minY=Math.min(minY,...air.units.map(v=>v.y));}
 assert.ok(minY>=16,'敌机必须保持地面净空');
});
check('valley_offset_and_footprint',()=>{
 const Canyon=new Function('THREE','PI','smoothstep',read('16-valley.js')+';return CanyonRun;')(THREE,Math.PI,smoothstep);
 const c=new Canyon(new THREE.Scene(),{enabled:true,_heliDmg:0});
 const h=c.heightAt(80,-40);assert.ok(h>8);
 assert.equal(c.heightAt(500,-500),0,'可见网格外不得存在隐形台地');
 const unit={group:new THREE.Group(),pos:new THREE.Vector3(3,0,-30),home:{x:3,z:-30},mov:{kind:'path',entry:[3,-30],loop:[[4,-31],[5,-32]]}};
 unit.group.position.copy(unit.pos);
 const radar={group:new THREE.Group(),x:5,y:10,z:-40};radar.group.position.set(5,10,-40);
 c.units=[unit];c.radars=[radar];c.mesh=new THREE.Mesh();c._built=true;c.active=true;
 c.setOffset({x:20,z:900});
 assert.ok(Math.abs(c.heightAt(100,860)-h)<1e-10);assert.equal(c.heightAt(80,-40),0);
 assert.equal(c.pointAt(0).z,844);assert.equal(c.spawn.z,844);
 assert.equal(unit.home.z,870);assert.equal(unit.pos.z,870);assert.equal(unit.mov.loop[0][1],869);assert.equal(radar.z,860);
 assert.equal(c.inZone({x:100,z:860}),false);assert.equal(c.inZone({x:20,z:860}),true);
 const p=c.pointAt(0.4);assert.equal(c.occluded(p.x,4,p.z,100,4,860),true);
 assert.equal(c.occluded(500,1,500,600,1,500),false);
 c.setOffset({x:20,z:900});assert.equal(unit.pos.z,870);
 c.setOffset({x:0,z:0});assert.equal(unit.pos.z,-30);assert.equal(radar.z,-40);
});
check('valley_build_and_ground_mesh',()=>{
 const helpers={
  rnd:()=>0.5,pickVariant:()=>null,INSURGENT_VARIANTS:{},
  TARGET_TYPES:Object.fromEntries(['tank','truck'].map(type=>[type,{make:()=>({group:new THREE.Group(),hp:3,radius:1,label:type})}])),
  makeTargetRecord:(group,props,extra)=>({...props,...extra,group,hp0:props.hp,alive:true,pos:group.position.clone(),home:{x:group.position.x,z:group.position.z,ry:group.rotation.y}}),
  mergeTargetStatics:()=>{},loadTargetModels:()=>Promise.resolve({}),targetModelKey:()=>'',applyModelToTarget:()=>{},
  makeDamageSmoke:(scene,map,t)=>({t,sp:new THREE.Object3D()}),targetMat:()=>new THREE.MeshStandardMaterial(),
  mergeGeos:()=>new THREE.BufferGeometry(),disposeMergeInputs:()=>{},
 };
 const declaration='const {'+Object.keys(helpers).join(',')+'}=helpers;';
 const Canyon=new Function('THREE','PI','smoothstep','helpers',declaration+read('16-valley.js')+';return CanyonRun;')(THREE,Math.PI,smoothstep,helpers);
 const range={enabled:true,_heliDmg:0,targets:[],_tgtSmokes:[],_dmgSmoke:{material:{map:null}}};
 const c=new Canyon(new THREE.Scene(),range);c.setOffset({x:20,z:900});c.setActive(true);
 assert.equal(c.units.length,6);assert.equal(c.radars.length,2);
 assert.equal(c.spawn.z,844);assert.equal(c.mesh.position.z,900);
 c.mesh.updateMatrixWorld(true);
 const ray=new THREE.Raycaster(new THREE.Vector3(100,30,860),new THREE.Vector3(0,-1,0));
 const hits=ray.intersectObject(c.mesh);assert.ok(hits.length>0);
 assert.ok(Math.abs(hits[0].point.y-c.heightAt(100,860))<1e-5,'采样必须匹配平移后的真实顶点');
 const radar=c.radars[0];assert.equal(c.hitStruct({x:radar.x,y:radar.y+0.5,z:radar.z},1),radar);
 assert.ok(radar.hp<radar.hp0);assert.equal(c.hitStruct({x:100,y:3,z:860},1).type,'rock');
 const positions=c.units.map(t=>({x:t.pos.x,z:t.pos.z}));
 c.setActive(false);c.setOffset({x:-20,z:1050});c.setActive(true);
 assert.equal(range.targets.length,6);assert.equal(c.mesh.position.z,1050);
 c.units.forEach((t,i)=>{assert.equal(t.pos.x,positions[i].x-40);assert.equal(t.pos.z,positions[i].z+150);assert.equal(t.pos.z,t.home.z);});
 const p=c.pointAt(0.4), a={x:p.x,z:p.z,alt:4.5,yaw:0,state:'hover'};
 assert.ok(c.probe(a,{}).agl>3);
 const collision={x:60,z:1010,alt:2,state:'hover'};assert.equal(c.collide(collision,0.05),'strike');assert.ok(collision.alt>=c.heightAt(60,1010));
 const outside={x:500,z:500,alt:1,state:'hover'};c.collide(outside,0.05);assert.equal(outside.alt,1);
});
if(failures.length){console.error(failures.join('\n'));process.exitCode=1;}else console.log(JSON.stringify({passed:5,failed:0}));
