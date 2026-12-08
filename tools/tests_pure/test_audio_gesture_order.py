"""执行真实boot注册顺序、键位捕获和C路由，保护首次锁定的用户激活。"""
import json
from pathlib import Path
import subprocess

ROOT = next(p for p in Path(__file__).resolve().parents if (p / 'src/app/70-start.js').is_file())
SCRIPT = r'''
const fs=require('fs');
const read=p=>fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n');
const boot=read('src/app/70-start.js'),ui=read('src/app/72-uibind.js'),bindings=read('src/app/96-keybindings.js');
// 执行已恢复原顺序的真实FPView，不复制C派发或锁定请求逻辑。
const originalFP=read('src/app/46-fpview.js');
function sliceOnce(source,start,end){
 const a=source.indexOf(start);if(a<0||source.indexOf(start,a+1)!==-1)throw Error('起点不唯一: '+start);
 const b=source.indexOf(end,a);if(b<0)throw Error('终点缺失: '+end);return source.slice(a,b);
}
const bootPart=sliceOnce(boot,'  const audioKick = () => {','  appModeInit();');
const capture=sliceOnce(ui,"  addEventListener('keydown', e => {\n    if (!keyBindings) return;","  addEventListener('keyup', e => { if (keyBindings)");
const route=sliceOnce(ui,'  const VKEYS = VIEWS.map(v => v.key);',"  addEventListener('keyup', e => {\n    const action = keyBindings");
async function scenario(mode){
 let now=0,expires=5000,inBind=false;const events=[],listeners=[],toasts=[];
 const state={running:false},FLY={state:'hover',yaw:0,fp:false},hud={style:{}},status={textContent:''};
 const UI=id=>id==='fp-hud'?hud:status;
 function addEventListener(type,fn,capture=false){listeners.push({type,fn,capture:capture===true,owner:inBind?'bindUI':'boot'});}
 function removeEventListener(type,fn){const i=listeners.findIndex(x=>x.type===type&&x.fn===fn);if(i>=0)listeners.splice(i,1);}
 const active=()=>now<expires;
 const audio={ctx:null,ensureStarted(){events.push({type:'audio',at:now});if(!this.ctx){now+=8274;this.ctx={state:mode==='suspended-initial'?'suspended':'running'};}else this.ctx.state='running';},
  setMedium(m){events.push({type:'medium',value:m});}};
 const music={mode:'idle',start(){events.push({type:'music-start'});},setMode(m){events.push({type:'music-mode',value:m});this.mode=m;}};
 const HOST={sortie:{stop(){}},S:{fpSens:1},isKeyboardInputBlocked:e=>!!e.isComposing};
 new Function('HOST',bindings)(HOST);const keyBindings=HOST.makeKeyBindings({storage:{getItem(){return null},setItem(){}}});HOST.keyBindings=keyBindings;
 const FP=new Function('HOST','FLY','UI','toast','document','setTimeout','U2M',originalFP.slice(originalFP.indexOf('class FPView'))+';return FPView;')(
  HOST,FLY,UI,t=>toasts.push(t),{pointerLockElement:null},()=>{},2.27);
 const fp=Object.create(FP.prototype);Object.assign(fp,{active:false,locked:false,_plGen:0,_plAcq:null,_hide:[],_lk:{},targets:null,orbit:{enabled:true},
  _calmEye(){events.push({type:'eye',at:now});},_syncCapture(){},exit(){this.active=false;FLY.fp=false;events.push({type:'exit'});}});
 fp.canvas={requestPointerLock(){const ok=active();events.push({type:'lock',at:now,activation:ok,armed:!!fp._plAcq,active:fp.active});
  return ok?Promise.resolve():Promise.reject(Error('activation expired'));}};
 const routeFactory=new Function('HOST','keyBindings','fp','VIEWS','FLY','UI','renderKeyBindings','focusKeyBinding','clearKeyboardInput','toast','S','setRun','addEventListener',capture+route);
 HOST.bindUI=()=>{inBind=true;try{routeFactory(HOST,keyBindings,fp,[],FLY,UI,()=>{},()=>{},()=>{},t=>toasts.push(t),state,()=>{},addEventListener);}finally{inBind=false;}};
 new Function('HOST','audio','music','W','addEventListener','removeEventListener','buildViewBar',bootPart)(
  HOST,audio,music,{terrainKey:'pad'},addEventListener,removeEventListener,()=>events.push({type:'viewbar'}));
 const registration=listeners.filter(x=>x.type==='keydown').map(x=>({name:x.fn.name,owner:x.owner,capture:x.capture}));
 function dispatch(type,code,repeat=false){expires=now+5000;const key=code.startsWith('Key')?code.slice(3).toLowerCase():code;
  const e={type,code,key,repeat,isComposing:false,ctrlKey:false,altKey:false,metaKey:false,target:{tagName:'BODY'},defaultPrevented:false,
   preventDefault(){this.defaultPrevented=true;},stopImmediatePropagation(){this.stopped=true;}};
  const snapshot=listeners.filter(x=>x.type===type);for(const capturePhase of [true,false])for(const l of snapshot){if(e.stopped)break;if(l.capture===capturePhase)l.fn(e);}
  return e;
 }
 if(mode==='rebound')keyBindings.bind('fpv','KeyB');
 if(mode==='capture')keyBindings.beginCapture('fpv');
 if(mode==='consumed')keyBindings.consumeCode('KeyC');
 if(mode==='warm'){audio.ctx={state:'suspended'};}
 const event=dispatch('keydown',mode==='regular'?'F3':mode==='rebound'?'KeyB':'KeyC',mode==='consumed');
 await Promise.resolve();
 const firstEvents=events.map(x=>({...x}));const firstListeners=listeners.filter(x=>x.type==='keydown'||x.type==='pointerdown').map(x=>({type:x.type,name:x.fn.name}));
 if(mode==='resume'||mode==='suspended-initial'){
  audio.ctx.state='suspended';dispatch('keydown','F3');await Promise.resolve();
 }
 return {events,firstEvents,firstListeners,registration,prevented:event.defaultPrevented,stopped:!!event.stopped,
  active:fp.active,token:!!fp._plAcq,ctx:audio.ctx&&audio.ctx.state,toasts};
}
(async()=>{const out={};for(const mode of ['initial','rebound','regular','capture','consumed','resume','suspended-initial','warm'])out[mode]=await scenario(mode);console.log(JSON.stringify(out));})().catch(e=>{console.error(e);process.exitCode=1;});
'''


def run_source():
    result = subprocess.run(['node', '-e', SCRIPT], cwd=ROOT, capture_output=True, text=True, encoding='utf-8', timeout=20)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def test_real_boot_registers_gameplay_before_audio_and_default_c_locks_while_active():
    row = run_source()['initial']
    registered = row['registration']
    audio_index = next(i for i, item in enumerate(registered) if item['name'] == 'audioKick')
    gameplay_indices = [i for i, item in enumerate(registered) if item['owner'] == 'bindUI' and not item['capture']]
    assert gameplay_indices and max(gameplay_indices) < audio_index, registered
    lock = next(event for event in row['events'] if event['type'] == 'lock')
    assert lock['activation'] and lock['at'] == 0 and lock['armed'] and lock['active'], row
    assert row['events'].index(lock) < next(i for i, event in enumerate(row['events']) if event['type'] == 'audio'), row
    assert row['active'] and row['token'], row


def test_rebound_fpv_uses_real_physical_key_route_before_audio():
    row = run_source()['rebound']
    lock = next(event for event in row['events'] if event['type'] == 'lock')
    assert lock['activation'] and lock['at'] == 0 and row['prevented'], row
    assert sum(event['type'] == 'audio' for event in row['events']) == 1, row


def test_capture_and_consumed_repeat_isolate_gameplay_and_audio():
    data = run_source()
    for name in ['capture', 'consumed']:
        row = data[name]
        assert row['stopped'] and row['prevented'] and not row['active'], (name, row)
        assert not any(event['type'] in ['lock', 'audio'] for event in row['events']), (name, row)


def test_other_gestures_keep_audio_start_and_running_removes_both_first_listeners():
    row = run_source()['regular']
    assert not row['active'] and not any(event['type'] == 'lock' for event in row['events']), row
    assert [event['type'] for event in row['events'] if event['type'] != 'viewbar'] == ['audio', 'medium', 'music-start', 'music-mode'], row
    assert not any(item['name'] == 'audioKick' for item in row['firstListeners']), row
    assert sorted(item['type'] for item in row['firstListeners'] if item['name'] == 'resumeKick') == ['keydown', 'pointerdown'], row


def test_running_then_suspended_resumes_without_recreating_medium_or_music():
    row = run_source()['resume']
    assert [event['type'] for event in row['events'][len(row['firstEvents']):]] == ['audio'], row
    assert row['ctx'] == 'running', row


def test_initial_suspended_keeps_first_listeners_until_later_gesture_and_warm_context_works():
    data = run_source()
    row = data['suspended-initial']
    assert sorted(item['type'] for item in row['firstListeners'] if item['name'] == 'audioKick') == ['keydown', 'pointerdown'], row
    assert [event['type'] for event in row['events'][len(row['firstEvents']):]] == ['audio', 'medium', 'music-start'], row
    assert row['ctx'] == 'running', row
    warm = data['warm']
    assert next(event for event in warm['events'] if event['type'] == 'lock')['activation'], warm
