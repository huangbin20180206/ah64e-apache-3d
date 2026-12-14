# 失败复盘单项验收：固定遥测经生产 tick 判负，真实点击/滚动，截图与 JSON 同源。
import hashlib
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H

ROOT = Path(__file__).resolve().parents[2]
LABELS = {'fuel': '燃油耗尽', 'ammo': '弹药耗尽', 'timeout': '超过', 'damage': '机体损伤'}


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def run(pg):
    pg.wait_for_function('() => !!(window.__dbg && __dbg.apache && __dbg.targets && __dbg.resources && __dbg.arcade)', timeout=60000)
    pg.evaluate("document.querySelector('#hint-close')?.click()")
    # 当前隔离浏览器预置普通战斗关可进入，不通过通关或写档解锁。
    pg.evaluate("() => { __dbg.progress._mem.extraUnlocked.push('2-1'); __dbg.HOST.appMode.set('play'); }")
    response = pg.request.get(H.BASE + '/index.html')
    assert response.ok, response.status
    http_hash = hashlib.sha256(response.body()).hexdigest()
    assert http_hash == sha256(ROOT / 'dist/index.html'), 'HTTP 服务未使用本轮构建'
    result = {
        'fixture': '隔离浏览器预置 2-1 可进入；固定武器及受击遥测，不代表玩家实战；失败来自生产 tick/资源事件',
        'identity': {'http_url': H.BASE + '/index.html', 'http_status': response.status,
                     'http_sha256': http_hash, 'bundle_sha256': sha256(ROOT / 'dist/index.html'),
                     'sources': {name: sha256(ROOT / name) for name in [
                         'src/app/70-mission.js', 'src/styles/product.css', 'tools/tests/test_failure_mission_debrief.py']}},
        'cases': [],
    }

    def flush():
        Path(H.output_path('evidence.json')).write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')

    def evidence(reason):
        return pg.evaluate("""reason => {
          const body=document.querySelector('#mission-body'), review=body.querySelector('.mission-failure-review');
          const report=body.querySelector('.mission-report'), button=body.querySelector('#res-retry');
          const b=button?.getBoundingClientRect(), top=b&&document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);
          return {phase:__dbg.S._mission.phase, reason:__dbg.S._mission.failedReason, variant:__dbg.S._mission.variant,
            title:document.querySelector('#mission-title').innerText, summary:body.querySelector('.mission-summary')?.innerText||'',
            review:review?.innerText||'', adviceCount:review?.querySelectorAll('.mission-failure-review-advice').length||0,
            reportText:report?.innerText||'', reportOpen:report?.open,
            reportHasDeathNode:!!report?.querySelector('.p5-death'), reportHasFlightNode:!!report?.querySelector('.p5-flight'),
            viewport:{width:innerWidth,height:innerHeight},
            overflow:document.documentElement.scrollWidth>innerWidth || body.scrollWidth>body.clientWidth,
            scroll:{top:body.scrollTop,height:body.clientHeight,total:body.scrollHeight,bottom:body.scrollHeight-body.clientHeight-body.scrollTop},
            action:b?{left:b.left,right:b.right,top:b.top,bottom:b.bottom,hit:top===button||button.contains(top),
              inViewport:b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight,text:button.innerText}:null,
            reasonLabel:body.innerText.includes(reason),calls:window.__failureProbe?.calls,
            telemetry:{shotsBy:__dbg.S._mission.shotsBy,hitsBy:__dbg.S._mission.hitsBy,
              fuel:__dbg.resources.state().fuel,damage:__dbg.targets._heliDmg,hitsTaken:__dbg.S._mission.hitsTaken}};
        }""", LABELS[reason])

    def capture(entry, reason, name, **extra):
        state = evidence(reason)
        assert not state['overflow'], ('横向溢出', name, state)
        path = H.output_path(name + '.png')
        pg.screenshot(path=path)
        entry['views'].append({'name': name, 'state': state, 'screenshot': str(Path(path).resolve()),
                               'screenshot_sha256': sha256(path), **extra})
        flush()
        return state

    def check_report(reason):
        state = evidence(reason)
        assert state['reportOpen'] and state['reasonLabel'], state
        for text in [LABELS[reason], '按 B 或点重试', '死因分析', '致命一击', '高度 / 速度', '3 点钟']:
            assert text in state['reportText'], (text, state)
        assert state['reportHasDeathNode'] and state['reportHasFlightNode'], state
        return state

    def scroll_body(end):
        box = pg.locator('#mission-body').bounding_box()
        assert box and box['height'] > 0, box
        pg.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
        pg.mouse.wheel(0, 10000 if end else -10000)
        pg.wait_for_function("end => { const b=document.querySelector('#mission-body'); return end ? b.scrollHeight-b.clientHeight-b.scrollTop<2 : b.scrollTop<2; }", arg=end, timeout=5000)

    def trigger(reason, variant='standard'):
        pg.evaluate("""variant => {
          window.__failureProbe?.restore();
          if(!__dbg.startLevel('2-1')) throw Error('普通战斗关未能准备');
          if(variant!=='standard') __dbg.startMission(variant,null,'2-1');
          document.querySelector('#keycard .kc-dismiss')?.click();
          __dbg.S.mode='mission';__dbg.FLY.state='hover';__dbg.FLY.alt=20;__dbg.beginMission();
          const m=__dbg.S._mission;
          if(m.phase!=='active') throw Error('生产开始入口未激活任务');
          m.t0=__dbg.S.time;m.gun0=1200;m.rk0=38;m.hf0=8;
          m.shotsBy={1:20,2:4,3:2};m.hitsBy={1:4,2:2,3:1};m.hits=7;m.hitsTaken=3;
          m._dmgLog=[{src:'aa',dmg:4,t:__dbg.S.time-5,clock:3},
            {src:'aa',dmg:4,t:__dbg.S.time-3,clock:3},{src:'aa',dmg:4,t:__dbg.S.time,clock:3}];
          m._deathSnapshot={alt:20,speed:2,stability:0.8,clock:3,x:10,z:20};
          __dbg.targets._heliDmg=4;__dbg.rig.gunAmmo=1000;__dbg.rig.rocketAmmo=30;__dbg.rig.hfAmmo=6;
          __dbg.resources.fuel=73;__dbg.resources.events.length=0;
          const calls={},restores=[];
          const wrap=(object,key,label)=>{if(!object||typeof object[key]!=='function') throw Error('计数入口缺失 '+label);
            const original=object[key];calls[label]=0;object[key]=function(...args){calls[label]++;return original.apply(this,args)};
            restores.push(()=>object[key]=original);};
          wrap(__dbg.arcade,'onMissionFailed','failed');wrap(__dbg.arcade,'onMissionDone','done');
          wrap(__dbg.arcade,'addBonus','bonus');wrap(__dbg.campaign,'grade','grade');
          wrap(__dbg.campaign,'complete','campaignComplete');wrap(__dbg.progress,'record','record');
          wrap(__dbg.HOST,'onLevelResult','levelResult');wrap(__dbg.HOST.operationUI,'result','operationResult');
          wrap(Storage.prototype,'setItem','storageSet');wrap(Storage.prototype,'removeItem','storageRemove');wrap(Storage.prototype,'clear','storageClear');
          const snapshot=()=>({score:__dbg.arcade.score,progress:JSON.stringify(__dbg.progress.save_data),
            campaign:JSON.stringify(__dbg.campaign.save_data),storage:JSON.stringify(Object.entries(localStorage).sort())});
          window.__failureProbe={calls,before:snapshot(),snapshot,restore:()=>{while(restores.length)restores.pop()()}};
        }""", variant)
        # 仅设置临界遥测；不直接调用 failMission，不替换生产判定器。
        pg.evaluate("""reason => {const m=__dbg.S._mission;
          if(reason==='timeout') m.t0=__dbg.S.time-__dbg.missionTimeout()-1;
          if(reason==='ammo'){__dbg.rig.gunAmmo=0;__dbg.rig.rocketAmmo=0;__dbg.rig.hfAmmo=0;}
          if(reason==='damage') __dbg.targets._heliDmg=12;
          if(reason==='fuel') __dbg.resources.fuel=0;
          if(m.variant==='air_superiority') m._airKills=5;
        }""", reason)
        H.step_until(pg, "() => __dbg.S._mission.phase==='failed'", 8)
        state = evidence(reason)
        assert state['phase'] == 'failed' and state['reason'] == reason, state
        assert state['adviceCount'] == 1 and LABELS[reason] in state['summary'], state
        for text in ['机炮：20发 · 4中 · 20%', '火箭：4发 · 2中 · 50%', '地狱火：2发 · 1中 · 50%', '受击次数：3']:
            assert text in state['review'], (text, state)
        assert state['reportHasDeathNode'] and state['reportHasFlightNode'], state
        return state

    def assert_no_settlement_side_effects(reason):
        # 冻结后重复真实入口，所有钩子保持首次失败数量。
        state = pg.evaluate("""reason => {
          const callsBefore = {...__failureProbe.calls};
          const snapshotBefore = __failureProbe.snapshot();
          __dbg.failMission(reason);
          return {initial:__failureProbe.before, callsBefore, callsAfter:{...__failureProbe.calls}, snapshotBefore,
            snapshotAfter:__failureProbe.snapshot(), combo:__dbg.arcade.state().combo};
        }""", reason)
        assert state['callsBefore'] == {'failed': 1, 'done': 0, 'bonus': 0, 'grade': 0, 'campaignComplete': 0,
                                        'record': 0, 'levelResult': 1, 'operationResult': 1,
                                        'storageSet': 1, 'storageRemove': 0, 'storageClear': 0}, state
        # 首次失败只写一次生涯出击，不得改分数、关卡进度、战役或其他存档。
        before, after = state['initial'], state['snapshotBefore']
        for key in ('score', 'progress', 'campaign'):
            assert before[key] == after[key], state
        old, new = (dict(json.loads(s['storage'])) for s in (before, after))
        old_stats = json.loads(old.pop('ah64_career_v1', '{}')).get('stats', {})
        new_stats = json.loads(new.pop('ah64_career_v1'))['stats']
        assert old == new and new_stats['sorties'] == old_stats.get('sorties', 0) + 1, state
        assert new_stats['clears'] == old_stats.get('clears', 0), state
        assert state['callsBefore'] == state['callsAfter'], state
        assert state['snapshotBefore'] == state['snapshotAfter'] and state['combo'] == 1, state
        return state

    for reason in LABELS:
        pg.set_viewport_size({'width': 1280, 'height': 800})
        initial = trigger(reason)
        entry = {'case': reason, 'initial': initial, 'views': [], 'retries': []}
        result['cases'].append(entry)
        capture(entry, reason, reason + '-desktop-collapsed')
        pg.locator('.mission-report > summary').click()
        check_report(reason)
        capture(entry, reason, reason + '-desktop-expanded')
        entry['sideEffects'] = assert_no_settlement_side_effects(reason)
        for width, height in [(390, 844), (667, 375)]:
            pg.set_viewport_size({'width': width, 'height': height})
            if pg.locator('.mission-report').get_attribute('open') is not None:
                pg.locator('.mission-report > summary').click()
            scroll_body(False)
            capture(entry, reason, f'{reason}-{width}x{height}-overview')
            pg.locator('.mission-report > summary').click()
            check_report(reason)
            scroll_body(True)
            tail = pg.evaluate("""() => {
              const b=document.querySelector('#mission-body'),last=b.querySelector('.mission-report').lastElementChild;
              const range=document.createRange();range.selectNodeContents(last);const r=range.getBoundingClientRect(),v=b.getBoundingClientRect();
              const hit=document.elementFromPoint(r.left+Math.min(8,r.width/2),r.top+r.height/2);
              return {text:last.innerText,top:r.top,bottom:r.bottom,bodyTop:v.top,bodyBottom:v.bottom,
                readable:r.top>=v.top&&r.bottom<=v.bottom,hit:last===hit||last.contains(hit)};
            }""")
            assert tail['readable'] and tail['hit'] and '按 B 或点重试' in tail['text'], tail
            state = capture(entry, reason, f'{reason}-{width}x{height}-report-end', tail=tail)
            assert state['scroll']['total'] > state['scroll']['height'] and state['scroll']['bottom'] < 2, state
            assert state['action'] and state['action']['hit'] and state['action']['inViewport'], state
            entry['sideEffects'] = assert_no_settlement_side_effects(reason)
            pg.locator('#res-retry').click()
            pg.wait_for_function("() => __dbg.S._mission.phase==='briefing' && !document.querySelector('.mission-failure-review') && !document.querySelector('.mission-report')", timeout=10000)
            entry['retries'].append({'viewport': [width, height], 'phase': 'briefing', 'reviewCleared': True, 'reportCleared': True})
            trigger(reason)
            assert evidence(reason)['reason'] == reason
            flush()
        pg.evaluate('window.__failureProbe.restore()')

    # 受限弹药整页不得推荐禁用补给；制空复盘采用敌机剩余数。
    pg.set_viewport_size({'width': 1280, 'height': 800})
    for reason, variant in [('fuel', 'limited_ammo'), ('ammo', 'limited_ammo'), ('timeout', 'air_superiority')]:
        initial = trigger(reason, variant)
        entry = {'case': variant + '-' + reason, 'initial': initial, 'views': []}
        result['cases'].append(entry)
        pg.locator('.mission-report > summary').click()
        state = check_report(reason)
        if variant == 'limited_ammo':
            assert '禁止返场补给' in state['summary'] and '禁止返场补给' in state['reportText'], state
            assert '唯一补弹途径' not in state['reportText'] and '下次规划返场补给' not in state['reportText'], state
        else:
            assert '剩余敌机：1 / 6' in state['review'] and '剩余目标：' not in state['review'], state
        entry['sideEffects'] = assert_no_settlement_side_effects(reason)
        capture(entry, reason, variant + '-' + reason)
        pg.evaluate('window.__failureProbe.restore()')

    # 成功沿生产 tick 进入；评级/记档黄金值另由本次授权的既有纯测覆盖。
    pg.evaluate("""() => {__dbg.startMission('standard');__dbg.S.mode='mission';__dbg.FLY.state='hover';__dbg.beginMission();
      __dbg.air.enabled=false;__dbg.targets.targets.forEach(t=>{if(t.alive)__dbg.targets.destroy(t,3)});}""")
    H.step_until(pg, "() => __dbg.S._mission.phase==='done'", 8)
    success = pg.evaluate("({review:!!document.querySelector('.mission-failure-review'),summary:document.querySelector('.mission-summary')?.innerText||''})")
    assert not success['review'] and '行动完成' in success['summary'], success
    result['cases'].append({'case': 'success-no-failure-review', 'state': success})
    flush()


H.guarded_main(run, hard_timeout=300)
