"""候选纯回归：执行真实HUD等待谓词，验证提示CSS就绪，不改几何判据。"""
import ast
import json
from pathlib import Path
import subprocess

import pytest

ROOT = next(p for p in Path(__file__).resolve().parents if (p / 'tools/tests/operation_hud.py').is_file())


def real_predicate():
    source = ROOT / 'tools/tests/operation_hud.py'
    tree = ast.parse(source.read_text(encoding='utf-8'))
    nodes = [node for node in tree.body if
             isinstance(node, ast.FunctionDef) and node.name == '_settled_layout' or
             isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == 'RECTS' for t in node.targets)]
    scope = {'json': json}
    exec(compile(ast.Module(body=nodes, type_ignores=[]), str(source), 'exec'), scope)

    class Page:
        def wait_for_function(self, predicate, timeout):
            self.predicate, self.timeout = predicate, timeout
            return self

        def json_value(self):
            return self

        def dispose(self):
            self.disposed = True

        def evaluate(self, *args):
            raise AssertionError('成功后不能重取布局掩盖前次状态')

    page = Page()
    assert scope['_settled_layout'](page) is page
    assert page.timeout == 15000 and page.disposed
    return page.predicate


@pytest.mark.parametrize('coarse', [False, True])
def test_real_predicate_waits_for_shown_original_toast_css_only(coarse):
    script = r'''
const vm=require('vm'),predicate=PREDICATE,coarse=COARSE;
const message='作战目标完成——返回友军起降区后记录战果';
const cases=[
 {opacity:'0',ready:false},{opacity:'.01',ready:false},{opacity:'.2',ready:false},
 {opacity:'.98',ready:false},{opacity:'.99',ready:true},{opacity:'1',ready:true},
 {show:false,ready:false},{text:'另一条真实提示',ready:false},
 {display:'none',ready:false},{visibility:'hidden',ready:false},{absent:true,ready:false},
 // 样式前提不是几何断言过滤器：原visible/重叠/命中仍必须自己失败。
 {width:0,ready:true},{badGeometry:true,ready:true}
];
const out=cases.map(change=>{
 const state={opacity:'1',show:true,text:message,display:'block',visibility:'visible',width:272,...change};
 const elements={};
 function anchor(id,y,height,width=240){
  const rect=Object.freeze({x:12,y,width,height});
  return Object.freeze({id,className:'',classList:Object.freeze({contains:()=>false}),
   dataset:Object.freeze({tip:id==='guide'?'真实提示':''}),style:Object.freeze({opacity:'1'}),
   textContent:id==='guide'?'真实提示':'',getBoundingClientRect:()=>rect,contains:()=>false,scrollHeight:height,clientHeight:height});}
 const width=coarse?390:1280,missionY=coarse?125:58,radarY=state.badGeometry?missionY:58;
 elements.top=anchor('top',0,50,width);elements['sortie-nav']=anchor('sortie-nav',58,59);
 elements.mission=anchor('mission',missionY,200);elements.guide=anchor('guide',400,31);
 elements['tac-radar']=anchor('tac-radar',radarY,116);
 if(!state.absent)elements.toast=Object.freeze({...anchor('toast',138,32,state.width),
  className:state.show?'show':'',classList:Object.freeze({contains:name=>name==='show'&&state.show}),textContent:state.text});
 const vars={'--hud-top':'50px','--top-height':'50px','--hud-nav-bottom':'117px',
  '--hud-mission-bottom':(missionY+200)+'px','--hud-guide-bottom':'431px','--hud-radar-bottom':(radarY+116)+'px'};
 const document=Object.freeze({getElementById:id=>elements[id]||null,querySelectorAll:()=>[],
  // 故意保持全部hit=false；此值不属于提示样式等待。
  elementFromPoint:()=>null,body:Object.freeze({className:'app-play sortie-visible'}),documentElement:Object.freeze({scrollWidth:width})});
 const context={document,innerWidth:width,innerHeight:coarse?844:800,
  matchMedia:q=>({matches:coarse&&q.includes('coarse')}),
  getComputedStyle:el=>Object.freeze({opacity:el?.id==='toast'?state.opacity:'1',
   display:el?.id==='toast'?state.display:'block',visibility:el?.id==='toast'?state.visibility:'visible',
   top:el?.id==='mission'?missionY+'px':'0px',getPropertyValue:key=>vars[key]||''})};
 const value=vm.runInNewContext('('+predicate+')()',context);
 return {ready:!!value,expected:state.ready,hasToastState:!value||!!value.toastState,
  narrowBoxReturned:!state.width&&value?value.boxes.toast.w===0:null,
  originalHitFalseReturned:value?value.boxes.mission.hit===false:null,
  originalOverlapReturned:state.badGeometry&&value?value.boxes.mission.y===value.boxes['tac-radar'].y:null};
});console.log(JSON.stringify(out));
'''.replace('PREDICATE', json.dumps(real_predicate())).replace('COARSE', json.dumps(coarse))
    run = subprocess.run(['node', '-e', script], cwd=ROOT, capture_output=True,
                         text=True, encoding='utf-8', timeout=20)
    assert run.returncode == 0, run.stderr
    rows = json.loads(run.stdout)
    assert all(row['ready'] == row['expected'] and row['hasToastState'] for row in rows), rows
    assert rows[-2]['narrowBoxReturned'] is True
    assert rows[-1]['originalOverlapReturned'] is True
    assert all(row['originalHitFalseReturned'] for row in rows if row['ready'])
