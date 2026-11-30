# -*- coding: utf-8 -*-
# test_level_expedition.py — 第五章「远征与决战」(5-1..5-5)定向验收
#   E0 战役地图：卡片数 == LEVELS 全量；记前 13 关后 5-1 解锁、5-2..5-5 仍锁定
#   E1 5-1 前哨拔除 standard/day：上场 7 个、不出敌机；全歼→done+记档+5-2 解锁
#   E2 5-2 黄昏护送 timed_rescue/dusk：上场 6 个、幸存者偏侧；全歼+送抵→done+5-3 解锁
#   E3 5-3 弹药远征 limited_ammo/day：上场 10 个、弹药减半；全歼→done+5-4 解锁
#   E4 5-4 高原雷达 sead_strike/dusk：上场 10 个、雷达存活 aaRateMul=1.45；
#      致盲+清剿→done+5-5 解锁
#   E5 5-5 雷暴决战 standard/night+storm：上场 10 个、有巡逻敌机锚点；
#      全歼→done+记档（末关无下一关）
# 约定：全部条件等待（H.step_until），无固定长睡；完成条件一律 __dbg 注入。
import pw_harness as H

READY = "() => !!(window.__dbg && __dbg.apache && __dbg.step && __dbg.targets && __dbg.progress && __dbg.narrative)"

OLD13 = ['1-1', '1-2', '1-3', '1-4', '2-1', '2-2', '2-3', '3-1', '3-2', '3-3', '4-1', '4-2', '4-3']
NEW5 = ['5-1', '5-2', '5-3', '5-4', '5-5']


def enter(pg, lid):
    # startLevel 后先停在简报态（不断言进行中面板），调用方先验简报再 activate
    assert pg.evaluate("__dbg.startLevel('%s')" % lid) is True, lid
    H.step(pg, 0.5)


def activate(pg):
    pg.evaluate("(() => { const F = __dbg.FLY; F.state = 'hover'; F.alt = 14; F.x = 0; F.z = 0; __dbg.S.running = true; })()")
    pg.evaluate("__dbg.S._mission.phase !== 'active' && __dbg.beginMission && __dbg.beginMission()")
    H.step(pg, 0.6)


def win_ground(pg, air_kills=0):
    # 地面全歼（+ 可选空杀注入，供 shoot_down 附加目标）；调用方自行保证 variant 附加条件已满足
    pg.evaluate("__dbg.S._mission._airKills = %d" % air_kills)
    pg.evaluate("__dbg.targets.targets.forEach(t => { if (t.alive) __dbg.targets.destroy(t, 3); })")
    H.step_until(pg, "() => __dbg.S._mission && __dbg.S._mission.phase === 'done'", 15)


def check_recorded(pg, lid, nxt):
    r = pg.evaluate("""[__dbg.progress.rec('%s').stars, __dbg.progress.rec('%s').clears]""" % (lid, lid))
    assert r[0] >= 1 and r[1] >= 1, (lid, r)
    if nxt:
        assert pg.evaluate("__dbg.progress.isUnlocked('%s')" % nxt) is True, (lid, nxt)
    else:
        assert pg.evaluate("__dbg.progress.nextOf('%s') === null" % lid) is True, lid
    print('ok', lid, r)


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
        document.getElementById('mission-body').innerText.slice(0, 400)]""")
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
        document.getElementById('mission-body').innerText.slice(0, 400)]""")
    assert b[0] == 'timed_rescue' and b[1] == 'dusk', b
    assert b[2].startswith('5-2 · ') and '救援' in b[3] and '3 分钟内完成' in b[3], b
    activate(pg)
    c = pg.evaluate("""[__dbg.targets.totalCount,
        Math.round(__dbg.rescue.g.position.x), Math.round(__dbg.rescue.g.position.z),
        __dbg.rescue.g.visible, __dbg.enemyAir.units.filter(u => u.on).length]""")
    assert c == [6, -22, 10, True, 0], c
    pg.evaluate("__dbg.rescue.state = 'delivered'")
    win_ground(pg)
    check_recorded(pg, '5-2', '5-3')
    print('E2 ok')

    # ---- E3 5-3 ----
    enter(pg, '5-3')
    b = pg.evaluate("""[__dbg.S._mission.variant, __dbg.S.env,
        document.getElementById('mission-title').textContent,
        document.getElementById('mission-body').innerText.slice(0, 400)]""")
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
        document.getElementById('mission-body').innerText.slice(0, 400)]""")
    assert b[0] == 'sead_strike' and b[1] == 'dusk', b
    assert b[2].startswith('5-4 · ') and '雷达' in b[3] and '机体损伤不超过 3' in b[3], b
    activate(pg)
    c = pg.evaluate("[__dbg.targets.totalCount, __dbg.narrative.state().radarAlive, __dbg.targets.aaRateMul]")
    assert c == [10, True, 1.45], c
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
        document.getElementById('mission-body').innerText.slice(0, 400)]""")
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
