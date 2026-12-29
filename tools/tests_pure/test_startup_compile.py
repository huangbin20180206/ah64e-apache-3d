"""执行生产启动代码，验证材质退休、编译取消与首帧恢复契约。"""
import json
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "src/app/70-start.js"


def test_startup_owns_compile_poll_lifecycle():
    source = SOURCE.read_text(encoding="utf-8")
    assert "function _beginStartupCompile(" in source, "启动仍缺少可取消的材质编译轮询"
    assert "renderer.compileAsync(W.scene, W.camera)" not in source


HARNESS = r"""
const fs=require('fs'),vm=require('vm');
const source=fs.readFileSync('src/app/70-start.js','utf8');
const app=fs.readFileSync('src/app/70-app.js','utf8');
function part(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);
  if(i<0||j<0)throw Error('生产源码边界缺失: '+a);return s.slice(i,j)}
const timers=new Map(),frames=[],handlers={},nodes={},warnings=[];let next=0,loops=0,gets=0,compiles=0;
for(const id of ['loading','load-fill','load-txt']){const classes=new Set();nodes[id]={style:{},dataset:{},
  classList:{add:v=>classes.add(v),contains:v=>classes.has(v)},setAttribute(){},removeAttribute(){}};}
const properties=new WeakMap(),materials=[];
function shader(ready=false){return {calls:0,ready,retired:false,
  isReady(){this.calls++;if(this.retired)throw Error('访问已退休程序');if(this.error)throw Error('驱动轮询失败');return this.ready}};}
function material(ready=false){const listeners=new Set(),program=shader(ready);
  const m={program,listeners,addEventListener(type,fn){listeners.add(fn)},removeEventListener(type,fn){listeners.delete(fn)},
    dispose(){program.retired=true;properties.delete(m);for(const fn of [...listeners])fn({target:m})}};
  properties.set(m,{currentProgram:program});materials.push(m);return m;}
const renderer={compile(){compiles++;return new Set(materials)},
  compileAsync(){throw Error('禁止旧轮询')},properties:{get(m){gets++;if(!properties.has(m))properties.set(m,{});return properties.get(m)}}};
const ctx={UI:id=>nodes[id]||null,renderer,W:{scene:{},camera:{}},window:{},document:{title:'原标题'},
  canvas:{addEventListener:(name,fn)=>handlers[name]=fn},
  console:{warn:(...args)=>warnings.push(args.map(String).join(' '))},
  requestAnimationFrame:fn=>frames.push(fn),loop:()=>loops++,resize(){},
  clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),
  setTimeout(fn,ms){const id=++next;timers.set(id,{fn,ms});return id},clearTimeout:id=>timers.delete(id)};
ctx.window.__showErr=msg=>{nodes.loading.dataset.error=msg;ctx.document.title=msg;};
vm.createContext(ctx);
vm.runInContext(part(app,'let _ctxLost = false;','\nconst W =')+'\n'+
  part(source,'const loadFill =','\nfunction boot()'),ctx);
const run=js=>vm.runInContext(js,ctx);
function begin(){run('_startupCompileCancel = _beginStartupCompile(renderer,W.scene,W.camera,()=>{_startupStarted=true});');}
function start(){run('(function(){'+part(source,'let _go = false;','\n}\n\n// ---------- UI 绑定')+'\n})()');
  const entry=[...timers].find(([id,t])=>t.ms===0);if(entry){timers.delete(entry[0]);entry[1].fn();}}
function tick(ms){const entry=[...timers].find(([id,t])=>t.ms===ms);if(!entry)throw Error('定时器缺失: '+ms);
  timers.delete(entry[0]);entry[1].fn();}
function frame(){const list=frames.splice(0);for(const fn of list)fn();}
function state(){return {timers:[...timers.values()].map(t=>t.ms),listeners:materials.map(m=>m.listeners.size),
  started:run('_startupStarted'),cancelCleared:run('_startupCompileCancel === null'),
  done:nodes.loading.classList.contains('done'),error:nodes.loading.dataset.error||'',warnings,loops,gets,compiles,
  calls:materials.map(m=>m.program.calls)}};
"""


def node(scenario):
    result = subprocess.run(["node", "-e", HARNESS + scenario], cwd=ROOT,
                            capture_output=True, text=True, encoding="utf-8", timeout=20)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def test_secondary_variant_blocks_start_until_ready_and_uses_captured_references():
    data = node(r"""
const m=material(true),secondary=shader();
properties.set(m,{currentProgram:m.program,programs:new Map([['main',m.program],['back',secondary],['alias',secondary]])});
begin();properties.set(m,{currentProgram:shader(true),programs:new Map()});tick(0);
const before=state(),secondaryBefore=secondary.calls;
if(!before.started){secondary.ready=true;tick(10);}
console.log(JSON.stringify({before,secondaryBefore,secondaryAfter:secondary.calls,after:state()}));
""")
    assert not data["before"]["started"], "次级程序未就绪时不得提前启动"
    assert data["before"]["timers"] == [10] and data["before"]["listeners"] == [1]
    assert data["secondaryBefore"] == 1 and data["secondaryAfter"] == 2
    assert data["after"]["started"] and data["after"]["gets"] == 1
    assert data["after"]["timers"] == [] and data["after"]["listeners"] == [0]
    assert not data["after"]["warnings"]


def test_disposed_owner_retires_secondary_variant_without_more_queries():
    data = node(r"""
const m=material(true),secondary=shader(),live=material();
properties.get(m).programs=new Map([['back',secondary]]);begin();tick(0);const before=secondary.calls;
m.dispose();secondary.retired=true;live.program.ready=true;tick(10);
console.log(JSON.stringify({before,secondaryAfter:secondary.calls,after:state()}));
""")
    assert data["before"] == 1 and data["secondaryAfter"] == 1
    assert data["after"]["started"] and data["after"]["gets"] == 2
    assert data["after"]["listeners"] == [0, 0] and data["after"]["timers"] == []
    assert not data["after"]["warnings"]


def test_shared_variant_keeps_waiting_after_one_owner_disposes():
    data = node(r"""
const a=material(true),b=material(true),shared=shader();
for(const m of [a,b])properties.get(m).programs=new Map([['shared',shared]]);
begin();tick(0);a.dispose();const callsBefore=shared.calls;if(!state().started)tick(10);
const waiting=state(),callsWaiting=shared.calls;
shared.ready=true;if(!waiting.started)tick(10);console.log(JSON.stringify({callsBefore,callsWaiting,waiting,after:state()}));
""")
    assert not data["waiting"]["started"] and data["waiting"]["listeners"] == [0, 1]
    assert data["callsWaiting"] > data["callsBefore"]
    assert data["after"]["started"] and data["after"]["gets"] == 2
    assert data["after"]["listeners"] == [0, 0] and data["after"]["timers"] == []
    assert not data["after"]["warnings"]


@pytest.mark.parametrize("mode", ["missing", "empty", "omitted_current"])
def test_current_program_remains_a_fallback_outside_program_map(mode):
    data = node("const mode=" + json.dumps(mode) + r""";
const m=material();if(mode==='empty')properties.get(m).programs=new Map();
if(mode==='omitted_current')properties.get(m).programs=new Map([['other',shader(true)]]);
begin();tick(0);const before=state();m.program.ready=true;tick(10);
console.log(JSON.stringify({before,after:state()}));
""")
    assert not data["before"]["started"] and data["before"]["calls"] == [1]
    assert data["after"]["started"] and data["after"]["calls"] == [2]
    assert data["after"]["gets"] == 1 and data["after"]["listeners"] == [0]
    assert data["after"]["timers"] == [] and not data["after"]["warnings"]


@pytest.mark.parametrize("mode", ["null", "missing_isReady", "poll_error"])
def test_invalid_secondary_variant_diagnoses_fallback_and_cleans_up(mode):
    data = node("const mode=" + json.dumps(mode) + r""";
const live=material(),m=material(true),secondary=mode==='null'?null:mode==='missing_isReady'?{}:shader();
if(mode==='poll_error')secondary.error=true;properties.get(m).programs=new Map([['back',secondary]]);
start();tick(0);frame();frame();if(state().started)tick(260);console.log(JSON.stringify(state()));
""")
    assert data["started"] and data["done"] and data["loops"] == 1
    assert data["listeners"] == [0, 0] and data["timers"] == [] and data["cancelCleared"]
    assert len(data["warnings"]) == 1


def test_retired_material_is_not_polled_or_read_again():
    data = node(r"""
const old=material(),live=material();begin();tick(0);const before=state();
old.dispose();live.program.ready=true;tick(10);console.log(JSON.stringify({before,after:state()}));
""")
    assert data["before"]["calls"] == [1, 1]
    assert data["after"]["calls"] == [1, 2]
    assert data["after"]["gets"] == 2
    assert data["after"]["started"] and data["after"]["timers"] == []
    assert data["after"]["listeners"] == [0, 0] and not data["after"]["warnings"]


def test_cancel_is_idempotent_and_stale_callback_has_no_effect():
    data = node(r"""
material();begin();const stale=[...timers.values()][0].fn;
run('_startupCompileCancel();_startupCompileCancel();');stale();
console.log(JSON.stringify(state()));
""")
    assert not data["started"] and data["calls"] == [0]
    assert data["timers"] == [] and data["listeners"] == [0]


def test_all_retired_materials_complete_without_touching_old_programs():
    data = node(r"""
const a=material(),b=material();start();a.dispose();b.dispose();tick(0);
frame();frame();tick(260);console.log(JSON.stringify(state()));
""")
    assert data["started"] and data["done"] and data["calls"] == [0, 0]
    assert data["listeners"] == [0, 0] and data["timers"] == [] and not data["warnings"]


@pytest.mark.parametrize("mode", ["compile", "missing", "poll"])
def test_compile_failures_diagnose_fallback_and_release_listeners(mode):
    data = node("const mode=" + json.dumps(mode) + r""";
const a=material(),b=material();
if(mode==='compile')renderer.compile=()=>{throw Error('编译失败')};
if(mode==='missing')properties.delete(b);if(mode==='poll')b.program.error=true;
start();tick(0);frame();frame();tick(260);
console.log(JSON.stringify(state()));
""")
    assert data["started"] and data["done"] and data["loops"] == 1
    assert data["timers"] == [] and data["listeners"] == [0, 0] and data["cancelCleared"]
    assert len(data["warnings"]) == 1


@pytest.mark.parametrize("materials_count", [0, 2])
def test_ready_compilation_starts_once_then_waits_two_frames(materials_count):
    data = node(f"for(let i=0;i<{materials_count};i++)material(true);" + r"""
start();const before=state(),stale=[...timers.values()].filter(t=>t.ms>=3000).map(t=>t.fn);
tick(0);const started=state();for(const fn of stale)fn();frame();const one=state();frame();const two=state();tick(260);
console.log(JSON.stringify({before,started,one,two,after:state()}));
""")
    assert not data["before"]["started"]
    assert data["started"]["started"] and data["started"]["cancelCleared"]
    assert not data["one"]["done"] and not data["two"]["done"]
    assert data["after"]["done"] and data["after"]["loops"] == 1
    assert data["after"]["timers"] == []


@pytest.mark.parametrize("delay", [3000, 12000])
def test_startup_deadlines_cancel_pending_work_and_stale_callbacks(delay):
    data = node(r"""
material();start();tick(0);const stale=[...timers.values()].find(t=>t.ms===10).fn;
""" + f"tick({delay});" + r"""
stale();frame();frame();tick(260);console.log(JSON.stringify(state()));
""")
    assert data["started"] and data["done"] and data["loops"] == 1
    assert data["calls"] == [1] and data["listeners"] == [0] and data["timers"] == []
    assert data["cancelCleared"]


def test_context_loss_cancels_compile_and_restore_preserves_single_loop():
    data = node(r"""
material();start();tick(0);const stale=[...timers.values()].find(t=>t.ms===10).fn;
handlers.webglcontextlost({preventDefault(){}});const lost=state();stale();tick(3000);
frame();frame();const blocked=state();handlers.webglcontextrestored();frame();const one=state();frame();tick(260);
console.log(JSON.stringify({lost,blocked,one,after:state()}));
""")
    assert data["lost"]["listeners"] == [0] and data["lost"]["cancelCleared"]
    assert 10 not in data["lost"]["timers"]
    assert data["blocked"]["error"] and not data["blocked"]["done"]
    assert not data["one"]["done"]
    assert data["after"]["done"] and data["after"]["loops"] == 1
    assert data["after"]["calls"] == [1] and data["after"]["timers"] == []


def test_context_loss_cancels_deferred_failure_and_keeps_later_fatal_error():
    data = node(r"""
material();renderer.compile=()=>{throw Error('编译失败')};start();
const stale=[...timers.values()].find(t=>t.ms===0).fn;handlers.webglcontextlost({preventDefault(){}});
stale();tick(3000);ctx.window.__showErr('独立资源错误');handlers.webglcontextrestored();frame();frame();
console.log(JSON.stringify(state()));
""")
    assert data["started"] and data["loops"] == 1 and not data["done"]
    assert data["error"] == "独立资源错误" and data["timers"] == []
    assert data["listeners"] == [0] and data["cancelCleared"] and not data["warnings"]


def test_shader_warmup_preserves_visibility_changed_while_yielding():
    data = node(r"""
const scene={},camera={},dune={visible:false};ctx.W={scene,camera,duneFar:dune};let visibleAtCompile=null;
renderer.compile=()=>{visibleAtCompile=dune.visible;return new Set()};
(async()=>{
  await ctx._warmupHiddenShaders(renderer,scene,camera,null,async()=>{dune.visible=true;return true});
  console.log(JSON.stringify({visibleAtCompile,visibleAfter:dune.visible}));
})().catch(error=>{console.error(error);process.exit(1)});
""")
    assert data["visibleAtCompile"] is True
    assert data["visibleAfter"] is True, "预热结束覆盖了等待期间的运行时可见性变更"
