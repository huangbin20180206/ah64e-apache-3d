# -*- coding: utf-8 -*-
"""战役部署验收：真实页面入口/操纵，游戏时间推进，独立核对运动安全包络。

复杂战斗结束/携人状态通过调试桥布置；起飞、巡航及三种接管使用真实输入。
仅两个页面生命周期（nocut 与正常过场），不为每关重载页面。
"""
import math
import traceback

import pw_harness as H
from operation_hud import run_hud

READY = "() => !!(window.__dbg && __dbg.apache && __dbg.HOST.levels && __dbg.HOST.sortie && __dbg.step && __dbg.progress)"
URL = H.BASE + '/?launch=1&nocine=1&nocut=1#play'
STAGE = '初始化'


def mark(label):
    global STAGE
    STAGE = label
    print('OPS stage:', label, flush=True)


def diagnostics(pg):
    try:
        state = pg.evaluate("""() => {const B=window.__dbg;if(!B)return {ready:false};
          const m=B.mission||{},d=m.deployment||{},T=B.targets,F=B.FLY;
          const button=id=>{const b=document.getElementById(id);return b?{text:b.textContent,
            disabled:b.disabled,hidden:b.hidden,pressed:b.getAttribute('aria-pressed')}:null};
          return {id:m.levelId,phase:m.phase,frozen:m.frozen,returning:m.returning,
            homeRequested:m._homeRequested,rallyReached:m.rallyReached,time:B.S.time,
            running:B.S.running,spin:B.S.spin,fly:F,home:d.home,rally:d.rally,offset:d.offset,
            sortie:B.HOST.sortie.state(),cutscene:B.cutsceneState,fp:B.fp.active,
            camOwner:B.camSeqOwner,keys:B.keys,rocketAmmo:B.rig.rocketAmmo,
            rescue:B.rescue.state,clears:m.levelId?B.progress.rec(m.levelId).clears:null,
            town:{active:T.town.active,center:T.town.center,buildings:T.town.buildings.map(b=>[b.x,b.z])},
            canyon:{active:T.canyon.active,spawn:T.canyon.spawn,radars:T.canyon.radars.map(r=>[r.x,r.z])},
            facilities:B.narrative.strikes.map(s=>({key:s.key,pos:s.pos})),
            buttons:{cruise:button('sortie-cruise'),back:button('sortie-return')},
            focus:document.activeElement&&document.activeElement.id};}""")
    except Exception as error:
        state = {'diagnostic_error':str(error)}
    return {'stage':STAGE,'actual':state}


def segment_distance(p, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    n = dx * dx + dz * dz
    f = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / n)) if n else 0
    return math.hypot(a[0] + f * dx - p[0], a[1] + f * dz - p[1])


def clearance(unit, point):
    """读取实际实例的完整运动域，禁止调用待测 operations.clearance 自证。"""
    x, z = unit['x'], unit['z']
    m = unit.get('mov') or {}
    kind = m.get('kind')
    if kind == 'circle':
        return max(0, math.hypot(m['cx'] - point[0], m['cz'] - point[1]) - m['r'])
    if kind == 'line':
        dx, dz = math.sin(m['a']) * m['half'], math.cos(m['a']) * m['half']
        cx, cz = m.get('cx', x), m.get('cz', z)
        return segment_distance(point, (cx - dx, cz - dz), (cx + dx, cz + dz))
    if kind == 'path':
        loop = m.get('loop') or []
        vertices = [m.get('entry') or [x, z]] + loop + loop[:1]
        return min([math.hypot(x - point[0], z - point[1])] +
                   [segment_distance(point, a, b) for a, b in zip(vertices, vertices[1:])])
    if kind == 'peek':
        return segment_distance(point, (m['hx'], m['hz']), (m['ox'], m['oz']))
    assert not kind, ('运动类型需要明确安全包络', kind)
    return math.hypot(x - point[0], z - point[1])


SNAPSHOT = """() => {
  const B=__dbg,m=B.mission,d=m.deployment,T=B.targets,F=B.FLY;
  const unit=t=>{const m=t.mov;
    const x=m&&Number.isFinite(m.cx)?m.cx:m&&m.entry?m.entry[0]:m&&m.kind==='peek'?m.hx:t.pos.x;
    const z=m&&Number.isFinite(m.cz)?m.cz:m&&m.entry?m.entry[1]:m&&m.kind==='peek'?m.hz:t.pos.z;
    return {type:t.type,x,z,mov:m,px:t.pos.x,pz:t.pos.z};};
  return {id:m.levelId,d,phase:m.phase,fly:{x:F.x,z:F.z,alt:F.alt,yaw:F.yaw,state:F.state},
    ground:B.HOST.groundHeightAt(F.x,F.z),terrain:B.W.terrainKey,
    targets:T.targets.filter(t=>t.alive&&!t.benched&&(!t.town||T.town.active)&&(!t.canyon||T.canyon.active)).map(unit),
    enemy:{anchor:B.enemyAir.anchor,units:B.enemyAir.state().units.filter(t=>t.on)},
    town:T.town.active?{center:T.town.center,buildings:T.town.buildings.map(b=>[b.x,b.z])}:null,
    canyon:T.canyon.active?{spawn:T.canyon.spawn,point:T.canyon.pointAt(0),
      radars:T.canyon.radars.map(r=>[r.x,r.z]),
      remoteHeight:T.canyon.heightAt(d.offset.x+1000,d.offset.z-30)}:null,
    facilities:B.narrative.strikes.map(t=>({key:t.key,x:t.pos.x,z:t.pos.z}))};
}"""


def prepare(pg):
    pg.wait_for_function(READY, timeout=90000)
    pg.evaluate("""() => { __dbg.S._guide=0; __dbg.S._train=0;
      const b=document.querySelector('#hint-close'); if(b)b.click();
      for(const L of __dbg.HOST.levels.ready()) __dbg.progress.record(L.id,'B',0,{},'standard');
      if(document.activeElement)document.activeElement.blur(); }""")


def enter(pg, lid):
    mark('开局 '+lid)
    assert pg.evaluate('(id)=>__dbg.startLevel(id)', lid) is True, lid
    H.step(pg, .25)
    s = pg.evaluate(SNAPSHOT)
    f, h = s['fly'], s['d']['home']
    assert f['state'] == 'ground' and abs(f['alt'] - h['alt']) < .05, (lid, f)
    assert math.hypot(f['x'] - h['x'], f['z'] - h['z']) < .05, (lid, f, h)
    assert abs(f['yaw'] - h['yaw']) < .02, (lid, f, h)
    assert abs(s['ground']) < .05, ('停机坪地面', lid, s['ground'])
    assert s['phase'] == 'briefing', ('地面开局应保持briefing',lid,s['phase'],f)
    return s


def normalized(s):
    """只比较确定的布场几何，排除时钟/随机相位和当前运动位置。"""
    geometric = ('kind','cx','cz','r','a','half','entry','loop','hx','hz','ox','oz')
    targets = []
    for t in s['targets']:
        u = {k: t[k] for k in ('type','x','z')}
        u['mov'] = {k: v for k,v in (t.get('mov') or {}).items() if k in geometric}
        targets.append(u)
    return {key: s[key] for key in ('d', 'town', 'canyon', 'facilities')} | {'targets':targets}


def takeoff(pg):
    mark('真实T起飞及任务激活')
    # 仅省去真实发动机暖机等待；起飞状态转换必须由 T 按键完成。
    pg.evaluate("() => {__dbg.S.running=true;__dbg.S.spin=1;document.activeElement.blur()}")
    pg.keyboard.press('t')
    H.step_until(pg, "() => __dbg.FLY.state==='hover' && __dbg.FLY.alt>4", 25, chunk=2, label='真实T起飞')
    assert pg.evaluate("__dbg.FLY.state==='hover' && __dbg.FLY.alt>4"), ('assert line 131',diagnostics(pg))
    assert pg.evaluate("__dbg.mission.phase==='active'"), ('离地后应激活任务',diagnostics(pg))
    # 再次 maybe 以及后续每帧不得将这个轮次的飞机压回地面。
    pg.evaluate("() => {for(let i=0;i<8;i++)__dbg.HOST.cutsceneState.maybe('mission',__dbg.S._missionRound)}")
    H.step(pg, 1)
    assert pg.evaluate("__dbg.FLY.state==='hover' && __dbg.FLY.alt>4"), 'nocut maybe 必须按轮次幂等'


def cruise(pg):
    mark('实际按钮接通巡航')
    H.step(pg, .25)
    pg.locator('#sortie-cruise').click()
    assert pg.evaluate('__dbg.HOST.sortie.state().on'), '真实巡航按钮未接通'
    assert pg.locator('#sortie-cruise').get_attribute('aria-pressed') == 'true', ('assert line 144',diagnostics(pg))
    # 点击后移开按钮焦点，后续按键由游戏接收。
    pg.evaluate('document.activeElement.blur()')


def run_operations(pg):
    mark('加载及解锁18关')
    network = []
    pg.on('requestfailed', lambda r: network.append('requestfailed '+r.url+' '+str(r.failure)))
    pg.on('response', lambda r: network.append('HTTP '+str(r.status)+' '+r.url) if r.status >= 400 else None)
    prepare(pg)
    levels = pg.evaluate('__dbg.HOST.levels.ready().map(L=>({id:L.id,scene:L.scene,variant:L.variant,layout:L.layout}))')
    assert len(levels) == 18, ('战役可玩关卡数', len(levels))
    profiles, terrains, snapshots, with_air = set(), set(), {}, 0
    for level in levels:
        s = enter(pg, level['id'])
        snapshots[level['id']] = normalized(s)
        d = s['d']
        assert d['profile'] == level['scene']['profile'], (level['id'], d)
        assert d['terrain'] == level['scene']['terrain'] == s['terrain'], (level['id'], d, s['terrain'])
        profiles.add(d['profile']); terrains.add(d['terrain'])
        if d['training']:
            assert d['offset'] == {'x': 0, 'z': 0} and not s['enemy']['units'], s
            assert pg.evaluate('__dbg.air.list.every(t=>!t.kamikaze)'), '训练靶机不得自杀攻击'
            continue
        assert math.hypot(d['center']['x'], d['center']['z']) >= 800, (level['id'], d)
        home = (d['home']['x'], d['home']['z'])
        rally = (d['rally']['x'], d['rally']['z'])
        if level['id'] == '4-2':
            assert level['variant'] == 'low_radar_run' and not level['layout']['units'] \
                and level['layout']['noAir'] and not s['targets'] and not s['enemy']['units'], s
            route = pg.evaluate("""() => {const m=__dbg.mission,L=m._tact.lowRadar,s=m._tact.state().lowRadar,o=m.deployment.offset;
              const relative=p=>({x:p.x-o.x,z:p.z-o.z});
              return {variant:m._tact.variant,routeStarted:s.routeStarted,checkpoint:s.checkpoint,
                checkpointTotal:s.checkpointTotal,start:relative(L.routeStart),
                checkpoints:L.checkpoints.map(relative),markers:__dbg.HOST.tacticalVisuals.state().markers};}""")
            assert route == {'variant':'low_radar_run','routeStarted':False,'checkpoint':0,
                'checkpointTotal':2,'start':{'x':0,'z':0},
                'checkpoints':[{'x':0,'z':34},{'x':14,'z':76}],'markers':3}, route
            route_clear = math.hypot(route['start']['x'] + d['offset']['x'] - home[0],
                                     route['start']['z'] + d['offset']['z'] - home[1])
            assert route_clear >= 600, ('低空航线入口远离基地', route_clear, d)
            ground_clear = rally_clear = None
        else:
            assert s['targets'], ('战斗目标不能为空', level['id'])
            remaining = list(s['targets'])
            for original in (level.get('layout') or {}).get('units', []):
                mov = original.get('mov') or {}
                x = (mov.get('cx', original['x']) if mov.get('kind') == 'circle' else original['x']) + d['offset']['x']
                z = (mov.get('cz', original['z']) if mov.get('kind') == 'circle' else original['z']) + d['offset']['z']
                match = next((t for t in remaining if t['type']==original['type'] and math.hypot(t['x']-x,t['z']-z)<.05),None)
                assert match is not None, ('布局未按世界偏移落地', level['id'], original, x, z)
                remaining.remove(match)
            ground_clear = min(clearance(t, home) for t in s['targets'])
            rally_clear = min(clearance(t, rally) for t in s['targets'])
            assert ground_clear >= 600 and rally_clear >= 180, (level['id'], ground_clear, rally_clear)
            for t in s['targets']:
                assert math.hypot(t['px']-home[0], t['pz']-home[1]) >= 600, (level['id'], t)
        a = s['enemy']['anchor']
        if s['enemy']['units']:
            with_air += 1
            assert math.hypot(a['x']-d['airAnchor']['x'], a['z']-d['airAnchor']['z']) < .01, s['enemy']
            # 60u活动边界比30u巡逻圆更保守，整个边界仍须远离停机坪。
            assert math.hypot(a['x']-home[0], a['z']-home[1])-math.sqrt(2)*60 >= 600, s['enemy']
            pg.evaluate('__dbg.beginMission()')
            H.step(pg, 64, h=1/20)
            patrol = pg.evaluate('__dbg.enemyAir.state().units.filter(u=>u.on)')
            assert len(patrol) == len(s['enemy']['units']), (level['id'], patrol)
            for u in patrol:
                assert u['phase'] == 'patrol' and math.hypot(u['x']-home[0],u['z']-home[1]) >= 600, (level['id'],u)
                assert abs(u['x']-a['x']) <= 60.1 and abs(u['z']-a['z']) <= 60.1, u
                ground = pg.evaluate('(p)=>__dbg.HOST.groundHeightAt(p.x,p.z)', u)
                assert u['y'] >= ground+3.8, ('敌机地形净空', level['id'], u, ground)
        hidden = pg.evaluate("""() => {const B=__dbg,V=B.apache.root.position.constructor;
          return B.air.list.every(t=>{const hp=t.hp,dir=new V(0,0,1),from=t.pos.clone().add(new V(0,0,-5));
            const n=B.air.nearest(from,dir,180),hit=B.air.hitTest(t.pos,1,0);
            return t.off&&!t.g.visible&&!t.kamikaze&&n===null&&hit===null&&t.hp===hp;});}""")
        assert hidden, ('实战训练物必须隐藏并退出锁定和命中', level['id'])
        if ground_clear is None:
            print('OPS deployment', level['id'], d['profile'], d['terrain'],
                  'low-radar route clear', round(route_clear,1), flush=True)
        else:
            print('OPS deployment', level['id'], d['profile'], d['terrain'], round(ground_clear,1), round(rally_clear,1), flush=True)
    assert len(profiles) >= 8 and len(terrains) >= 2 and with_air >= 3, (profiles, terrains, with_air)

    # 同关重试及跨场地往返不得将偏移反复累加；地图查询与实际设施坐标一同核对。
    for lid in ('3-3','4-1','5-4','1-1','3-3','4-1','2-1'):
        s = enter(pg, lid)
        mark('地图偏移及重试 '+lid)
        assert normalized(s) == snapshots[lid], ('切战区偏移漂移', lid)
        pg.evaluate('__dbg.retryMission()')
        H.step(pg, .25)
        assert normalized(pg.evaluate(SNAPSHOT)) == snapshots[lid], ('同关重试偏移累加', lid)
        o = s['d']['offset']
        if s['town']:
            assert abs(s['town']['center']['x']-o['x']) < .01, ('assert line 219',diagnostics(pg))
            assert abs(s['town']['center']['z']-o['z']-99) < .01, ('assert line 220',diagnostics(pg))
            assert len(s['town']['buildings']) == 10, ('assert line 221',diagnostics(pg))
            assert all(abs(x-o['x'])<20 and abs(z-o['z']-99)<12 for x,z in s['town']['buildings']), ('assert line 222',diagnostics(pg))
        if s['canyon']:
            c = s['canyon']
            assert abs(c['spawn']['x']-o['x']-36)<.01 and abs(c['spawn']['z']-o['z']+56)<.01, c
            assert abs(c['point']['x']-c['spawn']['x'])<.01 and abs(c['point']['z']-c['spawn']['z'])<.01, c
            assert len(c['radars']) == 2 and c['remoteHeight'] == 0, c
            assert all(abs(x-o['x'])<65 and -65<z-o['z']<0 for x,z in c['radars']), c
        expected = {'radar':(-16,79),'sam':(12,69),'ammo':(-11,73)}
        for facility in s['facilities']:
            if facility['key'] in expected:
                x,z = expected[facility['key']]
                assert abs(facility['x']-o['x']-x)<.01 and abs(facility['z']-o['z']-z)<.01, facility

    enter(pg, '2-1')
    takeoff(pg)
    cruise(pg)
    before = pg.evaluate('[__dbg.FLY.x,__dbg.FLY.z]')
    H.step(pg, 2)
    after = pg.evaluate('[__dbg.FLY.x,__dbg.FLY.z]')
    moved = math.dist(before, after)
    assert .1 < moved < 75 and pg.evaluate('__dbg.HOST.sortie.state().on'), ('巡航必须积分而非瞬移', moved)
    for key in ('ArrowUp','x','c'):
        if not pg.evaluate('__dbg.HOST.sortie.state().on'):
            cruise(pg)
        ammo = pg.evaluate('__dbg.rig.rocketAmmo')
        mark('真实接管 '+key)
        pg.keyboard.down(key)
        H.step(pg, .3)
        pg.keyboard.up(key)
        assert not pg.evaluate('__dbg.HOST.sortie.state().on'), ('真实输入未接管',key)
        if key == 'x':
            assert pg.evaluate('__dbg.rig.rocketAmmo') < ammo, '火箭键须真正发射，不能只触发接管'
        if key == 'c':
            assert pg.evaluate('__dbg.fp.active'), 'C须进入第一人称'
            pg.keyboard.press('c')
            H.step(pg,.2)
            assert not pg.evaluate('__dbg.fp.active'), ('assert line 258',diagnostics(pg))
    # 未抵达集结点也能通过实际返航按钮回坪，接管后可续飞，回坪后能再次出航。
    enter(pg,'2-1'); takeoff(pg); cruise(pg)
    mark('中途主动返航')
    H.step_until(pg, "() => Math.hypot(__dbg.FLY.x,__dbg.FLY.z)>90 && !__dbg.mission.rallyReached",
                 30,chunk=1,label='未到rally的中途航段')
    assert not pg.evaluate('__dbg.mission.rallyReached'), diagnostics(pg)
    early_clears = pg.evaluate("__dbg.progress.rec('2-1').clears")
    pg.locator('#sortie-return').click()
    pg.evaluate('document.activeElement.blur()')
    assert pg.evaluate('__dbg.HOST.sortie.state().on && __dbg.HOST.sortie.state().returning && __dbg.mission._homeRequested'), diagnostics(pg)
    dist_before = pg.evaluate('Math.hypot(__dbg.FLY.x,__dbg.FLY.z)')
    H.step(pg,5)
    dist_after = pg.evaluate('Math.hypot(__dbg.FLY.x,__dbg.FLY.z)')
    assert dist_after < dist_before-1, ('中途返航须朝home积分',dist_before,dist_after,diagnostics(pg))
    mark('中途返航手动接管')
    pg.keyboard.down('ArrowLeft'); H.step(pg,.3); pg.keyboard.up('ArrowLeft')
    assert not pg.evaluate('__dbg.HOST.sortie.state().on'), diagnostics(pg)
    assert '返航 · 友军起降区' in pg.locator('#sortie-status').inner_text(), diagnostics(pg)
    cruise(pg)
    assert pg.evaluate('__dbg.HOST.sortie.state().returning'), diagnostics(pg)
    H.step_until(pg, "() => !__dbg.HOST.sortie.state().on && Math.hypot(__dbg.FLY.x,__dbg.FLY.z)<1",
                 90,chunk=4,label='中途返航完成')
    assert pg.evaluate("!__dbg.mission._homeRequested && __dbg.mission.phase==='active'"), diagnostics(pg)
    assert pg.evaluate("__dbg.progress.rec('2-1').clears") == early_clears, diagnostics(pg)
    cruise(pg)
    assert not pg.evaluate('__dbg.HOST.sortie.state().returning'), ('回坪后应允许重新出航',diagnostics(pg))
    H.step(pg,4)
    assert pg.evaluate('Math.hypot(__dbg.FLY.x,__dbg.FLY.z)>1'), diagnostics(pg)
    pg.keyboard.down('ArrowDown'); H.step(pg,.2); pg.keyboard.up('ArrowDown')
    assert not pg.evaluate('__dbg.HOST.sortie.state().on'), diagnostics(pg)
    # 重新开局，完整飞到集结点，再以携人状态真实按钮返航并交付。
    enter(pg,'2-1'); takeoff(pg); cruise(pg)
    mark('完整出航抵达集结点')
    H.step_until(pg, "() => __dbg.mission.rallyReached && !__dbg.HOST.sortie.state().on", 180, chunk=8, label='巡航抵达rally')
    assert pg.evaluate("() => {const F=__dbg.FLY,r=__dbg.mission.deployment.rally;return Math.hypot(F.x-r.x,F.z-r.z)<1}"), ('assert line 292',diagnostics(pg))
    pg.evaluate("() => {__dbg.rescue.state='aboard';__dbg.rescue.attached=true;}")
    H.step(pg,.3)
    assert '医疗点' in pg.locator('#sortie-cruise').inner_text(), ('assert line 295',diagnostics(pg))
    cruise(pg)
    mark('携人返航及医疗交付')
    assert pg.evaluate('__dbg.HOST.sortie.state().returning'), '携人巡航必须朝home'
    H.step_until(pg, "() => __dbg.rescue.state==='delivered' && !__dbg.HOST.sortie.state().on", 180, chunk=8, label='携人返航交付')
    assert pg.evaluate("Math.hypot(__dbg.FLY.x,__dbg.FLY.z)<1 && __dbg.FLY.alt<4"), ('assert line 300',diagnostics(pg))

    # 目标在远方达成，仅home低空连续稳定1.5秒才允许写入通关，且只写一次。
    enter(pg,'2-1'); takeoff(pg)
    mark('目标达成及归队记档门控')
    clears = pg.evaluate("__dbg.progress.rec('2-1').clears")
    pg.evaluate("""() => { const F=__dbg.FLY,d=__dbg.mission.deployment;
      F.x=d.rally.x;F.z=d.rally.z;F.alt=26;F.userAlt=26;
      window.__opsSaved=localStorage.getItem('ah64_progress');
      for(const t of __dbg.targets.targets)if(t.alive)__dbg.targets.destroy(t,3); }""")
    H.step_until(pg, "() => __dbg.mission.returning", 12, label='完成目标只触发返航')
    assert pg.evaluate("__dbg.mission.phase==='active' && !__dbg.mission.frozen && localStorage.getItem('ah64_progress')===window.__opsSaved"), ('assert line 311',diagnostics(pg))
    pg.evaluate("() => {const F=__dbg.FLY;F.x=0;F.z=0;F.alt=20;F.userAlt=20}")
    H.step(pg,2)
    assert pg.evaluate("__dbg.mission.phase==='active' && __dbg.HOST.sortie.state().homeStable===0"), 'home高空不得结算'
    # 在坪内高速穿越数帧；连续低空但每秒位移>3，稳定计时必须归零。
    # 推进和采样保持在同一求值中，避免两次求值间正常rAF的微小静止时间污染样本。
    passes = pg.evaluate("""() => {const F=__dbg.FLY,samples=[];
      F.alt=3;F.userAlt=3;F.x=-5;
      for(let i=0;i<20;i++){
        F.x=i%2?-5:5;__dbg.step(.05,.05);
        samples.push({frame:i,stable:__dbg.HOST.sortie.state().homeStable,
          phase:__dbg.mission.phase,clears:__dbg.progress.rec('2-1').clears,
          savedUnchanged:localStorage.getItem('ah64_progress')===window.__opsSaved});
      }return samples;}""")
    assert len(passes)==20 and all(s['stable']==0 and s['phase']=='active'
                                   and s['clears']==clears and s['savedUnchanged'] for s in passes), (
        '20个高速掠过帧必须清零稳定计时且不记档',passes)
    assert pg.evaluate("__dbg.mission.phase==='active' && __dbg.HOST.sortie.state().homeStable<1.5"), (
        '采样后短暂停留仍未满足结算窗口',diagnostics(pg))
    pg.evaluate("() => {const F=__dbg.FLY;F.state='down';F.x=0;F.z=0;F.alt=3;F.userAlt=null;F.auto=false}")
    H.step(pg,1.6)
    descending = pg.evaluate("({state:__dbg.FLY.state,alt:__dbg.FLY.alt,stable:__dbg.HOST.sortie.state().homeStable,phase:__dbg.mission.phase})")
    assert descending['state'] == 'down' and descending['stable'] == 0 and descending['phase'] == 'active', (
        '正在下降不得提前累计归队稳定时间或结算', descending)
    pg.evaluate("() => {const F=__dbg.FLY;F.x=0;F.z=0;F.state='ground';F.alt=0;F.userAlt=null;F.auto=false;F.pitch=F.roll=0}")
    H.step(pg,.7)
    assert pg.evaluate("__dbg.mission.phase==='active' && localStorage.getItem('ah64_progress')===window.__opsSaved"), '未满稳定窗口不得结算'
    H.step_until(pg, "() => __dbg.mission.phase==='done'", 6, chunk=.2, label='home稳定结算')
    assert pg.evaluate("__dbg.progress.rec('2-1').clears") == clears+1, ('assert line 323',diagnostics(pg))
    saved = pg.evaluate("localStorage.getItem('ah64_progress')")
    H.step(pg,3)
    assert pg.evaluate("__dbg.progress.rec('2-1').clears") == clears+1, ('assert line 326',diagnostics(pg))
    assert pg.evaluate("localStorage.getItem('ah64_progress')") == saved, '结算后不得逐帧写档'
    nocut_spawn = snapshots['2-1']['d']['home']

    # 正常导览与跳过各走真实入口，同一页两次开局，无固定墙钟等待。
    pg.goto(H.BASE+'/?launch=1&nocine=1#play',wait_until='domcontentloaded')
    prepare(pg)
    for entry in ('normal','skip'):
        mark('过场入口 '+entry)
        if entry == 'skip':
            pg.evaluate("__dbg.failMission('operations-retry')")
        assert pg.evaluate("__dbg.startLevel('2-1')") is True, ('assert line 337',diagnostics(pg))
        H.step_until(pg, "() => __dbg.cutsceneState.on && __dbg.cutsceneState.step==='tour'", 6, label='真实导览入口')
        if entry == 'normal':
            pg.evaluate('document.activeElement.blur()')
            pg.keyboard.press('Enter')
            assert pg.evaluate("__dbg.cutsceneState.step==='prompt'"), '导览确认弹窗'
            pg.locator('#btn-tour-start').click()
        else:
            pg.locator('#btn-tour-skip').click()
        H.step_until(pg, "() => !__dbg.cutsceneState.on", 6, label=entry+'归还控制权')
        s=pg.evaluate(SNAPSHOT);f=s['fly']
        assert f['state']=='ground' and abs(f['alt']-nocut_spawn['alt'])<.05, (entry,f)
        assert math.hypot(f['x']-nocut_spawn['x'],f['z']-nocut_spawn['z'])<.05, (entry,f)
        assert abs(f['yaw']-nocut_spawn['yaw'])<.02, (entry,f)
        assert s['phase']=='briefing', ('过场结束在地面仍应briefing',entry,diagnostics(pg))
        assert not pg.evaluate("document.body.classList.contains('cut-mode')"), ('assert line 352',diagnostics(pg))
        if entry == 'skip':
            pg.screenshot(path=H.output_path('operations_home.png'))
        takeoff(pg)
        assert pg.evaluate("__dbg.mission.phase==='active'"), (entry,diagnostics(pg))
    mark('五尺寸HUD边界与九键命中')
    run_hud(pg)
    assert not network, ('资源网络错误',network[:12])
    print('OPS PASS: 18关出生/运动域/地图幂等、三种接管、携人返航、延迟记档、三条过场入口',flush=True)


def run(pg):
    try:
        run_operations(pg)
    except Exception:
        traceback.print_exc()
        print('OPS failure state:',diagnostics(pg),flush=True)
        raise


if __name__ == '__main__':
    H.guarded_main(run,base_url=URL,hard_timeout=420)
