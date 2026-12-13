"""真实帧中的飞行移动、机体/镜头同步、地面接线和任务规则回归。"""
import json
from pathlib import Path

import pw_harness as H


def run(pg):
    pg.wait_for_function('() => !!(window.__dbg && __dbg.fp && __dbg.rig && __dbg.targets)', timeout=90000)
    pg.wait_for_function("() => Number(getComputedStyle(document.querySelector('#loading')).opacity)<.01", timeout=15000)
    pg.evaluate("document.querySelector('#hint-close')?.click(); __dbg.HOST.appMode.set('show')")
    state = pg.evaluate("""() => {
      const d=__dbg, F=d.FLY;
      d.S.running=true; d.S.spin=1; d.S.vib=false; d.S._reducedMotion=true;
      d.S._mission=null; d.S._leanP=0; d.S._leanR=0; d.rig._kick=0;
      Object.assign(F,{state:'hover',fp:true,x:0,z:0,alt:14,pitch:0,roll:0,yaw:0,comp:0});
      d.fp.enter(); d.fp.noLock=true; if(d.fp.cursor)d.fp.cursor.on=false;
      d.fp.spd=12; d.fp.vSide=0; d.fp.vy=0; d.fp.vYaw=0; d.fp.vPitch=0;
      const old=d.rig.update; let weaponCameraError=null;
      d.rig.update=function(...args){
        const eye=d.apache.root.localToWorld(d.fp.eye.clone().add({x:0,y:-d.fp.spd*.003,z:0}));
        weaponCameraError=d.W.camera.position.distanceTo(eye); return old.apply(this,args);
      };
      try {d.step(1/30,1/30)} finally {d.rig.update=old}
      const root=d.apache.root;
      const eye=root.localToWorld(d.fp.eye.clone().add({x:0,y:-d.fp.spd*.003,z:0}));
      return {fly:[F.x,F.alt+F.comp-d.S._sink,F.z],root:root.position.toArray(),
        cameraError:d.W.camera.position.distanceTo(eye),weaponCameraError,z:F.z,spd:d.fp.spd};
    }""")
    assert state['z'] > .1, ('第一人称没有积分位移', state)
    assert max(abs(a-b) for a,b in zip(state['fly'],state['root'])) < 1e-8, ('机体晚于物理状态一帧', state)
    assert state['cameraError'] < 1e-7, ('镜头没有消费本帧最终机体姿态', state)
    assert state['weaponCameraError'] < 1e-7, ('武器仍读取上一帧镜头',state)
    # 地面采样必须装配到当前可见网格，FPV移动后保留净空。
    sand = pg.evaluate("""() => {
      const d=__dbg; d.fp.exit();
      document.querySelector('#terrain-row [data-terrain=desert]').click();
      d.step(.05);
      Object.assign(d.FLY,{state:'hover',fp:true,x:26.5,z:-35,alt:2,comp:0,pitch:0,roll:0,yaw:0});
      d.fp.enter(); d.fp.spd=0; d.fp.vSide=0; d.fp.vy=0;
      if(d.fp.cursor)d.fp.cursor.on=false; d.step(1/30,1/30);
      const h=d.HOST.groundHeightAt(d.FLY.x,d.FLY.z);
      return {ground:h,world:d.W.groundHeightAt(d.FLY.x,d.FLY.z),
        weapon:d.rig._groundH(d.FLY.x,d.FLY.z),alt:d.FLY.alt,rootY:d.apache.root.position.y};
    }""")
    assert sand['ground'] > 5, ('沙丘真实地面未装配',sand)
    assert sand['ground'] == sand['world'] == sand['weapon'], ('武器与飞行地面不一致',sand)
    assert sand['alt'] >= sand['ground']+1.2-1e-8, ('移动后仍穿过沙丘',sand)
    assert abs(sand['rootY']-sand['alt']) < 1e-8, ('净空调整未同步渲染机体',sand)
    # 非零地面原地降落与再起飞经过完整帧循环，不能仅测状态机本体。
    landing = pg.evaluate("""() => {
      const d=__dbg; d.fp.exit(); d.S.mode='mission'; d.startMission('canyon_run'); d.step(.1);
      d.S._baseFound=true; d.S._mission.frozen=true; d.targets.passive=true;
      Object.assign(d.FLY,{state:'down',fp:false,x:55,z:-65,alt:14,yaw:.25,userAlt:null});
      d.step(45);
      const landed={state:d.FLY.state,x:d.FLY.x,z:d.FLY.z,yaw:d.FLY.yaw,alt:d.FLY.alt,
        ground:d.HOST.groundHeightAt(55,-65)};
      d.FLY.state='up'; d.step(10);
      return {landed,takeoff:{state:d.FLY.state,agl:d.FLY.alt-d.HOST.groundHeightAt(d.FLY.x,d.FLY.z),
        x:d.FLY.x,z:d.FLY.z,target:d.FLY.HOVER}};
    }""")
    l=landing['landed']
    assert l['state']=='ground' and (l['x'],l['z'])==(55,-65), ('峡谷未原地接地',landing)
    assert abs(l['alt']-l['ground'])<1e-8 and abs(l['yaw']-.25)<1e-8, ('着陆基准或航向错误',landing)
    assert landing['takeoff']['state']=='hover' and abs(landing['takeoff']['agl']-landing['takeoff']['target'])<.13, landing
    # 监视真实碰撞入口收到的位置，确认它位于本帧积分之后。
    collision = pg.evaluate("""() => {
      const d=__dbg,cy=d.targets.canyon,old=cy.collide;
      Object.assign(d.FLY,{state:'hover',fp:true,x:36,z:-56,alt:8,comp:0,pitch:0,roll:0,yaw:0});
      d.fp.enter(); if(d.fp.cursor)d.fp.cursor.on=false;
      d.fp.spd=12; d.fp.vSide=0; d.fp.vy=0; d.fp.vYaw=0; d.fp.vPitch=0;
      let seen=null; cy.collide=function(F,dt){seen={x:F.x,z:F.z};return old.call(this,F,dt)};
      try {d.step(1/30,1/30)} finally {cy.collide=old}
      return {seen,fly:{x:d.FLY.x,z:d.FLY.z},root:d.apache.root.position.toArray()};
    }""")
    assert collision['seen'] and collision['seen']['z'] > -55.8, ('碰撞仍使用积分前位置',collision)
    assert abs(collision['root'][2]-collision['fly']['z'])<1e-8, collision
    pg.screenshot(path=H.output_path('shot_physics_canyon.jpg'),type='jpeg',quality=90)
    # 最后一发真实弹体：有命中机会时保持active；命中后胜利，落空后才失败。
    outcomes=[]
    for hit in [True,False]:
        out=pg.evaluate("""(hit) => {
          const d=__dbg; d.fp.exit(); d.S.mode='mission'; d.startMission('standard');
          d.targets.applyLayout([{type:'barrel',x:0,z:15}]);
          d.beginMission(); d.S._baseFound=true; d.targets.passive=true;
          d.S._mission._t=.5; d.rig.gunAmmo=1; d.rig.rocketAmmo=0; d.rig.hfAmmo=0;
          d.air.enabled=false; d.enemyAir.enabled=false; d.narrative.enabled=false;
          Object.assign(d.FLY,{state:'hover',fp:true,x:0,z:0,alt:14,comp:0,pitch:0,roll:0,yaw:0});
          d.step(1/60,1/60); d.rig.shoot();
          const t=d.rig.tracers.find(t=>t.m.visible);
          t.dir.copy(t.m.position).set(0,1,15).sub(t.m.position).normalize();
          if(!hit)t.dir.set(0,1,0);
          d.step(1/60,1/60);
          const first={phase:d.S._mission.phase,pending:d.rig.hasPendingDamage(),ammo:d.rig.gunAmmo};
          d.step(3);
          return {hit,first,phase:d.S._mission.phase,reason:d.S._mission.failedReason,
            alive:d.targets.aliveCount,shots:d.S._mission.shotsBy[1],
            target:d.targets.targets.filter(t=>!t.benched).map(t=>({hp:t.hp,alive:t.alive,pos:t.pos.toArray()}))};
        }""",hit)
        assert out['first']['phase']=='active' and out['first']['pending'] and out['first']['ammo']==0, ('在途末发被提前判负',out)
        assert out['phase']==('done' if hit else 'failed'), ('末发落定后结算错误',out)
        if not hit: assert out['reason']=='ammo',out
        assert out['shots']==1,out
        outcomes.append(out)
    Path(H.output_path('physics-gameplay-metrics.json')).write_text(
        json.dumps({'same_frame':state,'sand':sand,'landing':landing,'collision':collision,
                    'last_round':outcomes},ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({'same_frame':state,'sand':sand,'landing':landing,'collision':collision,'last_round':outcomes},ensure_ascii=False))


H.guarded_main(run,base_url=H.BASE+'/?launch=1&nocine=1&nocut=1#show',hard_timeout=240)
print('PASS')
