"""读取真实浏览器夹具AST，校验收敛等待与原终值采样/断言一致。"""
import ast
import json
from pathlib import Path
import subprocess

import pytest

ROOT = next(p for p in Path(__file__).resolve().parents
            if (p / 'tools/tests/test_visual_continuity.py').is_file())
SOURCE = ROOT / 'tools/tests/test_visual_continuity.py'
CASES = [
    ('r8_failure', -.1058, -.2336, False),
    ('rounding_boundary', -.10845, -.23943252032520324, False),
    ('pitch_only', -.1107, -.2336, False),
    ('comp_only', -.1, -.2444, False),
    ('both_original_precision_ready', -.1107, -.2444, True),
]


@pytest.fixture(scope='module')
def real_fixture_snapshots():
    tree = ast.parse(SOURCE.read_text(encoding='utf-8'))
    run = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == 'run')
    waits = [n for n in ast.walk(run) if isinstance(n, ast.Call)
             and isinstance(n.func, ast.Attribute) and n.func.attr == 'wait_for_function'
             and n.args and isinstance(n.args[0], ast.Constant)
             and '__dbg.FLY.pitch' in str(n.args[0].value)]
    assert len(waits) == 1, '必须定位真实落地收敛等待'
    fin_assignments = [n for n in ast.walk(run) if isinstance(n, ast.Assign)
                       and any(isinstance(t, ast.Name) and t.id == 'fin' for t in n.targets)]
    assert len(fin_assignments) == 1
    fin_call = fin_assignments[0].value
    assert isinstance(fin_call, ast.Call) and isinstance(fin_call.args[0], ast.Constant)
    terminal = [n for n in ast.walk(run) if isinstance(n, ast.Assert)
                and isinstance(n.msg, ast.Tuple) and n.msg.elts
                and isinstance(n.msg.elts[0], ast.Constant)
                and n.msg.elts[0].value in (
                    'A: ground pitch not converged',
                    'A: comp should reach GROUND_PITCH_COMP')]
    assert len(terminal) == 2, '保留并执行原两项终值assert'
    payload = {'wait': waits[0].args[0].value,
               'fin': fin_call.args[0].value, 'cases': CASES}
    script = r'''
const vm=require('node:vm'),payload=JSON.parse(process.argv[1]);
const rows=payload.cases.map(([name,pitch,comp])=>{
 const scope=vm.createContext({__dbg:Object.freeze({FLY:Object.freeze({pitch,comp})})});
 return {name,ready:!!vm.runInContext('"use strict";('+payload.wait+')()',scope),
   fin:vm.runInContext('"use strict";'+payload.fin,scope)};
});
console.log(JSON.stringify(rows));
'''
    result = subprocess.run(['node', '-e', script, json.dumps(payload)], cwd=ROOT,
                            capture_output=True, text=True, encoding='utf-8', timeout=20)
    assert result.returncode == 0, result.stderr
    rows = {r['name']: r for r in json.loads(result.stdout)}
    for row in rows.values():
        outcomes = []
        for node in terminal:
            code = compile(ast.Module(body=[node], type_ignores=[]), str(SOURCE), 'exec')
            try:
                exec(code, {'fin': row['fin']})
                outcomes.append(True)
            except AssertionError:
                outcomes.append(False)
        row['terminal_ready'] = all(outcomes)
    return rows


@pytest.mark.parametrize('name,pitch,comp,expected', CASES, ids=[r[0] for r in CASES])
def test_real_wait_matches_original_terminal_asserts(real_fixture_snapshots, name, pitch, comp, expected):
    row = real_fixture_snapshots[name]
    assert row['terminal_ready'] is expected, ('原终值标准发生变化', row)
    assert row['ready'] is expected, ('等待必须覆盖原终值采样精度与两项原阈值', row)
