"""真实键盘、手柄采样与触屏事件的持续输入交接回归。"""
import json
from pathlib import Path

import pw_harness as H


def run(pg):
    pg.wait_for_function("() => !!(window.__dbg && __dbg.apache && __dbg.rig && __dbg.HOST.keyBindings)", timeout=90000)
    pg.wait_for_function("() => Number(getComputedStyle(document.getElementById('loading')).opacity)<.01", timeout=15000)
    pg.evaluate("document.querySelector('#hint-close')?.click(); __dbg.HOST.appMode.set('show')")
    pg.evaluate("""() => {
      window.__inputPad={connected:true,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
      Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>window.__inputPad?[window.__inputPad]:[]});
      __dbg.gamepad.reset();
    }""")
    H.step(pg, .05)
    pg.locator('#btn-start').click()
    H.step_until(pg, '() => __dbg.S.spin>=__dbg.FLY.MIN_SPIN', 12)
    pg.keyboard.press('t')
    H.step_until(pg, "() => __dbg.FLY.state==='hover'", 15)
    before = pg.evaluate('({x:__dbg.FLY.x,z:__dbg.FLY.z,ammo:__dbg.rig.gunAmmo})')
    pg.keyboard.down('ArrowUp')
    pg.keyboard.down('g')
    try:
        H.step(pg, .35)
        active = pg.evaluate('({key:__dbg.keys.arrowup,gun:__dbg.rig.gunOn,x:__dbg.FLY.x,z:__dbg.FLY.z,ammo:__dbg.rig.gunAmmo})')
        assert active['key'] and active['gun'] and active['ammo'] < before['ammo'], ('中立手柄覆盖键盘持续输入', active)
        assert abs(active['x']-before['x'])+abs(active['z']-before['z']) > .01, ('键盘飞行未产生位移', before, active)
        # 与键盘无关的鼠标抬起及面板释放不能清掉键盘扳机。
        pg.mouse.up()
        pg.dispatch_event('#btn-gun', 'pointerleave', {'pointerId': 9})
        H.step(pg, .05)
        assert pg.evaluate('__dbg.rig.gunOn'), '其它指针释放清掉键盘扳机'
        pg.evaluate('__inputPad.buttons[2]={pressed:true,value:1}')
        H.step(pg, .05)
    finally:
        pg.keyboard.up('ArrowUp')
        pg.keyboard.up('g')
    H.step(pg, .05)
    assert pg.evaluate('__dbg.rig.gunOn'), '键盘松开清掉仍按住的手柄'
    # 手柄断连只释放自身，键盘的持续驾驶/开火保持有效。
    pg.keyboard.down('ArrowUp')
    pg.keyboard.down('g')
    pg.evaluate('__inputPad=null')
    H.step(pg, .08)
    assert pg.evaluate('__dbg.keys.arrowup && __dbg.rig.gunOn'), '手柄断连清掉键盘来源'
    pg.keyboard.up('ArrowUp')
    pg.keyboard.up('g')
    H.step(pg, .03)
    assert not pg.evaluate('__dbg.keys.arrowup || __dbg.rig.gunOn'), '全部来源释放后仍残留'
    # 图鉴暂停入口必须清理公共输入及触屏的内部持有状态。
    pg.keyboard.down('ArrowUp')
    pg.keyboard.down('g')
    pg.dispatch_event('#mf-gun', 'pointerdown', {'pointerId': 21, 'pointerType': 'touch'})
    H.step(pg, .02)
    pg.evaluate('__dbg.HOST.armory.open()')
    assert pg.evaluate('!__dbg.keys.arrowup && !__dbg.rig.gunOn && __dbg.HOST.mobileFire.state().held===0'), '图鉴没有清掉持续输入'
    pg.keyboard.up('ArrowUp')
    pg.keyboard.up('g')
    pg.keyboard.press('Escape')
    H.step(pg, .08)
    assert pg.evaluate('!__dbg.keys.arrowup && !__dbg.rig.gunOn && !__dbg.S.armoryOpen'), '关闭图鉴后出现幽灵输入'
    # 触屏与键盘同按时任一来源松开均不会误停，最后释放必须归零。
    pg.keyboard.down('g')
    pg.dispatch_event('#mf-gun', 'pointerdown', {'pointerId': 22, 'pointerType': 'touch'})
    pg.keyboard.up('g')
    assert pg.evaluate('__dbg.rig.gunOn'), '键盘释放覆盖触屏扳机'
    pg.dispatch_event('#mf-gun', 'pointercancel', {'pointerId': 22, 'pointerType': 'touch'})
    assert not pg.evaluate('__dbg.rig.gunOn'), '触屏取消后仍开火'
    # 合法绑定的非字母键在主菜单和战役地图中都不能驱动后台武器。
    menu_checks = []
    for code, key in [('ArrowRight','ArrowRight'), ('F2','F2'), ('Semicolon',';'), ('NumpadAdd','NumpadAdd')]:
        pg.evaluate('(code)=>{__dbg.HOST.keyBindings.bind("gun",code); __dbg.HOST.appMode.set("menu")}', code)
        pg.keyboard.press(key)
        assert not pg.evaluate('__dbg.rig.gunOn || __dbg.keys.arrowright'), ('主菜单改绑键穿透', code)
        pg.evaluate('__dbg.HOST.appMode.set("play"); __dbg.HOST.appMode.showLevelMap()')
        pg.keyboard.press(key)
        assert not pg.evaluate('__dbg.rig.gunOn || __dbg.keys.arrowright'), ('战役地图改绑键穿透', code)
        menu_checks.append(code)
    pg.evaluate('__dbg.HOST.keyBindings.reset(); __dbg.HOST.appMode.set("show")')
    input_focus = pg.evaluate("""() => ({app:__dbg.HOST.appMode.mode, mapOpen:__dbg.HOST.appMode.mapOpen,
      blocked:__dbg.HOST.isGameplayInputBlocked(), inputBlocked:__dbg.HOST.isKeyboardInputBlocked({
        key:'ArrowUp', code:'ArrowUp', target:document.activeElement}),
      pageFocused:document.hasFocus(), visibility:document.visibilityState,
      focusTag:document.activeElement?.tagName, focusId:document.activeElement?.id,
      focusHtml:document.activeElement?.outerHTML?.slice(0,240), focusRects:document.activeElement?.getClientRects().length,
      focusVisibility:getComputedStyle(document.activeElement).visibility, focusOpacity:getComputedStyle(document.activeElement).opacity})""")
    assert not input_focus['inputBlocked'], ('地图/菜单关闭后同步焦点仍阻断驾驶按键', input_focus)
    assert input_focus['focusTag'] == 'BODY' or (input_focus['focusRects'] or 0) > 0, (
        '地图关闭后同步焦点仍停留在隐藏元素上', input_focus)
    # hideLevelMap() restores the opener or its configured fallback. Wait until
    # that focus target remains stable across polls before injecting ArrowUp;
    # otherwise the key can land during the menu/map focus handoff.
    pg.evaluate('window.__inputFocusCandidate=null; window.__inputFocusStableTicks=0')
    try:
        pg.wait_for_function("""() => {
          const el=document.activeElement;
          const ready=__dbg.HOST.appMode.mode==='show' && !__dbg.HOST.appMode.mapOpen
            && !__dbg.HOST.isKeyboardInputBlocked({key:'ArrowUp',code:'ArrowUp',target:el})
            && !!(el && el.isConnected && el.getClientRects().length);
          if (!ready) { window.__inputFocusCandidate=null; window.__inputFocusStableTicks=0; return false; }
          if (window.__inputFocusCandidate===el) window.__inputFocusStableTicks++;
          else { window.__inputFocusCandidate=el; window.__inputFocusStableTicks=0; }
          return window.__inputFocusStableTicks>=2;
        }""" , timeout=2000)
    except Exception as exc:
        focus_failure = pg.evaluate("""() => ({app:__dbg.HOST.appMode.mode, mapOpen:__dbg.HOST.appMode.mapOpen,
          blocked:__dbg.HOST.isGameplayInputBlocked(), pageFocused:document.hasFocus(),
          focusTag:document.activeElement?.tagName, focusId:document.activeElement?.id,
          focusHtml:document.activeElement?.outerHTML?.slice(0,240), focusRects:document.activeElement?.getClientRects().length,
          focusVisibility:getComputedStyle(document.activeElement).visibility, focusOpacity:getComputedStyle(document.activeElement).opacity})""")
        raise AssertionError(('地图关闭后焦点未恢复到驾驶入口', input_focus, focus_failure)) from exc
    input_focus_restored = pg.evaluate("""() => ({focusTag:document.activeElement?.tagName, focusId:document.activeElement?.id,
      pageFocused:document.hasFocus(), blocked:__dbg.HOST.isKeyboardInputBlocked({key:'ArrowUp',code:'ArrowUp',target:document.activeElement})})""")
    pg.evaluate("""() => { window.__inputKeyTrace=[];
      for (const [target, phase] of [[window,'window-capture'],[document,'document-capture'],[document,'document-bubble'],[window,'window-bubble']])
        target.addEventListener('keydown', e => { if (e.key==='ArrowUp') __inputKeyTrace.push({phase,key:e.key,code:e.code,defaultPrevented:e.defaultPrevented,target:e.target?.tagName,active:document.activeElement?.tagName}); }, phase.endsWith('capture'));
    }""")
    pg.keyboard.down('ArrowUp')
    try:
        pg.wait_for_function("() => __dbg.keys.arrowup", timeout=1000)
    except Exception as exc:
        after_menu = pg.evaluate("""() => ({app:__dbg.HOST.appMode.mode, mapOpen:__dbg.HOST.appMode.mapOpen,
          blocked:__dbg.HOST.isGameplayInputBlocked(), paused:__dbg.HOST.uiSession?.paused,
          armoryOpen:__dbg.S.armoryOpen, capturing:__dbg.HOST.keyBindings.isCapturing(),
          pageFocused:document.hasFocus(), visibility:document.visibilityState,
          focusTag:document.activeElement?.tagName, focusId:document.activeElement?.id, key:__dbg.keys.arrowup, trace:__inputKeyTrace})""")
        raise AssertionError(('菜单关闭后驾驶未恢复', input_focus, after_menu)) from exc
    assert pg.evaluate('__dbg.keys.arrowup'), '菜单关闭后驾驶未恢复'
    input_key_trace = pg.evaluate('__inputKeyTrace')
    pg.keyboard.up('ArrowUp')
    # 退出FPV会废弃同帧余下的手柄意图与held，不得恢复开火或发射地狱火。
    exit_state = pg.evaluate("""() => {
      __dbg.FLY.state='hover'; __dbg.fp.enter(); __dbg.fp.noLock=true;
      const ammo=__dbg.rig.hfAmmo;
      __dbg.applyGamepad({connected:true,axes:{moveX:0,moveY:0,viewX:0,viewY:0,collective:0},
        held:{cannon:true,rocket:true},intents:['back','hellfire','cannon']});
      return {fp:__dbg.fp.active,gun:__dbg.rig.gunOn,rocket:__dbg.rig.rocketOn,ammo,hf:__dbg.rig.hfAmmo};
    }""")
    assert not exit_state['fp'] and not exit_state['gun'] and not exit_state['rocket'], ('退出后旧手柄快照复活', exit_state)
    assert exit_state['ammo'] == exit_state['hf'], ('退出后仍消费旧单发意图', exit_state)
    pg.screenshot(path=H.output_path('shot_input_sources.jpg'), type='jpeg', quality=90)
    report = {'keyboard_with_neutral_pad': active, 'menu_return_focus': input_focus,
              'menu_focus_stable': input_focus_restored,
              'menu_key_event_trace': input_key_trace, 'menu_bindings_blocked': menu_checks,
              'disconnect_preserves_keyboard': True, 'armory_releases_inputs': True,
              'touch_cancel_and_mixed_release': True, 'fp_exit_discards_old_snapshot': exit_state}
    Path(H.output_path('input-sources-metrics.json')).write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(report, ensure_ascii=False))


H.guarded_main(run, base_url=H.BASE+'/?launch=1&nocine=1&nocut=1#show', hard_timeout=240)
print('PASS')
