# -*- coding: utf-8 -*-
"""Sprint 10 automated device matrix: touch-phone, gyro event and gamepad rumble simulation.

These are browser emulations only; they do not replace physical iOS/Android/controller checks.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H


def run(_pg):
    ctx = H.browser.new_context(
        viewport={'width': 390, 'height': 844},
        has_touch=True,
        is_mobile=True,
        device_scale_factor=1,
    )
    try:
        pg = ctx.new_page()
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.goto(H.BASE + '/?nocine=1&nocut=1', wait_until='domcontentloaded')
        pg.wait_for_function("() => !!(window.__dbg && __dbg.HOST.radialWheel && __dbg.HOST.gyroState)", timeout=90000)
        pg.evaluate("__dbg.S._guide=0; __dbg.S.mode='show'; document.getElementById('panel')?.classList.add('hide')")
        H.step(pg, 0.2)

        # Touch emulation: CSS coarse pointer/button visible + real long-press flow through pointer handlers.
        touch = pg.evaluate("""() => ({
          coarse: matchMedia('(pointer:coarse)').matches,
          touchPoints: navigator.maxTouchPoints,
          display: getComputedStyle(document.getElementById('radial-btn')).display,
          rect: (() => { const r=document.getElementById('radial-btn').getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()
        })""")
        assert touch['coarse'] and touch['touchPoints'] > 0 and touch['display'] != 'none', touch
        pg.evaluate("""p => {
          const b=document.getElementById('radial-btn');
          b.dispatchEvent(new PointerEvent('pointerdown', {bubbles:true,cancelable:true,pointerId:71,pointerType:'touch',clientX:p.x,clientY:p.y}));
        }""", touch['rect'])
        # The long-press timer is 350 ms, but a fixed 420 ms sleep leaves only
        # 70 ms of scheduling margin. Under the full regression suite the
        # emulated mobile renderer can be delayed beyond that margin, making
        # the test assert before the timer callback has run. Wait for the
        # observable state transition instead of assuming timer punctuality.
        pg.wait_for_function(
            "() => { const s=__dbg.HOST.radialWheel.state(); return s.open && s.source === 'touch'; }",
            polling=50,
            timeout=5000,
        )
        state = pg.evaluate("__dbg.HOST.radialWheel.state()")
        assert state['open'] is True and state['source'] == 'touch', ('长按未打开触控轮盘', state)
        # The button is near the lower screen edge, so wheel center is clamped; drag relative to its actual center.
        pg.evaluate("""p => {
          const b=document.getElementById('radial-btn');
          b.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,cancelable:true,pointerId:71,pointerType:'touch',clientX:p.x+52,clientY:p.y-62}));
        }""", {'x':state['cx'],'y':state['cy']})
        picked = pg.evaluate("__dbg.HOST.radialWheel.state()")
        assert picked['item'] == 'rk', ('触控拖动应选择火箭扇区', picked)
        pg.evaluate("""p => document.getElementById('radial-btn').dispatchEvent(
          new PointerEvent('pointerup',{bubbles:true,cancelable:true,pointerId:71,pointerType:'touch',clientX:p.x+52,clientY:p.y-62}))""", {'x':state['cx'],'y':state['cy']})
        assert pg.evaluate("({open:__dbg.HOST.radialWheel.state().open,weapon:__dbg.S.weaponSel})") == {'open': False, 'weapon': 'rk'}

        # DeviceOrientation simulation: permission + two sensor events, bounded radians, one-shot drain.
        gyro = pg.evaluate("""() => new Promise(resolve => {
          const prev=window.DeviceOrientationEvent;
          function emit(alpha,beta){ const e=new Event('deviceorientation');
            Object.defineProperties(e,{alpha:{value:alpha},beta:{value:beta},gamma:{value:0}}); window.dispatchEvent(e); }
          window.DeviceOrientationEvent={requestPermission:()=>Promise.resolve('granted')};
          __dbg.HOST.requestGyroAim(true, ok => {
            emit(10,20); emit(35,40);
            const delta=__dbg.HOST.gyroState.take();
            const drained=__dbg.HOST.gyroState.take();
            __dbg.HOST.requestGyroAim(false,()=>{window.DeviceOrientationEvent=prev; resolve({ok,aim:__dbg.S.gyroAim,delta,drained,off:__dbg.S.gyroAim});});
          });
        })""")
        assert gyro['ok'] is True and gyro['delta'] is not None and gyro['drained'] is None and gyro['off'] is False, gyro
        assert abs(gyro['delta']['yaw']) <= 0.06 and abs(gyro['delta']['pitch']) <= 0.06, gyro

        # Dual-Rumble mock: verify all profile values stay in [0,1] and weak/strong emphasis.
        rumble = pg.evaluate("""() => {
          const calls=[];
          const gp=__dbg.HOST.makeGamepad({playEffect:(type,p)=>{calls.push({type,s:p.strongMagnitude,w:p.weakMagnitude,d:p.duration});return true;}});
          for(const k of ['gun','rocket','hf','hit','explosion']) gp.rumble(1,120,k);
          return calls;
        }""")
        assert len(rumble) == 5 and all(x['type']=='dual-rumble' and 0<=x['s']<=1 and 0<=x['w']<=1 for x in rumble), rumble
        assert rumble[0]['w'] > rumble[0]['s'] and rumble[3]['s'] > rumble[3]['w'] and rumble[4]['s'] > rumble[4]['w'], rumble
        assert not errors, errors
        print('Sprint 10 device simulation PASS: touch long-press/drag, gyro permission+sensor, five rumble profiles')
    finally:
        ctx.close()


H.guarded_main(run, hard_timeout=180)
print('PASS (browser emulation; not physical-device certification)')
