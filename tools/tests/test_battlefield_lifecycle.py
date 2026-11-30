# -*- coding: utf-8 -*-
# 战场持续痕迹与夜视/手柄清理的生命周期回归。
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H


def run(pg):
    pg.wait_for_function("() => !!(window.__dbg && __dbg.targets && __dbg.rig && __dbg.nightVision)", timeout=60000)
    pg.evaluate("document.querySelector('#hint-close') && document.querySelector('#hint-close').click()")

    # 新任务必须清空上一轮痕迹；爆炸生成持久焦痕与残骸。
    pg.evaluate("""() => {
      __dbg.resetRange(); __dbg.startMission('standard'); __dbg.beginMission();
      __dbg.enemyAir.reset(); __dbg.enemyVis.clearVisual();
      __dbg.S._mission=null; __dbg.rig.terrainKey='desert'; __dbg.rig._updateImpactFx(.016);
      const t=__dbg.targets.targets.find(t=>t.alive&&t.type==='truck');
      __dbg.rig.explosion(t.pos.x,.5,t.pos.z,2);
      __dbg.targets.destroy(t,2);
    }""")
    life = pg.evaluate("""() => {
      const R=__dbg.rig,T=__dbg.targets;
      return {persistent:R.persistent.nodes.filter(m=>m.visible).length,
        craters:R._craters.filter(m=>m.visible).length,
        wreck:T.targets.some(t=>t.wreck)};
    }""")
    assert life['persistent'] >= 1 and life['craters'] >= 1 and life['wreck'], ('未生成战斗痕迹', life)

    # 模拟无尽清波：先开启保留，再 reset；验证真实顺序确实留下残骸和痕迹。
    pg.evaluate("""() => {
      __dbg.rig.retainImpacts=true; __dbg.targets.retainWrecks=true; __dbg.targets.reset();
    }""")
    retained = pg.evaluate("""() => ({persistent:__dbg.rig.persistent.nodes.filter(m=>m.visible).length,
      craters:__dbg.rig._craters.filter(m=>m.visible).length,
      retired:__dbg.targets._retiredWrecks.length,
      hp0:__dbg.targets.targets.every(t=>t.hp===t.hp0)})""")
    assert retained['persistent'] == life['persistent'] and retained['craters'] == life['craters'], ('跨波痕迹被清掉', retained)
    assert retained['retired'] >= 1 and retained['hp0'], ('跨波残骸/目标复位错误', retained)

    # 新任务完整清理，且保留的残骸对象不重复释放。
    pg.evaluate("__dbg.resetRange()")
    cleared = pg.evaluate("""() => ({persistent:__dbg.rig.persistent.nodes.filter(m=>m.visible).length,
      craters:__dbg.rig._craters.filter(m=>m.visible).length,
      retired:__dbg.targets._retiredWrecks.length,
      retainI:__dbg.rig.retainImpacts, retainW:__dbg.targets.retainWrecks})""")
    assert cleared['persistent'] == 0 and cleared['craters'] == 0 and cleared['retired'] == 0, ('新任务未清痕迹', cleared)
    assert not cleared['retainI'] and not cleared['retainW'], ('清理后保留开关残留', cleared)
    print('C1 跨波痕迹/新任务清理 OK:', life, retained, cleared)

    # 通过真实 O 键入口开夜视，再击毁目标，验证关闭时材质恢复。
    pg.evaluate("__dbg.cycleNightVision(); __dbg.cycleNightVision()")
    pg.wait_for_function("() => __dbg.nightVision.state().mode === 'whitehot'", timeout=3000)
    # 放在目标附近，保证夜视热表确实覆盖被测材质。
    pg.evaluate("""() => {
      const t=__dbg.targets.targets.find(t=>t.alive&&t.type==='truck');
      __dbg.FLY.x=t.pos.x; __dbg.FLY.z=t.pos.z; __dbg.FLY.alt=14;
      __dbg.apache.root.position.set(t.pos.x,14,t.pos.z);
    }""")
    pg.evaluate("""() => {
      __dbg.step(.7,1/30);
      const t=__dbg.targets.targets.find(t=>t.alive&&t.type==='truck');
      const mats=new Set();
      t.group.traverse(o=>{if(o.isMesh&&o.material&&o.material.emissive)mats.add(o.material);});
      window.__nvMats=[...mats].map(m=>({m,e:m.emissive.getHex(),i:m.emissiveIntensity,map:m.emissiveMap}));
      __dbg.nightVision.reset(); __dbg.step(.7,1/30);
    }""")
    nv = pg.evaluate("""() => ({thermal:__dbg.composer.thermal,
      restored:window.__nvMats.every(x=>x.m.emissive.getHex()===x.e&&x.m.emissiveIntensity===x.i&&x.m.emissiveMap===x.map)})""")
    assert nv['thermal'] == 0 and nv['restored'], ('夜视关闭残留', nv)
    print('C2 夜视材质恢复 OK:', nv)

    # 未连接帧不能覆盖键盘/触屏，连接态跳变到断开必须释放武器。
    pg.evaluate("__dbg.keys.arrowup=true; __dbg.rig.gunOn=true")
    pg.evaluate("__dbg.applyGamepad({connected:false,axes:{},held:{},intents:[]})")
    untouched = pg.evaluate("({key:__dbg.keys.arrowup,gun:__dbg.rig.gunOn})")
    assert untouched['key'] and untouched['gun'], ('无手柄帧覆盖了其它输入', untouched)
    pg.evaluate("__dbg.keys.arrowup=false; __dbg.fp.exitNormalized(); dispatchEvent(new Event('blur'))")
    pad = pg.evaluate("""() => {
      const gp=__dbg.gamepad;
      const p={connected:true,axes:[0,-1,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
      p.buttons[2]={pressed:true,value:1};
      __dbg.applyGamepad(gp.sample(p,performance.now()));
      const neutral={connected:true,axes:[0,0,0,0],buttons:p.buttons.map(()=>({pressed:false,value:0}))};
      __dbg.applyGamepad(gp.sample(neutral,performance.now()));
      __dbg.applyGamepad(gp.sample(p,performance.now()));
      const on={gun:__dbg.rig.gunOn,rocket:__dbg.rig.rocketOn};
      dispatchEvent(new Event('blur'));
      return {on,off:{gun:__dbg.rig.gunOn,rocket:__dbg.rig.rocketOn},connected:gp.state().connected};
    }""")
    assert not pad['off']['gun'] and not pad['off']['rocket'] and not pad['connected'], ('手柄断连残留', pad)
    print('C3 手柄断连清理 OK:', pad)

    # 熄灭后跨波残骸不得无限产生烟尘。
    pg.evaluate("""() => {
      __dbg.targets._retiredWrecks.forEach(w=>{w.userData.emberT=30;w.userData.smk=0;});
      __dbg.rig.clearTransient(); __dbg.step(.1,1/30);
    }""")
    smoke = pg.evaluate("__dbg.rig.puffs.filter(p=>p.m.visible).length")
    assert smoke == 0, ('熄灭残骸仍在冒烟', smoke)

    pg.evaluate("__dbg.resetRange()")
    pg.screenshot(path=H.output_path('shot_persistent_battlefield.jpg'), type='jpeg', quality=90)


import pw_harness as H2
H2.guarded_main(run, hard_timeout=300)
print('PASS')
