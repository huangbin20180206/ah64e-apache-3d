# -*- coding: utf-8 -*-
# 动态事件、夜视、手柄、失败复盘的浏览器接线回归。
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H


def run(pg):
    pg.wait_for_function("() => !!(window.__dbg && __dbg.battlefield && __dbg.nightVision && __dbg.gamepad && __dbg.rig)", timeout=60000)
    H.wait_startup(pg)
    pg.evaluate("document.querySelector('#hint-close') && document.querySelector('#hint-close').click()")

    # 动态事件：确定性种子、预告/触发/映射、任务外不推进。
    pg.evaluate("__dbg.resetRange(); __dbg.startMission('standard'); __dbg.beginMission()")
    pg.evaluate("__dbg.enemyAir.reset(); __dbg.enemyVis.clearVisual()")
    events = pg.evaluate("""() => {
      const bf=__dbg.battlefield; bf.reset(4242,'probe');
      const ctx=()=>({phase:'active',aliveIds:[1,2,3],aliveCount:3,totalCount:3,
        radarAlive:true,wave:1,playerPos:{x:0,y:10,z:20}});
      const plan0=bf.plan(); bf.update(30,ctx());
      const q=[]; let e; while((e=bf.consumeEvent())) q.push(e.kind);
      return {plan0,q,actions:bf.actions(),state:bf.state(),ctx};
    }""")
    assert events['plan0'] and events['plan0'][0]['at'] >= 12, ('首事件过早', events)
    assert 'warn' in events['q'] and 'trigger' in events['q'], ('事件链未触发', events)
    assert events['actions'] and all(a.get('op') != 'spawn' for a in events['actions']), ('缺合法动作', events)
    pg.evaluate("__dbg.battlefield.reset(4242,'probe')")
    t0 = pg.evaluate("__dbg.battlefield.state().t")
    t1 = pg.evaluate("""() => {
      __dbg.S._mission.phase='briefing'; __dbg.battlefield.update(99,{phase:'briefing'}); __dbg.S._mission.phase='active';
      return __dbg.battlefield.state().t;
    }""")
    assert t1 - t0 < 0.2, ('非任务不应推进大段事件时钟', t0, t1)
    print('B1 动态战场事件 OK:', events['q'], events['actions'])

    pg.evaluate("__dbg.resetRange(); __dbg.startMission('endless'); __dbg.beginMission()")
    pg.evaluate("""() => {
      __dbg.enemyAir.reset(); __dbg.enemyVis.clearVisual();
      const T=__dbg.targets;
      T.targets.forEach(t=>{if(t.alive)T.destroy(t,2);});
      __dbg.rig.explosion(0,.5,10,2);
      __dbg.step(.6,1/30);
    }""")
    wave = pg.evaluate("""() => ({wave:__dbg.S._mission.wave,
      retired:__dbg.targets._retiredWrecks.length,
      craters:__dbg.rig._craters.filter(m=>m.visible).length,
      persistent:__dbg.rig.persistent.nodes.filter(m=>m.visible).length,
      retainW:__dbg.targets.retainWrecks})""")
    assert wave['wave'] == 2 and wave['retired'] >= 1 and wave['craters'] >= 1 and wave['persistent'] >= 1, ('真实无尽清波未保留痕迹', wave)
    print('B1b 无尽清波保留 OK:', wave)

    # 夜视：四模式真实切换，Composer 与模式同源，热目标按距离变化。
    nv = pg.evaluate("""() => {
      const nv=__dbg.nightVision, out=[];
      for(let i=0;i<4;i++) out.push(nv.cycle());
      nv.setMode('whitehot');
      __dbg.step(.02,1/60);
      const hot=nv.update(0,{ambient:.1,rain:0,fog:0,targets:[
        {ref:{id:1},temp:70,dist:5,cover:0,facing:1},
        {ref:{id:2},temp:70,dist:100,cover:0,facing:1},
        {ref:{id:3},temp:12,dist:5,cover:0,facing:1}]});
      return {modes:out,mode:nv.state().mode,thermal:__dbg.composer.thermal,
        polarity:__dbg.composer.thermalPolarity,hot:hot.map(h=>({heat:h.heat,id:h.ref.id}))};
    }""")
    assert nv['modes'] == ['flir','whitehot','blackhot','off'], ('夜视模式顺序错误', nv)
    assert nv['mode'] == 'whitehot' and nv['thermal'] == 1 and nv['polarity'] == 0, ('夜视渲染未接线', nv)
    assert len(nv['hot']) == 2 and nv['hot'][0]['id'] == 1 and nv['hot'][0]['heat'] > nv['hot'][1]['heat'], ('热目标距离衰减错误', nv)
    # 多目标必须各自保留热参数，不能全部复用最后一个目标的快照。
    multi = pg.evaluate("""() => {
      __dbg.nightVision.setMode('whitehot');
      const a=__dbg.targets.targets.find(t=>t.alive&&t.type==='truck');
      const b=__dbg.targets.targets.find(t=>t.alive&&t.type==='tank');
      a.pos.x=10; a.pos.z=10; b.pos.x=50; b.pos.z=50;
      __dbg.FLY.x=0; __dbg.FLY.z=0; __dbg.FLY.alt=14; __dbg.apache.root.position.set(0,14,0);
      __dbg.step(.02,1/60);
      const hot=__dbg.nightVision.state().hot;
      const refs=hot.map(h=>h.ref===a?'truck':h.ref===b?'tank':'other');
      return {refs,truckN:refs.filter(x=>x==='truck').length,tankN:refs.filter(x=>x==='tank').length,
        unique:new Set(hot.map(h=>h.ref)).size, heats:hot.map(h=>h.heat)};
    }""")
    assert multi['truckN'] == 1 and multi['tankN'] == 1 and multi['unique'] == len(multi['refs']), ('多目标热表引用错误', multi)
    print('B2b 多目标热表 OK:', multi)
    pg.evaluate("__dbg.nightVision.reset()")
    pg.wait_for_function("() => __dbg.composer.thermal === 0", timeout=3000)
    print('B2 夜视传感器 OK:', nv)

    # 手柄：真实 poll 快照经统一意图入口写键/武器，按住不重复单发动作。
    pad = pg.evaluate("""() => {
      const gp=__dbg.gamepad; gp.reset();
      __dbg.orbit.enabled = true;
      const mk=()=>({connected:true,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))});
      gp.poll([mk()],performance.now());   // 中性连接帧武装手柄，避免复位前的按住态误触发。
      gp.poll([mk()],performance.now());
      const p=mk(); p.axes=[0,-1,0,0];
      __dbg.S.running=true; __dbg.S.spin=1;
      const first=gp.sample(p,performance.now());
      __dbg.applyGamepad(first);
      const p2=mk(); p2.buttons[5]={pressed:true,value:1};
      const hf0=__dbg.rig.hfAmmo;
      const second=gp.sample(p2,performance.now());
      __dbg.applyGamepad(second);
      const hfMid=__dbg.rig.hfAmmo;
      const held=gp.sample(p2,performance.now()); __dbg.applyGamepad(held);
      return {first:first.intents,second:second.intents,held:held.intents,
        hf0,hfMid,hf1:__dbg.rig.hfAmmo,key:__dbg.keys.w};
    }""")
    assert pad['first'] == [], ('左杆不应产生离散单发意图', pad)
    assert 'hellfire' in pad['second'] and 'hellfire' not in pad['held'], ('手柄边沿触发错误', pad)
    assert pad['hfMid'] == pad['hf0'] - 1 and pad['hf1'] == pad['hfMid'], ('手柄地狱火未单发或按住重复', pad)
    pg.evaluate("__dbg.gamepad.reset(); __dbg.applyGamepad(__dbg.gamepad.state())")
    print('B3 手柄输入 OK:', pad)

    # 失败复盘：保留飞行/最后接触快照，并给可执行建议。
    pg.evaluate("""() => {
      __dbg.resetRange(); __dbg.startMission('standard'); __dbg.beginMission();
      __dbg.enemyAir.reset(); __dbg.enemyVis.clearVisual();
      const F=__dbg.FLY; F.state='hover'; F.alt=9; F.x=18; F.z=35; F.yaw=.7;
      __dbg.targets._heliDmg=4; __dbg.targets._hitSrc='aa';
      __dbg.targets._lastHitFrom={x:38,y:1,z:35};
      __dbg.targets.onHeliHit(12,null,8);
      __dbg.failMission('damage');
    }""")
    html = pg.evaluate("document.getElementById('mission-body').innerHTML")
    assert '死亡复盘' in html and '高度' in html and '速度' in html, ('失败复盘缺飞行信息', html)
    assert '建议' in html and '高度' in html, ('失败复盘缺建议', html)
    # 完整战报默认折叠；截图须通过真实summary入口展示死亡复盘。
    pg.locator('#mission-body details.mission-report > summary').click()
    assert pg.locator('#mission-body .p5-death').is_visible(), '死亡复盘展开后必须可见'
    pg.screenshot(path=H.output_path('shot_debrief.jpg'), type='jpeg', quality=90)
    print('B4 死亡复盘 OK')


import pw_harness as H2
H2.guarded_main(run, hard_timeout=300)
print('PASS')
