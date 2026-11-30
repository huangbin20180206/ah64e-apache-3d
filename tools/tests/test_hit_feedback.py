# -*- coding: utf-8 -*-
# 装甲命中分类与跳弹反馈：浏览器真实接线回归。
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H


def run(pg):
    pg.wait_for_function("() => !!(window.__dbg && __dbg.targets && __dbg.rig && __dbg.apache && __dbg.audio)", timeout=60000)
    pg.evaluate("document.querySelector('#hint-close') && document.querySelector('#hint-close').click()")
    pg.evaluate("__dbg.audio.enabled = false")

    setup = """() => {
      const T=__dbg.targets, m={variant:'standard',phase:'active',t0:__dbg.S.time,done:false};
      if (__dbg.arcade) __dbg.arcade.onMissionStart();
      const t=T.targets.find(t=>t.type==='tank' && !t.mdl);
      __dbg.S.mode='mission'; __dbg.S._mission=m; m.hits=0; m.hitsBy={1:0,2:0,3:0};
      t.hp=t.hp0=8; t.group.rotation.y=0; t.group.updateMatrixWorld(true);
      t.alive=true; t.group.visible=true; t.hidden=false; t.benched=false; t.mov=null;
      return {x:t.pos.x,y:1,z:t.pos.z,hp:t.hp};
    }"""
    p = pg.evaluate(setup)
    bounce = pg.evaluate("""p => {
      const T=__dbg.targets, t=T.targets.find(t=>t.alive && t.type==='tank');
      const h=T.hitTestDir({x:p.x-0.8,y:1,z:p.z+0.2},1,{x:1,y:0,z:0});
      return {hp:h.hp, before:h.hp0, bounce:h._ricochet, penetrated:h._penetrated, effective:h._effectiveHit,
        reflected:h._reflectedDir, hits:__dbg.S._mission.hits,
        by:__dbg.S._mission.hitsBy[1], fx:__dbg.rig._lastHitKind};
    }""", p)
    assert bounce['bounce'] and bounce['effective'] is False, ('跳弹未分类为无效命中', bounce)
    assert abs(bounce['hp'] - bounce['before']) < 1e-9, ('跳弹仍扣血', bounce)
    assert bounce['hits'] == 0 and bounce['by'] == 0, ('跳弹计入命中率', bounce)
    assert pg.evaluate("document.getElementById('hud-hitmarker').className") == 'ricochet', ('跳弹 HUD 未显示')
    assert bounce['reflected'] and bounce['reflected']['x'] < 0, ('缺少反射方向', bounce)

    # 同靶正射：有效命中、基础伤害不变、命中统计只增加一次。
    p = pg.evaluate(setup)
    pen = pg.evaluate("""p => {
      const T=__dbg.targets, t=T.targets.find(t=>t.alive && t.type==='tank');
      const h=T.hitTestDir(p,1,{x:0,y:0,z:1});
      return {hp:h.hp, before:h.hp0, bounce:h._ricochet, penetrated:h._penetrated, effective:h._effectiveHit,
        reflected:h._reflectedDir, hits:__dbg.S._mission.hits,
        by:__dbg.S._mission.hitsBy[1], fx:__dbg.rig._lastHitKind};
    }""", p)
    assert pen['effective'] and not pen['bounce'] and pen['fx'] == 'penetration', ('正射未区分为穿透', pen)
    assert abs((pen['before'] - pen['hp']) - 1 / 0.85) < 1e-9, ('标准难度基础伤害不一致', pen)
    assert pen['hits'] == 1 and pen['by'] == 1, ('有效命中统计不是一次', pen)
    assert pg.evaluate("document.getElementById('hud-hitmarker').className") == 'penetration', ('穿透 HUD 未显示')
    # 再验证普通命中的旧调用形状不会被分类参数误判。
    pg.evaluate("__dbg.hitMark(false)")
    assert pg.evaluate("document.getElementById('hud-hitmarker').className") == 'hit', '普通命中 HUD 被错误分类'
    print('A1 装甲分类/统计 OK:', bounce, pen)

    # 真实曳光链路：原弹经 rig.update 分段飞行命中后消失，反射曳光独立保留。
    p = pg.evaluate(setup)
    refl = pg.evaluate("""p => {
      const R=__dbg.rig, T=__dbg.targets, t=T.targets.find(t=>t.type==='tank' && !t.mdl);
      for (const q of R.tracers) q.m.visible=false;
      for (const q of R.ricochetTracers) { q.m.visible=false; q.dir.set(0,0,0); q.t=0; q.life=0; }
      R.gunOn=false; R.rocketOn=false; R.flying.length=0;
      const from={x:p.x-1.4,y:1,z:p.z+0.2,clone(){return this;}};
      R._tracer(from,{x:1,y:0,z:0},false);
      const tr=R.tracers.find(q=>q.m.visible);
      tr.m.position.set(p.x-1.4,1,p.z+0.2); tr.dir.set(1,0,0); tr.vel=60; tr.life=.6;
      R.update(.05,__dbg.W.camera,__dbg.S.time,0);
      const reflected=R.ricochetTracers.find(q=>q.m.visible&&q.dir.x<0);
      return {originalVisible:tr.m.visible, reflected:!!reflected, vx:reflected?reflected.dir.x:0,
        ricochets:R._ricochetCount||0, hp:t.hp, before:t.hp0};
    }""", p)
    assert not refl['originalVisible'] and refl['reflected'] and refl['vx'] < 0, ('曳光命中/反射链路错误', refl)
    assert refl['ricochets'] >= 1, ('跳弹事件未计数', refl)
    assert abs(refl['hp'] - refl['before']) < 1e-9, ('曳光跳弹仍扣血', refl)
    print('A2 反射曳光 OK:', refl)

    # 软目标回归：机炮命中卡车/油桶仍按基础伤害结算，不能被延迟装甲分支漏掉。
    soft = pg.evaluate("""() => {
      const T=__dbg.targets;
      return ['truck','barrel'].map(type=>{
        const t=T.targets.find(t=>t.type===type);
        t.hp=t.hp0=8; t.alive=true; t.group.visible=true; t.hidden=false; t.benched=false; t.mov=null;
        const h=T.hitTestDir({x:t.pos.x,y:1,z:t.pos.z},1,{x:0,y:0,z:1});
        return {type,hp:h.hp,effective:h._effectiveHit};
      });
    }""")
    assert all(x['effective'] and x['hp'] < 8 for x in soft), ('机炮软目标未结算', soft)
    print('A4 机炮软目标伤害 OK:', soft)

    # HUD 形状分类：跳弹六条火花线，不用普通命中的四线叉号。
    marker = pg.evaluate("""() => {
      const hm=document.getElementById('hud-hitmarker');
      hm.className=''; hm.innerHTML='<i></i><i></i><i></i><i></i>'; hm._ricLines=false;
      __dbg.hitMark('ricochet');
      const e=document.getElementById('hud-hitmarker');
      return {cls:e.className, lines:e.querySelectorAll('i').length};
    }""")
    assert marker['cls'] == 'ricochet' and marker['lines'] >= 6, ('跳弹 HUD 未区分', marker)
    print('A3 跳弹 HUD OK:', marker)

    pg.evaluate("__dbg.resetRange()")
    pg.screenshot(path=H.output_path('shot_hit_feedback.jpg'), type='jpeg', quality=90)


import pw_harness as H2
H2.guarded_main(run, hard_timeout=240)
print('PASS')
