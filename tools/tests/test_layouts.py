# -*- coding: utf-8 -*-
# test_layouts.py — P3c（2026-10-13）：关卡独立布场
#   Y1 2-1 前哨：8目标按战区平移、不出敌机；全歼后需归队稳定才记档
#   Y2 2-2 搜捕：上场 6 个、幸存者在 (22,8)、卡车绕他转圈
#   Y3 3-1 防空阵地：上场 10 个、雷达活着 aaRateMul=1.45，打掉雷达 → 0.6
#   Y4 再进 3-3（无布场）：回到基地默认布阵、aaRateMul=1
#   Y5 2-3 加油点一发打连锁  Y6 3-2 敌机锚点移出基地  Y7 4-2 低空航线入口与顺序航点
import pw_harness as H

READY = "() => !!(window.__dbg && __dbg.apache && __dbg.step && __dbg.targets && __dbg.progress)"


def enter(pg, lid):
    assert pg.evaluate("__dbg.startLevel('%s')" % lid) is True, lid
    H.step(pg, 0.3)
    assert_safe_departure(pg)
    pg.evaluate("(() => { const F = __dbg.FLY; F.state = 'hover'; F.alt = 14; F.userAlt = 14; F.x = 0; F.z = 0; __dbg.S.running = true; })()")
    H.step(pg, 0.6)
    assert pg.evaluate("__dbg.S._mission.phase === 'active'")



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
    pg.evaluate("localStorage.removeItem('ah64_progress')")
    pg.goto(H.BASE + '/?launch=1&nocine=1&nocut=1#play', wait_until='domcontentloaded')
    pg.wait_for_function(READY, timeout=90000)
    H.step(pg, 0.5)
    pg.evaluate("""(() => { const P = __dbg.progress; ['1-1','2-1','2-2','2-3','3-1','3-2','3-3','4-1','4-2']
        .forEach(id => P.record(id, 'B', 0, {}, 'standard')); })()""")
    enter(pg, '2-1')
    s = pg.evaluate("""(() => { const T = __dbg.targets;
        const tk = T.targets.find(t => t.type === 'tank' && t.alive);
        return [T.totalCount, T.aliveCount, Math.round(tk.pos.x-__dbg.S._mission.deployment.offset.x), Math.round(tk.pos.z-__dbg.S._mission.deployment.offset.z), T._layout,
                __dbg.enemyAir.units.filter(u => u.on).length, __dbg.S._mission.phase]; })()""")
    assert s == [8, 8, -24, 10, True, 0, 'active'], s
    clears_before = pg.evaluate("__dbg.progress.rec('2-1').clears")
    pg.evaluate("""(() => { const d=__dbg.S._mission.deployment,F=__dbg.FLY;
        F.x=d.rally.x;F.z=d.rally.z;F.alt=14;F.userAlt=14;
        __dbg.targets.targets.forEach(t => { if (t.alive) __dbg.targets.destroy(t, 3); }); })()""")
    return_and_record(pg, clears_before)
    print('Y1 ok', s)
    enter(pg, '2-2')
    a = pg.evaluate("""(() => { const T = __dbg.targets; const R = __dbg.rescue; const o=__dbg.S._mission.deployment.offset;
        const tr = T.targets.filter(t => t.type === 'truck' && t.alive).map(t => Math.hypot(t.pos.x-o.x-22,t.pos.z-o.z-8));
        return [T.totalCount, Math.round(R.g.position.x-o.x), Math.round(R.g.position.z-o.z), R.g.visible,
                tr.length, tr.every(d => Math.abs(d - 7) < 0.6), __dbg.enemyAir.units.filter(u => u.on).length]; })()""")
    assert a == [6, 22, 8, True, 3, True, 0], a
    H.step(pg, 3.0)
    b = pg.evaluate("""(() => { const o=__dbg.S._mission.deployment.offset; return __dbg.targets.targets.filter(t => t.type === 'truck' && t.alive).every(t => Math.abs(Math.hypot(t.pos.x-o.x-22,t.pos.z-o.z-8) - 7) < 0.6); })()""")
    assert b is True
    print('Y2 ok', a)
    enter(pg, '3-1')
    c = pg.evaluate("[__dbg.targets.totalCount, __dbg.targets.aaRateMul]")
    assert c == [10, 1.45], c
    pg.evaluate("(() => { const N = __dbg.narrative; N._destroy(N.strikes.find(k => k.key === 'radar'), 3); })()")
    H.step(pg, 0.5)
    d = pg.evaluate("__dbg.targets.aaRateMul")
    assert d == 0.6, d
    print('Y3 ok', c, d)
    enter(pg, '3-3')
    e = pg.evaluate("""(() => { const T = __dbg.targets; const tk = T.targets.filter(t => t.type === 'tank');
        return [T.totalCount, T._layout, T.aaRateMul, tk.every(t => Math.hypot(t.home.x - t.pos.x, t.home.z - t.pos.z) < 3)]; })()""")
    assert e[1:] == [False, 1, True], e
    print('Y4 ok', e)
    enter(pg, '2-3')
    # Y5 2-3 效率关：10 个；一发强力命中加油点中心 → 溅射+殉爆至少清掉 3 个
    f0 = pg.evaluate("[__dbg.targets.totalCount, __dbg.targets.aliveCount]")
    pg.evaluate("__dbg.targets.hitTest && __dbg.targets.hitTest(__dbg.targets.baseCenter.clone().set(__dbg.S._mission.deployment.offset.x+17.9, 0.6, __dbg.S._mission.deployment.offset.z+18.2), 3)")
    H.step(pg, 2.5)
    f1 = pg.evaluate("__dbg.targets.aliveCount")
    assert f0 == [10, 10] and f1 <= 7, (f0, f1)
    print('Y5 ok', f0, f1)
    # Y6 3-2 空战关：地面 2 辆防空车；敌机锚点在 (-16,22)
    enter(pg, '3-2')
    g = pg.evaluate("""(() => { const m=__dbg.S._mission,o=m.deployment.offset,a=m._airAnchor;
        return [__dbg.targets.totalCount,{x:a.x-o.x,z:a.z-o.z},__dbg.enemyAir.units.filter(u => u.on).length]; })()""")
    assert g[0] == 2 and g[1] == {'x': -16, 'z': 22} and g[2] >= 1, g
    print('Y6 ok', g)
    # Y7 4-2 已是无地面战斗目标的低空突防：验证入口/两航点实际落在部署偏移后，
    # 而不是继续断言旧版坦克环线。
    enter(pg, '4-2')
    route = pg.evaluate("""(() => {
      const m=__dbg.mission,L=m._tact.lowRadar,s=m._tact.state().lowRadar,o=m.deployment.offset;
      const relative=p=>({x:p.x-o.x,z:p.z-o.z});
      return {variant:m._tact.variant,total:__dbg.targets.totalCount,
        routeStarted:s.routeStarted,checkpoint:s.checkpoint,checkpointTotal:s.checkpointTotal,
        start:relative(L.routeStart),checkpoints:L.checkpoints.map(relative),
        markers:__dbg.HOST.tacticalVisuals.state().markers};
    })()""")
    assert route == {'variant': 'low_radar_run', 'total': 0, 'routeStarted': False,
        'checkpoint': 0, 'checkpointTotal': 2, 'start': {'x': 0, 'z': 0},
        'checkpoints': [{'x': 0, 'z': 34}, {'x': 14, 'z': 76}], 'markers': 3}, route
    pg.evaluate("localStorage.removeItem('ah64_progress')")
    print('Y7 ok', route)


H.guarded_main(run, hard_timeout=240)
