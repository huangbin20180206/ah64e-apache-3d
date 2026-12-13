"""Regression tests for test_wind's bounded application-frame readiness gate."""
import ast
import hashlib
import json
import math
from pathlib import Path
import subprocess

import pytest

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'tools/tests/test_wind.py'
ORIGINAL_ASSERTS_SHA256 = 'b1e76940204af85634c5bb0cbb415a5fcf396e0bdb5ce8c13e880d13ab5cf057'


def helper():
    tree = ast.parse(SOURCE.read_text(encoding='utf-8-sig'))
    wanted = {'_FIRST_UPDATE_TIMEOUT_MS', '_FIRST_UPDATE_PREDICATE', '_FIRST_UPDATE_SNAPSHOT'}
    nodes = [n for n in tree.body if
             isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id in wanted for t in n.targets) or
             isinstance(n, ast.FunctionDef) and n.name == '_wait_for_first_real_update']
    scope = {}
    exec(compile(ast.Module(body=nodes, type_ignores=[]), str(SOURCE), 'exec'), scope)
    assert '_wait_for_first_real_update' in scope
    return scope


def real_run():
    tree = ast.parse(SOURCE.read_text(encoding='utf-8-sig'))
    run_node = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == 'run')
    wget = next(n.value for n in tree.body if isinstance(n, ast.Assign)
                and any(isinstance(t, ast.Name) and t.id == 'WGET' for t in n.targets))
    api = helper()
    api.update({'WGET': wget.value, 'math': math})
    exec(compile(ast.Module(body=[run_node], type_ignores=[]), str(SOURCE), 'exec'), api)
    return api['run'], wget.value, run_node


class Page:
    def __init__(self, error=None):
        self.error = error
        self.reads = 0
        self.baseline = {'time': 3.0, 'renderFrame': 12}
        self.snapshot = {'time': 3.0, 'renderFrame': 12, 'windX': 0, 'windZ': 0,
                         'hidden': False, 'paused': False}

    def evaluate(self, expression):
        self.reads += 1
        return self.baseline if self.reads == 1 else self.snapshot

    def wait_for_function(self, predicate, *args, **kwargs):
        baseline = kwargs.pop('arg', args[0] if args else None)
        timeout = kwargs.pop('timeout')
        assert not kwargs and baseline is not None
        self.predicate, self.arg, self.timeout = predicate, baseline, timeout
        if self.error:
            raise self.error
        return True


class StopAtWindRead(Exception):
    pass


class RunPage:
    def __init__(self, timeout_error=None):
        self.timeout_error = timeout_error
        self.waits = []
        self.evaluations = []
        self.baseline = {'time': 3.0, 'renderFrame': 12}
        self.snapshot = {'time': 3.0, 'renderFrame': 12, 'windX': 0, 'windZ': 0,
                         'hidden': False, 'paused': False}
        self.wind_expression = None

    def wait_for_function(self, predicate, *args, **kwargs):
        self.waits.append((predicate, args, kwargs))
        if len(self.waits) == 2 and self.timeout_error:
            raise self.timeout_error

    def evaluate(self, expression):
        self.evaluations.append(expression)
        if expression == self.wind_expression:
            raise StopAtWindRead()
        if 'time:__dbg.S.time' in expression:
            return self.baseline
        if "document.getElementById('loading')" in expression:
            return self.snapshot
        return None


def test_wait_predicate_requires_a_real_rendered_simulation_frame_but_not_wind():
    api, page = helper(), Page()
    api['_wait_for_first_real_update'](page)
    assert page.timeout == 20000
    assert page.arg == page.baseline
    assert page.reads == 1
    assert 'windx' not in page.predicate.lower() and 'windz' not in page.predicate.lower()
    assert 'hypot' not in page.predicate.lower()
    script = r'''
const vm=require('node:vm'), predicate=PREDICATE, baseline={time:3,renderFrame:12};
const cases=[
  {time:3,frame:12,windX:0,windZ:0,ok:false},
  {time:3.1,frame:12,windX:0,windZ:0,ok:false},
  {time:3,frame:13,windX:0,windZ:0,ok:false},
  {time:3.1,frame:13,windX:0,windZ:0,ok:true},
  {time:3.1,frame:13,windX:0.00001,windZ:0,ok:true}
];
const rows=cases.map(c=>{
 const window={__dbg:{S:{time:c.time},renderer:{info:{render:{frame:c.frame}}},washfx:{windX:c.windX,windZ:c.windZ}}};
 return {expected:c.ok,actual:!!vm.runInNewContext('('+predicate+') (baseline)',{window,baseline,Number})};
});
console.log(JSON.stringify(rows));
'''.replace('PREDICATE', json.dumps(page.predicate))
    result = subprocess.run(['node', '-e', script], cwd=ROOT, capture_output=True,
                            text=True, encoding='utf-8', timeout=20)
    assert result.returncode == 0, result.stderr
    rows = json.loads(result.stdout)
    assert [r['actual'] for r in rows] == [r['expected'] for r in rows]


def test_original_wind_asserts_and_sampling_contract_are_unchanged():
    source = SOURCE.read_text(encoding='utf-8-sig')
    tree = ast.parse(source)
    run = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == 'run')
    assert_nodes = sorted((n for n in ast.walk(run) if isinstance(n, ast.Assert)),
                         key=lambda n: n.lineno)
    hashes = [hashlib.sha256(ast.get_source_segment(source, n).encode()).hexdigest()
              for n in assert_nodes]
    assert len(hashes) == 13
    assert hashlib.sha256('|'.join(hashes).encode()).hexdigest() == ORIGINAL_ASSERTS_SHA256

    calls = [n for n in ast.walk(run) if isinstance(n, ast.Call)]
    assert any(isinstance(n.func, ast.Attribute) and n.func.attr == 'wait_for_timeout'
               and n.args and isinstance(n.args[0], ast.Constant) and n.args[0].value == 400
               for n in calls)
    assert any(isinstance(n, ast.For) and isinstance(n.iter, ast.Call)
               and isinstance(n.iter.func, ast.Name) and n.iter.func.id == 'range'
               and n.iter.args and isinstance(n.iter.args[0], ast.Constant)
               and n.iter.args[0].value == 8 for n in run.body)
    gate = next(i for i, n in enumerate(run.body) if isinstance(n, ast.Expr)
                and isinstance(n.value, ast.Call) and isinstance(n.value.func, ast.Name)
                and n.value.func.id == '_wait_for_first_real_update')
    first_sample = next(i for i, n in enumerate(run.body) if isinstance(n, ast.Assign)
                        and any(isinstance(t, ast.Name) and t.id == 'w0' for t in n.targets))
    assert gate < first_sample


def test_original_run_reaches_first_wget_only_after_gate_success():
    run, wget, _ = real_run()
    page = RunPage()
    page.wind_expression = wget
    with pytest.raises(StopAtWindRead):
        run(page)
    assert len(page.waits) == 2
    assert page.waits[1][2]['timeout'] == 20000
    assert page.evaluations[-1] == wget


def test_no_frame_or_paused_time_times_out_before_first_wget_and_saves_snapshot(capsys):
    run, wget, _ = real_run()
    original = TimeoutError('no application frame')
    page = RunPage(timeout_error=original)
    page.wind_expression = wget
    with pytest.raises(TimeoutError) as failure:
        run(page)
    assert failure.value is original
    assert len(page.waits) == 2 and wget not in page.evaluations
    output = capsys.readouterr().out
    assert 'WIND_FIRST_UPDATE_TIMEOUT_SNAPSHOT' in output
    assert "'renderFrame': 12" in output
