"""真实页面接线：装填门控、FARP 累计统计、空战碰撞和同帧续波。

仅固定测试场景与已发射弹体的位置；扣弹、碰撞、统计和续波均走真实实现。
"""
import json
from pathlib import Path

import pw_harness as H


def start_case(pg, variant='standard', enemy=False):
    pg.evaluate("""({variant,enemy}) => {
      const d=__dbg;
      // 本用例直接建立悬停任务，关闭无关首访引导与自动降画质，避免长跑低帧提示覆盖装填拒绝 toast。
      d.S._guide=0;
      d.S._qAutoOff=true;
      d.HOST.releaseGameplayInput?.();
      if(d.fp.active) d.fp.exit();
      d.HOST.appMode.set('play');
      document.querySelector('#levelmap .lm-close')?.click();
      d.S.mode='mission'; d.startMission(variant); d.beginMission();
      d.targets.passive=true;
      d.air.enabled=false; d.narrative.enabled=false;
      if(!enemy) d.enemyAir.reset();
      const f=d.FLY;
      Object.assign(f,{state:'hover',alt:14,userAlt:14,x:0,z:0,
        yaw:0,pitch:0,roll:0,comp:0,fp:true});
      d.S._alt=0; d.S.running=true; d.S.spin=1;
      d.step(.02);
      if(d.S._mission.phase!=='active') throw Error('场景未进入 active');
      document.activeElement?.blur();
    }""", {'variant': variant, 'enemy': enemy})


def ammo(pg):
    return pg.evaluate('[__dbg.rig.gunAmmo,__dbg.rig.rocketAmmo,__dbg.rig.hfAmmo]')


def run(pg):
    pg.wait_for_function(
        "() => !!(window.__dbg && __dbg.rig && __dbg.enemyAir && __dbg.HOST.keyBindings)",
        timeout=90000)
    pg.wait_for_function(
        "() => Number(getComputedStyle(document.getElementById('loading')).opacity)<.01",
        timeout=15000)
    pg.evaluate("document.querySelector('#hint-close')?.click(); __dbg.HOST.keyBindings.reset()")
    report = {'reload': [], 'farp': [], 'air_hits': [], 'first_visit_guide_disabled_in_fixture': True}

    # 三入口分别重建任务。使用真实 DOM onclick、物理键事件和设置捕获。
    for variant in ('standard', 'limited_ammo'):
        for entry in ('button', 'v', 'rebound'):
            pg.evaluate('__dbg.HOST.keyBindings.reset()')
            start_case(pg, variant)
            pg.evaluate("__dbg.rig.shoot(); __dbg.rig.launchRocket(); __dbg.rig.launchHf()")
            before = ammo(pg)
            if entry == 'rebound':
                pg.evaluate("document.querySelector('#keybind-list [data-keybinding=reload]').click()")
                pg.keyboard.press(']')
                assert pg.evaluate("__dbg.HOST.keyBindings.display('reload')") == ']'
                pg.evaluate('document.activeElement?.blur()')
                pg.keyboard.press(']')
            elif entry == 'v':
                pg.keyboard.press('v')
            else:
                pg.evaluate("document.querySelector('#btn-v').click()")
            result = pg.evaluate("({ammo:[__dbg.rig.gunAmmo,__dbg.rig.rocketAmmo,__dbg.rig.hfAmmo],toast:document.querySelector('#toast').textContent})")
            assert result['ammo'] == before, ('任务手动装填绕过限制', variant, entry, before, result)
            assert '不可手动装填' in result['toast'], ('未反馈拒绝原因', variant, entry, result)
            expected = '禁止补弹' if variant == 'limited_ammo' else 'FARP'
            assert expected in result['toast'], ('缺少任务补给规则反馈', variant, entry, result)
            report['reload'].append({'variant': variant, 'entry': entry, **result})

    # 退出任务后，同样三入口均须恢复正常装填（包含自定义键）。
    for entry in ('button', 'v', 'rebound'):
        start_case(pg)
        pg.evaluate("__dbg.HOST.appMode.set('show'); __dbg.resetRange(); __dbg.HOST.keyBindings.reset()")
        pg.evaluate("__dbg.rig.shoot(); __dbg.rig.launchRocket(); __dbg.rig.launchHf()")
        assert all(a < b for a, b in zip(ammo(pg), (1200, 38, 8)))
        if entry == 'rebound':
            pg.evaluate("document.querySelector('#keybind-list [data-keybinding=reload]').click()")
            pg.keyboard.press(']')
            pg.evaluate('document.activeElement?.blur()')
            pg.keyboard.press(']')
        elif entry == 'v':
            pg.keyboard.press('v')
        else:
            pg.evaluate("document.querySelector('#btn-v').click()")
        result = pg.evaluate("({ammo:[__dbg.rig.gunAmmo,__dbg.rig.rocketAmmo,__dbg.rig.hfAmmo],toast:document.querySelector('#toast').textContent})")
        assert result['ammo'] == [1200, 38, 8] and '已装填' in result['toast'], ('展示装填未恢复', entry, result)
        report['reload'].append({'variant': 'show', 'entry': entry, **result})
    pg.evaluate('__dbg.HOST.keyBindings.reset()')

    # 真正发射三种武器；机炮经过实际地面命中链，另两种射向无目标空域。
    # 连续两轮返场，证明补给不会重置发射/命中累计，而非钳制 UI 数字。
    start_case(pg)
    for round_no in (1, 2):
        fired = pg.evaluate("""() => {
          const d=__dbg,r=d.rig;
          Object.assign(d.FLY,{x:20,z:-20,alt:14,userAlt:14});
          d.step(.02);
          const target=d.targets.targets.find(t=>t.alive&&t.type==='truck');
          if(!target) throw Error('缺少活卡车场景');
          target.hp=20;
          const old=new Set(r.tracers.filter(t=>t.m.visible));
          r.shoot();
          const t=r.tracers.find(t=>t.m.visible&&!old.has(t));
          if(!t) throw Error('实际发射未生成机炮弹');
          t.m.position.set(target.pos.x,.9,target.pos.z);
          t.dir.set(0,0,1); t.vel=1;
          d.step(1/30);
          if(!r.launchRocket() || !r.launchHf()) throw Error('实际导弹发射失败');
          for(const p of r.rockets) if(p.g.visible) {
            p.g.position.set(-130,80,-130); p.dir.set(0,1,0);
          }
          for(const p of r.flying) {
            p.g.position.set(-130,80,-130); p.dir.set(0,1,0); p.tgt=null;
          }
          const m=d.S._mission;
          const result={shots:{...m.shotsBy},hits:m.hits,hitsBy:{...m.hitsBy},
            hp:target.hp,resupplied:d.resources.state().resupplied};
          Object.assign(d.FLY,{x:1.5,z:0,alt:2,userAlt:2,pitch:0,roll:0,comp:0});
          d.S._alt=0;
          return result;
        }""")
        assert fired['shots'] == {'1': round_no, '2': round_no, '3': round_no}, ('发射漏计或补给重置累计', fired)
        assert fired['hits'] == round_no and fired['hitsBy']['1'] == round_no, ('真实地面命中累计异常', fired)
        assert 18 < fired['hp'] < 20, ('机炮未经过真实扣血或发生重复伤害', fired)
        # 第二轮 resupplied 已为 true，因此以本轮真实库存恢复作为早停条件。
        H.step_until(pg, '() => __dbg.rig.gunAmmo===1200 && __dbg.rig.rocketAmmo===38 && __dbg.rig.hfAmmo===8',
                     10, chunk=.25, label='真实 FARP 补给')
        after = pg.evaluate("""() => {const m=__dbg.S._mission;return {
          shots:{...m.shotsBy},hits:m.hits,hitsBy:{...m.hitsBy},
          ammo:[__dbg.rig.gunAmmo,__dbg.rig.rocketAmmo,__dbg.rig.hfAmmo],
          resource:__dbg.resources.state(),phase:m.phase};}""")
        assert after['phase'] == 'active' and after['resource']['resupplied'], ('未经过 FARP 事件消费', after)
        assert after['shots'] == fired['shots'] and after['hits'] == fired['hits'] and after['hitsBy'] == fired['hitsBy'], ('补给改写累计统计', fired, after)
        report['farp'].append({'round': round_no, 'before': fired, 'after': after})

    # 三武器分别命中真实 EnemyAir.hitTest：不手调统计回调或命中入口。
    for weapon, power in (('gun', 1), ('rk', 2), ('hf', 3)):
        start_case(pg, 'air_superiority', enemy=True)
        result = pg.evaluate("""({weapon,power}) => {
          const d=__dbg,r=d.rig,e=d.enemyAir;
          const u=e.units.find(u=>u.on&&u.phase!=='down');
          if(!u) throw Error('制空任务未生成敌机');
          u.x=35;u.y=30;u.z=35;u.hp=20;u.dmg=0;
          const hp=u.hp; let p;
          if(weapon==='gun') {
            const old=new Set(r.tracers.filter(t=>t.m.visible));r.shoot();
            p=r.tracers.find(t=>t.m.visible&&!old.has(t));
            if(!p) throw Error('未生成真实机炮弹');
            p.m.position.set(u.x,u.y,u.z);p.dir.set(0,0,1);p.vel=1;
          } else if(weapon==='rk') {
            const old=new Set(r.rockets.filter(t=>t.g.visible));
            if(!r.launchRocket()) throw Error('火箭未发射');
            p=r.rockets.find(t=>t.g.visible&&!old.has(t));
            p.g.position.set(u.x,u.y,u.z);p.dir.set(0,0,1);p.vel=1;
          } else {
            if(!r.launchHf()) throw Error('地狱火未发射');
            p=r.flying[r.flying.length-1];
            p.g.position.set(u.x,u.y,u.z);p.dir.set(0,0,1);p.v=0;p.tgt=null;
          }
          d.step(1/30);
          const m=d.S._mission;return {weapon,power,hpBefore:hp,hpAfter:u.hp,
            shots:{...m.shotsBy},hits:m.hits,hitsBy:{...m.hitsBy},
            projectileAlive:weapon==='gun'?p.m.visible:weapon==='rk'?p.g.visible:r.flying.includes(p)};
        }""", {'weapon': weapon, 'power': power})
        assert result['hpAfter'] < result['hpBefore'] and not result['projectileAlive'], ('未发生真实空战碰撞', result)
        assert result['hits'] == 1 and result['hitsBy'].get(str(power)) == 1, ('空战有效命中漏计或重复', result)
        assert sum(result['shots'].values()) == 1 and result['shots'][str(power)] == 1, ('真实发射统计异常', result)
        report['air_hits'].append(result)

    # 同一 JS 调用内推进两帧，防止 rAF 插帧掩盖旧版只消费一个 killEvent 的缺陷。
    start_case(pg, 'air_superiority', enemy=True)
    double = pg.evaluate("""() => {
      const d=__dbg,r=d.rig,e=d.enemyAir,m=d.S._mission;
      const units=e.units.filter(u=>u.on&&u.phase!=='down');
      if(units.length!==2) throw Error('首波必须有两架敌机');
      const score=d.arcade.state().score;
      units.forEach((u,i)=>{
        u.x=30+i*15;u.y=30;u.z=35;u.hp=.01;u.dmg=0;
        const old=new Set(r.tracers.filter(t=>t.m.visible));r.shoot();
        const p=r.tracers.find(t=>t.m.visible&&!old.has(t));
        if(!p) throw Error('双杀实际发射失败');
        p.m.position.set(u.x,u.y,u.z);p.dir.set(0,0,1);p.vel=1;
      });
      m._t=.46;d.step(1/30);
      const first={airKills:m._airKills||0,airDowns:m._airDowns||0,
        enemyKills:d.arcade.state().enemyKills,live:e.state().live,queued:!!e.killEvent,
        shots:{...m.shotsBy},hits:m.hits,score:d.arcade.state().score};
      d.step(1/30);
      return {first,next:{airKills:m._airKills||0,airDowns:m._airDowns||0,
        enemyKills:d.arcade.state().enemyKills,live:e.state().live,queued:!!e.killEvent,
        score:d.arcade.state().score,phase:m.phase},scoreBefore:score};
    }""")
    first, following = double['first'], double['next']
    assert first['airKills'] == first['airDowns'] == first['enemyKills'] == 2, ('同帧战果未全部入账', double)
    assert first['live'] == 0 and not first['queued'] and first['hits'] == 2 and first['shots']['1'] == 2, ('实际双杀或队列排空失败', double)
    assert first['score'] > double['scoreBefore'], ('击落未计分', double)
    assert following['live'] == 2 and following['phase'] == 'active', ('下一帧未正常续波', double)
    assert following['airKills'] == following['airDowns'] == following['enemyKills'] == 2 and not following['queued'], ('续波丢失或重复战果', double)
    report['double_kill'] = double
    pg.evaluate('__dbg.HOST.keyBindings.reset(); __dbg.HOST.releaseGameplayInput?.()')
    Path(H.output_path('gameplay_integrity_metrics.json')).write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print('gameplay integrity OK: 装填三入口/两次FARP/三武器真实空战/同帧双杀续波')


H.guarded_main(run, base_url=H.BASE+'/?launch=1&nocine=1&nocut=1#show', hard_timeout=300)
print('PASS')
