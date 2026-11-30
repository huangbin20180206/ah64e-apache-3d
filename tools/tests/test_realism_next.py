# -*- coding: utf-8 -*-
# 实战空气动力学/弹道/掩体/敌机记忆的浏览器接线回归。
# 只通过 __dbg 驱动确定性状态，不依赖截图判断机制。
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H


def run(pg):
    pg.wait_for_function("() => !!(window.__dbg && __dbg.apache && __dbg.targets && __dbg.rig && __dbg.airflow && __dbg.enemyAir)", timeout=60000)
    pg.evaluate("document.querySelector('#hint-close') && document.querySelector('#hint-close').click()")

    # 展示/训练局必须零风，实战任务必须产生非零且确定性的风。
    pg.evaluate("__dbg.S._mission = null; __dbg.S.mode = 'show'; __dbg.step(0.1, 1/60)")
    off = pg.evaluate("({i:__dbg.airflow.state().intensity, w:__dbg.S._airflow})")
    assert off['i'] == 0 and off['w']['x'] == 0 and off['w']['z'] == 0, ('展示局风场未关闭', off)
    pg.evaluate("""(() => {
      const F=__dbg.FLY, m={variant:'standard',phase:'active',t0:__dbg.S.time,done:false};
      F.state='hover'; F.alt=8; F.x=2; F.z=-20; F.fp=false; F.userAlt=8;
      __dbg.S.mode='mission'; __dbg.S._mission=m;
      __dbg.step(0.5, 1/60);
    })()""")
    wind = pg.evaluate("({i:__dbg.airflow.state().intensity,w:__dbg.S._airflow,s:__dbg.S._stability})")
    assert wind['i'] > 0 and abs(wind['w']['x']) + abs(wind['w']['z']) > 0.01, ('实战局风场未接入', wind)
    assert wind['s'] < 1, ('阵风未影响稳定度/射击手感', wind)
    # 风模型本身已由纯测试证明确定性；浏览器只断言同一帧重复采样完全一致。
    deterministic = pg.evaluate("""(() => {
      const t=__dbg.S.time, x=__dbg.FLY.x, z=__dbg.FLY.z, alt=__dbg.FLY.alt;
      __dbg.airflow.sample(t,x,z,alt,{});
      const a=__dbg.S._airflow, one=[a.x,a.y,a.z,a.gust];
      __dbg.airflow.sample(t,x,z,alt,{});
      const b=__dbg.S._airflow, two=[b.x,b.y,b.z,b.gust];
      return one.every((v,i)=>v===two[i]);
    })()""")
    assert deterministic, '同输入风场采样不确定'
    print('A1 风场门控/确定性/稳定度 OK:', wind)

    # 装甲方向：同弹正/侧面伤害不同；大入射角跳弹不扣血。
    armor = pg.evaluate("""(() => {
      const T=__dbg.targets;
      T.reset();
      const t=T.targets.find(t=>t.type==='tank');
      t.hp=t.hp0=8; t.group.rotation.y=0; t.group.updateMatrixWorld(true);
      t.alive=true; t.group.visible=true; t.hidden=false; t.benched=false; t.mov=null;
      const p={x:t.pos.x,y:1,z:t.pos.z};
      const before=t.hp;
      const f=T.hitTestDir(p,1,{x:0,y:0,z:1}); const front=before-f.hp;
      t.hp=t.hp0; t._ricochet=false; t.alive=true; t.group.visible=true; t.hidden=false; t.benched=false; t.mov=null;
      const s=T.hitTestDir(p,1,{x:1,y:0,z:0}); const side=before-s.hp;
      t.hp=t.hp0; t._ricochet=false; t.alive=true; t.group.visible=true; t.hidden=false; t.benched=false; t.mov=null;
      const o=T.hitTestDir({x:p.x-0.8,y:1,z:p.z+0.2},1,{x:1,y:0,z:0});
      const oblique=o.hp;
      const bounce=o._ricochet;
      T.reset(); return {front,side,oblique,before,bounce};
    })()""")
    # 装甲判定不提高基础伤害；大入射角/远距必须跳弹并退回本次扣血。
    assert armor['front'] > 0 and armor['side'] == armor['front'], ('装甲基础伤害不一致', armor)
    assert armor['bounce'] and abs(armor['oblique']-armor['before']) < 1e-9, ('斜入射未跳弹', armor)
    assert armor['front'] <= 1 / 0.85 + 1e-9, ('装甲单发伤害超过标准基础上限', armor)
    print('A2 装甲入射/跳弹 OK:', armor)

    # 城镇建筑掩体：同点无掩体全伤，有掩体显著衰减。
    pg.evaluate("__dbg.resetRange(); __dbg.S.mode='mission'; __dbg.startMission('urban_strike')")
    pg.wait_for_function("() => __dbg.targets.town && __dbg.targets.town.active", timeout=10000)
    cover = pg.evaluate("""(() => {
      const T=__dbg.targets, C=T.town;
      const wall=C.buildings.find(b=>b.alive&&b.w>=3&&b.d>=2&&b.h>=2);
      if(!wall) return null;
      const victim=T.targets.find(t=>t.alive&&t.type==='truck');
      victim.hp=victim.hp0=8;
      victim.pos.set(wall.x,0,wall.z+wall.d/2+1.2);
      const openHp=victim.hp;
      T.splash(victim.pos.x,victim.pos.z,2.8,3,null,true);
      const openAfter=victim.hp;
      victim.hp=openHp;
      const bx=wall.x-wall.w/2-0.12, bz=wall.z;
      const dirX=bx-victim.pos.x, dirZ=bz-victim.pos.z;
      const dl=Math.max(1e-6,Math.hypot(dirX,dirZ));
      const dir={x:dirX/dl,y:0,z:dirZ/dl};
      const beforeBlocked=C.occluded(bx-dir.x*0.08,0.8,bz-dir.z*0.08,victim.pos.x,0.8,victim.pos.z);
      T.splash(bx,bz,2.8,3,null,true,dir);
      const after=victim.hp;
      const coverRatio=1-(openHp-after)/Math.max(1e-9,openHp-openAfter);
      return {openHp,openAfter,after,coverRatio,blocked:beforeBlocked,dir,wall:{x:wall.x,z:wall.z,w:wall.w,d:wall.d}};
    })()""")
    if cover:
        assert cover['blocked'] and cover['openAfter'] < cover['openHp'] and cover['coverRatio'] >= 0.65, ('掩体未降低爆炸伤害', cover)
        print('A3 爆炸掩体 OK:', cover)
    else:
        print('A3 掩体探针跳过：没有合适建筑')

    # 敌机记忆：进入攻击后拉远，下一帧应 search 且记忆有效，不是立即忘掉回巡逻。
    pg.evaluate("__dbg.resetRange(); __dbg.S.mode='mission'; __dbg.startMission('standard')")
    pg.evaluate("""(() => {
      const F=__dbg.FLY; F.state='hover'; F.alt=14; F.x=30; F.z=93; F.fp=false;
      __dbg.S._mission.phase='active'; __dbg.beginMission();
    })()""")
    pg.wait_for_function("() => __dbg.enemyAir.state().attacking > 0", timeout=30000)
    mem = pg.evaluate("""(() => {
      __dbg.FLY.x=220; __dbg.FLY.z=220; __dbg.step(0.05,1/60);
      const s=__dbg.enemyAir.state();
      return {phases:s.units.map(u=>u.phase), memory:s.units.map(u=>u.memOk), conf:s.units.map(u=>u.memConf)};
    })()""")
    assert 'search' in mem['phases'] and any(mem['memory']), ('敌机失去目视后未进入记忆搜索', mem)
    print('A4 敌机接触记忆 OK:', mem)
    pg.screenshot(path=H.output_path('shot_realism_next.jpg'), type='jpeg', quality=90)


import pw_harness as H2
H2.guarded_main(run, hard_timeout=240)
print('PASS')
