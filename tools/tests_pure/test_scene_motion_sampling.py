"""执行真实scene采样与等待源码，区分墙钟timer与动画帧，并保留静止失败。"""
import ast
import json
import math
from pathlib import Path
import subprocess
from types import SimpleNamespace
import pytest

ROOT = next(p for p in Path(__file__).resolve().parents if (p / 'tools/tests/test_phase14_scene_readability.py').is_file())
SOURCE = ROOT / 'tools/tests/test_phase14_scene_readability.py'


def source_parts():
    tree = ast.parse(SOURCE.read_text(encoding='utf-8'))
    run = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == 'run')
    sample = next(n.value for n in ast.walk(run) if isinstance(n, ast.Constant) and isinstance(n.value, str) and 'window.__m10 = ' in n.value)
    assertion = next(n for n in ast.walk(run) if isinstance(n, ast.Assert) and isinstance(n.msg, ast.Tuple) and isinstance(n.msg.elts[0], ast.Constant) and n.msg.elts[0].value == 'S5: 雷达存在静止采样')
    wait = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == '_wait_motion_samples')
    return sample, assertion, wait


def simulate(mode):
    sample, _, _ = source_parts()
    script = r'''
const vm=require('vm'),sample=SAMPLE,mode=MODE,timers=new Map(),rafs=new Map(),delays=[],records=[];
let now=0,next=0,angle=0,time=0;
const d={S:{time:0},narrative:{state(){records.push({at:now,time,angle});return {radarR:angle,smokeOpacity:[.2,.3]};},patrol:[{g:{position:{x:0,z:0},rotation:{y:0}}}]}};
const window={__dbg:d};
const ctx={window,__dbg:d,setTimeout(fn,ms){delays.push(ms);const id=++next;timers.set(id,{fn,due:now+ms});return id;},clearTimeout(id){timers.delete(id);},
 requestAnimationFrame(fn){const id=++next;rafs.set(id,fn);return id;},cancelAnimationFrame(id){rafs.delete(id);}};
vm.runInNewContext('('+sample+')()',ctx);
function tick(ms,frame){now+=ms;if(frame){time+=.25;d.S.time=time;if(mode!=='frozen')angle+=.0145;const pending=[...rafs.values()];rafs.clear();for(const fn of pending)fn(now);}
 const due=[...timers.entries()].filter(([id,t])=>t.due<=now);for(const [id,t] of due){timers.delete(id);t.fn();}}
// timer仍兑现但动画帧暂停：旧采样会重复状态，修复后等下一真实帧。
for(let i=0;i<100;i++){const frame=mode==='never'?false:!(i>=8&&i<=11);tick(250,frame);if(window.__m10.done)break;}
const beforeCancel={n:window.__m10.n,done:window.__m10.done,timers:timers.size,rafs:rafs.size};
if(window.__m10.cancel)window.__m10.cancel();
console.log(JSON.stringify({sample:window.__m10,records,delays,beforeCancel,remaining:timers.size+rafs.size}));
'''.replace('SAMPLE', json.dumps(sample)).replace('MODE', json.dumps(mode))
    result = subprocess.run(['node', '-e', script], cwd=ROOT, capture_output=True, text=True, encoding='utf-8', timeout=20)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def original_radar_assert(value):
    _, assertion, _ = source_parts()
    dr = [b-a for a, b in zip(value['radar'], value['radar'][1:])]
    exec(compile(ast.fix_missing_locations(ast.Module(body=[assertion], type_ignores=[])), '<real-S5-assert>', 'exec'), {'dr': dr, 'math': math})


def test_real_sampling_waits_for_frames_keeps_forty_and_original_radar_assert():
    data = simulate('normal')
    assert data['sample']['n'] == 40 and data['sample']['done'], data
    original_radar_assert(data['sample'])
    assert all(delay == 250 for delay in data['delays']), data
    assert all(b['at']-a['at'] >= 250 for a,b in zip(data['records'],data['records'][1:])), data
    assert data['records'][0]['at'] > 0, data
    assert data['remaining'] == 0, data


def test_real_frames_with_frozen_radar_still_fail_the_original_assert():
    data = simulate('frozen')
    assert data['sample']['n'] == 40 and data['sample']['done'], data
    with pytest.raises(AssertionError, match='雷达存在静止采样'):
        original_radar_assert(data['sample'])
    assert data['remaining'] == 0, data


def test_no_animation_frames_do_not_collect_timer_only_samples_and_cancel_pending():
    data = simulate('never')
    assert data['sample']['n'] == 0 and not data['sample']['done'], data
    assert data['beforeCancel']['rafs'] == 1 and data['remaining'] == 0, data


def test_real_wait_keeps_thirty_second_budget_original_error_and_cleans_on_both_paths():
    _, _, wait = source_parts()
    namespace = {'json': json}
    exec(compile(ast.Module(body=[wait], type_ignores=[]), '<real-wait-helper>', 'exec'), namespace)
    original = TimeoutError('original animation timeout')
    class Page:
        def __init__(self, fail): self.fail, self.cleaned, self.timeout = fail, False, None
        def wait_for_function(self, predicate, timeout):
            self.timeout = timeout
            if self.fail: raise original
        def evaluate(self, expression):
            if 'cancel' in expression: self.cleaned = True
            return {'done': False, 'n': 0}
    failed = Page(True)
    with pytest.raises(TimeoutError) as caught: namespace['_wait_motion_samples'](failed)
    assert caught.value is original and failed.timeout == 30000 and failed.cleaned
    success = Page(False)
    namespace['_wait_motion_samples'](success)
    assert success.timeout == 30000 and success.cleaned
