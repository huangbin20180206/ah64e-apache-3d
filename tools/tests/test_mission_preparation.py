# -*- coding: utf-8 -*-
"""任务准备单项浏览器验收；仅模拟生产逻辑推进，不测 FPS。

动态执行由负责人在最终 build 和独立 dist 服务之后进行。测试夹具仅使用
既有 __dbg：解锁、旧偏好、暖机、目标完成和独立门禁边界。巡航不改坐标。
"""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import time
import traceback
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

ROOT = Path(__file__).resolve().parents[2]
VIEWPORTS = [(320, 568), (390, 844), (667, 375), (844, 390)]
IDS = ['chk-gun', 'chk-rocket', 'chk-hellfire']
READY = '() => !!(window.__dbg?.apache && __dbg.rig && __dbg.HOST.missionPreparation && __dbg.step)'
TOL = 1e-6
H = None
OUT = None
RESULT = {'status': 'RUNNING', 'stages': [], 'screenshots': [], 'errors': [],
          'limits': ['生产 tick 同步推进仅证明逻辑，不代表 FPS 或实机性能',
                     '净空仅限两试点固定直达/侧向路线，不覆盖手动偏航和其他战区',
                     '不验证玩家胜率、防空规避、油耗收益及真实触摸设备'],
          'fixtures': ['隔离浏览器通过既有 progress 内存解锁；不冒充真实通关',
                       '真实 T 起飞前仅预热 S.running/S.spin；巡航内不设置 FLY 坐标',
                       '独立 home 门禁通过既有 __dbg 布置位置/高度/目标；不纳入净空轨迹',
                       '旧 checked/disabled 使用既有 DOM 状态布置；退出检查完整恢复',
                       '测试临时透传包装 theater/canyon.collide 和 resources.update 只记录返回/事件，finally 恢复']}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def file_sha(path):
    return sha(Path(path).read_bytes())


def git_state():
    def git(*args):
        p = subprocess.run(['git', *args], cwd=ROOT, capture_output=True, text=True, encoding='utf-8', check=True)
        return p.stdout.strip()
    full_dirty = git('status', '--porcelain=v1', '--untracked-files=all')
    git_root = Path(git('rev-parse', '--show-toplevel')).resolve()
    try:
        output_relative = OUT.resolve().relative_to(git_root).as_posix()
    except ValueError:
        output_relative = None
    # 保留完整原件；仅本次OUT是本脚本授权写入的证据，其他路径仍参与判定。
    candidate_dirty = git('status', '--porcelain=v1', '--untracked-files=all', '--',
                          ':/', ':(top,literal,exclude)' + output_relative) if output_relative else full_dirty
    return {'head': git('rev-parse', 'HEAD'), 'dirty': full_dirty,
            'candidateDirty': candidate_dirty, 'excludedOutput': output_relative}


def same_identity(before, after):
    return bool(before and before['files'] == after['files']
                and before['git']['head'] == after['git']['head']
                and before['git']['candidateDirty'] == after['git']['candidateDirty']
                and before['git']['excludedOutput'] == after['git']['excludedOutput'])


def identity():
    files = sorted(p for p in (ROOT / 'src').rglob('*') if p.is_file())
    files += [ROOT / 'dist/index.html', ROOT / 'dist/app-check.mjs', Path(__file__).resolve()]
    return {'git': git_state(), 'files': {p.relative_to(ROOT).as_posix():
            {'sha256': file_sha(p), 'mtime_ns': p.stat().st_mtime_ns, 'bytes': p.stat().st_size} for p in files}}


def flush():
    # 原子替换仅限本次独占目录中的增量文件；不会覆盖其他 run。
    temp = OUT / 'evidence.tmp.json'
    temp.write_text(json.dumps(RESULT, ensure_ascii=False, indent=2), encoding='utf-8')
    temp.replace(OUT / 'evidence.json')


def stage(name, action):
    entry = {'name': name, 'status': 'RUNNING', 'started': time.time()}
    RESULT['stages'].append(entry)
    flush()
    print('PREPARATION stage:', name, flush=True)
    try:
        entry['evidence'] = action()
        entry['status'] = 'PASS'
    except Exception as error:
        entry['status'] = 'FAIL'
        entry['reason'] = f'{type(error).__name__}: {error}'
        entry['traceback'] = traceback.format_exc()
        raise
    finally:
        entry['ended'] = time.time()
        flush()


SNAPSHOT = r"""() => {
  const B=__dbg,m=B.mission,r=B.rig,F=B.FLY;
  const controls=Object.fromEntries(['chk-gun','chk-rocket','chk-hellfire'].map(id=>{
    const e=document.getElementById(id);return [id,{checked:e.checked,disabled:e.disabled}]}));
  return {level:m?.levelId,phase:m?.phase,frozen:m?.frozen,returning:m?.returning,
    preparation:m?.preparation,deployment:m?.deployment,locked:B.HOST.missionPreparation.locked(),
    effective:B.HOST.missionPreparation.ammo(m),round:B.S._missionRound,t0:m?.t0,
    baselines:[m?.gun0,m?.rk0,m?.hf0],shotsBy:m?.shotsBy,hits:m?.hits,hitsBy:m?.hitsBy,
    fly:{state:F.state,x:F.x,z:F.z,worldAlt:F.alt,userAlt:F.userAlt},
    running:B.S.running,spin:B.S.spin,autoTO:B.S._autoTO,
    rig:{ammo:[r.gunAmmo,r.rocketAmmo,r.hfAmmo],gun:r.barrel?.visible,pods:B.apache.rocketPods.map(n=>n.visible),
      hf:r.hfList.map(n=>({uuid:n.uuid,visible:n.visible,launched:r.launched.has(n)})),
      gunOn:r.gunOn,rocketOn:r.rocketOn},controls,
    hud:['v-gun','v-rk','v-hf'].map(id=>document.getElementById(id)?.textContent),
    checked:Array.from(document.querySelectorAll('.mission-preparation input')).map(n=>({name:n.name,value:n.value,checked:n.checked,disabled:n.disabled})),
    bodyText:document.getElementById('mission-body')?.innerText,
    cutscene:B.cutsceneState,owner:B.camSeqOwner,sortie:B.HOST.sortie.state(),
    damage:B.targets._heliDmg,canyonStrikes:B.targets.canyon?.strikes,resources:B.resources.state(),
    storage:Object.fromEntries(Object.entries(localStorage).sort()),viewport:[innerWidth,innerHeight]};
}"""


def snap(pg):
    return pg.evaluate(SNAPSHOT)


def capture(pg, name, **extra):
    path = OUT / (name + '.png')
    assert not path.exists(), f'禁止覆盖截图 {path}'
    state = snap(pg)
    pg.screenshot(path=str(path))
    record = {'name': name, 'path': str(path.resolve()), 'sha256': file_sha(path), 'state': state, **extra}
    RESULT['screenshots'].append(record)
    flush()
    return state


def attach_errors(pg, prefix):
    pg.on('pageerror', lambda e: RESULT['errors'].append(prefix + ' pageerror: ' + str(e)))
    pg.on('console', lambda m: RESULT['errors'].append(prefix + ' console.error: ' + m.text) if m.type == 'error' else None)
    pg.on('requestfailed', lambda request: RESULT['errors'].append(
        prefix + ' requestfailed: ' + request.url + ' ' + str(request.failure)))
    pg.on('response', lambda response: RESULT['errors'].append(
        prefix + ' HTTP ' + str(response.status) + ': ' + response.url) if response.status >= 400 else None)


def drain_network(pg, prefix):
    try:
        pg.wait_for_load_state('networkidle', timeout=15000)
        return {'page': prefix, 'networkidle': True}
    except Exception as error:
        RESULT['errors'].append(prefix + ' networkidle: ' + str(error))
        return {'page': prefix, 'networkidle': False, 'reason': str(error)}


def close_control_panel(pg):
    # 窄屏普通简报会给展开的控制面板让位；沿真实按钮收起，再读准备控件。
    if pg.locator('#panel').evaluate("el => !el.classList.contains('hide')"):
        pg.locator('#btn-panel').click()
    pg.wait_for_function("() => document.getElementById('panel').classList.contains('hide')", timeout=10000)


def prepare(pg):
    pg.wait_for_function(READY, timeout=90000)
    pg.evaluate("""() => {const B=__dbg;B.audio.enabled=false;B.S._guide=0;B.S._train=0;
      document.querySelector('#hint-close')?.click();
      // 仅隔离页内存解锁，不调用会_persist的toggleAllUnlocked。
      if(!B.progress.isAllUnlocked())B.progress._mem.allUnlocked=true;
      B.HOST.appMode.set('play');document.activeElement?.blur();}""")
    # 进入play会打开战役地图并暂停；先点真实关闭入口，再等待解除暂停。
    # 此初始化同时供主页面、额外触屏context和正常过场入口复用。
    if pg.evaluate('__dbg.HOST.appMode.mapOpen'):
        pg.locator('#levelmap .lm-close').click()
    pg.wait_for_function('() => !__dbg.HOST.appMode.mapOpen && !__dbg.HOST.uiSession.paused', timeout=10000)
    close_control_panel(pg)


def enter(pg, level):
    assert pg.evaluate('id => __dbg.startLevel(id)', level) is True, level
    close_control_panel(pg)
    H.step(pg, .2)
    pg.locator('#mission').wait_for(state='visible', timeout=10000)
    state = snap(pg)
    assert state['phase'] == 'briefing' and state['fly']['state'] == 'ground', state
    assert state['preparation']['routeId'] == 'direct' and state['preparation']['loadoutId'] == 'hellfire', state
    return state


def radio(pg, group, value, touch=False):
    return pg.locator(f'input[name="mission-prep-{group}"][value="{value}"]')


def choose(pg, route, loadout, touch=False):
    for group, value in [('route', route), ('loadout', loadout)]:
        item = radio(pg, group, value)
        label = item.locator('..')
        label.scroll_into_view_if_needed()
        if touch:
            label.tap()
        else:
            label.click()
    H.step(pg, 1 / 30)
    actual = snap(pg)
    assert [actual['preparation']['routeId'], actual['preparation']['loadoutId']] == [route, loadout], actual
    return actual


def assert_ammo(state, level, loadout):
    wanted = [1200, 38 if loadout == 'hellfire' else (42 if level == '2-1' else 44), 8 if loadout == 'hellfire' else 0]
    assert state['rig']['ammo'] == wanted, state
    assert state['effective'] == dict(zip(['gun', 'rocket', 'hellfire'], wanted)), state
    assert state['preparation']['ammo'] == state['effective'], state
    assert state['hud'] == list(map(str, wanted)), state
    assert state['rig']['gun'] and all(state['rig']['pods']), state
    assert len(state['rig']['hf']) == 8 and all(n['visible'] == (loadout == 'hellfire') and not n['launched'] for n in state['rig']['hf']), state
    assert all(v['disabled'] and v['checked'] == (key != 'chk-hellfire' or loadout == 'hellfire') for key, v in state['controls'].items()), state
    assert state['deployment']['route'] == state['preparation']['route'], state
    assert len(state['preparation']['route']) == (2 if state['preparation']['routeId'] == 'direct' else 3), state
    assert state['deployment']['home']['alt'] == 0, state
    if state['phase'] == 'briefing':
        for number in wanted:
            assert str(number) in state['bodyText'], ('简报缺实际数量', number, state)


def assert_no_input_leak(before, after):
    for key in ['running', 'spin', 'autoTO']:
        assert before.get(key) == after.get(key), (key, before, after)
    assert before['fly'] == after['fly'], (before, after)
    assert not after['rig']['gunOn'] and not after['rig']['rocketOn'], after


def probe_refs(pg):
    pg.evaluate("""() => {const B=__dbg,m=B.mission;window.__prepRefs={m,round:B.S._missionRound,scene:B.W.scene,
      targets:B.targets.targets,enemies:B.enemyAir.units,resources:B.resources,
      resourceState:JSON.stringify(B.resources.state()),cut:B.cutsceneState,t0:m.t0,
      shots:m.shotsBy,hits:m.hits,deployment:m.deployment,home:m.deployment.home,rally:m.deployment.rally};}""")


def check_refs(pg):
    value = pg.evaluate("""() => {const B=__dbg,m=B.mission,p=window.__prepRefs;return {
      mission:m===p.m,round:B.S._missionRound===p.round,scene:B.W.scene===p.scene,
      targets:B.targets.targets===p.targets,enemies:B.enemyAir.units===p.enemies,resources:B.resources===p.resources,
      resourceState:JSON.stringify(B.resources.state())===p.resourceState,
      cutscene:JSON.stringify(B.cutsceneState)===JSON.stringify(p.cut),t0:m.t0===p.t0,shots:m.shotsBy===p.shots,
      hits:m.hits===p.hits,deployment:m.deployment===p.deployment,home:m.deployment.home===p.home,rally:m.deployment.rally===p.rally};}""")
    assert all(value.values()), ('改选重启或改变本局', value)
    return value


def combinations(pg):
    cases = []
    for level in ['2-1', '3-1']:
        for route in ['direct', 'flank']:
            for loadout in ['hellfire', 'unguided']:
                before = enter(pg, level)
                probe_refs(pg)
                state = choose(pg, route, loadout)
                assert_ammo(state, level, loadout)
                assert_no_input_leak(before, state)
                refs = check_refs(pg)
                capture(pg, f'combination-{level}-{route}-{loadout}')
                # 路线改选不装填：轻微消耗夹具后只改路线并检查库存不变。
                route_only = pg.evaluate("""() => {const B=__dbg;B.rig.gunAmmo--;const before=B.rig.gunAmmo;
                  const p=B.mission.preparation;const ok=B.HOST.missionPreparation.update(p.routeId==='direct'?'flank':'direct',p.loadoutId);
                  return {ok,before,after:B.rig.gunAmmo};}""")
                assert route_only['ok'] and route_only['before'] == route_only['after'], route_only
                record = {'level': level, 'route': route, 'loadout': loadout, 'state': state, 'references': refs, 'routeOnlyNoReload': route_only}
                cases.append(record)
                RESULT['combinations'] = cases
                flush()
    return cases


GEOMETRY = r"""el => {
  const r=el.getBoundingClientRect(),body=document.getElementById('mission-body'),b=body.getBoundingClientRect();
  const points=[[r.left+r.width/2,r.top+r.height/2],[r.left+1,r.top+r.height/2],
    [r.right-1,r.top+r.height/2],[r.left+r.width/2,r.top+1],[r.left+r.width/2,r.bottom-1]];
  const hits=points.map(([x,y])=>{const t=document.elementFromPoint(x,y);return {x,y,hit:!!t&&(t===el||el.contains(t)),top:t?.id||t?.className}});
  const visible=r.left>=0&&r.right<=innerWidth+.1&&r.top>=Math.max(0,b.top)-.1&&r.bottom<=Math.min(innerHeight,b.bottom)+.1;
  const boxes={};for(const id of ['top','sortie-nav','mstick-l','mstick-r','mfire']){
    const n=document.getElementById(id);if(!n)continue;const q=n.getBoundingClientRect(),s=getComputedStyle(n);
    if(q.width&&q.height&&s.display!=='none'&&s.visibility!=='hidden'&&Number(s.opacity)>.05)
      boxes[id]={left:q.left,right:q.right,top:q.top,bottom:q.bottom,overlap:Math.min(r.right,q.right)-Math.max(r.left,q.left)>1&&Math.min(r.bottom,q.bottom)-Math.max(r.top,q.top)>1};}
  return {width:r.width,height:r.height,left:r.left,top:r.top,bottom:r.bottom,right:r.right,hits,visible,boxes,
    overflow:document.documentElement.scrollWidth>innerWidth||body.scrollWidth>body.clientWidth+1,
    scroll:{top:body.scrollTop,total:body.scrollHeight,height:body.clientHeight},active:{name:document.activeElement?.name,value:document.activeElement?.value}};
}"""


def layout_case(pg, width, height, touch):
    pg.set_viewport_size({'width': width, 'height': height})
    enter(pg, '2-1')
    start = snap(pg)
    rows = []
    assert pg.locator('.mission-preparation fieldset').count() == 2
    assert pg.locator('.mission-preparation input[type=radio]').count() == 4
    for group, values in [('route', ['direct', 'flank']), ('loadout', ['hellfire', 'unguided'])]:
        for value in values:
            item = radio(pg, group, value)
            label = item.locator('..')
            label.scroll_into_view_if_needed()
            geom = label.evaluate(GEOMETRY)
            assert geom['width'] >= 44 and geom['height'] >= 44, geom
            assert geom['visible'] and not geom['overflow'] and all(p['hit'] for p in geom['hits']), geom
            assert not any(p['overlap'] for p in geom['boxes'].values()), ('被 HUD/触控条遮挡', geom)
            label.tap() if touch else label.click()
            assert radio(pg, group, value).is_checked(), (group, value)
            assert_no_input_leak(start, snap(pg))
            rows.append({'group': group, 'value': value, 'geometry': geom, 'device': 'tap' if touch else 'mouse'})
            if touch and value in ['flank', 'unguided']:
                capture(pg, f'layout-{width}x{height}-touch-selected-{group}-{value}',
                        selected={'group': group, 'value': value, 'geometry': geom, 'device': 'tap'})
    # 原生 radio 键盘：方向键选择，空格保留原生默认；重绘后焦点与滚动保留。
    item = radio(pg, 'route', 'direct')
    label = item.locator('..')
    label.scroll_into_view_if_needed()
    label.tap() if touch else label.click()
    item = radio(pg, 'route', 'direct')
    assert item.is_checked(), '键盘前置必须真实选中direct'
    item.focus()
    assert item.evaluate('el => document.activeElement===el'), '键盘前置direct未聚焦'
    old = pg.evaluate("({scroll:document.getElementById('mission-body').scrollTop,panelScroll:document.getElementById('mission').scrollTop,spin:__dbg.S.spin})")
    pg.evaluate(r"""() => {const ui=__dbg.HOST.operationUI,original=ui.capturePreparationState;
      const probe={captures:[],restored:false};
      ui.capturePreparationState=function(...args){const state=original.apply(this,args);
        probe.captures.push(JSON.parse(JSON.stringify(state)));return state;};
      probe.restore=()=>{ui.capturePreparationState=original;probe.restored=ui.capturePreparationState===original;};
      window.__prepKeyboardCapture=probe;}""")
    try:
        pg.keyboard.press('ArrowRight')
        focus = pg.evaluate("({name:document.activeElement.name,value:document.activeElement.value,scroll:document.getElementById('mission-body').scrollTop,panelScroll:document.getElementById('mission').scrollTop})")
    finally:
        keyboard_capture = pg.evaluate("() => {const p=window.__prepKeyboardCapture;p.restore();return {captures:p.captures,restored:p.restored}}")
        RESULT.setdefault('keyboardCapture', []).append({'viewport': [width, height], 'touch': touch,
                                                        'before': old, **keyboard_capture})
        flush()
    assert keyboard_capture['restored'], keyboard_capture
    assert focus['name'] == 'mission-prep-route' and focus['value'] == 'flank', focus
    assert radio(pg, 'route', 'flank').is_checked(), focus
    captured = next((state for state in keyboard_capture['captures'] if state.get('focus')
                     and state['focus'].get('name') == 'mission-prep-route'
                     and state['focus'].get('value') == 'flank'), None)
    assert captured is not None, ('真实ArrowRight重绘前未捕获聚焦radio', keyboard_capture)
    focus['nativeFocusScroll'] = captured['bodyScroll'] - old['scroll']
    focus['nativeFocusPanelScroll'] = captured['panelScroll'] - old['panelScroll']
    focus['capturedBeforeRender'] = captured
    assert abs(focus['scroll'] - captured['bodyScroll']) <= 2, (captured, focus)
    assert abs(focus['panelScroll'] - captured['panelScroll']) <= 2, (captured, focus)
    pg.keyboard.press('Space')
    assert_no_input_leak(start, snap(pg))
    # 所有准备项已逐项真实滚达；再以真实滚轮抵达简报尾部。
    body = pg.locator('#mission-body')
    box = body.bounding_box()
    pg.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
    pg.mouse.wheel(0, 10000)
    pg.wait_for_function("() => {const b=document.getElementById('mission-body');return b.scrollHeight-b.clientHeight-b.scrollTop<2}", timeout=5000)
    screenshot = capture(pg, f'layout-{width}x{height}-' + ('touch' if touch else 'mouse'), options=rows, focus=focus)
    fly_entry = None
    if touch:
        # 独立有意起飞case，放在无输入泄漏断言之后；不把主动tap误算成泄漏。
        button = pg.locator('#mf-fly')
        button.scroll_into_view_if_needed()
        geometry = button.evaluate(r"""el => {const r=el.getBoundingClientRect(),s=getComputedStyle(el);
          const points=[[r.left+r.width/2,r.top+r.height/2],[r.left+1,r.top+r.height/2],
            [r.right-1,r.top+r.height/2],[r.left+r.width/2,r.top+1],[r.left+r.width/2,r.bottom-1]];
          return {width:r.width,height:r.height,left:r.left,right:r.right,top:r.top,bottom:r.bottom,
            visible:s.display!=='none'&&s.visibility!=='hidden'&&Number(s.opacity)>.05,
            inViewport:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,
            hits:points.map(([x,y])=>{const t=document.elementFromPoint(x,y);return {x,y,hit:t===el||el.contains(t),top:t?.id||t?.className}})};}""")
        assert geometry['width'] >= 44 and geometry['height'] >= 44, geometry
        assert geometry['visible'] and geometry['inViewport'] and all(p['hit'] for p in geometry['hits']), geometry
        before_fly = snap(pg)
        assert before_fly['fly']['state'] == 'ground' and not before_fly['locked'], before_fly
        button.tap()
        H.step(pg, 1 / 30)
        after_fly = snap(pg)
        assert after_fly.get('autoTO') or after_fly['fly']['state'] == 'up', after_fly
        fly_entry = {'geometry': geometry, 'before': before_fly, 'after': after_fly,
                     'lock': reject_change(pg, '触摸mf-fly起飞入口')}
        capture(pg, f'layout-{width}x{height}-touch-fly-locked', flyEntry=fly_entry)
    return {'viewport': [width, height], 'touch': touch, 'options': rows, 'focus': focus,
            'state': screenshot, 'flyEntry': fly_entry}


def layouts(pg, url):
    values = []
    for width, height in VIEWPORTS:
        values.append(layout_case(pg, width, height, False))
        context = H.browser.new_context(viewport={'width': width, 'height': height}, has_touch=True, is_mobile=True)
        extra = None
        try:
            extra = context.new_page()
            attach_errors(extra, f'touch-{width}x{height}')
            extra.goto(url, wait_until='domcontentloaded')
            prepare(extra)
            values.append(layout_case(extra, width, height, True))
        except Exception:
            if extra is not None:
                capture(extra, f'failure-touch-{width}x{height}')
            raise
        finally:
            try:
                if extra is not None:
                    RESULT.setdefault('networkDrain', []).append(drain_network(extra, f'touch-{width}x{height}'))
            finally:
                if extra is not None:
                    extra.close()
                context.close()
        RESULT['layouts'] = values
        flush()
    pg.set_viewport_size({'width': 1280, 'height': 800})
    return values


def reject_change(pg, label):
    before = snap(pg)
    okay = pg.evaluate("() => __dbg.HOST.missionPreparation.update('flank','unguided')")
    after = snap(pg)
    assert okay is False and before['preparation'] == after['preparation'], (label, before, after)
    assert after['locked'], (label, after)
    if after['checked']:
        assert all(n['disabled'] for n in after['checked']), (label, after)
    return {'label': label, 'before': before, 'after': after, 'accepted': okay}


def takeoff(pg):
    pg.evaluate('() => {__dbg.S.running=true;__dbg.S.spin=1;document.activeElement?.blur()}')
    pg.keyboard.press('t')
    # 起飞动作开始、任务仍可能 briefing 的第一帧就必须锁。
    H.step(pg, 1 / 30)
    locked = reject_change(pg, '起飞首帧')
    H.step_until(pg, "() => __dbg.FLY.state==='hover' && __dbg.FLY.alt>4", 25, chunk=.5, label='真实T起飞')
    assert pg.evaluate("__dbg.mission.phase==='active'")
    return locked


def queued_takeoff(pg):
    enter(pg, '2-1')
    pg.evaluate('() => {__dbg.S.running=false;__dbg.S.spin=0;document.activeElement?.blur()}')
    pg.keyboard.press('t')
    H.step(pg, 1 / 30)
    actual = snap(pg)
    assert actual['fly']['state'] == 'ground' and actual['phase'] == 'briefing' and actual['autoTO'], actual
    return reject_change(pg, '低转速预约起飞仍在ground/briefing')


def install_observers(pg):
    return pg.evaluate(r"""() => {const B=__dbg,p={events:[],resourceEvents:[],restores:[],installed:[]};
      const wrap=(o,k,label,resource=false)=>{if(!o||typeof o[k]!=='function')throw Error('缺观察入口 '+label);
        const original=o[k];const wrapper=function(...args){const out=original.apply(this,args);
          if(resource){for(const e of this.events)p.resourceEvents.push({time:B.S.time,...e});}
          else if(out)p.events.push({kind:label,result:out,time:B.S.time,x:B.FLY.x,z:B.FLY.z,alt:B.FLY.alt});
          return out;};o[k]=wrapper;p.installed.push(label);p.restores.push(()=>{o[k]=original;return o[k]===original});};
      wrap(B.HOST.theater,'collide','theater');wrap(B.targets.canyon,'collide','canyon');
      wrap(B.resources,'update','resources',true);window.__prepObserve=p;return p.installed;}""")


def restore_observers(pg):
    return pg.evaluate("() => {const p=window.__prepObserve;if(!p)return null;const restored=p.restores.map(f=>f());return {installed:p.installed,restored,events:p.events,resourceEvents:p.resourceEvents}}")


TRACE = r"""a => {const B=__dbg,F=B.FLY,m=B.mission,p=window.__prepObserve,rows=[];
  const take=()=>{const s=B.HOST.sortie.state(),ground=B.HOST.groundHeightAt(F.x,F.z);return {
    t:B.S.time,x:F.x,z:F.z,worldAlt:F.alt,ground,agl:F.alt-ground,state:F.state,
    speed:s.speed,motion:s.homeCheck?.speed,index:s.index,on:s.on,returning:s.returning,
    homeStable:s.homeStable,phase:m.phase,damage:B.targets._heliDmg,
    canyonStrikes:B.targets.canyon.strikes,collisionEvents:p.events.length};};
  rows.push(take());let elapsed=0;
  while(B.HOST.sortie.state().on && elapsed<a.seconds){
    const advanced=B.step(a.h,a.h);if(Math.abs(advanced-a.h)>1e-9)throw Error('生产tick没有完整推进');
    elapsed+=advanced;const row=take(),prev=rows[rows.length-1];
    row.dt=advanced;row.step=Math.hypot(row.x-prev.x,row.z-prev.z);
    row.altStep=Math.abs(row.worldAlt-prev.worldAlt);rows.push(row);
  }return {rows,elapsed,ended:!B.HOST.sortie.state().on,events:p.events.slice(),
    route:m.deployment.route,rallyReached:m.rallyReached,homeRequested:m._homeRequested};}"""


def trajectory(pg, name):
    trace = pg.evaluate(TRACE, {'h': 1 / 30, 'seconds': 180})
    # 完整逐帧数据单独增量落盘，主JSON保存hash与汇总。
    path = OUT / (name + '-frames.json')
    assert not path.exists()
    path.write_text(json.dumps(trace, ensure_ascii=False, indent=1), encoding='utf-8')
    rows = trace['rows']
    summary = {'file': str(path), 'sha256': file_sha(path), 'frames': len(rows), 'elapsed': trace['elapsed'],
               'minAGL': min(r['agl'] for r in rows), 'maxStep': max(r.get('step', 0) for r in rows),
               'maxAltitudeStep': max(r.get('altStep', 0) for r in rows),
               'tolerance': TOL, 'waypoints': [r for i, r in enumerate(rows) if i == 0 or r['index'] != rows[i - 1]['index']],
               'first': rows[0], 'last': rows[-1], 'ended': trace['ended'], 'events': trace['events']}
    RESULT.setdefault('trajectories', []).append({'name': name, **summary})
    flush()
    assert trace['ended'] and len(rows) > 2, summary
    assert summary['minAGL'] >= 3 - TOL, ('生产地形净空不足', summary)
    assert summary['maxStep'] <= 1.21 + TOL, ('逐帧不连续', summary)
    assert summary['maxAltitudeStep'] <= 7 / 30 + TOL, ('非积分高度跳跃', summary)
    assert not trace['events'], ('擦碰事件', summary)
    assert all(r['damage'] == rows[0]['damage'] and r['canyonStrikes'] == rows[0]['canyonStrikes'] for r in rows), ('损伤或峡谷擦碰', summary)
    assert all(r['state'] == 'hover' and r['phase'] == 'active' for r in rows), summary
    return summary


def fire_and_wp(pg, loadout):
    shot = pg.evaluate(r"""() => {const B=__dbg,r=B.rig,m=B.mission,pre=[r.gunAmmo,r.rocketAmmo,r.hfAmmo];
      r.gunOn=true;r.rocketOn=true;try{r.update(.1,B.W.camera,B.S.time,B.S.spin);}finally{r.gunOn=false;r.rocketOn=false;}
      const launch=r.launchHf();const launched=Array.from(r.launched);
      const paths=[];for(const id of ['chk-gun','chk-rocket','chk-hellfire','chk-radar']){
        const e=document.getElementById(id),before=e.checked;e.checked=!before;e.dispatchEvent(new Event('change',{bubbles:true}));
        paths.push({id,gun:r.barrel.visible,pods:B.apache.rocketPods.map(n=>n.visible),
          hf:r.hfList.map(n=>({visible:n.visible,launched:r.launched.has(n)})),launchedStayedHidden:launched.every(n=>!n.visible)});
        if(id==='chk-radar'){e.checked=before;e.dispatchEvent(new Event('change',{bubbles:true}));}}
      return {pre,post:[r.gunAmmo,r.rocketAmmo,r.hfAmmo],launch,paths,shots:m.shotsBy,
        gun0:m.gun0,rk0:m.rk0,hf0:m.hf0,t0:m.t0,hits:m.hits};}""")
    assert shot['post'][0] < shot['pre'][0] and shot['post'][1] < shot['pre'][1], shot
    assert shot['shots']['1'] > 0 and shot['shots']['2'] > 0, shot
    assert shot['launch'] == (loadout == 'hellfire'), shot
    assert shot['post'][2] == (7 if loadout == 'hellfire' else 0), shot
    for p in shot['paths']:
        assert p['gun'] and all(p['pods']) and p['launchedStayedHidden'], p
        assert all(n['visible'] == (loadout == 'hellfire' and not n['launched']) for n in p['hf']), p
    H.step(pg, 1 / 30)
    state = snap(pg)
    assert state['hud'] == list(map(str, state['rig']['ammo'])), state
    return shot


def journeys(pg):
    cases = []
    for level in ['2-1', '3-1']:
        for route in ['direct', 'flank']:
            loadout = 'hellfire' if route == 'direct' else 'unguided'
            name = f'{level}-{route}-{loadout}'
            enter(pg, level)
            choose(pg, route, loadout)
            takeoff_lock = takeoff(pg)
            active_lock = reject_change(pg, 'active')
            observed = install_observers(pg)
            case = {'name': name, 'observers': observed, 'takeoffLock': takeoff_lock, 'activeLock': active_lock}
            cases.append(case)
            RESULT['journeys'] = cases
            flush()
            try:
                H.step(pg, .2)
                pg.locator('#sortie-cruise').click()
                assert pg.evaluate('__dbg.HOST.sortie.state().on')
                pg.evaluate('document.activeElement?.blur()')
                case['outbound'] = trajectory(pg, name + '-out')
                assert pg.evaluate('__dbg.mission.rallyReached')
                case['shots'] = fire_and_wp(pg, loadout)
                # 战斗目标保留，返航是实际补给返航，避免达成目标后1.5s结算截断3s补给。
                pg.locator('#sortie-return').click()
                assert pg.evaluate('__dbg.HOST.sortie.state().on && __dbg.HOST.sortie.state().returning')
                pg.evaluate('document.activeElement?.blur()')
                case['return'] = trajectory(pg, name + '-back')
                assert not pg.evaluate('__dbg.mission._homeRequested')
                before = snap(pg)
                pg.evaluate('window.__prepShotsRef=__dbg.mission.shotsBy')
                H.step_until(pg, '() => __dbg.resources.state().resupplied', 6, chunk=.1, label='真实返场FARP生产补给')
                H.step(pg, 1 / 30)
                after = snap(pg)
                assert_ammo(after, level, loadout)
                for key in ['baselines', 'shotsBy', 'hits', 't0']:
                    assert before.get(key) == after.get(key), ('补给改写统计', key, before, after)
                assert pg.evaluate('window.__prepShotsRef===__dbg.mission.shotsBy')
                events = pg.evaluate('window.__prepObserve.resourceEvents')
                assert any(e['type'] == 'resupplied' for e in events), events
                case['resupply'] = {'before': before, 'after': after, 'events': events}
                # 返航落地后仍禁改，使用真实T进入降落状态并推进。
                pg.keyboard.press('t')
                H.step_until(pg, "() => __dbg.FLY.state==='ground'", 20, chunk=.2, label='返航T落地')
                case['landedLock'] = reject_change(pg, '返航落地')
                capture(pg, name + '-resupplied-landed')
            finally:
                case['observerRestore'] = restore_observers(pg)
                flush()
                assert all(case['observerRestore']['restored']), case
    return cases


def home_gates(pg):
    enter(pg, '2-1')
    takeoff(pg)
    # 仅此阶段布置完成/位置：与航迹JSON完全分开。
    pg.evaluate("() => {const B=__dbg;B.FLY.alt=20;B.FLY.userAlt=20;for(const t of B.targets.targets)if(t.alive)B.targets.destroy(t,3)}")
    H.step_until(pg, '() => __dbg.mission.returning', 8, chunk=.1, label='生产目标完成转返航')
    evidence = pg.evaluate(r"""() => {const B=__dbg,F=B.FLY,m=B.mission,h=m.deployment.home,rows=[];
      const clear0=B.progress.rec('2-1').clears,saved=localStorage.getItem('ah64_progress');
      const previousRunning=B.S.running;B.HOST.releaseGameplayInput();
      // 独立边界夹具：停用running门控的环绕风漂移，保持原生产判定/飞行tick。
      B.S.running=false;const fixture={kind:'home-gates-only',previousRunning,
        runningDuring:B.S.running,inputReleased:true};
      try {
      const sample=label=>{const s=B.HOST.sortie.state();rows.push({label,check:s.homeCheck,phase:m.phase,
        stable:s.homeStable,x:F.x,z:F.z,worldAlt:F.alt,running:B.S.running,
        clears:B.progress.rec('2-1').clears,savedUnchanged:localStorage.getItem('ah64_progress')===saved});};
      F.state='hover';F.auto=false;F.pitch=F.roll=0;
      const place=(x,alt)=>{F.x=h.x+x;F.z=h.z;F.alt=alt+B.HOST.groundHeightAt(F.x,F.z);F.userAlt=F.alt;};
      place(8,3);B.step(.1,.1);B.step(.1,.1);sample('distance-equal-8');
      place(0,4);B.step(.1,.1);B.step(.1,.1);sample('agl-equal-4');
      place(0,3);B.step(.125,.125);F.x+=.375;B.step(.125,.125);sample('speed-equal-3');
      place(0,3);F.state='up';B.step(.01,.01);sample('takeoff');
      // 用高度拒绝清空稳定窗口，随即从同一生产evaluate开始精确累计。
      F.state='hover';place(0,4);B.step(.1,.1);place(0,3);
      B.step(.7,.05);sample('stable-0.7');B.step(.7,.05);sample('stable-1.4');
      B.step(.2,.05);const stableAtThreshold=B.HOST.sortie.state().homeStable;
      // 归队稳定已达门禁，任务结算仍须等待原0.5秒任务检查节流。
      const settlementWait=m.phase==='done'?0:B.step(.6,.05,()=>m.phase==='done');
      sample('done-after-production-check');B.step(2,.05);sample('done-still-once');
      return {rows,clear0,stableAtThreshold,settlementWait,settlementWaitLimit:.6,fixture};
      } finally {B.S.running=previousRunning;fixture.restoredRunning=B.S.running;
        fixture.restored=B.S.running===previousRunning;}
      }""")
    # 在任何Python断言之前保留原始门禁样本，失败也可定位等号与生产状态。
    RESULT['homeGatesRaw'] = evidence
    flush()
    rows = evidence['rows']
    assert evidence['fixture']['restored'], evidence['fixture']
    for row, reason in zip(rows[:3], ['outside', 'altitude', 'speed']):
        assert row['check']['reason'] == reason and not row['check']['ready'], row
        assert row['stable'] == 0 and row['phase'] == 'active' and row['savedUnchanged'], row
    assert abs(rows[0]['check']['distance'] - 8) <= TOL, ('distance必须精确8', rows[0])
    assert abs(rows[1]['check']['agl'] - 4) <= TOL, ('AGL必须精确4', rows[1])
    assert abs(rows[2]['check']['speed'] - 3) <= TOL, ('speed必须精确3', rows[2])
    assert rows[3]['check']['reason'] == 'takeoff' and not rows[3]['check']['ready'], rows[3]
    for row in rows[4:6]:
        assert row['phase'] == 'active' and row['stable'] < 1.5 and row['savedUnchanged'], row
    assert evidence['stableAtThreshold'] >= 1.5, evidence
    assert 0 <= evidence['settlementWait'] <= evidence['settlementWaitLimit'] + TOL, evidence
    for row in rows[6:]:
        assert row['phase'] == 'done' and row['clears'] == evidence['clear0'] + 1, row
    evidence['frozenLock'] = reject_change(pg, '结算frozen')
    capture(pg, 'home-gates-completed')
    return evidence


def preferences(pg):
    pg.evaluate('__dbg.resetRange()')
    old = pg.evaluate("""() => {const ids=['chk-gun','chk-rocket','chk-hellfire'];return Object.fromEntries(ids.map((id,i)=>{
      const e=document.getElementById(id);e.checked=false;e.disabled=i!==1;e.dispatchEvent(new Event('change',{bubbles:true}));
      return [id,{checked:e.checked,disabled:e.disabled}]}));}""")
    storage_keys = pg.evaluate('Object.keys(localStorage).sort()')
    rows = []
    for exit_kind in ['setMode', 'resetRange', 'nonpilot', 'show', 'train']:
        enter(pg, '2-1')
        choose(pg, 'flank', 'unguided')
        # 重试/切关始终回默认，同时备份对象跨试点迁移。
        pg.evaluate('window.__prefRef=__dbg.mission._preparationWeaponPreference;__dbg.retryMission()')
        first = snap(pg)
        assert first['preparation']['routeId'] == 'direct' and first['preparation']['loadoutId'] == 'hellfire', first
        assert pg.evaluate('window.__prefRef===__dbg.mission._preparationWeaponPreference')
        for lid in ['3-1', '2-1']:
            current = enter(pg, lid)
            assert current['preparation']['routeId'] == 'direct' and current['preparation']['loadoutId'] == 'hellfire', current
            assert pg.evaluate('window.__prefRef===__dbg.mission._preparationWeaponPreference')
        if exit_kind == 'setMode':
            pg.evaluate("__dbg.setMode('train')")
        elif exit_kind == 'resetRange':
            pg.evaluate('__dbg.resetRange()')
        elif exit_kind == 'nonpilot':
            assert pg.evaluate("__dbg.startLevel('2-2')")
        elif exit_kind == 'train':
            pg.evaluate("__dbg.HOST.setPlayMode('train')")
        else:
            pg.evaluate('mode => __dbg.HOST.appMode.set(mode)', exit_kind)
        restored = pg.evaluate("() => Object.fromEntries(['chk-gun','chk-rocket','chk-hellfire'].map(id=>{const e=document.getElementById(id);return [id,{checked:e.checked,disabled:e.disabled}]}))")
        assert restored == old, (exit_kind, old, restored)
        assert pg.locator('.mission-preparation').count() == 0, exit_kind
        assert pg.evaluate('Object.keys(localStorage).sort()') == storage_keys, '新增存档key'
        rows.append({'exit': exit_kind, 'restored': restored})
        pg.evaluate("() => {__dbg.resetRange();__dbg.HOST.appMode.set('play')}")
    # 除试点外，仅选取已存在普通关与训练关；全关卡支持矩阵由定向纯测负责。
    for lid in ['1-1', '2-2', '3-2']:
        assert pg.evaluate('id=>__dbg.startLevel(id)', lid)
        assert pg.locator('.mission-preparation').count() == 0, lid
        assert pg.evaluate('__dbg.mission.preparation==null'), lid
    return {'oldPreference': old, 'exits': rows, 'storageKeys': storage_keys}


def normal_cutscene(pg, base_url):
    p = urlsplit(base_url)
    query = [(key, value) for key, value in parse_qsl(p.query) if key != 'nocut']
    pg.goto(urlunsplit((p.scheme, p.netloc, p.path, urlencode(query), p.fragment)), wait_until='domcontentloaded')
    prepare(pg)
    assert pg.evaluate("__dbg.startLevel('2-1')")
    H.step_until(pg, "() => __dbg.cutsceneState.on && __dbg.cutsceneState.step==='tour'", 8, chunk=.1, label='正常入口实际导览')
    during = reject_change(pg, '正常过场锁')
    pg.evaluate('document.activeElement?.blur()')
    pg.keyboard.press('Enter')
    assert pg.evaluate("__dbg.cutsceneState.step==='prompt'")
    pg.locator('#btn-tour-start').click()
    H.step_until(pg, '() => !__dbg.cutsceneState.on', 8, chunk=.1, label='真实过场完成')
    before = snap(pg)
    assert not before['locked'] and before['phase'] == 'briefing' and before['fly']['state'] == 'ground', before
    assert before['checked'] and all(not n['disabled'] for n in before['checked']), before
    choose(pg, 'flank', 'unguided')
    after = snap(pg)
    assert not after['cutscene']['on'] and not after['owner'] and before['round'] == after['round'], (before, after)
    capture(pg, 'normal-cutscene-unlocked')
    return {'during': during, 'afterTour': before, 'afterChoice': after}


def run(pg):
    error = None
    attach_errors(pg, 'main')
    try:
        # 护具初次导航早于run回调；重走实际入口以完整记录主页面网络事件。
        pg.goto(os.environ['APACHE_TEST_URL'], wait_until='domcontentloaded')
        RESULT['identityBefore'] = identity()
        # 脚本/源码修改必须先于成功构建；HTTP字节再与本轮本地dist核对。
        files = RESULT['identityBefore']['files']
        build_ns = min(files[name]['mtime_ns'] for name in ['dist/index.html', 'dist/app-check.mjs'])
        newest_source = max(v['mtime_ns'] for k, v in files.items() if k.startswith('src/') or k == 'tools/tests/test_mission_preparation.py')
        assert newest_source <= build_ns, '源码或专项脚本晚于dist；请重新成功构建后再验收'
        p = urlsplit(os.environ.get('APACHE_TEST_URL') or H.BASE + '/?nocine=1&nocut=1')
        url = urlunsplit((p.scheme, p.netloc, '/index.html', '', ''))
        response = pg.request.get(url)
        assert response.status == 200, response.status
        served = sha(response.body())
        assert served == files['dist/index.html']['sha256'], 'HTTP bundle differs from current dist'
        RESULT['httpIdentity'] = {'url': url, 'status': response.status, 'httpIndexSha256': served, 'distIndexSha256': files['dist/index.html']['sha256']}
        flush()
        prepare(pg)
        # 只变更入口query/hash；HTTP身份仍取同源/index.html。
        base_url = os.environ['APACHE_TEST_URL']
        stage('八组合快照/部署/实际武备/HUD/无重启', lambda: combinations(pg))
        stage('四视口真实鼠标/触摸/键盘及44px命中', lambda: layouts(pg, base_url))
        stage('低转速预约起飞立即锁定', lambda: queued_takeoff(pg))
        stage('两关两路线真实逐帧出返航/实际射击/FARP补给', lambda: journeys(pg))
        stage('独立原home等号拒绝/稳定1.5秒/唯一结算', lambda: home_gates(pg))
        stage('旧偏好/重试切关默认/退出恢复/非试点无控件', lambda: preferences(pg))
        stage('不带nocut的正常过场锁与解锁', lambda: normal_cutscene(pg, base_url))
        RESULT.setdefault('networkDrain', []).append(drain_network(pg, 'main'))
        assert not RESULT['errors'], RESULT['errors']
        RESULT['status'] = 'PASS'
    except Exception as exc:
        error = exc
        RESULT['status'] = 'FAIL'
        RESULT['failure'] = f'{type(exc).__name__}: {exc}'
        RESULT['traceback'] = traceback.format_exc()
        try:
            capture(pg, 'failure-main')
        except Exception as capture_error:
            RESULT['failureCaptureError'] = str(capture_error)
        raise
    finally:
        try:
            if error is not None:
                RESULT.setdefault('networkDrain', []).append(drain_network(pg, 'main-failure'))
            RESULT['identityAfter'] = identity()
            RESULT['identityUnchanged'] = same_identity(RESULT.get('identityBefore'), RESULT['identityAfter'])
            if not RESULT['identityUnchanged']:
                RESULT['status'] = 'FAIL'
                RESULT['identityFailure'] = '验收期间source/test/dist或HEAD/dirty改变'
                if error is None:
                    raise AssertionError(RESULT['identityFailure'])
        finally:
            flush()


def reserve_output():
    given = os.environ.get('APACHE_TEST_OUT')
    if given:
        base = Path(given).resolve()
        # 门禁总控会在同一 APACHE_TEST_OUT 下串行写入各测试的 last_result.json / evidence.json；
        # 仅在门禁批次（GATE_RUN_ID）下隔离进专属子目录，独立调用仍严格禁止覆盖已有专项结果。
        path = (base / 'mission-preparation') if os.environ.get('GATE_RUN_ID') else base
        path.mkdir(parents=True, exist_ok=True)
        for name in ['evidence.json', 'evidence.tmp.json', 'last_result.json']:
            if (path / name).exists():
                raise FileExistsError(f'禁止覆盖已有专项结果 {path / name}')
    else:
        parent = ROOT / 'artifacts/military-player/20261210/mission-preparation'
        parent.mkdir(parents=True, exist_ok=True)
        for number in range(1, 10000):
            path = parent / f'run-{number:02d}'
            try:
                path.mkdir()
                break
            except FileExistsError:
                continue
        else:
            raise RuntimeError('无法分配未使用run目录')
    # 同目录可以预先存放本次pure/build日志；独占锁防止两个专项竞争落盘。
    with (path / '.mission-preparation-run.lock').open('x', encoding='utf-8') as lock:
        lock.write(str(os.getpid()))
    os.environ['APACHE_TEST_OUT'] = str(path)
    os.environ['APACHE_PW_RESULT'] = str(path / 'last_result.json')
    return path


if __name__ == '__main__':
    OUT = reserve_output()
    import pw_harness as H
    initial = os.environ.get('APACHE_TEST_URL') or H.BASE + '/?nocine=1&nocut=1'
    parsed = urlsplit(initial)
    parameters = dict(parse_qsl(parsed.query))
    parameters.update({'launch': '1', 'nocine': '1', 'nocut': '1'})
    URL = urlunsplit((parsed.scheme, parsed.netloc, parsed.path or '/', urlencode(parameters), 'play'))
    os.environ['APACHE_TEST_URL'] = URL
    flush()
    H.guarded_main(run, base_url=URL, hard_timeout=900)
