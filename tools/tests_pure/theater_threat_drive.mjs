// 地形遮挡、合法SAM发射源与真实补给高度的实际源码回归。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const read=n=>fs.readFileSync(path.join(root,'src/app',n),'utf8');
const THREE=await import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync(path.join(root,'src/three.module.min.js'))).toString('base64'));
const failures=[];let passed=0;
function check(name,f){try{f();passed++;}catch(e){failures.push(name+': '+e.message);}}
check('sam_elevated_launch_and_terrain_impact',()=>{
 const HOST={};new Function('HOST',read('84-samwar.js'))(HOST);const m=HOST.makeSamWar({rng:()=>0.99});
 const env={dt:0.05,aaOn:false,heli:{x:20,y:20,z:900},sites:[{id:'sam',x:0,y:12.8,z:900}],siteN:1,groundHeightAt:()=>12,occluded:()=>false};
 m._fireFrom(env.sites[0],env);const missile=m.missiles.find(x=>x.on);assert.equal(missile.y,12.8);
 missile.lost=true;missile.x=5;missile.y=12.1;missile.dy=-1;missile.dx=0;missile.dz=0;
 m.update(env);assert.equal(missile.on,false,'导弹必须撞真实高地');
});
check('sam_cover_and_stale_launcher',()=>{
 const HOST={};new Function('HOST',read('84-samwar.js'))(HOST);const m=HOST.makeSamWar({rng:()=>0});
 const env={dt:0.1,aaOn:true,heli:{x:25,y:14,z:900},sites:[{id:'sam',x:0,y:0.8,z:900}],siteN:1,groundHeightAt:()=>0,occluded:()=>true,requireSiteValidation:true};
 m._fireFrom(env.sites[0],env);assert.equal(m.launchN,0,'不能穿山发射');
 env.occluded=()=>false;m.phase='lock';m._phaseT=0.01;m.site={...env.sites[0]};env.siteN=0;m.update(env);assert.equal(m.launchN,0);
});
check('range_ground_lock_and_shooter_visibility',()=>{
 const HOST={theater:{occluded:()=>true},groundHeightAt:()=>10};
 const Range=new Function('THREE','HOST','DEG',read('16-targets.js')+';return TargetRange;')(THREE,HOST,Math.PI/180);
 const t={alive:true,type:'truck',pos:new THREE.Vector3(0,10,20),group:new THREE.Group()};
 const r=Object.assign(Object.create(Range.prototype),{enabled:true,targets:[t]});
 assert.equal(r.nearestAhead(new THREE.Vector3(0,14,0),new THREE.Vector3(0,0,1),90),null);
 assert.equal(r.canEngageTarget(t,new THREE.Vector3(0,14,0),55),false);
 HOST.theater.occluded=()=>false;assert.equal(r.nearestAhead(new THREE.Vector3(0,14,0),new THREE.Vector3(0,0,1),90),t);
 t.radius=1;r.town=null;r.canyon=null;assert.equal(r.hitTest(new THREE.Vector3(0,11,20),1,null,true),t);
 t.type='barrel';assert.equal(r.canEngageTarget(t,new THREE.Vector3(0,14,0),55),false);
});
check('weapons_slice_terrain_and_los',()=>{
 const HOST={groundHeightAt:(x)=>x>=5?20:0,theater:{occluded:(ax,ay,az,bx)=>ax<5&&bx>=5}};
 const Rig=new Function('THREE','HOST',read('65-weapons.js')+';return WeaponRig;')(THREE,HOST);
 const rig=Object.create(Rig.prototype),p=new THREE.Vector3(4,10,900),dir=new THREE.Vector3(1,0,0);
 assert.equal(rig._clearTerrainSight(p,new THREE.Vector3(10,10,900)),false);
 assert.equal(rig._terrainAdvanceBlocked(p,dir,2),true);assert.equal(p.x,6);
 const source=read('65-weapons.js');
 const tracerUpdate=source.slice(source.indexOf('// ---- 曳光运动/衰减'),source.indexOf('// ---- 炮口焰衰减'));
 const emitHelper=source.slice(source.indexOf('function emitTerrainOutcome'),source.indexOf('class WeaponRig'));
 let phantomHits=0;
 rig.tracers=[{m:new THREE.Object3D(),life:1,vel:30,dir:new THREE.Vector3(1,0,0)}];rig.tracers[0].m.position.set(4.8,10,900);
 rig.airTargets={enabled:true,hitTest:()=>{phantomHits++;return {};}};
 new Function('dt', 'HOST', emitHelper+'\n'+tracerUpdate).call(rig, 0.1, HOST);
 assert.equal(rig.tracers[0].m.visible,false);assert.equal(phantomHits,0,'实际子弹更新不能先伤害山后敌机');
 HOST.theater.occluded=()=>false;HOST.groundHeightAt=()=>0;
 assert.equal(rig._terrainAdvanceBlocked(new THREE.Vector3(0,10,900),dir,2),false);
 const src=read('65-weapons.js');
 for(const [advance,hit] of [['this._terrainAdvanceBlocked(r.g.position','this.targets.hitTest(r.g.position'],['this._terrainAdvanceBlocked(t.m.position','this.airTargets.hitTest(t.m.position'],['this._terrainAdvanceBlocked(f.g.position','this.targets.hitTest(f.g.position']])assert.ok(src.indexOf(advance)<src.indexOf(hit),'实体命中前必须先结算地形');
});
check('combat_site_filter_and_resource_agl',()=>{
 const source=read('70-combat.js');
 const top=source.slice(source.indexOf('const _swEnv'),source.indexOf('// Phase 19：命中方位'));
 const samPart=source.slice(source.indexOf('function _tickSamwar'),source.indexOf('function _tickEnemyAir'));
 const resourcesPart=source.slice(source.indexOf('function _tickResources'));
 const hp=new THREE.Vector3(0,24,900);let samEnv,resourceEnv;
 const HOST={groundHeightAt:()=>10,theater:{occluded:()=>false}};
 const S={_mission:{phase:'active',variant:'standard',deployment:{home:{x:0,z:900},cruiseSpeed:36}},_pen:{},_stability:1};
 const samwar={reset(){},update(e){samEnv={...e,sites:e.sites.slice(0,e.siteN).map(x=>({...x}))};},penaltyFor:()=>({speedMul:1,yawMul:1})};
 const targets={enabled:true,passive:false,baseCenter:new THREE.Vector3(0,0,900),targets:[{alive:true,type:'barrel',pos:new THREE.Vector3(0,10,920),group:{visible:true}},{alive:true,type:'truck',hidden:true,samCapable:true,pos:new THREE.Vector3(0,10,921),group:{visible:true}}],_heliDmg:0};
 const narrative={enabled:true,strikes:[{key:'sam',alive:true,pos:{x:0,z:925},group:{visible:true,position:new THREE.Vector3(0,10,925)}}],radarAlive:()=>true};
 const resources={fuel:80,events:[],update:e=>resourceEnv={...e}};
 const scope={THREE,HOST,S,samwar,targets,narrative,resources,sortie:{motion:0},apache:{root:{position:hp}},arcade:null,damageSys:null,rig:null,fp:null,FLY:{state:'hover',alt:24,fp:false},keys:{},betty:null,toast:()=>{},applyVariantAmmo:()=>{},failMission:()=>{}};
 const api=new Function(...Object.keys(scope),top+samPart+resourcesPart+';return {_tickSamwar,_tickResources};')(...Object.values(scope));
 api._tickSamwar(0.1);assert.equal(samEnv.siteN,1);assert.equal(samEnv.sites[0].y,10.8);assert.equal(typeof samEnv.groundHeightAt,'function');
 api._tickResources(0.1);assert.equal(resourceEnv.alt,14,'不得伪造第三人称低空补给');assert.equal(resourceEnv.homeDist,0);assert.equal(resourceEnv.strength,0);
 hp.y=12;scope.FLY.alt=12;api._tickResources(0.1);assert.equal(resourceEnv.alt,2);
 HOST.theater.occluded=()=>true;api._tickSamwar(0.1);assert.equal(samEnv.siteN,0);
});
if(failures.length){console.error(failures.join('\n'));process.exitCode=1;}else console.log(JSON.stringify({passed,failed:0}));
