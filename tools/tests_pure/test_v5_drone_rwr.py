"""v5-drone：顶栏 RWR 反映自杀无人机锁定/俯冲（纯源码 + node 仿真）。"""
import json, pathlib, re, subprocess, textwrap

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = (ROOT / 'src/app/70-hud.js').read_text(encoding='utf-8')


def _extract_rwr_block():
    m = re.search(r"const tid0 = .*?const rCol = .*?: '';", SRC, re.S)
    assert m, '未找到 RWR 无人机优先级块'
    return m.group(0)


def _run(phase, top_id, frozen=False, suppressed=False, unavailable=False):
    js = textwrap.dedent("""
    const tf = TF; const S = {_mission: {frozen: FROZEN}};
    const samwar = {phase: PHASE}; const suppressed = SUP; const hudUnavailable = UNAV;
    BLOCK
    const rTxt0 = rTxt; console.log(JSON.stringify({t: rTxt0, c: rCol}));
    """)
    tf = {'top': {'id': top_id}} if top_id else {'top': None}
    js = (js.replace('TF', json.dumps(tf)).replace('FROZEN', json.dumps(frozen))
            .replace('PHASE', json.dumps(phase)).replace('SUP', json.dumps(suppressed))
            .replace('UNAV', json.dumps(unavailable)).replace('BLOCK', _extract_rwr_block()))
    out = subprocess.run(['node', '-e', js], capture_output=True, text=True, encoding='utf-8', check=True).stdout
    return json.loads(out)


def test_drone_lock_shows_lock():
    r = _run('idle', 'drone_lock')
    assert r['t'] == '锁定' and r['c'] == 'var(--accent2)'


def test_drone_dive_shows_inbound_warn():
    r = _run('idle', 'drone_dive')
    assert r['t'] == '来袭' and r['c'] == 'var(--warn)'


def test_priority_sam_launch_and_dive_over_sam_lock():
    assert _run('launch', 'drone_lock')['t'] == '来袭'
    assert _run('lock', 'drone_dive')['t'] == '来袭'
    assert _run('track', 'drone_lock')['t'] == '锁定'


def test_frozen_and_unavailable():
    assert _run('idle', 'drone_dive', frozen=True)['t'] == '安全'
    assert _run('idle', 'drone_dive', unavailable=True)['t'] == '---'
    assert _run('idle', None)['t'] == '安全'
