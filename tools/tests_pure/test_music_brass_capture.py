"""以确定性时钟执行正式 music-bus 测试中的真实采样 JavaScript。"""
import ast
import os
from pathlib import Path
import re
import subprocess

import pytest

ROOT = Path(__file__).resolve().parents[2]
CASES = [
    'captures short pulse before simulated late CDP/rAF; one trigger and same-window fields',
    'timeout remains bounded at configured timeout with diagnostics and one trigger',
    'read exception cleans both timers and propagates',
    'real trigger exception cleans both timers and propagates',
    'sampler installation exception cleans previously installed deadline before trigger',
    'retains strict original RMS absolute and relative thresholds',
    'later call cannot reuse earlier peak or timer state',
]


def official_capture_js():
    tree = ast.parse((ROOT / 'tools/tests/test_music_bus.py').read_text(encoding='utf-8-sig'))
    constants = [node for node in tree.body if isinstance(node, ast.Assign)
                 and any(isinstance(target, ast.Name) and target.id == 'BRASS_CAPTURE_JS'
                         for target in node.targets)]
    assert len(constants) == 1, 'official single-trigger sampler missing'
    helper = next(node for node in tree.body if isinstance(node, ast.FunctionDef)
                  and node.name == 'trigger_brass_snapshot')
    assert any(isinstance(node, ast.Name) and node.id == 'BRASS_CAPTURE_JS'
               for node in ast.walk(helper)), 'helper must evaluate this exact official JS'
    return ast.literal_eval(constants[0].value)


@pytest.mark.parametrize('case', CASES)
def test_official_brass_sampler(case, tmp_path):
    script = tmp_path / 'brass-capture.test.cjs'
    script.write_text(NODE_TESTS, encoding='utf-8')
    env = {**os.environ, 'BRASS_CAPTURE_JS': official_capture_js()}
    result = subprocess.run(['node', '--test', '--test-name-pattern', '^' + re.escape(case) + '$', str(script)],
                            env=env, text=True, capture_output=True, encoding='utf-8', timeout=15)
    assert result.returncode == 0, result.stdout + result.stderr


NODE_TESTS = r"""
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = process.env.BRASS_CAPTURE_JS;

function fixture(options = {}) {
  let now = 0, next = 0, triggers = 0;
  const timers = new Map();
  const add = (fn, delay, interval) => { const id = ++next; timers.set(id, {fn, at:now + delay, interval}); return id; };
  const audio = {ctx:{state:'running', get currentTime(){return now / 1000;}},
    musicRMS(){ if(options.readError) throw new Error('read failed'); return options.rms ? options.rms(now) : (now >= 8 && now < 16 ? 0.2 : 0.005); },
    ambientRMS(){return 0.001;},
    state(){return {masterGain:0,musicOutputGain:1,windOutputGain:1,enabled:true,brass:triggers};}};
  const music = {brass(){triggers++; if(options.triggerError) throw new Error('trigger failed');},state(){return {brass:triggers};}};
  const env = {__dbg:{audio,music},setTimeout:(fn,ms)=>add(fn,ms,0),clearTimeout:id=>timers.delete(id),
    setInterval:(fn,ms)=>{if(options.installError) throw new Error('install failed');return add(fn,ms,ms);},clearInterval:id=>timers.delete(id)};
  const capture = vm.runInNewContext('(' + source + ')', env);
  const advance = (until) => {
    while(true){
      const due = [...timers.entries()].filter(([,t])=>t.at<=until).sort((a,b)=>a[1].at-b[1].at || a[0]-b[0])[0];
      if(!due) break;
      const [id,t] = due; now=t.at;
      if(t.interval) t.at+=t.interval; else timers.delete(id);
      t.fn();
    }
    now=until;
  };
  return {capture,advance,audio,timers,get triggers(){return triggers;}};
}

test('captures short pulse before simulated late CDP/rAF; one trigger and same-window fields', async()=>{
  const f=fixture();const promise=f.capture({limit:0.005});f.advance(30);const result=await promise;
  assert.equal(result.ok,true);assert.equal(result.sample.rms,0.2);assert.equal(result.sample.audioTime,0.008);
  assert.equal(result.sample.brass,1);assert.equal(result.sample.sampleBrass,1);assert.equal(result.sample.wind,0.001);
  assert.equal(result.sample.master,0);assert.equal(result.sample.musicOut,1);assert.equal(result.sample.enabled,true);
  assert.equal(f.audio.musicRMS(),0.005);assert.equal(f.triggers,1);assert.equal(f.timers.size,0);
});
test('timeout remains bounded at configured timeout with diagnostics and one trigger',async()=>{
  const f=fixture({rms:()=>0});const promise=f.capture({limit:0.005,timeout:12000});f.advance(12000);const result=await promise;
  assert.equal(result.ok,false);assert.equal(result.timeout,12000);
  assert.deepEqual(JSON.parse(JSON.stringify(result.diagnostics)),
    {rms:0,enabled:true,ctxState:'running',musicOut:1,master:0,
      brass:1,sampleBrass:1,audioTime:12});
  assert.equal(f.triggers,1);assert.equal(f.timers.size,0);
});
test('read exception cleans both timers and propagates',async()=>{
  const f=fixture({readError:true});await assert.rejects(f.capture({limit:0.005}),/read failed/);
  assert.equal(f.triggers,1);assert.equal(f.timers.size,0);
});
test('real trigger exception cleans both timers and propagates',async()=>{
  const f=fixture({triggerError:true});await assert.rejects(f.capture({limit:0.005}),/trigger failed/);
  assert.equal(f.triggers,1);assert.equal(f.timers.size,0);
});
test('sampler installation exception cleans previously installed deadline before trigger',async()=>{
  const f=fixture({installError:true});await assert.rejects(f.capture({limit:0.005}),/install failed/);
  assert.equal(f.triggers,0);assert.equal(f.timers.size,0);
});
test('retains strict original RMS absolute and relative thresholds',async()=>{
  const f=fixture({rms:t=>t<8?0.04:0.05});const p=f.capture({limit:0.005});f.advance(8);
  assert.equal((await p).sample.audioTime,0.008);assert.equal(f.timers.size,0);
  const g=fixture({rms:t=>t<8?0.08:0.09});const q=g.capture({limit:0.01});g.advance(8);
  assert.equal((await q).sample.rms,0.09);assert.equal(g.timers.size,0);
});
test('later call cannot reuse earlier peak or timer state',async()=>{
  const f=fixture();const p=f.capture({limit:0.005});f.advance(20);assert.equal((await p).ok,true);
  const q=f.capture({limit:0.005,timeout:100});f.advance(120);assert.equal((await q).ok,false);
  assert.equal(f.triggers,2);assert.equal(f.timers.size,0);
});

"""
