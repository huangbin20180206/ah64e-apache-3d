# -*- coding: utf-8 -*-
"""加载完整宿主源码，验证通知数据边界和对话框焦点栈行为。"""
import json
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture(scope='module')
def session():
    script = r"""
const fs=require('fs'), vm=require('vm');
let now=1000;
const listeners={}, microtasks=[], timers=[];
const doc={activeElement:null,getElementById:id=>id==='toast'?toastNode:null};
// 只模拟可见性、树包含与焦点；宿主自己的栈和键盘监听均从源码运行。
class Element {
  constructor(id,tag='BUTTON') { this.id=id;this.tagName=tag;this.children=[];this.parent=null;
    this.isConnected=true;this.hidden=false;this.disabled=false;this.attrs={};this.style={visibility:'visible'}; }
  append(child) { child.parent=this;this.children.push(child);return child; }
  setAttribute(key,value) { this.attrs[key]=String(value); }
  getAttribute(key) { return this.attrs[key]??null; }
  closest() { for(let el=this;el;el=el.parent) if(el.hidden||el.inert)return el;return null; }
  getClientRects() { return this.isConnected&&!this.closest()?[{}]:[]; }
  contains(other) { for(let el=other;el;el=el.parent)if(el===this)return true;return false; }
  querySelectorAll() { const all=[]; const visit=root=>{for(const child of root.children){
    if(!child.disabled && /^(BUTTON|INPUT|SELECT|TEXTAREA|A)$/.test(child.tagName))all.push(child);visit(child);
  }};visit(this);return all; }
  focus() { doc.activeElement=this; }
}
const toastNode=new Element('toast','DIV');
const classes=new Set();toastNode.classList={add:name=>classes.add(name),remove:name=>classes.delete(name)};
const context={document:doc,Date:{now:()=>now},Set,Map,
  getComputedStyle:el=>el.style,queueMicrotask:fn=>microtasks.push(fn),
  setTimeout:fn=>{timers.push(fn);return timers.length;},clearTimeout:()=>{},
  addEventListener:(type,fn)=>{(listeners[type]??=[]).push(fn);}};
vm.createContext(context);
vm.runInContext(fs.readFileSync('src/app/01-host.js','utf8')+'\n;globalThis.host=HOST;globalThis.emitToast=toast;',context);
const host=context.host, notes=host.notifications, out={};
let calls=0;const unsubscribe=notes.subscribe(()=>calls++);
notes.record('   ');notes.record(null);out.empty={size:notes.list().length,calls};
notes.record(' 操作完成 ');now+=4999;notes.record('操作完成');
out.merged=notes.list();
now+=5000;notes.record('操作完成');
notes.record('另一操作');notes.record('操作完成');
out.distinct=notes.list();
const copy=notes.list();copy[0].text='篡改';copy[0].count=999;copy.pop();copy.push({text:'伪造'});
out.copySafe=notes.list();
const beforeUnsubscribe=calls;unsubscribe();unsubscribe();notes.record('退订后');
out.subscriptions={before:beforeUnsubscribe,after:calls};
for(let i=0;i<40;i++){now++;notes.record('消息'+i);}
out.bounded=notes.list();
context.emitToast('立即显示甲');context.emitToast('立即显示乙');
out.toast={text:toastNode.textContent,visible:classes.has('show'),last:notes.list().slice(-1)[0].text};
// 真实宿主对话框 API + 真实注册的键盘回调；不复制栈算法。
const flush=()=>{while(microtasks.length)microtasks.shift()();};
const press=(key,shiftKey=false)=>{let prevented=0,stopped=0;
  const event={key,shiftKey,preventDefault(){prevented++;},stopImmediatePropagation(){stopped++;}};
  for(const fn of listeners.keydown||[])fn(event);return{prevented,stopped,focus:doc.activeElement?.id};};
let released=0;host.releaseGameplayInput=()=>released++;
const opener=new Element('opener');opener.focus();
const parent=new Element('parent','SECTION'), first=parent.append(new Element('first')),
  hidden=parent.append(new Element('hidden')), disabled=parent.append(new Element('disabled')),
  last=parent.append(new Element('last'));hidden.hidden=true;disabled.disabled=true;
const child=new Element('child','SECTION'), childFirst=child.append(new Element('childFirst')),childLast=child.append(new Element('childLast'));
host.dialogs.open(parent,{initialFocus:first});flush();
out.parentOpen={focus:doc.activeElement.id,top:host.dialogs.top().id,released,modal:parent.getAttribute('aria-modal')};
host.dialogs.open(parent);flush();out.duplicateOpenReleases=released;
last.focus();out.forward=press('Tab');out.backward=press('Tab',true);
first.focus();host.dialogs.open(child,{initialFocus:childFirst,onClose:()=>host.dialogs.close(child)});flush();
childLast.focus();out.childForward=press('Tab');
out.escape=press('Escape');out.afterChild={top:host.dialogs.top().id,focus:doc.activeElement.id};
out.textKey=press('a');
host.dialogs.close(parent);out.closed={top:host.dialogs.top(),focus:doc.activeElement.id};
const removedOpener=new Element('removedOpener'), fallback=new Element('fallback');removedOpener.focus();
host.dialogs.open(parent,{returnFocus:fallback});flush();removedOpener.isConnected=false;
host.dialogs.close(parent);out.fallback=doc.activeElement.id;
console.log(JSON.stringify(out));
"""
    result = subprocess.run(['node', '-e', script], cwd=ROOT, capture_output=True,
                            text=True, encoding='utf-8', timeout=30)
    assert result.returncode == 0, result.stdout + result.stderr
    return json.loads(result.stdout)


def test_notifications_merge_only_recent_adjacent_messages(session):
    assert session['empty'] == {'size': 0, 'calls': 0}
    assert len(session['merged']) == 1
    assert session['merged'][0]['text'] == '操作完成'
    assert session['merged'][0]['count'] == 2
    assert [entry['count'] for entry in session['distinct']] == [2, 1, 1, 1]
    assert len({entry['id'] for entry in session['distinct']}) == 4


def test_notification_snapshots_cannot_modify_history(session):
    assert session['copySafe'] == session['distinct']
    assert session['subscriptions'] == {'before': 5, 'after': 5}


def test_notification_history_keeps_latest_32_and_toast_is_immediate(session):
    entries = session['bounded']
    assert len(entries) == 32
    assert [entry['text'] for entry in entries] == ['消息' + str(i) for i in range(8, 40)]
    assert [entry['id'] for entry in entries] == sorted({entry['id'] for entry in entries})
    assert session['toast'] == {'text': '立即显示乙', 'visible': True, 'last': '立即显示乙'}


def test_dialogs_focus_and_wrap_only_visible_enabled_controls(session):
    assert session['parentOpen'] == {'focus': 'first', 'top': 'parent', 'released': 1, 'modal': 'true'}
    assert session['duplicateOpenReleases'] == 1
    assert session['forward'] == {'prevented': 1, 'stopped': 0, 'focus': 'first'}
    assert session['backward'] == {'prevented': 1, 'stopped': 0, 'focus': 'last'}
    assert session['childForward']['focus'] == 'childFirst'


def test_nested_escape_restores_parent_then_original_trigger(session):
    assert session['escape'] == {'prevented': 1, 'stopped': 1, 'focus': 'first'}
    assert session['afterChild'] == {'top': 'parent', 'focus': 'first'}
    assert session['textKey'] == {'prevented': 0, 'stopped': 0, 'focus': 'first'}
    assert session['closed'] == {'top': None, 'focus': 'opener'}
    assert session['fallback'] == 'fallback'
