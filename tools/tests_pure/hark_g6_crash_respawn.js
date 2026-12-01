const fs=require('fs'),R=require('path').join(__dirname,'..','..','src','app')+'/';
class V3{constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z}set(x,y,z){this.x=x;this.y=y;this.z=z;return this}sub(v){this.x-=v.x;this.y-=v.y;this.z-=v.z;return this}length(){return Math.hypot(this.x,this.y,this.z)}normalize(){const l=this.length()||1;this.x/=l;this.y/=l;this.z/=l;return this}dot(v){return this.x*v.x+this.y*v.y+this.z*v.z}}
class Obj{constructor(){this.position=new V3();this.rotation={x:0,y:0,z:0};this.scale=new V3(1,1,1);this.quaternion={setFromUnitVectors(){return this}};this.children=[];this.visible=true}add(...c){this.children.push(...c)}traverse(f){f(this);this.children.forEach(c=>c.traverse?c.traverse(f):f(c))}translateX(d){this.position.x+=Math.cos(this.rotation.y)*d;this.position.z-=Math.sin(this.rotation.y)*d}translateZ(d){this.position.z+=d}}
const THREE={Vector3:V3,Group:Obj,Mesh:class extends Obj{},BoxGeometry:class{},MeshBasicMaterial:class{},AdditiveBlending:1,GLTFLoader:class{load(){}}};
const g={THREE,vcKit:()=>new Proxy({},{get:(t,k)=>k==='build'?()=>({}):()=>{}}),vcMat:()=>({}),DEG:Math.PI/180,G_U:4.32,rnd:Math.random,
 _swMulberry32:null};
const HOST={};
const src=fs.readFileSync(R+'84-samwar.js','utf8')+fs.readFileSync(R+'87-enemyair.js','utf8')+fs.readFileSync(R+'88-enemyvis.js','utf8');
new Function('HOST',...Object.keys(g),src)(HOST,...Object.values(g));
const ea=HOST.makeEnemyAir(); let puffs=0, booms=0;
const fx={_puff(){puffs++},explosion(){booms++}};
const scene={add(){}}; const ev=HOST.makeEnemyVis(scene,ea,fx);
const env={dt:1/60,heli:{x:0,y:-500,z:-500},stability:1,aim:null,aaRate:1,aaDmg:1,res:1}; // 玩家远离：敌机只巡逻
ea.spawn({x:0,z:22});
const step=n=>{for(let i=0;i<n;i++){ea.update(env);ev.update(env.dt);}};
step(30);
// 波次1：两架都击落（模拟制空作战）
for(const u of ea.units){ ev.hitTest({x:u.x,y:u.y,z:u.z},99,0); }
while(ea.killEvent) ea.killEvent=null;
step(30);                 // 0.5s 后 70-mission 节流判定 _airWaveCleared → spawn 下一波
ea.spawn({x:0,z:22});
puffs=0; step(60*20);    // 新一波正常巡逻 20s
const u=ea.units[1], gr=ev.units[1].g;
console.log('20s 后 crash 槽 on =',ev.crashes.map(c=>c.on));
console.log('新敌机#1 逻辑 y=',u.y.toFixed(2),' 网格 y=',gr.position.y.toFixed(2),' 网格 rotation.z(横滚)=',gr.rotation.z.toFixed(2));
console.log('20s 内从"活着的新敌机"上冒出的坠毁黑烟 puff 数 =',puffs,' 触地爆炸次数 =',booms);
step(60*200);
console.log('再 200s 后：crash on=',ev.crashes.map(c=>c.on),' 爆炸次数 =',booms,' 新敌机 on=',ea.units.map(u=>u.on));
