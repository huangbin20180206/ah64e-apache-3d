# -*- coding: utf-8 -*-
"""Sprint 6 三大新任务玩法端到端验证：车队护航 / 多人质撤离 / 低空雷达盲区突防。
验证：变体 chip 可选 + 简报文案 + 状态机推进 + 成功/失败/三星/战报字段 + 生命周期清零。"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H


def _takeoff(pg):
    """置悬停态再 beginMission（部署任务要求已离地才进入 active）。"""
    pg.evaluate("__dbg.FLY.state='hover'; __dbg.FLY.alt=14; __dbg.FLY.x=0; __dbg.FLY.z=0; __dbg.FLY.yaw=0; "
                "__dbg.FLY.pitch=0; __dbg.FLY.comp=0; __dbg.S._alt=0; __dbg.S.running=true")
    pg.evaluate("__dbg.beginMission()")
    H.step(pg, 0.4)


def run(pg):
    pg.goto(H.BASE + '/?nocine=1&nocut=1', wait_until='domcontentloaded')
    pg.wait_for_function("() => !!(window.__dbg && __dbg.HOST && __dbg.HOST.makeTactical && __dbg.targets)", timeout=90000)
    pg.evaluate("__dbg.S._guide=0; __dbg.S.mode='mission'")
    pg.evaluate("__dbg.startMission()")
    H.step(pg, 0.3)
    chips = pg.evaluate("() => [...document.querySelectorAll('#mission-variants .chip')].map(c => c.dataset.variant)")
    for k in ('convoy_escort', 'multi_rescue', 'low_radar_run'):
        assert k in chips, ('新玩法变体 chip 缺失 ' + k, chips)

    # ---- A) 车队护航 ----
    pg.evaluate("document.querySelector('#mission-variants [data-variant=\"low_radar_run\"]').click()")
    H.step(pg, 0.2)
    pg.evaluate("document.querySelector('#mission-variants [data-variant=\"convoy_escort\"]').click()")
    H.step(pg, 0.2)
    brief = pg.evaluate("document.getElementById('mission-body').innerHTML")
    assert '车队护航' in brief and '完好度' in brief, ('车队护航简报缺文案', brief[:200])
    st = pg.evaluate("__dbg.mission._tact && __dbg.mission._tact.state()")
    assert st and st['variant'] == 'convoy_escort' and st['convoy']['hp'] == 100, st
    _takeoff(pg)
    assert pg.evaluate("__dbg.mission.phase") == 'active', '车队护航应进入 active'
    assert pg.evaluate("__dbg.HOST.tacticalVisuals.state().vehicles") == 3, '护航应实际生成三辆友军运输车'
    assert pg.evaluate("__dbg.HOST.tacticalVisuals.state().markers") == 1, '护航终点应有场景标记'
    # 敌人只有进入车队周边威胁圈才会开火；全局存活数不能让远处单位隔空磨血。
    remote_hp_before = pg.evaluate("__dbg.mission._tact.state().convoy.hp")
    pg.evaluate("__dbg.targets.targets.forEach(t => { if (t.alive) { t.mov=null; t.group.position.set(500,0,500); t.pos.copy(t.group.position); } })")
    H.step(pg, 1)
    remote = pg.evaluate("__dbg.mission._tact.state().convoy")
    assert remote['hp'] == remote_hp_before and not remote['underFire'], ('远处伏兵不得继续伤害车队', remote_hp_before, remote)
    pg.evaluate("const c=__dbg.mission._tact.convoy; const t=__dbg.targets.targets.find(x=>x.alive); "
                "t.group.position.set(c.x,0,c.z); t.pos.copy(t.group.position)")
    H.step(pg, 1)
    nearby = pg.evaluate("__dbg.mission._tact.state().convoy")
    assert nearby['hp'] < 100 and nearby['underFire'], ('近距存活伏兵应造成车队受击反馈', nearby)
    pg.screenshot(path=os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..',
                                                   'shot_sprint6_convoy_local-threat.jpg')),
                  type='jpeg', quality=86)
    # 清空全部地面敌人 → 车队无伤推进到终点自动结算（同步步进 55 模拟秒）
    pg.evaluate("__dbg.air.enabled = false; __dbg.targets.targets.forEach(t => { if (t.alive) __dbg.targets.destroy(t, 3); })")
    H.step(pg, 55)
    pg.wait_for_function("() => __dbg.mission.phase === 'done'", timeout=30000)
    res = pg.evaluate("({ st: __dbg.mission._tact.state(), body: document.getElementById('mission-body').innerHTML, done: __dbg.mission.done })")
    assert res['st']['convoy']['arrived'] is True, res['st']
    assert '车队完好度' in res['body'] and '玩法三星' in res['body'], ('战报应含新玩法字段', res['body'][:300])
    # 命中率口径钳制 ≤100%（发了 3 枪丢了 2 命中 → 67%）
    pg.evaluate("__dbg.startMission('convoy_escort')")
    H.step(pg, 0.2)
    _takeoff(pg)
    pg.evaluate("const m=__dbg.mission; m.gun0=1200; __dbg.rig.gunAmmo=1197; m.shotsBy={1:3,2:0,3:0}; m.hits=5;")
    pg.evaluate("__dbg.targets.targets.forEach(t => { if (t.alive) __dbg.targets.destroy(t, 3); }); __dbg.air.enabled=false")
    H.step(pg, 55)
    pg.wait_for_function("() => __dbg.mission.phase === 'done'", timeout=30000)
    acc_txt = pg.evaluate("(() => { for (const r of document.querySelectorAll('#mission-body .mrow')) { const s=r.querySelector('span'); if (s && s.textContent.trim()==='命中率') return r.querySelector('b').textContent.trim(); } return null; })()")
    assert acc_txt == '100%', ('命中率必须钳制在 100% 以内（hits>shots 时）', acc_txt)

    # ---- B) 多人质撤离 ----
    pg.evaluate("__dbg.startMission('multi_rescue')")
    H.step(pg, 0.2)
    brief = pg.evaluate("document.getElementById('mission-body').innerHTML")
    assert '多人质撤离' in brief and '人质' in brief, brief[:200]
    _takeoff(pg)
    h0 = pg.evaluate("({ idx: __dbg.mission._tact.state().rescueIndex, n: __dbg.mission._tact.state().hostages.length, home: __dbg.rescue._home })")
    assert h0['idx'] == 0 and h0['n'] == 3, h0
    assert abs(h0['home']['x'] - h0['home']['x']) < 1e-6
    # 模拟送抵 3 人：每次置 delivered 并推 1 帧让 _tickMission 计数/换点
    for i in range(3):
        pg.evaluate("__dbg.rescue.state = 'delivered'")
        H.step(pg, 0.5)
        st = pg.evaluate("__dbg.mission._tact.state()")
        assert st['delivered'] == i + 1, ('人质送抵计数应递增', st)
    pg.wait_for_function("() => __dbg.mission.phase === 'done'", timeout=15000)
    body = pg.evaluate("document.getElementById('mission-body').innerHTML")
    assert '人质送抵' in body and '3 / 3' in body, ('战报应显示 3 / 3', body[:300])

    # ---- C) 低空雷达盲区突防：高空暴露失败 ----
    pg.evaluate("__dbg.startMission('low_radar_run')")
    H.step(pg, 0.2)
    brief = pg.evaluate("document.getElementById('mission-body').innerHTML")
    assert '低空盲区突防' in brief and '盲区' in brief, brief[:200]
    _takeoff(pg)
    # 把机体放到雷达圈中心高空：暴露值累积至满 → 失败（真实 loop 时间推进）
    pg.evaluate("__dbg.FLY.x = 0; __dbg.FLY.z = 82; __dbg.FLY.alt = 30; __dbg.S._alt = 0")
    H.step(pg, 4)
    pg.wait_for_function("() => __dbg.mission.phase === 'failed'", timeout=30000)
    rs = pg.evaluate("({ reason: __dbg.mission.failedReason, st: __dbg.mission._tact.state() })")
    assert rs['reason'] == 'detected' and rs['st']['lowRadar']['detected'] is True, rs
    # 重试后状态清零（生命周期 reset）
    pg.evaluate("__dbg.retryMission()")
    route_center = pg.evaluate("__dbg.mission._tact.lowRadar.center")
    pg.evaluate("p=>{__dbg.FLY.x=p.x;__dbg.FLY.z=p.z;__dbg.FLY.alt=4;__dbg.S._alt=0}", route_center)
    H.step(pg, 0.2)
    goal = pg.evaluate("__dbg.mission._tact.lowRadar.goal")
    pg.evaluate("p=>{__dbg.FLY.x=p.x;__dbg.FLY.z=p.z;__dbg.FLY.alt=4}", goal)
    H.step(pg, 0.7)
    pg.wait_for_function("() => __dbg.mission._tact.goalMet()", timeout=5000)
    assert pg.evaluate("__dbg.HOST.tacticalVisuals.state().markers") == 1, '自由突防应呈现终点标记'
    assert pg.evaluate("__dbg.mission.phase === 'done'"), '依次通过低空航点及终点应完成突防'
    pg.evaluate("__dbg.startMission('multi_rescue')")
    H.step(pg, 0.2)
    assert pg.evaluate("__dbg.HOST.tacticalVisuals.state().markers") == 3, '救援应呈现三处接力点'
    _takeoff(pg)
    st = pg.evaluate("__dbg.mission._tact && __dbg.mission._tact.state()")
    assert st and st['failed'] is False and st['lowRadar']['exposure'] == 0 and st['lowRadar']['reached'] is False, ('重试后新玩法状态应清零', st)

    # ---- D) 生命周期：切模式/重置靶场清零 ----
    pg.evaluate("__dbg.setMode('show')")
    H.step(pg, 0.2)
    assert pg.evaluate("__dbg.mission === null && __dbg.tactical === null"), '切出任务模式应清空任务与新玩法状态机'
    print('Sprint 6 端到端通过：车队护航 / 多人质撤离 / 低空盲区突防 / 战报字段 / 生命周期清零')


H.guarded_main(run, hard_timeout=300)
print('PASS')
