# 武器就绪和真实地形终止路径：保留实际发射、碰撞、反馈和统计接线。
import json
import pw_harness as H


def run(pg):
    pg.wait_for_function('() => !!(window.__dbg && __dbg.rig && __dbg.apache)', timeout=60000)
    pg.wait_for_function("() => document.getElementById('loading')?.classList.contains('done') && getComputedStyle(document.getElementById('loading')).opacity==='0'", timeout=60000)
    pg.evaluate("document.querySelector('#hint-close')?.click(); __dbg.HOST.appMode.set('show'); __dbg.startMission(); document.getElementById('panel').classList.add('hide');")
    readiness = pg.evaluate("""() => {
      const R=__dbg.rig, rows={};
      R._jam=true; rows.gunJam=R.weaponReadiness('gun'); rows.rocketWithJam=R.weaponReadiness('rk');
      R._jam=false; R._hfOff=true; rows.hfOffline=R.weaponReadiness('hf'); R._hfOff=false;
      R.reload(true); for(const n of R.hfList) n.visible=false; R.launched.clear(); R.hfAmmo=0;
      rows.noMount=R.weaponReadiness('hf');
      for(const n of R.hfList) R.launched.add(n);
      rows.spent=R.weaponReadiness('hf');
      R.reload(true); rows.noLock=R.weaponReadiness('hf'); return rows;
    }""")
    assert {k:v['state'] for k,v in readiness.items()} == {
        'gunJam':'jammed', 'rocketWithJam':'ready', 'hfOffline':'offline',
        'noMount':'unmounted', 'spent':'empty', 'noLock':'ready'}, readiness

    # 当前生产 HUD 的 HF 操作提示须随 limited_ammo 任务门控而改变。
    pg.evaluate("__dbg.S._mission.variant='limited_ammo'; __dbg.damageSys.sys.weapons=100; __dbg.damageSys.recompute(); __dbg.rig._hfOff=true")
    hud_step = H.step(pg, .1)
    pg.wait_for_function("() => document.getElementById('ready-hf')?.title === '本任务无法维修，切换可用武器'", timeout=10000)
    hf_action = pg.locator('#ready-hf').get_attribute('title')
    hf_state = pg.evaluate("() => ({app:__dbg.S.app, paused:!!(__dbg.HOST.uiSession && __dbg.HOST.uiSession.paused), mission:__dbg.S._mission && __dbg.S._mission.variant, readiness:__dbg.rig.weaponReadiness('hf')})")
    assert hf_action == '本任务无法维修，切换可用武器', {'title':hf_action,'step':hud_step,'state':hf_state}
    pg.evaluate("__dbg.S._mission.variant='standard'; __dbg.damageSys.sys.weapons=0; __dbg.damageSys.recompute(); __dbg.rig._hfOff=false")
    pg.wait_for_function("() => document.getElementById('ready-hf')?.title === '可立即发射'", timeout=10000)

    # 实际发射后让三种弹体在当前地表以下的小段内终止；没有替换地形/命中/伤害函数。
    result = pg.evaluate("""() => {
      const D=__dbg,R=D.rig,H=D.HOST,S=D.S,root=D.apache.root;
      R.clearTransient(); R.reload(true); R.gunOn=false; R.rocketOn=false;
      const oldPos=root.position.clone(), oldQ=root.quaternion.clone();
      const enabled=[R.targets,R.airTargets,R.enemyAir,R.narrative].map(x=>x&&x.enabled);
      [R.targets,R.airTargets,R.enemyAir,R.narrative].forEach(x=>{if(x)x.enabled=false;});
      root.position.set(0,H.groundHeightAt(0,0)-12,0); root.quaternion.set(0,0,0,1); root.updateMatrixWorld(true);
      if (S._mission.deployment && D.FLY.state==='ground') D.FLY.state='hover';
      D.beginMission();
      if (S._mission.phase !== 'active') throw Error('武器反馈场景未通过任务开始入口');
      S._mission.hits=0; S._mission.hitsBy={1:0,2:0,3:0}; S._mission.shotsBy={1:0,2:0,3:0};
      const hp=D.targets.targets.map(t=>t.hp), events=[], original=R.onShotOutcome;
      R.onShotOutcome=e=>{events.push({...e}); original(e);};
      const ammo=[R.gunAmmo,R.rocketAmmo,R.hfAmmo];
      R.shoot(); const rocket=R.launchRocket(), hf=R.launchHf();
      R.update(.01,D.W.camera,S.time,0); R.update(.01,D.W.camera,S.time,0);
      const out={events:events.slice(),ammoBefore:ammo,ammoAfter:[R.gunAmmo,R.rocketAmmo,R.hfAmmo],rocket,hf,
        pending:R.hasPendingDamage(),shots:{...S._mission.shotsBy},hits:S._mission.hits,
        hpUnchanged:hp.every((x,i)=>x===D.targets.targets[i].hp),notice:document.getElementById('weapon-feedback').textContent};
      root.position.copy(oldPos); root.quaternion.copy(oldQ); root.updateMatrixWorld(true);
      [R.targets,R.airTargets,R.enemyAir,R.narrative].forEach((x,i)=>{if(x)x.enabled=enabled[i];});
      R.onShotOutcome=original; window.__weaponEvidence=out; return out;
    }""")
    assert result['rocket'] and result['hf'] and not result['pending'], result
    assert sorted(e['weapon'] for e in result['events']) == ['gun','hf','rk'], result
    assert all(e['kind']=='terrain-blocked' for e in result['events']), result
    assert [a-b for a,b in zip(result['ammoBefore'], result['ammoAfter'])] == [1,1,1], result
    assert result['shots'] == {'1':1,'2':1,'3':1} and result['hits']==0 and result['hpUnchanged'], result
    assert '地形拦截' in result['notice'], result
    pg.screenshot(path=H.output_path('terrain_feedback_desktop.png'))
    # 真正的发射事件已接通 HUD；步进模拟时间验0.8秒清理，再经真实任务/菜单入口清理。
    expiry = pg.evaluate("""() => {
      __dbg.step(.81); return document.getElementById('weapon-feedback').hidden;
    }""")
    assert expiry, '短提示超过0.8模拟秒仍可见'
    lifecycle = pg.evaluate("""() => {
      const H=__dbg.HOST, R=__dbg.rig, el=document.getElementById('weapon-feedback');
      const e={weapon:'rk',kind:'terrain-blocked',at:__dbg.S.time};
      H.weaponFeedback.outcome(e); __dbg.retryMission(); const retry=el.hidden;
      H.weaponFeedback.outcome(e); __dbg.startMission(); const next=el.hidden;
      H.weaponFeedback.outcome(e); H.appMode.set('menu'); const menu=el.hidden;
      return {retry,next,menu};
    }""")
    assert all(lifecycle.values()), lifecycle
    # 四种移动视口仅核验提示在安全边界内且与准星不相交，截图供独立视觉审查。
    pg.evaluate("__dbg.HOST.appMode.set('show'); __dbg.resetRange(); document.getElementById('panel').classList.add('hide');")
    bounds=[]
    for w,h in [(320,568),(390,844),(667,375),(844,390)]:
        pg.set_viewport_size({'width':w,'height':h})
        pg.evaluate("__dbg.HOST.weaponFeedback.outcome({weapon:'rk',kind:'terrain-blocked',at:__dbg.S.time})")
        box=pg.locator('#weapon-feedback').bounding_box()
        assert box and box['x']>=0 and box['y']>=0 and box['x']+box['width']<=w and box['y']+box['height']<=h, (w,h,box)
        assert box['y']+box['height'] < h/2-16, (w,h,box)
        bounds.append({'width':w,'height':h,'box':box})
        pg.screenshot(path=H.output_path(f'weapon_feedback_{w}x{h}.png'))
    with open(H.output_path('weapon_feedback.json'),'w',encoding='utf-8') as f:
        json.dump({'readiness':readiness,'limitedAmmoHFAction':hf_action,'actualTermination':result,'expiry':expiry,'lifecycle':lifecycle,'bounds':bounds},f,ensure_ascii=False,indent=2)
    print('PASS weapon feedback actual shots:', result, 'lifecycle:', lifecycle)


H.guarded_main(run, hard_timeout=240)
