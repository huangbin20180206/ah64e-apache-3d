"""执行真实浏览器夹具helper及toast源码，回归异步就绪与生命周期。"""
import ast
import json
from pathlib import Path
import subprocess
from types import SimpleNamespace

import pytest

ROOT = Path(__file__).resolve().parents[2]


def helpers(name, *names):
    path = ROOT / 'tools/tests' / name
    tree = ast.parse(path.read_text(encoding='utf-8'))
    nodes = [n for n in tree.body if
             isinstance(n, ast.FunctionDef) and n.name in names or
             isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id == 'RECTS' for t in n.targets)]
    scope = {'json': json}
    exec(compile(ast.Module(body=nodes, type_ignores=[]), str(path), 'exec'), scope)
    for name in names:
        assert name in scope, '缺少真实有界同次快照helper: ' + name
    return scope


def node(script):
    result = subprocess.run(['node', '-e', script], cwd=ROOT, capture_output=True,
                            text=True, encoding='utf-8', timeout=20)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


class Page:
    def __init__(self, fail=False):
        self.fail, self.disposed, self.reads = fail, False, 0
        self.cancels = 0
        self.error = TimeoutError('原状态仍未就绪')
        self.value = {'original': '同次原状态'}

    def wait_for_function(self, predicate, timeout):
        self.predicate, self.timeout = predicate, timeout
        if self.fail:
            raise self.error
        return self

    def json_value(self):
        return self.value

    def dispose(self):
        self.disposed = True

    def evaluate(self, expression):
        # 清理调用不读取状态，单独记账，防止把finally误当重复取样。
        if '__m10.cancel' in expression:
            self.cancels += 1
            return None
        self.reads += 1
        assert self.fail, '成功后不得重新取样'
        return {'n': 17, 'done': False, 'remaining': '原目标状态'}


@pytest.mark.parametrize('name', ['test_tour.py', 'test_mission.py'])
def test_original_condition_wait_returns_same_snapshot_and_releases_handle(name):
    api, page = helpers(name, '_wait_state'), Page()
    value = api['_wait_state'](page, '() => window.originalState', 'value.ready === true')
    assert value is page.value and page.disposed and page.reads == 0
    assert page.timeout == 15000
    script = "const vm=require('vm'),fn=(%s);const pending={ready:false},ready={ready:true,id:7};" % page.predicate
    script += "console.log(JSON.stringify([vm.runInNewContext('('+fn+')()',{window:{originalState:pending}}),vm.runInNewContext('('+fn+')()',{window:{originalState:ready}})]));"
    assert node(script) == [False, {'ready': True, 'id': 7}]


@pytest.mark.parametrize('name', ['test_tour.py', 'test_mission.py'])
def test_original_condition_timeout_stays_failed_and_reports_state(name, capsys):
    api, page = helpers(name, '_wait_state'), Page(fail=True)
    with pytest.raises(TimeoutError, match='原状态仍未就绪'):
        api['_wait_state'](page, '() => window.originalState', 'value.ready === true')
    assert page.reads == 1 and 'remaining' in capsys.readouterr().out


def test_scene_wait_budget_preserves_original_timeout_and_sample_diagnostics(capsys):
    api, page = helpers('test_phase14_scene_readability.py', '_wait_motion_samples'), Page(fail=True)
    with pytest.raises(TimeoutError, match='原状态仍未就绪') as failure:
        api['_wait_motion_samples'](page)
    assert failure.value is page.error
    assert page.timeout == 30000 and page.reads == 1 and page.cancels == 1
    assert '17' in capsys.readouterr().out
    assert node("const vm=require('vm'),fn=(%s);console.log(JSON.stringify([undefined,{done:false},{done:true}].map(v=>!!vm.runInNewContext('('+fn+')()',{window:{__m10:v}}))));" % page.predicate) == [False, False, True]
    ready = Page()
    api['_wait_motion_samples'](ready)
    assert ready.timeout == 30000 and ready.reads == 0 and ready.cancels == 1


@pytest.mark.parametrize('name,helper', [('test_tour.py', '_wait_state'), ('test_mission.py', '_wait_state'),
                                     ('operation_hud.py', '_settled_layout'),
                                     ('test_phase14_scene_readability.py', '_wait_motion_samples')])
def test_diagnostic_page_failure_cannot_replace_original_timeout(name, helper):
    original = TimeoutError('原始等待失败')

    class LostPage:
        def wait_for_function(self, *args, **kwargs):
            raise original

        def evaluate(self, *args):
            raise RuntimeError('页面失联')

    fn = helpers(name, helper)[helper]
    with pytest.raises(TimeoutError) as failure:
        if helper == '_wait_state':
            fn(LostPage(), '() => window.original', 'value.ready')
        else:
            fn(LostPage())
    assert failure.value is original


def test_hud_capture_uses_real_entry_with_bounded_window_before_layout_wait():
    api, calls = helpers('operation_hud.py', 'capture'), []

    class StopBeforeLayout(Exception):
        pass

    class CapturePage:
        def evaluate(self, expression):
            calls.extend(node("const calls=[],__dbg={HOST:{sortie:{toggle:()=>calls.push(['toggle']),stop:(...x)=>calls.push(['stop',...x])}},toast:(...x)=>calls.push(['toast',...x])};(%s)();console.log(JSON.stringify(calls));" % expression))

    def stop(pg):
        raise StopBeforeLayout()

    api.update(H=SimpleNamespace(step=lambda pg, dt: None), _settled_layout=stop)
    with pytest.raises(StopBeforeLayout):
        api['capture'](CapturePage(), '原尺寸', [])
    message = '作战目标完成——返回友军起降区后记录战果'
    assert calls == [['toggle'], ['stop', message], ['toast', message, 120000]]


def test_hud_real_predicate_rejects_unsettled_dependencies_only():
    page = Page()
    helpers('operation_hud.py', '_settled_layout')['_settled_layout'](page)
    script = r'''
const vm=require('vm'),predicate=PREDICATE;
const cases=[
 {navY:88,navH:58,missionY:8,navBottom:'0px',top:'80px',ok:false},
 {navY:8,navH:58,missionY:74,navBottom:'66px',top:'0px',ok:false},
 {navY:88,navH:58,missionY:8,navBottom:'146px',top:'80px',ok:false},
 {navY:88,navH:82,missionY:154,navBottom:'146px',top:'80px',ok:false},
 {navY:88,navH:58,missionY:154,navBottom:'146px',top:'80px',ok:true},
 // 同步依赖不等于全部布局assert：重叠/命中仍由原assert判定，不能等到它们消失。
 {navY:88,navH:58,missionY:154,navBottom:'146px',top:'80px',overlap:true,ok:true}
];
const results=cases.map(test=>{
 const vars={'--hud-top':test.top,'--top-height':test.top,'--hud-nav-bottom':test.navBottom,
 '--hud-mission-bottom':(test.missionY+180)+'px','--hud-guide-bottom':((test.overlap?154:350)+30)+'px','--hud-radar-bottom':'270px'};
 const elements={};
 function add(id,y,height,width=250){const rect=Object.freeze({x:12,y,top:y,bottom:y+height,left:12,right:12+width,width,height});
 elements[id]=Object.freeze({id,className:id==='toast'?'show':'',
 classList:Object.freeze({contains:name=>id==='toast'&&name==='show'}),dataset:Object.freeze({tip:'真实提示'}),style:Object.freeze({opacity:'1'}),textContent:id==='toast'?'作战目标完成——返回友军起降区后记录战果':'真实提示',
 getBoundingClientRect:()=>rect,contains:()=>false,scrollHeight:height,clientHeight:height});}
 add('top',0,80,390);add('sortie-nav',test.navY,test.navH,366);add('mission',test.missionY,180);
 add('guide',test.overlap?154:350,30,366);add('tac-radar',154,116,104);add('toast',300,32,272);
 const root=Object.freeze({scrollWidth:390});
 const document=Object.freeze({getElementById:id=>elements[id]||null,querySelectorAll:()=>[],elementFromPoint:()=>null,
 body:Object.freeze({className:'app-play sortie-visible'}),documentElement:root});
 const style=el=>Object.freeze({opacity:'1',display:'block',visibility:'visible',position:'fixed',
 top:el?.id==='mission'?test.missionY+'px':'0px',getPropertyValue:key=>vars[key]||''});
 const context={document,innerWidth:390,innerHeight:844,getComputedStyle:style,
 matchMedia:q=>({matches:q.includes('coarse')||q.includes('portrait')||q.includes('600px')})};
 const value=vm.runInNewContext('('+predicate+')()',context);
 return {ready:!!value,expected:test.ok,full:!value||!!(value.boxes?.top&&value.boxes?.mission&&value.guideState)};
});console.log(JSON.stringify(results));
'''.replace('PREDICATE', json.dumps(page.predicate))
    values = node(script)
    assert all(v['ready'] == v['expected'] and v['full'] for v in values), values


def test_real_toast_debug_entry_preserves_default_long_window_cancel_and_expiry():
    values = node(r'''
const fs=require('fs'),host=fs.readFileSync('src/app/01-host.js','utf8'),ui=fs.readFileSync('src/app/72-uibind.js','utf8');
const source=host.match(/let toastT = null;[\s\S]*?function toast\(msg, ms\) \{[\s\S]*?\n\}/)[0];
const records=[],timers=new Map(),cleared=[],classes=new Set();let serial=0;
const el={textContent:'',classList:{add:x=>classes.add(x),remove:x=>classes.delete(x)}};
const HOST={notifications:{record:msg=>records.push(msg)}};
const toast=new Function('HOST','UI','setTimeout','clearTimeout',source+';return toast;')(HOST,()=>el,
 (fn,ms)=>{const id=++serial;timers.set(id,{fn,ms});return id;},id=>{cleared.push(id);timers.delete(id);});
const debugAssignment=ui.match(/window\.__dbg = \{[\s\S]*?updateMissionPanel \};/)[0];
const output={};const scope=new Proxy({window:output,HOST,toast},{has:()=>true,get:(target,key)=>key===Symbol.unscopables?undefined:(key in target?target[key]:(()=>{}))});
new Function('scope','with(scope){'+debugAssignment+'}')(scope);
if(output.__dbg.toast!==toast){console.log(JSON.stringify({exposed:false}));}else{
 output.__dbg.toast('默认');const first=[...timers][0],defaultMs=first[1].ms;
 output.__dbg.toast('布局长文案',120000);const second=[...timers][0];const longMs=second[1].ms;
 const before=classes.has('show');second[1].fn();
 console.log(JSON.stringify({exposed:true,defaultMs,longMs,records,text:el.textContent,oldCancelled:cleared.includes(first[0]),before,after:classes.has('show')}));}
''')
    assert values == {'exposed': True, 'defaultMs': 2000, 'longMs': 120000, 'records': ['默认', '布局长文案'],
                      'text': '布局长文案', 'oldCancelled': True, 'before': True, 'after': False}
