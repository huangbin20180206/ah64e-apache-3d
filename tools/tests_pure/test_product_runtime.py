# -*- coding: utf-8 -*-
"""产品运行调度、复用与恢复契约；执行源码而非复制生产算法。"""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def node(script):
    result = subprocess.run(['node', '-e', script], cwd=ROOT, text=True,
                            capture_output=True, timeout=30)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def test_night_fast_reuses_and_public_snapshots_stay_isolated():
    data = node(r"""
const fs=require('fs'), HOST={};
new Function('HOST',fs.readFileSync('src/app/94-nightvision.js','utf8'))(HOST);
const n=HOST.makeNightVision(); n.setMode('whitehot');
const a={ref:{id:1},temp:72,dist:10,cover:0,facing:1}, b={ref:{id:2},temp:37,dist:10,cover:0,facing:1};
const ctx={targets:[a,b],ambient:.4,rain:0,fog:0};
const fast=n.updateFast(.1,ctx), first=fast[0], desc=n._desc;
const snap=n.update(.1,ctx), state=n.state(), actual=state.hot[0].heat;
snap[0].heat=-99; snap.length=0; state.hot[0].heat=-100; state.hot.length=0;
const next=n.updateFast(.1,ctx);
const sameEntry=first===next[0];
const isolated=n.state().hot[0].heat===actual;
b.cover=1; const covered=n.updateFast(.1,ctx).length;
ctx.targets=[]; const gone=n.updateFast(.1,ctx).length;
n.setMode('off');
console.log(JSON.stringify({sameTable:fast===next,sameEntry,
  entryReused:n._hotPool.length===0, sameDesc:n._desc===desc, isolated,covered,gone,off:n.state().n}));
""")
    assert data['sameTable'] and data['sameEntry'] and data['sameDesc'] and data['isolated']
    assert data['covered'] == 1 and data['gone'] == data['off'] == 0


def test_material_cache_rebuilds_on_model_and_material_changes_and_restores():
    data = node(r"""
const fs=require('fs'), HOST={};
const api=new Function('HOST',fs.readFileSync('src/app/70-nightops.js','utf8')+';return {_flirHeat,_flirRestore,NIGHT};')(HOST);
let traversals=0;
function mat(hex){return {userData:{},emissive:{hex,getHex(){return this.hex},setRGB(){this.hex=0xffffff},setHex(h){this.hex=h}},emissiveIntensity:.2,emissiveMap:{tag:hex}};}
function mesh(m){return {isMesh:true,material:m,children:[]};}
const m1=mat(0x123456), m2=mat(0x234567), m3=mat(0x345678);
const root={children:[mesh(m1)], traverse(fn){traversals++; const walk=o=>{fn(o);for(const c of o.children)walk(c)};walk(this)}};
const seen=new Set(), heat=()=>{seen.clear();api._flirHeat(root,1.4,seen);api._flirRestore(seen)};
heat();heat();const stable=traversals;
root.children[0]=mesh([m2]);heat();
const oldRestored=m1.emissive.getHex()===0x123456 && m1.emissiveMap.tag===0x123456;
root.children[0].material[0]=m3;heat();
const arrayRestored=m2.emissive.getHex()===0x234567 && m2.emissiveMap.tag===0x234567;
m3.emissive.setHex(0xff0000);api._flirRestore();
console.log(JSON.stringify({stable,traversals,oldRestored,arrayRestored,hitPreserved:m3.emissive.getHex()===0xff0000,mapRestored:m3.emissiveMap.tag===0x345678,empty:api.NIGHT.mats.size===0}));
""")
    assert data['stable'] == 1 and data['traversals'] == 3
    assert all(data[key] for key in ['oldRestored', 'arrayRestored', 'hitPreserved', 'mapRestored', 'empty'])


def test_wall_clock_fps_uses_unclamped_intervals_and_menu_never_downgrades():
    data = node(r"""
const fs=require('fs'), source=fs.readFileSync('src/app/70-hud.js','utf8');
const S={app:'play',quality:1,_qCool:0}, elems={}, changes=[];
const UI=id=>elems[id]||(elems[id]={});
const api=new Function('S','THREE','UI','applyQuality','toast',source+';return {_tickRenderFps,_resetRenderTiming};')(S,{Vector3:class{}},UI,q=>{S.quality=q;changes.push(q)},()=>{});
api._tickRenderFps(null); const zero=S._fa||0;
for(let i=0;i<20;i++)api._tickRenderFps(.1);
const slowFps=elems['hud-fps'].textContent, lowered=S.quality;
S.app='menu';S.quality=1;S._qCool=0;
for(let i=0;i<70;i++)api._tickRenderFps(1/30);
const menuQuality=S.quality;
api._resetRenderTiming();
console.log(JSON.stringify({zero,slowFps,lowered,menuQuality,changes,reset:[S._fa,S._ft,S._slow,S._up]}));
""")
    assert data['zero'] == 0 and data['slowFps'] == '10'
    assert data['lowered'] == .75 and data['changes'] == [.75]
    assert data['menuQuality'] == 1 and data['reset'] == [0, 0, 0, 0]


def test_loop_menu_pause_background_and_diagnostic_step_are_independent():
    data = node(r"""
const fs=require('fs'), HOST={uiSession:{paused:true}}, S={time:0,app:'menu'}, document={hidden:false,addEventListener(){}};
let epoch=0;const samples=[];
const source=fs.readFileSync('src/app/70-loop.js','utf8');
const api=new Function('HOST','S','document','performance','requestAnimationFrame','_cvSeg','_ctxLost','_resetRenderTiming','samples',source+`;
 const original=_frame;_frame=(dt,render,wall)=>{samples.push({dt,render,wall});S.time+=dt};
 return {loop,stepFrames,original,clock};`)(HOST,S,document,{now:()=>epoch},()=>{},[],false,()=>{},samples);
const pausedStep=api.stepFrames(10);api.original(.05,false);const pausedTime=S.time;
HOST.uiSession.paused=false;
for(let i=1;i<=60;i++){epoch=i*1000/60;api.loop()}
const menuFrames=samples.length;S.app='play';epoch+=100;api.loop();const delayed=samples.at(-1);
document.hidden=true;epoch+=10000;api.loop();const before=samples.length;
document.hidden=false;epoch+=10000;api.loop();const afterResume=samples.length;
epoch+=1000/60;api.loop();const resumed=samples.at(-1);
const advanced=api.stepFrames(.2);const diagnostic=samples.at(-1);
console.log(JSON.stringify({pausedStep,pausedTime,menuFrames,delayed,before,afterResume,resumed,advanced,diagnostic}));
""")
    assert data['pausedStep'] == data['pausedTime'] == 0
    assert 29 <= data['menuFrames'] <= 30
    assert data['delayed']['dt'] == .05 and abs(data['delayed']['wall'] - .1) < 1e-8
    assert data['before'] == data['afterResume']
    assert abs(data['resumed']['dt'] - 1 / 60) < 1e-8
    assert abs(data['advanced'] - .2) < 1e-8
    assert data['diagnostic']['render'] is False and 'wall' not in data['diagnostic']


def test_fpv_readouts_write_only_when_values_change():
    data = node(r"""
const fs=require('fs'), source=fs.readFileSync('src/app/46-fpview.js','utf8');
let textWrites=0,colorWrites=0;const element={style:{}};
Object.defineProperty(element,'textContent',{set(){textWrites++}});
Object.defineProperty(element.style,'color',{set(){colorWrites++}});
const FP=new Function('UI',source.slice(source.indexOf('class FPView'))+';return FPView;')(()=>element);
const fp=Object.create(FP.prototype);fp._hudValues={};
fp._writeReadout('fp-am','200','');fp._writeReadout('fp-am','200','');
const unchanged=[textWrites,colorWrites];
fp._writeReadout('fp-am','199','var(--warn)');
console.log(JSON.stringify({unchanged,changed:[textWrites,colorWrites]}));
""")
    assert data == {'unchanged': [1, 1], 'changed': [2, 2]}


def test_pause_blocks_all_gameplay_input_sources():
    data = node(r"""
const fs=require('fs'), source=fs.readFileSync('src/app/46-fpview.js','utf8');
const HOST={makeHeldInputs:()=>({state:{}}),S:{},uiSession:{paused:false}};
new Function('HOST',source.slice(0,source.indexOf("addEventListener('keydown'")))(HOST);
const active=HOST.isGameplayInputBlocked();HOST.uiSession.paused=true;
const paused=HOST.isGameplayInputBlocked(), keyboard=HOST.isKeyboardInputBlocked({target:{tagName:'BODY'}});
HOST.uiSession.paused=false;const resumed=HOST.isGameplayInputBlocked();
console.log(JSON.stringify({active,paused,keyboard,resumed}));
""")
    assert data == {'active': False, 'paused': True, 'keyboard': True, 'resumed': False}


SEQUENCE_HARNESS = r"""
const fs=require('fs'),vm=require('vm');
function sequence(file,stateName,tickName){
  const events={},docEvents={},canvasEvents={};let epoch=1000,rafs=0;
  const element=()=>({style:{},dataset:{},children:[],classList:{add(){},remove(){},toggle(){},contains(){return false}},
    appendChild(e){this.children.push(e)},append(...es){this.children.push(...es)},
    addEventListener(){},setAttribute(){},querySelector(){return null},querySelectorAll(){return []}});
  const canvas=element();canvas.addEventListener=(name,fn)=>(canvasEvents[name]||=[]).push(fn);
  class Vec {constructor(x=0,y=0,z=0){this.set(x,y,z)}set(x,y,z){Object.assign(this,{x,y,z});return this}
    copy(v){return this.set(v.x,v.y,v.z)}lerp(v,k){this.x+=(v.x-this.x)*k;this.y+=(v.y-this.y)*k;this.z+=(v.z-this.z)*k;return this}}
  const context={HOST:{uiSession:{paused:false},camSeq:{owner:'owned',release(){throw Error('camera released while frozen')}}},
    S:{mode:'show',app:'play'},FLY:{x:0,z:0,alt:1,yaw:0,pitch:0,roll:0,state:'hover',auto:true},
    orbit:{tTarget:new Vec(),target:new Vec(),tTheta:0,theta:0,tPhi:1,phi:1,tDist:12,dist:12},
    apache:{root:{position:new Vec()}},BASE_C:{z:0},ROUTES:[],targets:{},THREE:{Vector3:Vec},
    document:{hidden:false,body:element(),head:element(),createElement:element,getElementById:()=>null,
      querySelector:selector=>selector==='canvas'?canvas:null,querySelectorAll:()=>[],addEventListener:(name,fn)=>(docEvents[name]||=[]).push(fn)},
    performance:{now:()=>epoch},location:{search:'?nocine=1'},localStorage:{getItem:()=>1},window:{},
    addEventListener:(name,fn)=>(events[name]||=[]).push(fn),
    requestAnimationFrame:()=>++rafs,cancelAnimationFrame(){},setInterval:()=>0,clearInterval(){},setTimeout:()=>0,clearTimeout(){},
    UI:()=>null,toast(){},setView(){},clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),lerp:(a,b,k)=>a+(b-a)*k,
    shortestAngle:(a,b)=>b-a,easeInOut:x=>x,smoothstep:x=>x,
    routeSample:(r,t)=>({x:t,z:2*t,alt:10}),routeVel:()=>({vx:1,vz:2,vy:0}),routeShot:()=>[0,'side',{}],
    cineChrome(){},tourCap(){},tourKey(){},console};
  vm.createContext(context);vm.runInContext(fs.readFileSync('src/app/'+file,'utf8'),context);
  const run=script=>vm.runInContext(script,context),state=run(stateName);
  Object.assign(state,{on:true,t:0,last:1000,sessionBlocked:false});
  if(stateName==='tour')Object.assign(state,{idx:0,steps:[],paused:false});
  if(stateName==='route')Object.assign(state,{r:{start:'air',dur:100,caps:[]},ev:[],evI:0,capI:0,pitch:0});
  if(stateName==='cutscene')Object.assign(state,{step:'transit',transitT:0,transitDur:4.6,basePos:{x:0,z:0,alt:1,yaw:0},ingressPos:{x:50,z:50,alt:14}});
  const dispatch=(type,e)=>{for(const fn of [...events[type]||[],...canvasEvents[type]||[]]){fn(e);if(e.stopped)break}};
  return {context,state,run,tick:ts=>run(tickName+'('+ts+')'),setEpoch:ts=>epoch=ts,
    snapshot:()=>JSON.stringify([state.t,state.idx,state.targetT,state.transitT,context.FLY,context.orbit]),
    visibility:()=>{for(const fn of docEvents.visibilitychange||[])fn()},dispatch,
    input:type=>{const e={key:'Tab',code:'Tab',preventDefault(){throw Error('paused input consumed')},stopImmediatePropagation(){throw Error('paused input consumed')}};
      dispatch(type,e)}};
}
const sequences=[['74-tour.js','tour','tourTick'],['75-routes.js','route','routeTick'],
  ['78-cinematic.js','cinema','cineTick'],['82-cutscene.js','cutscene','cutTick']];
"""


def test_independent_sequences_freeze_session_time_positions_and_camera():
    data = node(SEQUENCE_HARNESS + r"""
const results=sequences.map(args=>{const a=sequence(...args);a.tick(1016);const before=a.snapshot();
  a.context.HOST.uiSession.paused=true;a.tick(1032);a.tick(9000);const blocked=a.snapshot();
  a.context.HOST.uiSession.paused=false;a.tick(10000);const first=a.snapshot();a.tick(10016);
  return {name:args[1],frozen:before===blocked,first:blocked===first,delta:a.state.t-JSON.parse(first)[0],owner:a.context.HOST.camSeq.owner};});
console.log(JSON.stringify(results));
""")
    for result in data:
        assert result['frozen'] and result['first'], result
        assert abs(result['delta'] - .016) < 1e-8 and result['owner'] == 'owned', result


def test_first_keycard_reading_freezes_cutscene_and_discards_resume_gap():
    data = node(SEQUENCE_HARNESS + r"""
const results=['tour','prompt','transit'].map(step=>{
  const a=sequence('82-cutscene.js','cutscene','cutTick');
  Object.assign(a.state,{step,targetDur:2.4,targetT:2.39,tourIdx:0,
    tourInfo:{list:[{pos:[1,2,3],title:'target'}]}});
  let reading=true;a.context.HOST.keycardOpen=()=>reading;
  const before=a.snapshot();a.tick(1032);a.tick(121000);
  const frozen=a.snapshot()===before && a.state.step===step;
  reading=false;a.tick(181000);const first=a.snapshot()===before;
  a.tick(181016);
  return {step,frozen,first,delta:a.state.t,advanced:a.snapshot()!==before};
});
console.log(JSON.stringify(results));
""")
    for result in data:
        assert result['frozen'] and result['first'], result
        assert result['advanced'] and abs(result['delta'] - .016) < 1e-8, result


def test_keycard_layer_covers_briefing_tour_and_confirmation():
    data = node(r"""
const fs=require('fs'),vm=require('vm');let css='';
const ctx={HOST:{},addEventListener(){},document:{getElementById(){return null},
  createElement(){return {}},head:{appendChild(el){css=el.textContent}}}};
vm.createContext(ctx);vm.runInContext(fs.readFileSync('src/app/73-keycard.js','utf8'),ctx);
vm.runInContext('_kcCss()',ctx);
// A6：键位说明卡样式迁入 product.css 静态表
css=fs.readFileSync('src/styles/product.css','utf8');
const template=fs.readFileSync('src/template.html','utf8');
const layer=(text,selector)=>Number(text.match(new RegExp(selector+'\\s*\\{[^}]*z-index:\\s*(\\d+)'))[1]);
console.log(JSON.stringify({card:layer(css,'#keycard'),tour:layer(template,'#briefing-tour'),prompt:layer(template,'#briefing-modal')}));
""")
    assert data['card'] > max(data['tour'], data['prompt']), data


def test_hidden_sequences_discard_resume_frame_even_without_hidden_raf():
    data = node(SEQUENCE_HARNESS + r"""
const results=sequences.map(args=>{const a=sequence(...args);a.tick(1016);const before=a.snapshot();
  a.context.document.hidden=true;a.setEpoch(1032);a.visibility();
  a.context.document.hidden=false;a.tick(60000);const first=a.snapshot();a.tick(60016);
  const resumed=a.state.t-JSON.parse(first)[0];a.context.document.hidden=true;const active=a.snapshot();
  a.tick(60032);a.tick(90000);const hidden=a.snapshot();
  return {name:args[1],first:before===first,resumed,frozen:active===hidden};});
console.log(JSON.stringify(results));
""")
    for result in data:
        assert result['first'] and result['frozen'], result
        assert abs(result['resumed'] - .016) < 1e-8, result


def test_sequence_capture_handlers_yield_paused_keyboard_and_pointer_input():
    data = node(SEQUENCE_HARNESS + r"""
const results=sequences.map(args=>{const a=sequence(...args);a.context.HOST.uiSession.paused=true;
  a.input('keydown');a.input('pointerdown');return {name:args[1],on:a.state.on};});
console.log(JSON.stringify(results));
""")
    assert all(result['on'] for result in data), data


def test_route_manual_steps_respect_session_pause_and_keep_explicit_step_semantics():
    data = node(SEQUENCE_HARNESS + r"""
const a=sequence('75-routes.js','route','routeTick');a.state.manual=true;
a.tick(1016);const manual=a.state.t;a.run('HOST.routeStep(.2)');const stepped=a.state.t;
a.context.HOST.uiSession.paused=true;const before=a.snapshot();a.run('HOST.routeStep(10)');
const frozen=a.snapshot()===before;a.context.HOST.uiSession.paused=false;
a.context.document.hidden=true;a.run('HOST.routeStep(.3)');
console.log(JSON.stringify({manual,stepped,frozen,resumed:a.state.t}));
""")
    assert data == {'manual': 0, 'stepped': .2, 'frozen': True, 'resumed': .5}


def test_session_resume_preserves_tour_and_briefing_independent_pause():
    data = node(SEQUENCE_HARNESS + r"""
const a=sequence('74-tour.js','tour','tourTick');a.state.paused=true;
a.context.HOST.uiSession.paused=true;a.tick(2000);a.context.HOST.uiSession.paused=false;
a.tick(3000);a.tick(3016);const tour={paused:a.state.paused,t:a.state.t,theta:a.context.orbit.tTheta};
a.run('tourTogglePause()');a.tick(3032);tour.resumed=a.state.t>0;
const b=sequence('82-cutscene.js','cutscene','cutTick');
Object.assign(b.state,{step:'tour',tourPaused:true,targetT:.4,tourIdx:0,tourInfo:{list:[{pos:[1,2,3],title:'target'}]}});
b.context.HOST.uiSession.paused=true;b.tick(2000);b.context.HOST.uiSession.paused=false;b.tick(3000);b.tick(3016);
console.log(JSON.stringify({tour,briefing:{paused:b.state.tourPaused,targetT:b.state.targetT,t:b.state.t,theta:b.context.orbit.tTheta}}));
""")
    assert data['tour'] == {'paused': True, 't': 0, 'theta': 0, 'resumed': True}
    assert data['briefing']['paused'] and data['briefing']['targetT'] == .4
    assert data['briefing']['t'] > 0 and data['briefing']['theta'] > 0


def test_escape_exits_sequence_once_without_reaching_pause_listener():
    data = node(SEQUENCE_HARNESS + r"""
const results=sequences.slice(0,2).map(args=>{const a=sequence(...args);let downstream=0;
  a.context.addEventListener('keydown',()=>downstream++);
  const e={key:'Escape',code:'Escape',preventDefault(){this.prevented=true},stopImmediatePropagation(){this.stopped=true}};
  a.dispatch('keydown',e);return {name:args[1],on:a.state.on,downstream,prevented:!!e.prevented,stopped:!!e.stopped};});
console.log(JSON.stringify(results));
""")
    for result in data:
        assert not result['on'] and result['downstream'] == 0, result
        assert result['prevented'] and result['stopped'], result


def test_sequence_escape_yields_to_key_binding_capture_and_inactive_routes():
    data = node(SEQUENCE_HARNESS + r"""
const results=sequences.slice(0,2).map(args=>{const a=sequence(...args);let downstream=0;
  a.context.HOST.keyBindings={isCapturing:()=>true};a.context.addEventListener('keydown',()=>downstream++);
  const event=()=>({key:'Escape',code:'Escape',preventDefault(){this.prevented=true},stopImmediatePropagation(){this.stopped=true}});
  const capture=event();a.dispatch('keydown',capture);const kept=a.state.on;
  a.context.HOST.keyBindings.isCapturing=()=>false;a.state.on=false;const idle=event();a.dispatch('keydown',idle);
  return {name:args[1],kept,downstream,captureStopped:!!capture.stopped,idleStopped:!!idle.stopped};});
console.log(JSON.stringify(results));
""")
    for result in data:
        assert result['kept'] and result['downstream'] == 2, result
        assert not result['captureStopped'] and not result['idleStopped'], result


def test_pause_mousemove_is_blocked_and_input_release_clears_cursor_only():
    data = node(r"""
const fs=require('fs'),source=fs.readFileSync('src/app/72-uibind.js','utf8');
const HOST={uiSession:{paused:true},clearFPKeys(){},isGameplayInputBlocked(){return this.uiSession.paused}};
const fp={active:true,pitchKeys:1,cursor:{on:true,x:.3,y:.4},vYaw:.7,vPitch:.2,mouseCalls:0,mouse(){this.mouseCalls++}};
const document={pointerLockElement:null},canvas={getBoundingClientRect:()=>({left:0,top:0,width:1000,height:800})};
const clear=source.slice(source.indexOf('  const clearKeyboardInput ='),source.indexOf("  addEventListener('focusin'"));
const release=new Function('HOST','fp','gamepad','rig',clear+';return clearKeyboardInput;')(HOST,fp,null,null);
release();const released={on:fp.cursor.on,pitchKeys:fp.pitchKeys,vYaw:fp.vYaw,vPitch:fp.vPitch};
const start=source.indexOf("  addEventListener('mousemove',");
const handler=source.slice(start,source.indexOf("  canvas.addEventListener('mouseleave'",start));
let mousemove;new Function('addEventListener','HOST','fp','document','canvas',handler)((name,fn)=>mousemove=fn,HOST,fp,document,canvas);
mousemove({clientX:900,clientY:700});const pausedCursor={...fp.cursor};
document.pointerLockElement=canvas;mousemove({movementX:20,movementY:10});const pausedMouseCalls=fp.mouseCalls;
HOST.uiSession.paused=false;mousemove({movementX:20,movementY:10});
document.pointerLockElement=null;mousemove({clientX:900,clientY:700});
console.log(JSON.stringify({released,pausedCursor,pausedMouseCalls,resumedMouseCalls:fp.mouseCalls,resumedCursor:fp.cursor}));
""")
    assert data['released'] == {'on': False, 'pitchKeys': 0, 'vYaw': .7, 'vPitch': .2}
    assert data['pausedCursor'] == {'on': False, 'x': .3, 'y': .4}
    assert data['pausedMouseCalls'] == 0 and data['resumedMouseCalls'] == 1
    assert data['resumedCursor'] == {'on': True, 'x': .8, 'y': .75}


def test_menu_cancels_sequences_via_their_own_exit_and_releases_camera():
    data = node(SEQUENCE_HARNESS + r"""
const results=sequences.map(args=>{const a=sequence(...args);
  Object.assign(a.context,{progress:null,recommendedLevel:()=>null,hideLevelMap(){},fp:{active:false},labelInfo:null,history:{replaceState(){}}});
  a.context.location.hash='#show';a.context.location.pathname='/';
  const owner=args[1]==='cinema'?'cinematic':args[1]==='cutscene'?'cutscene':null;
  a.context.HOST.camSeq.owner=owner;let released=0;
  a.context.HOST.camSeq.release=function(key){if(this.owner===key){this.owner=null;released++}};
  a.context.HOST.setPlayMode=key=>a.context.S.mode=key;
  a.run(fs.readFileSync('src/app/70-appmode.js','utf8'));a.run("appState.mode='show'");
  a.tick(1016);a.run("setAppMode('menu')");const menu=a.snapshot();
  a.tick(5000);const frozen=menu===a.snapshot();
  return {name:args[1],on:a.state.on,app:a.context.S.app,frozen,owner:a.context.HOST.camSeq.owner,released};});
console.log(JSON.stringify(results));
""")
    for result in data:
        assert not result['on'] and result['app'] == 'menu' and result['frozen'], result
        assert result['owner'] is None, result
        assert result['released'] == (1 if result['name'] in ['cinema', 'cutscene'] else 0), result


def test_main_loop_discards_return_frame_when_hidden_page_never_received_raf():
    data = node(r"""
const fs=require('fs'),HOST={uiSession:{paused:false}},S={time:0,app:'show'},listeners={};
const document={hidden:false,addEventListener:(name,fn)=>(listeners[name]||=[]).push(fn)};
let epoch=0;const samples=[];
const api=new Function('HOST','S','document','performance','requestAnimationFrame','_cvSeg','_ctxLost','_resetRenderTiming','samples',
  fs.readFileSync('src/app/70-loop.js','utf8')+`;
  _frame=(dt)=>{samples.push(dt);S.time+=dt};return {loop,stepFrames,clock};`)(HOST,S,document,{now:()=>epoch},()=>{},[],false,()=>{},samples);
epoch=16;api.loop();document.hidden=true;epoch=32;for(const fn of listeners.visibilitychange||[])fn();
document.hidden=false;epoch=60000;api.loop();const first=[...samples];
epoch=60016;api.loop();const after=[...samples];
document.hidden=true;const manual=api.stepFrames(.2);
HOST.uiSession.paused=true;const paused=api.stepFrames(.2);
console.log(JSON.stringify({first,after,manual,paused}));
""")
    assert data['first'] == [.016]
    assert len(data['after']) == 2 and abs(data['after'][1] - .016) < 1e-8
    assert abs(data['manual'] - .2) < 1e-8 and data['paused'] == 0


def test_session_escape_preserves_training_skip_then_opens_pause_normally():
    data = node(r"""
const fs=require('fs'),listeners=[],pause={hidden:true},S={app:'show',_train:1};
const HOST={S,camSeq:{active:null},dialogs:{top:()=>null,open(){},close(){}},notifications:{subscribe(){}}};
const UI=id=>id==='pause-dialog'?pause:null,document={body:{classList:{toggle(){}}},querySelector:()=>null,addEventListener(){}};
const session=new Function('HOST','UI','document','getComputedStyle','MutationObserver','addEventListener','queueMicrotask',
  fs.readFileSync('src/app/70-sessionui.js','utf8')+';return sessionUI;')(HOST,UI,document,()=>({display:'block',visibility:'visible'}),
  class{observe(){}},(name,fn)=>{if(name==='keydown')listeners.push(fn)},fn=>fn());
const event=()=>({key:'Escape',code:'Escape',repeat:false,preventDefault(){this.defaultPrevented=true},stopImmediatePropagation(){this.stopped=true}});
const training=event();for(const fn of listeners)fn(training);const pausedDuringTraining=session.paused;
const source=fs.readFileSync('src/app/72-uibind.js','utf8');
const start=source.indexOf("    if (k === 'Escape') {");const end=source.indexOf("    if (k === ' ')",start);
if(!training.stopped)new Function('S','hint','arcadeEl','k',source.slice(start,end))(S,null,null,'Escape');
const normal=event();for(const fn of listeners)fn(normal);
console.log(JSON.stringify({trainingStopped:!!training.stopped,pausedDuringTraining,train:S._train,normalStopped:!!normal.stopped,normalPaused:session.paused}));
""")
    assert data == {'trainingStopped': False, 'pausedDuringTraining': False, 'train': 0,
                    'normalStopped': True, 'normalPaused': True}


def test_photo_escape_is_consumed_before_session_pause_listener():
    data = node(r"""
const fs=require('fs'),listeners=[],pause={hidden:true},S={app:'show',_photo:true};
const HOST={S,camSeq:{active:null},dialogs:{top:()=>null,open(){},close(){}},notifications:{subscribe(){}}};
const element=()=>({style:{},classList:{toggle(){}},addEventListener(){}});
const document={body:{appendChild(){},classList:{toggle(){}}},createElement:element,
  getElementById:()=>null,querySelector:()=>null,addEventListener(){}};
const listen=(name,fn)=>{if(name==='keydown')listeners.push(fn)};
const source=fs.readFileSync('src/app/75-routes.js','utf8');
new Function('S','HOST','document','route','routeBars','addEventListener',
  source.slice(source.indexOf("  const px = document.createElement('button');"),source.indexOf('  // —— P4d'))
)(S,HOST,document,{on:false},()=>{},listen);
new Function('HOST','UI','document','getComputedStyle','MutationObserver','addEventListener','queueMicrotask',
  fs.readFileSync('src/app/70-sessionui.js','utf8')
)(HOST,id=>id==='pause-dialog'?pause:null,document,()=>({display:'block',visibility:'visible'}),class{observe(){}},listen,fn=>fn());
const press=()=>{const e={key:'Escape',code:'Escape',preventDefault(){this.defaultPrevented=true},stopImmediatePropagation(){this.stopped=true}};
  for(const fn of listeners){fn(e);if(e.stopped)break;}return e;};
const exit=press(),first={photo:S._photo,paused:HOST.uiSession.paused,hidden:pause.hidden,
  stopped:!!exit.stopped,prevented:!!exit.defaultPrevented};
press();console.log(JSON.stringify({first,nextPaused:HOST.uiSession.paused}));
""")
    assert data == {'first': {'photo': False, 'paused': False, 'hidden': True,
                              'stopped': True, 'prevented': True}, 'nextPaused': True}


def test_next_level_shortcut_obeys_dialog_and_existing_input_isolation():
    data = node(r"""
const fs=require('fs'),listeners=[],S={app:'play',_mission:{phase:'done'}};
let dialog=null,capturing=false,calls=0;
const HOST={S,uiSession:{paused:false},appMode:{mode:'play',mapOpen:false},
  keyBindings:{isCapturing:()=>capturing},dialogs:{top:()=>dialog}};
const guards=fs.readFileSync('src/app/46-fpview.js','utf8');
new Function('HOST',guards.slice(guards.indexOf('HOST.isGameplayInputBlocked ='),guards.indexOf("addEventListener('keydown'")))(HOST);
const playState={mapOpen:false,next:'2-2'};
const binding=fs.readFileSync('src/app/70-play.js','utf8').split('function bindPlayUI() {')[1];
new Function('UI','HOST','S','playState','progress','startLevel','showLevelMap','addEventListener','closeSaveModal','hideLevelMap',
  'function bindPlayUI(){'+binding+';bindPlayUI();'
)(()=>null,HOST,S,playState,{},()=>calls++,()=>{},(name,fn)=>listeners.push(fn),()=>{},()=>{});
const press=extra=>{const before=calls,e=Object.assign({key:'n',target:{tagName:'BUTTON'},
  preventDefault(){this.prevented=true},stopImmediatePropagation(){this.stopped=true}},extra);
  for(const fn of listeners){fn(e);if(e.stopped)break;}return{calls:calls-before,prevented:!!e.prevented,stopped:!!e.stopped};};
const out={normal:press(),uppercase:press({key:'N'})};
HOST.uiSession.paused=true;out.paused=press();HOST.uiSession.paused=false;
dialog={};out.dialog=press();dialog=null;HOST.appMode.mode='menu';out.menu=press();HOST.appMode.mode='play';
HOST.appMode.mapOpen=true;out.map=press();HOST.appMode.mapOpen=false;
S.armoryOpen=true;out.armory=press();S.armoryOpen=false;capturing=true;out.capturing=press();capturing=false;
for(const name of ['isComposing','ctrlKey','metaKey','altKey'])out[name]=press({[name]:true});
out.editing=press({target:{tagName:'TEXTAREA'}});S._mission.phase='active';out.active=press();
S._mission.phase='done';out.resumed=press();console.log(JSON.stringify(out));
""")
    for name in ['normal', 'uppercase', 'resumed']:
        assert data[name] == {'calls': 1, 'prevented': True, 'stopped': True}, (name, data[name])
    for name in ['paused', 'dialog', 'menu', 'map', 'armory', 'capturing',
                 'isComposing', 'ctrlKey', 'metaKey', 'altKey', 'editing', 'active']:
        assert data[name] == {'calls': 0, 'prevented': False, 'stopped': False}, (name, data[name])
