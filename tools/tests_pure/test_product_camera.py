# -*- coding: utf-8 -*-
"""执行环绕控制器和公共释放源码，验证暂停、捕获和恢复边界。"""
import json
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture(scope='module')
def camera():
    script = r"""
const fs=require('fs');
class Vector3 {
  constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z});}
  clone(){return new Vector3(this.x,this.y,this.z);}
}
const HOST={uiSession:{paused:false}}, globalEvents={};
const Orbit=new Function('THREE','HOST','clamp','addEventListener','PI',
  fs.readFileSync('src/app/50-controls.js','utf8')+';return Orbit;')(
  {Vector3},HOST,(v,a,b)=>Math.max(a,Math.min(v,b)),(type,fn)=>{globalEvents[type]=fn;},Math.PI);
const handlers={}, captures=new Set(), released=[];
const dom={style:{},addEventListener(type,fn){handlers[type]=fn;},
  setPointerCapture(id){captures.add(id);},hasPointerCapture(id){return captures.has(id);},
  releasePointerCapture(id){captures.delete(id);released.push(id);handlers.lostpointercapture({pointerId:id});}};
const orbit=new Orbit({},dom), out={};
const down=(id,x=0)=>handlers.pointerdown({pointerId:id,clientX:x,clientY:0,button:0});
const move=(id,x)=>handlers.pointermove({pointerId:id,clientX:x,clientY:0});
const wheel=()=>handlers.wheel({deltaY:100,preventDefault(){}});
const snapshot=()=>({theta:orbit.tTheta,phi:orbit.tPhi,dist:orbit.tDist});
down(1);down(2,20);const initial=snapshot();
HOST.uiSession.paused=true;move(1,100);wheel();down(3);
out.pause={before:initial,after:snapshot(),pointers:orbit._ptr.size,captures:captures.size};
HOST.uiSession.paused=false;const resumed=snapshot();move(1,200);out.staleUnchanged=JSON.stringify(resumed)===JSON.stringify(snapshot());
down(4);move(4,40);out.newGesture=orbit.tTheta!==resumed.theta;
if(orbit.releaseInput)orbit.releaseInput();
out.release={public:typeof orbit.releaseInput==='function',pointers:orbit._ptr.size,last:orbit._last,pinch:orbit._pinch,captures:captures.size,released};
down(5);orbit.enabled=false;const disabled=snapshot();orbit.enabled=true;move(5,100);
out.disable={unchanged:JSON.stringify(disabled)===JSON.stringify(snapshot()),pointers:orbit._ptr.size,captures:captures.size};
if(orbit.releaseInput)orbit.releaseInput();down(6);
if(globalEvents.blur)globalEvents.blur();const blurred=snapshot();move(6,100);
out.blur={unchanged:JSON.stringify(blurred)===JSON.stringify(snapshot()),pointers:orbit._ptr.size,captures:captures.size};
if(orbit.releaseInput)orbit.releaseInput();down(7);captures.delete(7);handlers.lostpointercapture({pointerId:7});const lost=snapshot();move(7,100);
out.lost=JSON.stringify(lost)===JSON.stringify(snapshot());
if(orbit.releaseInput)orbit.releaseInput();down(8);
const bind=fs.readFileSync('src/app/72-uibind.js','utf8');
const release=bind.slice(bind.indexOf('const releaseTriggers = () => {'),bind.indexOf('HOST.releaseGameplayInput = releaseTriggers;'));
new Function('HOST','orbit','clearKeyboardInput','rig','gunBtn','rkBtn',release+';releaseTriggers();')(HOST,orbit,()=>{},null,{classList:{remove(){}}},{classList:{remove(){}}});
out.common={pointers:orbit._ptr.size,captures:captures.size};
HOST.uiSession.paused=true;const distance=orbit.tDist;orbit.zoom(1.1);out.programZoom=orbit.tDist>distance;
console.log(JSON.stringify(out));
"""
    result = subprocess.run(['node', '-e', script], cwd=ROOT, text=True,
                            capture_output=True, timeout=30)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def test_paused_pointer_and_wheel_cannot_accumulate_camera_targets(camera):
    assert camera['pause']['before'] == camera['pause']['after']
    assert camera['pause']['pointers'] == camera['pause']['captures'] == 0
    assert camera['staleUnchanged'] and camera['newGesture']


def test_release_is_reentrant_safe_and_clears_all_capture_state(camera):
    state = camera['release']
    assert state['public']
    assert state['pointers'] == state['pinch'] == state['captures'] == 0
    assert state['last'] is None
    assert {1, 2, 4}.issubset(state['released'])


def test_disabling_blur_and_capture_loss_require_a_new_gesture(camera):
    for reason in ['disable', 'blur']:
        assert camera[reason] == {'unchanged': True, 'pointers': 0, 'captures': 0}
    assert camera['lost']


def test_common_input_release_reaches_orbit_without_blocking_programmatic_zoom(camera):
    assert camera['common'] == {'pointers': 0, 'captures': 0}
    assert camera['programZoom']
