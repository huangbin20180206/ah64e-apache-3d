"""v6-g4：71–99 交互/逻辑/画质缺陷修复回归（node vm 真实求值源码，不起浏览器）。

覆盖：
1) 84-samwar 发射位在导弹飞行中被剔除后不得进入「空 site 幽灵锁定」循环；
2) 80-music 胜利回落标记不得吞掉随后开始的 battle 配乐；
3) 88-enemyvis 敌机/无人机朝向（YXZ）与坠毁触地按地形高度；
4) 79-weather 雨丝实例矩阵为斜落长条（长 1.35、近竖直、宽度轴 ⟂ 视线），风向量每帧一次；
5) 71-armory 全屏图鉴 Tab 焦点圈定；
6) 76-mobile 右摇杆升降死区 + 拖动期间矩形缓存；
7) 92-progress 不可读存档覆盖前备份；
8) 72-uibind / 73-keycard 回焦与机务面板空写守卫（源码契约）。
"""
from pathlib import Path
import json
import subprocess

ROOT = Path(__file__).resolve().parents[2]
APP = ROOT / "src" / "app"


def _node(script, module=False):
    args = ["node", "--input-type=module", "-"] if module else ["node", "-"]
    r = subprocess.run(args, input=script, text=True, encoding="utf-8", cwd=ROOT,
                       capture_output=True, timeout=60)
    assert r.returncode == 0, r.stdout + r.stderr
    return r.stdout


def test_samwar_no_ghost_lock_after_site_removed():
    out = _node(r"""
const fs=require('fs'),assert=require('assert/strict');
const HOST={}; new Function('HOST',fs.readFileSync('src/app/84-samwar.js','utf8'))(HOST);
function run(remove){
  const m=HOST.makeSamWar({seed:7});
  const all=[{id:'A',x:0,y:0.8,z:40},{id:'B',x:8,y:0.8,z:40}];
  const env={dt:0.05,aaOn:true,heli:{x:0,y:14,z:0,vx:0,vy:0,vz:0},sites:all.slice(),siteN:2,
    requireSiteValidation:true,aaRate:1,aaDmg:1};
  for(let i=0;i<4000&&m.launchN===0;i++) m.update(env);
  assert.equal(m.launchN,1,'首发必须出弹');
  assert.equal(m.phase,'launch');
  const locked=m.site.id;
  if(remove){ env.sites=all.filter(s=>s.id!==locked); env.siteN=1; }
  let ghost=0; const n0=m.launchN; const from=new Set();
  for(let k=0;k<800;k++){
    const before=m.launchN; m.update(env); m.hitPending=null;
    if((m.phase==='lock'||m.phase==='track')&&!m.site) ghost++;
    if(m.launchN>before) from.add(m.site&&m.site.id);
  }
  return {launched:m.launchN-n0, ghost, from:[...from], locked, left:env.sites.map(s=>s.id)};
}
console.log(JSON.stringify({removed:run(true), kept:run(false)}));
""")
    r = json.loads(out)
    rm = r["removed"]
    assert rm["ghost"] == 0, "发射位被剔除后不得以空 site 停留在跟踪/锁定（幽灵告警）"
    assert rm["launched"] >= 1, "剩余合法发射位应能重新建锁并出弹"
    assert rm["from"] and all(s in rm["left"] for s in rm["from"]), "后续导弹只能来自仍合法的发射位"
    assert r["kept"]["ghost"] == 0 and r["kept"]["launched"] >= 1, "对照组（发射位仍在）行为不变"


def test_samwar_no_sites_left_goes_idle():
    out = _node(r"""
const fs=require('fs');
const HOST={}; new Function('HOST',fs.readFileSync('src/app/84-samwar.js','utf8'))(HOST);
const m=HOST.makeSamWar({seed:3});
const env={dt:0.05,aaOn:true,heli:{x:0,y:14,z:0,vx:0,vy:0,vz:0},sites:[{id:'A',x:0,y:0.8,z:40}],siteN:1,
  requireSiteValidation:true};
for(let i=0;i<4000&&m.launchN===0;i++) m.update(env);
env.sites=[]; env.siteN=0;
let lockFrames=0; for(let k=0;k<600;k++){ m.update(env); m.hitPending=null; if(m.phase==='lock'||m.phase==='track') lockFrames++; }
console.log(JSON.stringify({phase:m.phase, lockFrames, launchN:m.launchN}));
""")
    r = json.loads(out)
    assert r["phase"] == "idle" and r["lockFrames"] == 0 and r["launchN"] == 1


def test_music_victory_flag_does_not_kill_new_battle():
    out = _node(r"""
const fs=require('fs');const HOST={};
globalThis.setInterval=()=>0;
new Function('HOST',fs.readFileSync('src/app/80-music.js','utf8'))(HOST);
const param=()=>({value:0,setValueAtTime(){},exponentialRampToValueAtTime(){}});
const ctx={currentTime:0,sampleRate:8000,
  createGain(){return{gain:param(),connect(x){return x||this}}},
  createOscillator(){return{frequency:param(),connect(x){return x},start(){},stop(){}}}};
const audio={ctx,musicBus:{},enabled:true,setLoopGain(){},playSample(){},_sampGain:{}};
const m=HOST.makeMusic(audio); m.start();
m.setMode('victory'); ctx.currentTime=0.5;
m.setMode('battle'); ctx.currentTime=2.5; m.update(0.016);
const a={mode:m.mode,battle:m.state().battleOn};
// 正常路径：胜利 1.6s 后仍回落 ambient
m.setMode('victory'); const t0=ctx.currentTime; ctx.currentTime=t0+2; m.update(0.016);
console.log(JSON.stringify({a, b:{mode:m.mode, victory:m.state().victory}}));
""")
    r = json.loads(out)
    assert r["a"] == {"mode": "battle", "battle": True}, "胜利后 1.6s 内开始的战斗配乐不得被回落逻辑掐掉"
    assert r["b"] == {"mode": "ambient", "victory": 0}, "胜利旋律播完仍应回落 ambient"


_ENEMYVIS_HARNESS = r"""
import fs from 'node:fs'; import vm from 'node:vm'; import assert from 'node:assert/strict';
const THREE0 = await import('data:text/javascript;base64,' + fs.readFileSync('src/three.module.min.js').toString('base64'));
const THREE = Object.assign({}, THREE0, { GLTFLoader: class { load() {} } });
const kit = () => new Proxy({}, { get: (_, k) => k === 'build' ? () => new THREE.BufferGeometry() : () => {} });
const env = { ground: 10 };
const puffs = [], booms = [];
const ctx = vm.createContext({ THREE, Math, Number, HOST: { groundHeightAt: () => env.ground },
  vcKit: kit, vcMat: () => new THREE.MeshBasicMaterial(), G_U: 4.32, DEG: Math.PI / 180, rnd: () => 0.5 });
vm.runInContext(fs.readFileSync('src/app/88-enemyvis.js', 'utf8'), ctx);
const units = [0, 1].map(i => ({ i, on: true, phase: 'attack', x: 0, y: 30, z: 0, hx: 0, hy: 0, hz: 1 }));
const ea = { units, fireEvent: null };
const fx = { _puff: (x, y, z, o) => puffs.push(o), explosion: (x, y, z, s) => booms.push({ x, y, z, s }) };
const ev = ctx.HOST.makeEnemyVis(new THREE.Scene(), ea, fx);
const fwd = new THREE.Vector3();
const dirs = [[1, -0.5, 0], [0, -0.6, -1], [-0.7, 0.4, 0.2], [0.3, -0.9, -0.3], [0, 0, -1]];
"""


def test_enemyvis_orientation_and_crash_ground():
    out = _node(_ENEMYVIS_HARNESS + r"""
let minDot = 1;
for (const [hx, hy, hz] of dirs) {
  const l = Math.hypot(hx, hy, hz); units[0].hx = hx / l; units[0].hy = hy / l; units[0].hz = hz / l;
  ev.update(1 / 60);
  const g = ev.units[0].g; g.updateMatrixWorld(true);
  fwd.set(0, 0, 1).transformDirection(g.matrixWorld);
  minDot = Math.min(minDot, fwd.x * units[0].hx + fwd.y * units[0].hy + fwd.z * units[0].hz);
}
// 无人机组同样按 YXZ 合成
const km = { active: true, n: 1, units: [{ i: 0, on: true, phase: 'dive', x: 0, y: 20, z: 0, hx: 0, hy: -0.6, hz: -0.8, spd: 20, hp: 2 }] };
ev.attachKamikaze(km);
let kzMin = 1;
for (const [hx, hy, hz] of dirs) {
  const l = Math.hypot(hx, hy, hz); Object.assign(km.units[0], { hx: hx / l, hy: hy / l, hz: hz / l });
  ev.update(1 / 60);
  const g = ev.kzUnits[0].g; g.updateMatrixWorld(true);
  fwd.set(0, 0, 1).transformDirection(g.matrixWorld);
  kzMin = Math.min(kzMin, fwd.x * hx / l + fwd.y * hy / l + fwd.z * hz / l);
}
units[1].on = false; units[1].phase = 'down';
ev._startCrash(units[1]);
let t = 0, minY = 1e9;
while (ev.crashes[1].on && t < 20) { ev.update(1 / 60); t += 1 / 60; if (ev.crashes[1].on) minY = Math.min(minY, ev.crashes[1].g.position.y); }
const fire = puffs.filter(p => p.color === 0xff5511);
console.log(JSON.stringify({ minDot, kzMin, boom: booms.filter(b => b.s === 3), minY, fireObjs: new Set(fire).size, fireN: fire.length }));
""", module=True)
    r = json.loads(out)
    assert r["minDot"] > 0.999, "敌机机身 +Z 必须指向机头向量（先偏航后俯仰）"
    assert r["kzMin"] > 0.999, "无人机俯冲时机头须真实指向飞行方向"
    assert len(r["boom"]) == 1 and abs(r["boom"][0]["y"] - 10.5) < 1e-6, "坠毁爆点贴地形（地形高 10）"
    assert r["minY"] > 10.3, "坠毁残骸不得穿入地形下方"
    assert r["fireN"] > 0 and r["fireObjs"] == 1, "火焰 puff 参数复用同一常量对象"


def test_rain_streak_matrix_and_single_windvec():
    out = _node(r"""
import fs from 'node:fs'; import vm from 'node:vm';
const THREE = await import('data:text/javascript;base64,' + fs.readFileSync('src/three.module.min.js').toString('base64'));
const ctx=vm.createContext({THREE,HOST:{},Float32Array,Math,rnd:()=>0.37,TAU:Math.PI*2,lerp:(a,b,k)=>a+(b-a)*k,
  damp:(k,dt)=>1-Math.pow(k,dt),clamp:(x,a,b)=>Math.max(a,Math.min(b,x))});
vm.runInContext(fs.readFileSync('src/app/05-config.js','utf8')+'\n'+fs.readFileSync('src/app/79-weather.js','utf8'),ctx);
let calls=0; ctx.windVec=()=>{calls++;return [1,2]};   // 覆盖 05-config 的实现以计数
const W={scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),skyMat:{uniforms:{uSand:{value:0},uLflash:{value:0},uSnow:{value:0}}}};
W.camera.position.set(3,5,-2);
const w=ctx.HOST.makeWeather(null,W,null,1);
w.setWeather('rain'); calls=0; w.update(1/60,1); const rainCalls=calls;
const a=w.rain.instanceMatrix.array, M=new THREE.Matrix4();
let minLen=9,maxLen=0,maxTilt=0,maxWV=0,finite=true;
for(let i=0;i<360;i++){
  M.fromArray(a,i*16);
  for(let j=0;j<16;j++) if(!Number.isFinite(a[i*16+j])) finite=false;
  const p0=new THREE.Vector3(0,-0.675,0).applyMatrix4(M), p1=new THREE.Vector3(0,0.675,0).applyMatrix4(M);
  const d=p1.clone().sub(p0), L=d.length(); minLen=Math.min(minLen,L); maxLen=Math.max(maxLen,L);
  maxTilt=Math.max(maxTilt,Math.acos(Math.abs(d.y)/L));
  const wv=new THREE.Vector3(0.015,0,0).applyMatrix4(M).sub(new THREE.Vector3(-0.015,0,0).applyMatrix4(M)).normalize();
  const view=new THREE.Vector3().setFromMatrixPosition(M).sub(W.camera.position).normalize();
  maxWV=Math.max(maxWV,Math.abs(wv.dot(view)));
}
w.setWeather('sand'); let sandMax=0; for(let i=0;i<5;i++){calls=0; w.update(1/60,2+i/60); sandMax=Math.max(sandMax,calls);}
console.log(JSON.stringify({rainCalls,minLen,maxLen,tiltDeg:maxTilt*180/Math.PI,maxWV,finite,sandMax,count:w.rain.count}));
""", module=True)
    r = json.loads(out)
    assert r["finite"] and r["count"] == 360
    assert abs(r["minLen"] - 1.35) < 1e-3 and abs(r["maxLen"] - 1.35) < 1e-3, "雨丝长轴应为几何全长 1.35"
    assert r["tiltDeg"] < 30, "雨丝应近竖直（仅随风斜落）"
    assert r["maxWV"] < 1e-4, "宽度轴应垂直于视线（柱面公告板，不会侧视隐身）"
    assert r["rainCalls"] == 1 and r["sandMax"] == 1, "风向量每帧只取一次"


def test_armory_tab_focus_trap():
    out = _node(r"""
const fs=require('fs'),vm=require('vm');
const handlers=[];
const mk=name=>({name,focus(){ctx.document.activeElement=this;}});
const x=mk('close'), el=mk('armory'); el.querySelector=()=>x;
const ctx=vm.createContext({HOST:{},S:{},ARMORY_ITEMS:[],document:{activeElement:null},location:{hash:''},
  addEventListener:(t,f)=>{ if(t==='keydown') handlers.push(f); }});
vm.runInContext(fs.readFileSync('src/app/71-armory.js','utf8'),ctx);
vm.runInContext('ARM.open=true; ARM.el=__el;', Object.assign(ctx,{__el:el}));
const press=(shift)=>{const e={key:'Tab',shiftKey:!!shift,prevented:false,preventDefault(){this.prevented=true},stopImmediatePropagation(){}}; handlers[0](e); return e.prevented;};
ctx.document.activeElement=el;
const seq=[]; let prevented=true;
for(let i=0;i<4;i++){ prevented=press(i%2)&&prevented; seq.push(ctx.document.activeElement.name); }
console.log(JSON.stringify({seq,prevented}));
""")
    r = json.loads(out)
    assert r["prevented"], "Tab 默认行为必须被拦截（不得离开 aria-modal 图鉴）"
    assert set(r["seq"]) <= {"close", "armory"} and r["seq"][0] == "close"


def test_mobile_altitude_deadzone_and_rect_cache():
    src = (ROOT / "tools" / "tests_pure" / "test_product_inputs.py").read_text(encoding="utf-8")
    fixture = src.split('FIXTURE = r"""', 1)[1].split('"""', 1)[0]
    out = _node(fixture + r"""
const h = harness(['76-mobile.js']), stick = h.ctx.HOST.mobileSticks, r = h.UI('mstick-r');
let rects = 0; const orig = r.getBoundingClientRect.bind(r);
r.getBoundingClientRect = () => { rects++; return orig(); };
r.dispatch('pointerdown', { pointerId: 3, clientX: 34, clientY: 34 });
const res = {};
r.dispatch('pointermove', { pointerId: 3, clientX: 68, clientY: 30 });   // 横推转向带 4px 纵向抖动
res.smallIntent = stick.state().r.altitudeIntent; res.yaw = stick.state().r.on.slice();
for (let i = 0; i < 20; i++) r.dispatch('pointermove', { pointerId: 3, clientX: 34, clientY: 34 - i });
r.dispatch('pointermove', { pointerId: 3, clientX: 34, clientY: 0 });
res.full = stick.state().r.altitudeIntent;
r.dispatch('pointermove', { pointerId: 3, clientX: 34, clientY: 68 });
res.fullDown = stick.state().r.altitudeIntent;
res.rects = rects;
r.dispatch('pointerup', { pointerId: 3 });
r.dispatch('pointerdown', { pointerId: 4, clientX: 34, clientY: 34 });
res.rectsAfterRepress = rects;
console.log(JSON.stringify(res));
""")
    r = json.loads(out)
    assert r["smallIntent"] == 0, "横推转向时的小纵向分量不得改变高度"
    assert r["yaw"] == ["d"]
    assert r["full"] == 1 and r["fullDown"] == -1, "满偏仍为 ±1"
    assert r["rects"] == 1, "一次拖动只在按下时量一次底座矩形"
    assert r["rectsAfterRepress"] == 2, "重新按下应重新测量（布局可能已变化）"


def test_progress_backs_up_unreadable_save():
    out = _node(r"""
const fs=require('fs'),vm=require('vm');
const ctx=vm.createContext({HOST:{},globalThis:{}});
const levels={byId:id=>({id,ready:true,chapter:1}),prevReady:()=>null,ready:()=>[{id:'1-1'}],bonus:()=>[],stars:()=>1,list:[{id:'1-1'}]};
vm.runInContext(fs.readFileSync('src/app/92-progress.js','utf8'),ctx);
const make=(init)=>{const v=Object.assign({},init);return {v,getItem:k=>k in v?v[k]:null,setItem:(k,x)=>{v[k]=String(x)}};};
const future=JSON.stringify({schema_version:9,levels:{'1-1':{stars:3}}});
const st=make({ah64_progress:future});
const p=ctx.HOST.makeProgress({storage:st,levels});
const msg=p.storageState().message;
p.record('1-1','A',100,{},'normal');
const bak1=st.v.ah64_progress_unreadable, main=JSON.parse(st.v.ah64_progress).schema_version;
// 再次读到坏档不覆盖既有备份
st.v.ah64_progress='{坏';
ctx.HOST.makeProgress({storage:st,levels});
// 正常档不产生备份
const ok=make({ah64_progress:JSON.stringify({schema_version:3,levels:{}})});
ctx.HOST.makeProgress({storage:ok,levels});
console.log(JSON.stringify({msg,bak1,bak2:st.v.ah64_progress_unreadable,main,okBak:'ah64_progress_unreadable' in ok.v,future}));
""")
    r = json.loads(out)
    assert r["bak1"] == r["future"], "未来版本存档在被覆盖前原样备份"
    assert r["bak2"] == r["future"], "已有备份不被后续坏档覆盖"
    assert r["main"] == 3
    assert not r["okBak"], "可读存档不写备份键"
    assert "备份" in r["msg"]


def test_ui_return_focus_and_service_sync_contracts():
    ui = (APP / "72-uibind.js").read_text(encoding="utf-8")
    assert ui.count("returnFocus(hint, UI('btn-help'))") == 2
    # active 任务时顶栏成就按钮隐藏，关闭后焦点应回到任务卡内的可见入口。
    assert ui.count("returnFocus(arcadeEl, UI('btn-arcade'))") == 1
    assert "const opener = document.body.classList.contains('mission-active')" in ui
    assert "returnFocus(arcadeEl, opener)" in ui
    assert "drawer.contains(a)" in ui
    # 机务面板 2Hz 同步：文本/禁用/标题均先比较再写
    assert "const setText = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };" in ui
    assert "if (toggle.title !== tt) toggle.title = tt;" in ui
    assert "b.cycle.textContent = s.jamBusy" not in ui
    kc = (APP / "73-keycard.js").read_text(encoding="utf-8")
    assert "_kcOpener = force ? document.activeElement : null;" in kc
    assert "o.isConnected" in kc and kc.count("_kcOpener = null;") == 2
