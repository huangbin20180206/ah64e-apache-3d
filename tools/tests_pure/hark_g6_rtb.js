const fs=require('fs'),R=require('path').join(__dirname,'..','..','src','app')+'/';
const HOST={}; new Function('HOST',fs.readFileSync(R+'89-resources.js','utf8'))(HOST);
// A：停在停机坪上（满足补给窗）静止 12s
let r=HOST.makeResources(); const env={dt:1/60,active:true,strength:0,homeDist:2,alt:0.5,stability:1,variant:'standard'};
const ev=[]; for(let i=0;i<12*60;i++){ r.update(env); for(const e of r.events) if(e.type==='resupplied') ev.push((i/60).toFixed(2)); r.events.length=0; }
console.log('A 停坪 12s 内 resupplied 次数 =',ev.length,'时刻(s)=',ev.join(','));
// B：低油返场——2% 油落坪开始补给
r=HOST.makeResources(); r.fuel=0.5; const out=[];
for(let i=0;i<4*60;i++){ r.update(env); for(const e of r.events) out.push((i/60).toFixed(2)+':'+e.type); r.events.length=0; }
console.log('B 0.5% 油落坪补给事件序列 =',out.filter(s=>!s.endsWith('rtbTick')).join(' '));
