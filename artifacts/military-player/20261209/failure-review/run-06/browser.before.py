# 失败行动复盘定向浏览器验收。仪表值由夹具固定，不代表真实玩家战果。
import json
import os
import sys
import time
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H


ROOT = Path(__file__).resolve().parents[2]


def run(pg):
    pg.wait_for_function(
        "() => !!(window.__dbg && __dbg.apache && __dbg.targets && __dbg.rig && __dbg.resources && __dbg.arcade)",
        timeout=60000,
    )
    pg.evaluate("document.querySelector('#hint-close')?.click()")
    results = []

    def evidence(reason):
        return pg.evaluate("""(reason) => {
          const body = document.querySelector('#mission-body');
          const review = body.querySelector('.mission-failure-review');
          const advice = review && [...review.querySelectorAll('.mission-failure-review-advice')];
          const report = body.querySelector('.mission-report');
          const rect = body.getBoundingClientRect();
          return { phase: __dbg.S._mission.phase, reason: __dbg.S._mission.failedReason,
            title: document.querySelector('#mission-title').innerText,
            summary: body.querySelector('.mission-summary')?.innerText || '',
            review: review?.innerText || '', adviceCount: advice?.length || 0,
            reportText: report?.innerText || '', reportOpen: report?.open,
            retryVisible: getComputedStyle(document.querySelector('#btn-mission-retry')).display !== 'none',
            damageDetails: body.innerText.includes('死因分析'),
            viewport: { width: innerWidth, height: innerHeight },
            overflow: document.documentElement.scrollWidth > innerWidth || body.scrollWidth > body.clientWidth,
            actionRect: (() => { const a=body.querySelector('.mact') || document.querySelector('#btn-mission-retry'); if(!a) return null; const r=a.getBoundingClientRect();
              return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,visible:r.width>0&&r.height>0}; })(),
            reasonLabel: body.innerText.includes(reason)
          };
        }""", reason)

    def trigger(reason):
        # 经生产任务入口开始任务，再固定可复现遥测，由现有 mission tick 触发失败判定。
        pg.evaluate("""(reason) => {
          __dbg.S.mode='mission'; __dbg.startMission('standard');
          let m=__dbg.S._mission; m.phase='active'; m.t0=__dbg.S.time; m.gun0=1200; m.rk0=38; m.hf0=8;
          m.shotsBy={1:20,2:4,3:2}; m.hitsBy={1:4,2:2,3:1}; m.hits=7; m.hitsTaken=3;
          m._dmgLog=[{src:'aa',dmg:4,t:__dbg.S.time,clock:3}];
          const t=__dbg.targets; t._heliDmg=4;
          __dbg.rig.gunAmmo=1000; __dbg.rig.rocketAmmo=30; __dbg.rig.hfAmmo=6;
          __dbg.resources.fuel=73;
          if(reason==='timeout') m.t0=__dbg.S.time-__dbg.missionTimeout()-1;
          if(reason==='ammo') { __dbg.rig.gunAmmo=0; __dbg.rig.rocketAmmo=0; __dbg.rig.hfAmmo=0; }
          __dbg.beginMission();
          if(reason==='damage') t._heliDmg=12;
          if(reason==='fuel') { __dbg.resources.fuel=0; const r=__dbg.resources;
            r.update({dt:0,active:true,strength:0,homeDist:50,alt:14,stability:1,variant:'standard'}); }
          if(reason==='ammo') { __dbg.rig.gunAmmo=0; __dbg.rig.rocketAmmo=0; __dbg.rig.hfAmmo=0; }
          if(reason==='timeout') m.t0=__dbg.S.time-__dbg.missionTimeout()-1;
        }""", reason)
        H.step_until(pg, "() => __dbg.S._mission.phase === 'failed'", 8)
        actual = pg.evaluate("__dbg.S._mission.failedReason")
        assert actual == reason, ('failure classifier mismatch', reason, actual)
        return evidence({'fuel':'燃油耗尽','ammo':'弹药耗尽','timeout':'超过','damage':'机体损伤'}[reason])

    cases = [('fuel','燃油耗尽'),('ammo','弹药耗尽'),('timeout','超过'),('damage','机体损伤') ]
    for reason, label in cases:
        if pg.evaluate("!!__dbg.S._mission && __dbg.S._mission.phase==='failed'"):
            pg.evaluate("__dbg.startMission('standard')")
        state=trigger(reason)
        assert state['phase']=='failed' and state['reason']==reason
        assert state['review'] and state['adviceCount']==1, ('review/advice absent or duplicated',reason,state)
        assert label in state['summary'], ('reason missing from summary',reason,state)
        assert state['retryVisible'], ('retry not visible',reason,state)
        assert state['reportText'], ('full failure report absent',reason,state)
        if reason == 'damage':
            assert state['damageDetails'], ('damage failure missing death analysis',reason,state)
        assert '机炮：20发 · 4中 · 20%' in state['review'], state
        assert '火箭：4发 · 2中 · 50%' in state['review'], state
        assert '地狱火：2发 · 1中 · 50%' in state['review'], state
        results.append({'case':reason,'state':state})
        pg.screenshot(path=H.output_path(reason+'-desktop.png'),full_page=False)
        pg.evaluate("document.querySelector('.mission-report').open=true")
        report=pg.evaluate("document.querySelector('.mission-report').innerText")
        if reason == 'damage':
            assert '致命一击' in report, ('expanded death report lost',reason,report)

        # 复试入口真实点击后必须清掉失败复盘，再产生可见复盘页。
        pg.locator('#btn-mission-retry').click()
        pg.wait_for_function("() => __dbg.S._mission.phase === 'briefing' && !document.querySelector('.mission-failure-review')",timeout=10000)
        pg.evaluate("__dbg.failMission('timeout')")
        pg.wait_for_function("() => __dbg.S._mission.failedReason === 'timeout' && document.querySelector('.mission-failure-review')",timeout=10000)
        state=pg.evaluate("({review:document.querySelector('.mission-failure-review')?.innerText,advice:document.querySelectorAll('.mission-failure-review-advice').length})")
        assert state['advice']==1 and state['review'], ('retry result stale/uncleared',state)
        pg.set_viewport_size({'width':390,'height':844})
        mobile=evidence('超过')
        assert not mobile['overflow'] and mobile['actionRect'] and mobile['actionRect']['visible'], ('390x844 overflow/action',mobile)
        pg.screenshot(path=H.output_path(reason+'-390x844.png'))
        pg.set_viewport_size({'width':667,'height':375})
        compact=evidence('超过')
        assert not compact['overflow'] and compact['actionRect'] and compact['actionRect']['visible'], ('667x375 overflow/action',compact)
        pg.screenshot(path=H.output_path(reason+'-667x375.png'))
        pg.set_viewport_size({'width':1280,'height':800})
        pg.evaluate("__dbg.retryMission()")
        pg.wait_for_function("() => __dbg.S._mission.phase === 'briefing'",timeout=10000)

    # 成功结算只校验不出现失败复盘；沿生产 completeMission 判定入口全歼任务目标。
    pg.evaluate("""() => { __dbg.startMission('standard'); __dbg.S.mode='mission';
      const m=__dbg.S._mission; m.phase='active'; m.t0=__dbg.S.time; __dbg.beginMission();
      __dbg.air.enabled=false; __dbg.targets.targets.forEach(t=>{if(t.alive)__dbg.targets.destroy(t,3)}); }""")
    pg.wait_for_function("() => __dbg.S._mission.phase === 'done'",timeout=15000)
    success=pg.evaluate("({title:document.querySelector('#mission-title').innerText,review:!!document.querySelector('.mission-failure-review'),summary:document.querySelector('.mission-summary')?.innerText||''})")
    assert not success['review'] and '行动完成' in success['summary'], ('success page contains failed review',success)
    results.append({'case':'success-no-failure-review','state':success})

    out=Path(H.output_path('evidence.json'))
    out.write_text(json.dumps({'fixture':'fixed telemetry; not real player results','bundle_sha256':os.environ.get('FAILURE_TEST_BUNDLE_SHA256'),
      'cases':results},ensure_ascii=False,indent=2),encoding='utf-8')


H.guarded_main(run, hard_timeout=300)
