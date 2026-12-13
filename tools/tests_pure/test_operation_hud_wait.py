"""执行HUD夹具的真实等待代码，防止盲等、二次取样和改写DOM。"""
import ast
import json
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "tools/tests/operation_hud.py"


def fixture_api():
    tree = ast.parse(SOURCE.read_text(encoding="utf-8"))
    nodes = [n for n in tree.body if isinstance(n, ast.Assign) and
             any(isinstance(t, ast.Name) and t.id == "RECTS" for t in n.targets)]
    helpers = [n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "_settled_layout"]
    assert helpers, "HUD夹具尚未等待真实显示并返回同次布局快照"
    scope = {"json": json}
    exec(compile(ast.Module(body=nodes + helpers, type_ignores=[]), str(SOURCE), "exec"), scope)
    return scope


class Page:
    def __init__(self, fail=False):
        self.fail, self.disposed = fail, False
        self.value = {"boxes": {"guide": {"visible": True}}, "capture": "同次等待快照"}

    def wait_for_function(self, predicate, timeout):
        self.predicate, self.timeout = predicate, timeout
        if self.fail:
            raise TimeoutError("仍未真正可见")
        return self

    def json_value(self):
        return self.value

    def dispose(self):
        self.disposed = True

    def evaluate(self, expression):
        assert self.fail, "等待成功后不得重新取样"
        return {"guideState": {"opacity": "0", "tip": "仍在淡入"}}


def test_wait_returns_same_snapshot_and_disposes_handle():
    api, page = fixture_api(), Page()
    assert api["_settled_layout"](page) is page.value
    assert page.timeout == 15000 and page.disposed


def test_timeout_preserves_failure_and_prints_read_only_diagnostics(capsys):
    api, page = fixture_api(), Page(fail=True)
    with pytest.raises(TimeoutError, match="仍未真正可见"):
        api["_settled_layout"](page)
    assert "opacity" in capsys.readouterr().out


def test_real_predicate_requires_nonempty_matching_tip_and_full_visibility():
    api, page = fixture_api(), Page()
    api["_settled_layout"](page)
    script = r"""
const vm=require('vm'),predicate=PREDICATE;
const cases=[{}, {opacity:'0'}, {opacity:'.04'}, {opacity:'.5'}, {opacity:'.98'},
 {display:'none'}, {visibility:'hidden'}, {tip:''}, {text:''}, {text:'旧提示'}, {width:0}, {opacity:'.99'}];
const results=cases.map(change=>{
 const state={opacity:'1',display:'block',visibility:'visible',tip:'真实提示',text:'真实提示',width:240,...change};
 const el=Object.freeze({dataset:Object.freeze({tip:state.tip}),style:Object.freeze({opacity:'1'}),textContent:state.text,
   getBoundingClientRect:()=>({x:12,y:400,width:state.width,height:31}),contains:()=>false,scrollHeight:31,clientHeight:31});
 const anchor=(y,height)=>Object.freeze({getBoundingClientRect:()=>({x:0,y,width:240,height}),contains:()=>false,scrollHeight:height,clientHeight:height});
 const anchors={'top':anchor(0,50),'sortie-nav':anchor(58,59),'mission':anchor(58,200),'tac-radar':anchor(58,116)};
 anchors.toast=Object.freeze({...anchor(138,32),className:'show',classList:Object.freeze({contains:name=>name==='show'}),
   textContent:'作战目标完成——返回友军起降区后记录战果'});
 const vars={'--hud-top':'50px','--top-height':'50px','--hud-nav-bottom':'117px',
   '--hud-mission-bottom':'258px','--hud-guide-bottom':'431px','--hud-radar-bottom':'174px'};
 const document={getElementById:id=>id==='guide'?el:anchors[id]||null,querySelectorAll:()=>[],elementFromPoint:()=>null,
   body:Object.freeze({className:'app-play sortie-visible'}),documentElement:{scrollWidth:1280}};
 const context={document,innerWidth:1280,innerHeight:800,matchMedia:()=>({matches:false}),
   getComputedStyle:()=>Object.freeze({...state,getPropertyValue:key=>vars[key]||''})};
 return !!vm.runInNewContext('('+predicate+')()',context);
});console.log(JSON.stringify(results));
""".replace("PREDICATE", json.dumps(page.predicate))
    result = subprocess.run(["node", "-e", script], cwd=ROOT, capture_output=True,
                            text=True, encoding="utf-8", timeout=20)
    assert result.returncode == 0, result.stderr
    assert json.loads(result.stdout) == [True] + [False] * 10 + [True]
