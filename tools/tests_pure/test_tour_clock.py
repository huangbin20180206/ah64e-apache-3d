"""执行真实tourTick/暂停/跳段源码，阻止负dt回退导览时间。"""
import json
from pathlib import Path
import subprocess

ROOT=next(p for p in Path(__file__).resolve().parents if (p/'src/app/74-tour.js').is_file())
SOURCE=ROOT/'src/app/74-tour.js'
SCRIPT=r'''
const fs=require('fs'),source=fs.readFileSync(process.argv[1],'utf8');
function setup(){
 const HOST={uiSession:{paused:false}},document={hidden:false,addEventListener(){}},orbit={tTheta:2};
 let now=5000,scheduled=0,actions=0;
 const api=new Function('HOST','document','orbit','requestAnimationFrame','performance','clearTimeout','setTimeout',
  source.slice(0,source.indexOf('// —— 自含 UI'))+';return {tour,tourTick,tourTogglePause,tourNext};')(
   HOST,document,orbit,()=>++scheduled,{now:()=>now},()=>{},()=>0);
 Object.assign(api.tour,{on:true,paused:false,t:0,last:5000,idx:0,steps:[{t:.01,fn(){actions++}}]});
 return {...api,HOST,document,orbit,now:v=>now=v,result:()=>({t:api.tour.t,last:api.tour.last,idx:api.tour.idx,
   theta:orbit.tTheta,paused:api.tour.paused,blocked:api.tour.sessionBlocked,actions,scheduled})};
}
const out={};
{
 const a=setup();a.tourTick(4000);out.stale=a.result();
}
{
 const a=setup();a.tourTick(5025);out.normal=a.result();
}
{
 const a=setup();a.tourTick(15000);out.long=a.result();
}
{
 const a=setup();a.tour.steps=[];a.tourTick(5000);out.equal=a.result();
}
{
 const a=setup();a.tour.steps=[];a.tour.t=2;a.tourTogglePause();a.tourTick(5100);out.paused=a.result();
 a.now(9000);a.tourTogglePause();a.tourTick(8900);out.staleResume=a.result();
 a.tourTick(8925);out.afterResume=a.result();
}
{
 const a=setup();a.tour.steps=[{t:3.5,fn(){}}];a.tour.paused=true;a.now(9000);a.tourNext();
 a.tourTick(8900);out.next=a.result();
}
{
 const a=setup();a.HOST.uiSession.paused=true;a.tourTick(5100);out.sessionPaused=a.result();
 a.HOST.uiSession.paused=false;a.tourTick(15000);out.sessionResume=a.result();
 a.tourTick(15025);out.sessionAdvanced=a.result();
}
console.log(JSON.stringify(out));
'''


def run_source(source=SOURCE):
    r=subprocess.run(['node','-e',SCRIPT,str(source)],cwd=ROOT,capture_output=True,text=True,encoding='utf-8',timeout=20)
    assert r.returncode==0,r.stderr
    return json.loads(r.stdout)


def test_stale_frame_cannot_reverse_time_or_cross_a_future_step():
    d=run_source()['stale']
    assert d['t']==0 and d['theta']==2 and d['actions']==0 and d['idx']==0,d
    assert d['scheduled']==1


def test_normal_clamped_and_equal_timestamp_semantics_stay_unchanged():
    d=run_source()
    assert abs(d['normal']['t']-.025)<1e-10 and d['normal']['actions']==1
    assert abs(d['normal']['theta']-(2+.025*.13))<1e-10
    assert d['long']['t']==.05 and d['long']['actions']==1
    assert d['equal']['t']==.016


def test_pause_resume_stale_frame_preserves_time_then_normal_frame_advances():
    d=run_source()
    assert d['paused']['t']==2 and d['paused']['paused'] is True
    assert d['staleResume']['t']==2 and d['staleResume']['paused'] is False,d
    assert abs(d['afterResume']['t']-2.025)<1e-10


def test_next_still_dispatches_target_step_without_negative_clock():
    d=run_source()['next']
    assert d['t']==3.5 and d['idx']==1 and d['paused'] is False,d


def test_session_resume_discards_blocked_duration_and_then_advances_normally():
    d=run_source()
    assert d['sessionPaused']['t']==0 and d['sessionPaused']['blocked'] is True
    assert d['sessionResume']['t']==0 and d['sessionResume']['blocked'] is False
    assert d['sessionAdvanced']['t']==.025 and d['sessionAdvanced']['actions']==1
