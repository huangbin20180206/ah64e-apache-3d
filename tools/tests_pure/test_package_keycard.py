"""验包入口的环境隔离、权威清单计数与生产键位卡输入回归。"""
import importlib.util
import json
import os
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('package_web_under_test', ROOT / 'tools/package_web.py')
package = importlib.util.module_from_spec(spec)
spec.loader.exec_module(package)


@pytest.mark.parametrize('platform,available,expected', [
    ('win32', {'powershell', 'pwsh'}, 'powershell'),
    ('win32', {'pwsh'}, 'pwsh'),
    ('linux', {'powershell', 'pwsh'}, 'pwsh'),
    ('linux', {'powershell'}, 'powershell'),
])
def test_shell_choice_and_child_environment(monkeypatch, platform, available, expected):
    monkeypatch.setattr(package.sys, 'platform', platform)
    monkeypatch.setattr(package.shutil, 'which', lambda name: '/shell/' + name + '.exe' if name in available else None)
    monkeypatch.setenv('PSModulePath', 'inherited-powershell-7-modules')
    before = dict(os.environ)
    shell, child_env = package.fingerprint_shell()
    assert Path(shell).stem == expected
    assert dict(os.environ) == before
    if platform == 'win32' and expected == 'powershell':
        assert not any(key.lower() == 'psmodulepath' for key in child_env)
    else:
        assert {k.lower(): v for k, v in child_env.items()}['psmodulepath'] == 'inherited-powershell-7-modules'
    child_env['PATH'] = 'changed-child-only'
    assert dict(os.environ) == before


def test_dist_subprocess_receives_selected_environment(monkeypatch):
    child_env = {'PATH': 'isolated'}
    monkeypatch.setattr(package, 'fingerprint_shell', lambda: ('selected-shell', child_env))
    observed = []
    def check_output(args, **kwargs):
        observed.append((args, kwargs))
        assert Path(args[3]).is_file()
        return b'{"sha256":"fixture","files":[]}'
    monkeypatch.setattr(package.subprocess, 'check_output', check_output)
    assert package.dist_fingerprint() == {'sha256': 'fixture', 'files': []}
    assert observed[0][0][0] == 'selected-shell'
    assert observed[0][1]['env'] is child_env


def test_default_count_follows_manifest_and_explicit_count_is_checked(monkeypatch, tmp_path):
    manifest = tmp_path / 'tools/tests/test-manifest.json'
    manifest.parent.mkdir(parents=True)
    monkeypatch.setattr(package, 'ROOT', tmp_path)
    manifest.write_text(json.dumps({'tests': [{'name': 'one'}, {'name': 'two'}]}), encoding='utf-8')
    assert package.expected_test_count() == package.expected_test_count(2) == 2
    with pytest.raises(RuntimeError, match='expected-tests'):
        package.expected_test_count(104)
    manifest.write_text(json.dumps({'tests': [{'name': 'one'}]}), encoding='utf-8')
    assert package.expected_test_count() == 1


def test_cli_default_count_reaches_gate_before_any_product_work(monkeypatch):
    monkeypatch.setattr(package.sys, 'argv', ['package_web.py', 'create', '--evidence', 'unused', '--name', 'unused'])
    monkeypatch.setattr(package, 'expected_test_count', lambda explicit: 107 if explicit is None else explicit)
    def gate(evidence, count):
        assert count == 107
        raise RuntimeError('reached-current-count')
    monkeypatch.setattr(package, 'validate_gate', gate)
    with pytest.raises(RuntimeError, match='reached-current-count'):
        package.main()


def test_keycard_reading_gestures_and_explicit_dismiss_execute_production_source():
    script = r'''
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const events = {}, saved = [], focus = [];
const box = {focus() {focus.push('box')}}, button = {focus() {focus.push('button')}};
const card = {classList:{remove(){}},remove(){},querySelector(s){return s==='.kc-box'?box:button}};
const ctx=vm.createContext({HOST:{},document:{activeElement:box},localStorage:{setItem(...a){saved.push(a)}},
 setTimeout(fn){fn()},addEventListener(k,fn){events[k]=fn}});
vm.runInContext(fs.readFileSync('src/app/73-keycard.js','utf8'),ctx);
const open=()=>vm.runInContext('_kcEl = card',Object.assign(ctx,{card}));
function fire(type, values={}) {
 const e={preventDefault(){this.prevented=true},stopImmediatePropagation(){this.stopped=true},...values};
 events[type](e);return e;
}
open();
for(const key of ['ArrowDown','PageDown','Home','End',' ']){
 const e=fire('keydown',{key});assert.equal(e.stopped,true);assert.ok(!e.prevented);assert.equal(ctx.HOST.keycardOpen(),true);
}
const down=fire('pointerdown',{target:box});assert.ok(!down.prevented);assert.equal(ctx.HOST.keycardOpen(),true);
fire('click',{target:{closest(){return null}}});assert.equal(ctx.HOST.keycardOpen(),true);
fire('keydown',{key:'Tab'});assert.deepEqual(focus,['button']);
ctx.document.activeElement=button;fire('keydown',{key:'Tab',shiftKey:true});assert.deepEqual(focus,['button','box']);
fire('click',{target:{closest(){return button}}});assert.equal(ctx.HOST.keycardOpen(),false);assert.equal(saved.length,1);
open(); const action=fire('keydown',{key:'t'});assert.ok(action.prevented&&action.stopped);assert.equal(ctx.HOST.keycardOpen(),false);
open();fire('click',{target:card});assert.equal(ctx.HOST.keycardOpen(),false);
'''
    result = subprocess.run(['node', '-e', script], cwd=ROOT, capture_output=True, text=True, encoding='utf-8', timeout=30)
    assert result.returncode == 0, result.stdout + result.stderr


def test_dismissed_weapon_press_is_consumed_until_existing_keyup_release():
    script = r'''
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const events = {}, card = {classList:{remove(){}},remove(){}};
const ctx = vm.createContext({HOST:{},document:{},localStorage:{getItem(){return null},setItem(){}},
 setTimeout(fn){fn()},addEventListener(type, fn, capture){(events[type] ||= []).push({fn,capture})},card});
const read = name => fs.readFileSync('src/app/'+name,'utf8');
vm.runInContext(read('96-keybindings.js'),ctx);
vm.runInContext('HOST.keyBindings=HOST.makeKeyBindings();const keyBindings=HOST.keyBindings;',ctx);
vm.runInContext(read('73-keycard.js'),ctx);
// 原设键入口的capture监听和公共keyup释放，使用真实生产实现。
const bind=read('72-uibind.js'), point=bind.indexOf('if (keyBindings.isConsumedCode(e.code))');
const start=bind.lastIndexOf("addEventListener('keydown'",point);
const end=bind.indexOf('// 键盘',point);
vm.runInContext(bind.slice(start,end),ctx);
const fp=read('46-fpview.js');
vm.runInContext(fp.slice(fp.indexOf('HOST.isGameplayInputBlocked ='),fp.indexOf("addEventListener('keydown'")),ctx);
let gameplay=0;
function fire(type, fields) {
 const e={preventDefault(){this.prevented=true},stopImmediatePropagation(){this.stopped=true},...fields};
 for(const listener of events[type]||[]){listener.fn(e);if(e.stopped)break;}
 if(type==='keydown'&&!e.stopped&&!ctx.HOST.isKeyboardInputBlocked(e)) gameplay++;
 return e;
}
for(const [key,code] of [['g','KeyG'],['x','KeyX']]){
 vm.runInContext('_kcEl=card',ctx);
 const before=gameplay;
 fire('keydown',{key,code,repeat:false});
 assert.equal(ctx.HOST.keycardOpen(),false);
 assert.equal(ctx.HOST.keyBindings.isConsumedCode(code),true);
 for(let i=0;i<3;i++){
  const repeat=fire('keydown',{key,code,repeat:true});
  assert.ok(repeat.prevented&&repeat.stopped);
 }
 assert.equal(gameplay,before,'同一物理长按不得到达玩法入口');
 fire('keyup',{key,code});assert.equal(ctx.HOST.keyBindings.isConsumedCode(code),false);
 fire('keydown',{key,code,repeat:false});assert.equal(gameplay,before+1,'松开重按后恢复');
}
vm.runInContext('_kcEl=card',ctx);
fire('keydown',{key:'PageDown',code:'PageDown',repeat:false});
assert.equal(ctx.HOST.keycardOpen(),true);
assert.equal(ctx.HOST.keyBindings.isConsumedCode('PageDown'),false);
'''
    result = subprocess.run(['node', '-e', script], cwd=ROOT, capture_output=True, text=True, encoding='utf-8', timeout=30)
    assert result.returncode == 0, result.stdout + result.stderr
