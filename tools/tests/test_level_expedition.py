# -*- coding: utf-8 -*-
# test_level_expedition.py — 第五章「远征与决战」(5-1..5-5)定向验收
#   E0 战役地图：卡片数 == LEVELS 全量；记前 13 关后 5-1 解锁、5-2..5-5 仍锁定
#   E1 5-1 荒原前哨 standard/day：上场 7 个、不出敌机；全歼→返航→done+记档+5-2 解锁
#   E2 5-2 黄昏接人 timed_rescue/dusk：上场 6 个、幸存者偏侧；全歼+送抵→done+5-3 解锁
#   E3 5-3 断油远征 limited_ammo/day：上场 10 个、弹药减半；全歼→done+5-4 解锁
#   E4 5-4 高原雷达 sead_strike/dusk：上场 10 个、雷达存活 aaRateMul=1.45；
#      致盲+清剿→done+5-5 解锁
#   E5 5-5 最后一条路 standard/night+storm：上场 10 个、有巡逻敌机锚点；
#      全歼→返航→done+记档（末关无下一关）
# 约定：全部条件等待（H.step_until），无固定长睡；完成条件一律 __dbg 注入。
import pw_harness as H

READY = "() => !!(window.__dbg && __dbg.apache && __dbg.step && __dbg.targets && __dbg.progress && __dbg.narrative)"

OLD13 = ['1-1', '1-2', '1-3', '1-4', '2-1', '2-2', '2-3', '3-1', '3-2', '3-3', '4-1', '4-2', '4-3']
NEW5 = ['5-1', '5-2', '5-3', '5-4', '5-5']


def enter(pg, lid):
    # startLevel 后先停在简报态（不断言进行中面板），调用方先验简报再 activate
    assert pg.evaluate("__dbg.startLevel('%s')" % lid) is True, lid
    H.step(pg, 0.5)
    assert_safe_departure(pg)


def activate(pg):
    pg.evaluate("(() => { const F = __dbg.FLY; F.state = 'hover'; F.alt = 14; F.userAlt = 14; F.x = 0; F.z = 0; __dbg.S.running = true; })()")
    H.step(pg, 0.6)
    assert pg.evaluate("__dbg.S._mission.phase === 'active'")


def win_ground(pg, air_kills=0):
    # 目标仍在真实战区，玩家移至安全集结点，通关必须等待归队门禁。
    clears_before = pg.evaluate("__dbg.progress.rec(__dbg.S._mission.levelId).clears")
    pg.evaluate("""(() => { const d=__dbg.S._mission.deployment,F=__dbg.FLY;
        F.x=d.rally.x;F.z=d.rally.z;F.alt=14;F.userAlt=14; })()""")
    pg.evaluate("__dbg.S._mission._airKills = %d" % air_kills)
    pg.evaluate("__dbg.targets.targets.forEach(t => { if (t.alive) __dbg.targets.destroy(t, 3); })")
    return_and_record(pg, clears_before)


def check_recorded(pg, lid, nxt):
    r = pg.evaluate("""[__dbg.progress.rec('%s').stars, __dbg.progress.rec('%s').clears]""" % (lid, lid))
    assert r[0] >= 1 and r[1] >= 1, (lid, r)
    if nxt:
        assert pg.evaluate("__dbg.progress.isUnlocked('%s')" % nxt) is True, (lid, nxt)
    else:
        assert pg.evaluate("__dbg.progress.nextOf('%s') === null" % lid) is True, lid
    print('ok', lid, r)



def assert_safe_departure(pg):
    safety = pg.evaluate("""(() => { const m = __dbg.S._mission, d = m.deployment, F = __dbg.FLY;
        if (!d) return null;
        window.__deploymentProgressBefore=localStorage.getItem('ah64_progress');
        const level=__dbg.HOST.levels.byId(m.levelId);
        const units=__dbg.HOST.operations.units((level.layout && level.layout.units)||[],d.offset);
        const rallyClear=units.length ? Math.min(...units.map(u=>__dbg.HOST.operations.clearance(u,d.rally))) : Math.hypot(d.center.x-d.rally.x,d.center.z-d.rally.z)-60;
        const nearest = Math.min(...__dbg.targets.targets.filter(t => t.alive).map(t => Math.hypot(t.pos.x-d.home.x,t.pos.z-d.home.z)));
        return [Math.hypot(F.x-d.home.x,F.z-d.home.z), nearest,
            Math.hypot(d.center.x-d.home.x,d.center.z-d.home.z), m.phase, rallyClear]; })()""")
    assert safety and safety[0] < 1 and safety[1] > 600 and safety[2] > 800 and safety[3] == 'briefing' and safety[4] >= 180, safety
    return safety


def return_and_record(pg, clears_before):
    # 先在安全集结点等待真实目标完成帧；返航前不得提前写通关数。
    H.step_until(pg, "() => __dbg.S._mission.phase === 'active' && __dbg.S._mission.returning", 12)
    before = pg.evaluate("""(() => { const m = __dbg.S._mission; return [m.phase, m.frozen,
        __dbg.progress.rec(m.levelId).clears, __dbg.HOST.sortie.state().homeStable]; })()""")
    assert before[0:3] == ['active', False, clears_before] and before[3] < 1.5, before
    assert pg.evaluate("localStorage.getItem('ah64_progress') === window.__deploymentProgressBefore"), '返航前不得改写存档'
    assert pg.evaluate("!document.querySelector('#mission-body .mstars')"), '归队前不能出现结算星级'
    pg.evaluate("""(() => { const d = __dbg.S._mission.deployment, F = __dbg.FLY;
        __dbg.HOST.sortie.stop(); F.x=d.home.x; F.z=d.home.z; F.state='ground';
        F.alt=0; F.userAlt=null; F.auto=false; F.pitch=0; F.roll=0; })()""")
    H.step(pg, 0.7)
    early = pg.evaluate("[__dbg.S._mission.phase, __dbg.progress.rec(__dbg.S._mission.levelId).clears, __dbg.HOST.sortie.state().homeStable]")
    assert early[0:2] == ['active', clears_before] and early[2] < 1.5, early
    H.step_until(pg, "() => __dbg.S._mission.phase === 'done'", 6, chunk=0.2)
    final = pg.evaluate("[__dbg.progress.rec(__dbg.S._mission.levelId).clears, __dbg.HOST.sortie.state().homeStable]")
    assert final[0] == clears_before + 1 and final[1] >= 1.5, final
    H.step(pg, 0.8)
    assert pg.evaluate("__dbg.progress.rec(__dbg.S._mission.levelId).clears") == clears_before + 1, '结算必须只记档一次'


def run(pg):
    pg.wait_for_function(READY, timeout=90000)
    pg.evaluate("localStorage.removeItem('ah64_progress'); localStorage.removeItem('ah64_campaign')")
    pg.goto(H.BASE + '/?launch=1&nocine=1&nocut=1#play', wait_until='domcontentloaded')
    pg.wait_for_function(READY, timeout=90000)
    H.step(pg, 0.5)

    # ---- E0：卡片数 == LEVELS 全量；新档仅 1-1 可进 ----
    st = pg.evaluate("""[document.querySelectorAll('#levelmap .lm-lv').length,
        window.__dbg.HOST.levels.list.length,
        [...document.querySelectorAll('#levelmap .lm-lv:not(.locked)')].map(b => b.dataset.level)]""")
    assert st[0] == st[1] and st[1] == 18 and st[2] == ['1-1'], st
    print('E0 ok', st)
    pg.evaluate("(() => { const P = __dbg.progress; %s.forEach(id => P.record(id, 'B', 0, {}, 'standard')); })()"
                % str(OLD13).replace("'", '"'))
    lk = pg.evaluate("[__dbg.progress.isUnlocked('5-1'), __dbg.progress.isUnlocked('5-2'),"
                     " __dbg.progress.isUnlocked('5-5')]")
    assert lk == [True, False, False], lk
    print('E0b ok', lk)

    # ---- E1 5-1 ----
    enter(pg, '5-1')
    b = pg.evaluate("""[__dbg.S._mission.levelId, __dbg.S._mission.variant, __dbg.S.env, __dbg.S.weather,
        __dbg.S._mission.phase, document.getElementById('mission-title').textContent,
        document.getElementById('mission-body').innerText]""")
    assert b[0] == '5-1' and b[1] == 'standard' and b[2] == 'day' and b[3] == 'none', b
    assert b[4] == 'briefing' and b[5].startswith('5-1 · ') and '前哨' in b[6] and '机体损伤不超过 3' in b[6], b
    activate(pg)
    c = pg.evaluate("[__dbg.targets.totalCount, __dbg.enemyAir.units.filter(u => u.on).length]")
    assert c == [7, 0], c
    win_ground(pg)
    check_recorded(pg, '5-1', '5-2')
    print('E1 ok')

    # ---- E2 5-2 ----
    enter(pg, '5-2')
    b = pg.evaluate("""[__dbg.S._mission.variant, __dbg.S.env,
        document.getElementById('mission-title').textContent,
        document.getElementById('mission-body').innerText]""")
    assert b[0] == 'timed_rescue' and b[1] == 'dusk', b
    assert b[2].startswith('5-2 · ') and '救援' in b[3] and '4 分钟内完成' in b[3], b
    activate(pg)
    c = pg.evaluate("""[__dbg.targets.totalCount,
        Math.round(__dbg.rescue.g.position.x-__dbg.S._mission.deployment.offset.x), Math.round(__dbg.rescue.g.position.z-__dbg.S._mission.deployment.offset.z),
        __dbg.rescue.g.visible, __dbg.enemyAir.units.filter(u => u.on).length]""")
    assert c == [6, 0, 42, True, 0], c
    pg.evaluate("__dbg.targets.targets.forEach(t => { if(t.alive) __dbg.targets.destroy(t,3); })")
    H.step(pg, 0.7)
    assert pg.evaluate("__dbg.S._mission.phase === 'active' && !__dbg.S._mission.returning && __dbg.progress.rec('5-2').clears === 0"), '救援未送达不能开始胜利返航'
    pg.evaluate("__dbg.rescue.state = 'delivered'")
    win_ground(pg)
    check_recorded(pg, '5-2', '5-3')
    print('E2 ok')

    # ---- E3 5-3 ----
    enter(pg, '5-3')
    b = pg.evaluate("""[__dbg.S._mission.variant, __dbg.S.env,
        document.getElementById('mission-title').textContent,
        document.getElementById('mission-body').innerText]""")
    assert b[0] == 'limited_ammo' and b[1] == 'day', b
    assert b[2].startswith('5-3 · ') and '命中率不低于 40%' in b[3], b
    activate(pg)
    c = pg.evaluate("[__dbg.targets.totalCount, __dbg.rig.gunAmmo, __dbg.rig.rocketAmmo]")
    assert c == [10, 600, 19], c
    win_ground(pg)
    check_recorded(pg, '5-3', '5-4')
    print('E3 ok')

    # ---- E4 5-4 ----
    enter(pg, '5-4')
    b = pg.evaluate("""[__dbg.S._mission.variant, __dbg.S.env,
        document.getElementById('mission-title').textContent,
        document.getElementById('mission-body').innerText]""")
    assert b[0] == 'sead_strike' and b[1] == 'dusk', b
    assert b[2].startswith('5-4 · ') and '雷达' in b[3] and '机体损伤不超过 3' in b[3], b
    activate(pg)
    c = pg.evaluate("[__dbg.targets.totalCount, __dbg.narrative.state().radarAlive, __dbg.targets.aaRateMul]")
    assert c == [10, True, 1.45], c
    pg.evaluate("__dbg.targets.targets.forEach(t => { if(t.alive) __dbg.targets.destroy(t,3); })")
    H.step(pg, 0.7)
    assert pg.evaluate("__dbg.S._mission.phase === 'active' && !__dbg.S._mission.returning && __dbg.progress.rec('5-4').clears === 0"), '雷达与防空未摧毁不能开始胜利返航'
    pg.evaluate("(() => { const N = __dbg.narrative; N.strikes.filter(k => k.alive && (k.key === 'radar' || k.key === 'sam')).forEach(k => N._destroy(k, 3)); })()")
    H.step_until(pg, "() => !__dbg.narrative.state().radarAlive", 10)
    win_ground(pg, air_kills=1)
    check_recorded(pg, '5-4', '5-5')
    print('E4 ok')

    # ---- E5 5-5 ----
    enter(pg, '5-5')
    b = pg.evaluate("""[__dbg.S._mission.variant, __dbg.S.env, __dbg.S.weather,
        document.querySelector('#env-row [data-env="night"]').classList.contains('on'),
        document.querySelector('#weather-row [data-weather="storm"]').classList.contains('on'),
        document.getElementById('mission-title').textContent,
        document.getElementById('mission-body').innerText]""")
    assert b[0] == 'standard' and b[1] == 'night' and b[2] == 'storm' and b[3] and b[4], b
    assert b[5].startswith('5-5 · ') and '击落 2 架巡逻敌机' in b[6], b
    activate(pg)
    c = pg.evaluate("[__dbg.targets.totalCount, !!__dbg.S._mission._airAnchor]")
    assert c == [10, True], c
    win_ground(pg, air_kills=2)
    check_recorded(pg, '5-5', None)
    t = pg.evaluate("__dbg.progress.totals()")
    assert t['ready'] == 18 and t['cleared'] == 18, t
    pg.evaluate("localStorage.removeItem('ah64_progress')")
    print('E5 ok', t)


H.guarded_main(run, hard_timeout=300)
