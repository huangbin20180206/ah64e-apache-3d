"""验包入口的环境隔离、权威清单计数与生产键位卡输入回归。"""
import importlib.util
import ast
import json
import os
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('package_web_under_test', ROOT / 'tools/package_web.py')
package = importlib.util.module_from_spec(spec)
spec.loader.exec_module(package)


def test_smoke_completes_first_visit_dialogs_before_engine_panel(tmp_path):
    """执行正式 smoke 的选关后流程；未读键位卡必须消费点击，不能被跳过。"""
    events = []

    class Page:
        keycard = True
        prompt = False
        started = False

        def locator(self, selector):
            page = self

            class Locator:
                def wait_for(self, *, state, **kwargs):
                    events.append(('wait', selector, state))
                    if selector == '#keycard':
                        assert page.keycard == (state == 'visible')
                    elif selector == '#btn-tour-start':
                        assert not page.keycard, '必须在任务确认盖住键位卡之前完成首次阅读'
                        page.prompt = True
                    elif selector == '#briefing-modal':
                        assert state == 'hidden' and not page.prompt

                def click(self):
                    events.append(('click', selector))
                    if selector == '#keycard .kc-dismiss':
                        assert page.keycard and not page.prompt
                        page.keycard = False
                    elif page.keycard:
                        # 73-keycard.js 的 capture click 会吞掉其他按钮事件。
                        if selector == '#btn-panel':
                            raise AssertionError('首次键位卡仍在拦截面板')
                    elif selector == '#btn-tour-start':
                        assert page.prompt
                        page.prompt = False
                        page.started = True
                    elif selector == '#btn-panel':
                        assert page.started and not page.prompt, '任务确认仍在拦截面板'
                    else:
                        raise AssertionError('首次引导使用了非确认入口：' + selector)

                def evaluate(self, expression):
                    assert selector == '#panel'
                    return True

            return Locator()

        def evaluate(self, expression):
            if 'keycardOpen' in expression:
                return not self.keycard
            if 'cutsceneState' in expression:
                return self.started
            return True

        def screenshot(self, *, path):
            if path.endswith('package-keycard.png'):
                assert self.keycard
            elif path.endswith('package-briefing.png'):
                assert self.prompt and not self.keycard
            else:
                raise AssertionError('非引导截图：' + path)

    class Harness:
        @staticmethod
        def step(pg, seconds):
            if pg.keycard:
                pg.prompt = True

    # 只截取实际 run 的引导至展开面板，不复制待修复实现，也不启动浏览器。
    tree = ast.parse((ROOT / 'tools/package_web.py').read_text(encoding='utf-8'))
    smoke = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == 'smoke_child')
    run = next(n for n in smoke.body if isinstance(n, ast.FunctionDef) and n.name == 'run')
    start = next(i for i, n in enumerate(run.body)
                 if isinstance(n, ast.Expr) and '#levelmap button.lm-lv[data-level=\"2-1\"]' in ast.unparse(n)
                 and '.click()' in ast.unparse(n)) + 1
    end = next(i for i in range(start, len(run.body))
               if isinstance(run.body[i], ast.Expr) and "locator('#btn-start').click()" in ast.unparse(run.body[i]))
    scope = dict(vars(package), pg=Page(), H=Harness(), work=tmp_path)
    exec(compile(ast.Module(body=run.body[start:end], type_ignores=[]), '<actual-smoke-guidance>', 'exec'), scope)
    assert [event[1] for event in events if event[0] == 'click'] == [
        '#keycard .kc-dismiss', '#btn-tour-start', '#btn-panel']
    assert scope['first_run_guidance'] == {
        'keycard_seen': True, 'keycard_dismissed': True,
        'briefing_prompt_seen': True, 'mission_started': True}
    # 执行实际观测记录语句，防止只在流程内部保存结果而漏写到最终证据。
    observed_write = next(n for n in run.body if isinstance(n, ast.Expr)
                          and 'smoke-observed.json' in ast.unparse(n))
    scope.update(identity='fixture', unlocked=['1-1'], distance=1.0, network=[])
    exec(compile(ast.Module(body=[observed_write], type_ignores=[]), '<actual-smoke-observed>', 'exec'), scope)
    observed = json.loads((tmp_path / 'smoke-observed.json').read_text(encoding='utf-8'))
    assert observed['first_run_guidance'] == scope['first_run_guidance']
    assert {'package-keycard.png', 'package-briefing.png'} <= set(observed['screenshots'])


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


def test_preview_keycard_supports_skip_touch_rebind_repeat_privacy_and_help():
    result = subprocess.run(['node', 'tools/tests_pure/keycard_preview_drive.js'], cwd=ROOT, capture_output=True, text=True, encoding='utf-8', timeout=30)
    assert result.returncode == 0, result.stdout + result.stderr
    assert json.loads(result.stdout)['result'] == 'PASS'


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
for(const key of ['Shift','Control','Alt','Meta']){
 const e=fire('keydown',{key});assert.equal(e.stopped,true,'阅读修饰键必须阻断后续导览处理');
 assert.ok(!e.prevented,'保留修饰键原生默认行为');assert.equal(ctx.HOST.keycardOpen(),true);
}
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
