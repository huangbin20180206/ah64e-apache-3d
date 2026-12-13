# -*- coding: utf-8 -*-
"""3-1 -> 3-2 战役连续性单项验收；固定命中/机位，经生产 tick 与归队门禁结算。"""
import hashlib
import json
import traceback
from pathlib import Path

import pw_harness as H

ROOT = Path(__file__).resolve().parents[2]
READY = "() => !!(window.__dbg && __dbg.apache && __dbg.step && __dbg.targets && __dbg.progress && __dbg.narrative)"
CONFIRMED = '已确认：3-1 雷达站与防空发射车均已摧毁；这不代表河谷威胁已全部解除。'
UNKNOWN = '情报未知：战役档没有 3-1 的已确认压制结果；规划时按雷达与防空车仍可能活动处理。'
INTEL = {'3-1': {'version': 1, 'radarSuppressed': True}}


def fresh(**extra):
    return dict(schema_version=3, levels={}, extraUnlocked=[], migratedFrom=None,
                allUnlocked=False, campaignIntel={}, **extra)


def load(pg, hash_='#play', save=None):
    if save is not None:
        pg.evaluate("save => {localStorage.setItem('ah64_progress',JSON.stringify(save));localStorage.removeItem('ah64_campaign')}", save)
    pg.goto('about:blank')
    pg.goto(H.BASE + '/?launch=1&nocine=1&nocut=1' + hash_, wait_until='domcontentloaded')
    pg.wait_for_function(READY, timeout=90000)
    pg.evaluate("document.querySelector('#hint-close')?.click();__dbg.audio.enabled=false")
    H.step(pg, .3)


def saved(pg):
    return pg.evaluate("JSON.parse(localStorage.getItem('ah64_progress'))")


def preview(pg):
    pg.evaluate("document.querySelector('#btn-levelmap').click()")
    pg.locator('#levelmap .lm-preview-btn[data-preview="3-2"]').click()
    return pg.locator('#levelmap .lm-preview .campaign-intel-copy').text_content()


def paired_intel(pg, expected, status):
    copy = preview(pg)
    assert copy == expected, copy
    assert pg.locator('#levelmap .campaign-intel').get_attribute('data-status') == status
    if status == 'confirmed':
        pg.screenshot(path=H.output_path('campaign-confirmed-preview.png'))
    pg.locator('#levelmap .lm-preview-start').click()
    assert pg.evaluate("__dbg.S._mission.levelId === '3-2' && __dbg.S._mission.phase === 'briefing'")
    briefing = pg.locator('#mission-body .campaign-intel-copy').text_content()
    assert briefing == copy, (copy, briefing)
    return {'preview': copy, 'briefing': briefing, 'status': status}


def activate_31(pg):
    assert pg.evaluate("__dbg.startLevel('3-1')")
    state = pg.evaluate("""() => {const m=__dbg.S._mission,d=m.deployment,F=__dbg.FLY;
      document.querySelector('#keycard .kc-dismiss')?.click();
      const before={phase:m.phase,variant:m.variant,intel:__dbg.progress.campaignIntel('3-1')};
      F.state='hover';F.x=d.rally.x;F.z=d.rally.z;F.alt=14;F.userAlt=14;__dbg.S.running=true;
      return before;}""")
    assert state['phase'] == 'briefing' and state['variant'] == 'sead_strike', state
    H.step_until(pg, "() => __dbg.S._mission.phase==='active'", 4)
    return state


def fail_timeout(pg):
    before = pg.evaluate("localStorage.getItem('ah64_progress')")
    pg.evaluate("__dbg.S._mission.t0=__dbg.S.time-__dbg.missionTimeout()-1")
    H.step_until(pg, "() => __dbg.S._mission.phase==='failed'", 4)
    assert pg.evaluate("__dbg.S._mission.failedReason") == 'timeout'
    assert pg.evaluate("localStorage.getItem('ah64_progress')") == before, '失败不得改写战役进度'
    H.step(pg, .6)
    assert pg.evaluate("localStorage.getItem('ah64_progress')") == before, '冻结失败不得延迟写档'


def run(pg):
    pg.wait_for_function(READY, timeout=90000)
    response = pg.request.get(H.BASE + '/index.html')
    assert response.ok, response.status
    bundle_hash = hashlib.sha256((ROOT / 'dist/index.html').read_bytes()).hexdigest()
    assert hashlib.sha256(response.body()).hexdigest() == bundle_hash, 'HTTP 不是当前 dist'
    evidence = {'bundle_sha256': bundle_hash, 'fixture': '隔离浏览器存档；命中走 narrative.hitTest/targets.destroy，任务成功和失败均由生产 tick 判定，成功经过真实稳定归队门禁；不代表玩家实飞', 'cases': []}

    def record(name, **data):
        evidence['cases'].append(dict(case=name, **data))
        Path(H.output_path('campaign-continuity.json')).write_text(json.dumps(evidence, ensure_ascii=False, indent=2), encoding='utf-8')
        print(name, 'PASS', flush=True)

    # 无有效情报时，演练全解锁只授予入口，不能推导上关战果。
    seed = fresh(); seed['allUnlocked'] = True
    load(pg, save=seed)
    record('unknown-paired', **paired_intel(pg, UNKNOWN, 'unknown'))
    activate_31(pg)
    fail_timeout(pg)
    assert saved(pg)['campaignIntel'] == {}
    pg.locator('#res-retry').click()
    assert pg.evaluate("__dbg.S._mission.phase==='briefing' && __dbg.S._mission.levelId==='3-1'")
    assert saved(pg)['campaignIntel'] == {}
    record('failure-retry-unknown', save=saved(pg))

    # 正式入口只预置 3-1 可进入，3-2 必须由本次成功解锁。
    seed = fresh(); seed['extraUnlocked'] = ['3-1']
    load(pg, save=seed)
    assert pg.evaluate("!__dbg.progress.isUnlocked('3-2')")
    activate_31(pg)
    before = pg.evaluate("localStorage.getItem('ah64_progress')")
    pg.evaluate("""() => {
      window.__continuityWrites=[];const original=Storage.prototype.setItem;
      Storage.prototype.setItem=function(key,value){if(key==='ah64_progress')__continuityWrites.push(JSON.parse(value));return original.call(this,key,value)};
      window.__restoreContinuityWrites=()=>{Storage.prototype.setItem=original;};
      __dbg.enemyAir.reset();__dbg.enemyVis.clearVisual();
      __dbg.targets.targets.forEach(t=>{if(t.alive)__dbg.targets.destroy(t,3)});
    }""")
    H.step(pg, .6)
    assert pg.evaluate("__dbg.S._mission.phase==='active' && !__dbg.S._mission.returning && __dbg.narrative.state().radarAlive"), '只清地面护卫不得完成 SEAD'
    pg.evaluate("""() => {const N=__dbg.narrative;
      for(const key of ['radar','sam']){const target=N.strikes.find(s=>s.key===key);
        if(!target||!N.hitTest({x:target.pos.x,y:.8,z:target.pos.z},99))throw Error('真实设施命中失败 '+key);}
    }""")
    H.step_until(pg, "() => __dbg.S._mission.returning && __dbg.S._mission.phase==='active'", 5)
    observed = pg.evaluate("__dbg.narrative.state()")
    assert observed['radarAlive'] is False
    assert next(s for s in observed['strikes'] if s['key'] == 'sam')['alive'] is False
    assert pg.evaluate("localStorage.getItem('ah64_progress')") == before
    assert pg.evaluate("__continuityWrites.length===0 && __dbg.progress.campaignIntel('3-1')===null && !__dbg.progress.isUnlocked('3-2')"), '归队前不得创建情报或解锁'
    pg.evaluate("""() => {const d=__dbg.S._mission.deployment,F=__dbg.FLY;__dbg.HOST.sortie.stop();
      F.x=d.home.x;F.z=d.home.z;F.state='ground';F.alt=0;F.userAlt=null;F.auto=false;F.pitch=0;F.roll=0;}""")
    H.step(pg, .7)
    assert pg.evaluate("__dbg.S._mission.phase==='active' && __dbg.HOST.sortie.state().homeStable<1.5 && __continuityWrites.length===0"), '尚未稳定归队不得写档'
    H.step_until(pg, "() => __dbg.S._mission.phase==='done'", 6, chunk=.2)
    result = saved(pg)
    assert result['schema_version'] == 3 and result['campaignIntel'] == INTEL, result
    assert result['levels']['3-1']['clears'] == 1 and result['levels']['3-1']['stars'] >= 1, result
    assert pg.evaluate("__dbg.progress.isUnlocked('3-2') && __dbg.HOST.sortie.state().homeStable>=1.5")
    assert pg.evaluate("__continuityWrites.length") == 1, '情报必须与关卡结果同一次持久化'
    H.step(pg, 1)
    assert pg.evaluate("__continuityWrites.length===1 && __dbg.progress.rec('3-1').clears===1"), '冻结成功不得重复记档'
    pg.evaluate("__restoreContinuityWrites()")
    record('real-sead-return-atomic-save', save=result, observed={'radarAlive': observed['radarAlive'], 'strikes': observed['strikes']})

    load(pg)
    assert saved(pg) == result, '刷新须保留情报及原战果'
    record('confirmed-reload-paired', **paired_intel(pg, CONFIRMED, 'confirmed'))
    pg.screenshot(path=H.output_path('campaign-confirmed-briefing.png'))
    activate_31(pg)
    fail_timeout(pg)
    assert saved(pg) == result, '重玩失败必须保留上次确认情报和既有战果'
    pg.locator('#res-retry').click()
    assert pg.evaluate("__dbg.S._mission.phase==='briefing' && __dbg.narrative.state().radarAlive")
    assert saved(pg) == result
    record('known-replay-failure-retained', save=saved(pg))

    old = {'schema_version': 2, 'levels': {'3-1': {'stars': 2, 'bestGrade': 'A', 'bestScore': 810, 'clears': 3, 'diff': 'veteran'}},
           'extraUnlocked': ['3-1'], 'migratedFrom': 1, 'allUnlocked': False}
    load(pg, save=old)
    migrated = saved(pg)
    assert migrated['schema_version'] == 3 and migrated['campaignIntel'] == {}, migrated
    for key in ['levels', 'extraUnlocked', 'migratedFrom', 'allUnlocked']:
        assert migrated[key] == old[key], (key, migrated)
    assert pg.evaluate("__dbg.progress.isUnlocked('3-2')")
    record('schema2-migration-unknown', save=migrated, **paired_intel(pg, UNKNOWN, 'unknown'))

    # 即使存档含真实旧情报，锁定状态仍不消费、不展示，也不能通过开始入口。
    seed = fresh(); seed['campaignIntel'] = INTEL
    load(pg, save=seed)
    pg.evaluate("""() => {window.__intelReads=0;const original=__dbg.progress.campaignIntel;
      __dbg.progress.campaignIntel=function(...args){__intelReads++;return original.apply(this,args)};}""")
    pg.locator('#levelmap .lm-preview-btn[data-preview="3-2"]').click()
    assert pg.locator('#levelmap .campaign-intel').count() == 0
    assert pg.locator('#levelmap .lm-preview-start').is_disabled()
    assert pg.evaluate("__intelReads===0 && __dbg.startLevel('3-2')===false && !__dbg.S._mission"), '锁定预览不得读取或启动'
    load(pg, '#play/3-2')
    assert pg.evaluate("!__dbg.S._mission && document.querySelector('#levelmap').classList.contains('show')")
    record('locked-no-consumption-or-entry', save=saved(pg))


def checked_run(pg):
    try:
        run(pg)
    except Exception:
        traceback.print_exc()
        raise


H.guarded_main(checked_run, hard_timeout=300)
