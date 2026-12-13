# 键盘可重绑设置：捕获、冲突提示、输入接线与本机持久化。
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H

def enter_play(pg):
    if pg.locator('#ln-play').is_visible():
        pg.click('#ln-play')
        H.step(pg, 0.5)
    close = pg.locator('#levelmap .lm-close')
    if close.is_visible():
        close.click()
        H.step(pg, 0.2)
    pg.wait_for_function("() => document.body.classList.contains('app-play') || document.body.classList.contains('app-all')", timeout=30000)
    target = pg.locator('#keybind-list [data-keybinding=gun]')
    target.scroll_into_view_if_needed()
    assert target.is_visible(), '键位设置没有在游戏界面显示'

def run(pg):
    pg.wait_for_function("() => !!(window.__dbg && __dbg.rig && __dbg.apache && document.querySelector('#keybind-list [data-keybinding=gun]'))", timeout=90000)
    enter_play(pg)
    # R 从“上升”改绑后仍应保留非 FPV 下独立的自动旋转快捷键。
    if pg.evaluate("__dbg.fp.active"):
        pg.keyboard.press('c')
        pg.wait_for_function("() => !__dbg.fp.active && !__dbg.fp.locked && !document.pointerLockElement", timeout=5000)
    pg.evaluate("document.querySelector('#keybind-list [data-keybinding=climb]').click()")
    pg.keyboard.press('[')
    H.step(pg, 0.05)
    auto_before = pg.evaluate("document.querySelector('#chk-auto').checked")
    pg.keyboard.press('r')
    auto_after = pg.evaluate("document.querySelector('#chk-auto').checked")
    assert auto_after is not auto_before, ('R 解绑上升动作后，不应丢失非 FPV 的自动旋转快捷键', auto_before, auto_after)
    pg.keyboard.press('r')
    pg.evaluate("document.querySelector('#btn-keybind-reset').click()")
    pg.evaluate("document.querySelector('#keybind-list [data-keybinding=gun]').click()")
    pg.keyboard.down('m')
    pg.keyboard.down('m')
    assert pg.evaluate("__dbg.rig.gunOn") is False, '用于设键的长按重复事件误触发机炮'
    pg.keyboard.up('m')
    H.step(pg, 0.05)
    binding = pg.evaluate("[document.querySelector('#keybind-list [data-keybinding=gun]').textContent, document.querySelector('[data-kb-help=gun]').textContent]")
    assert binding == ['M', 'M'], ('界面或键位帮助没有同步新绑定', binding)
    assert pg.evaluate("document.activeElement.dataset.keybinding") == 'gun', '重绑结束后键盘焦点丢失'
    assert pg.evaluate("__dbg.rig.gunOn") is False, '捕获按键时误触发了武器'

    pg.evaluate("document.querySelector('#keybind-list [data-keybinding=forward]').click()")
    pg.keyboard.down('[')
    pg.keyboard.down('[')
    assert pg.evaluate("!!__dbg.keys.w") is False, '用于设键的长按重复事件误触发前进'
    pg.keyboard.up('[')
    H.step(pg, 0.05)
    wire_before = pg.evaluate("document.querySelector('#chk-wire').checked")
    pg.keyboard.press('w')
    wire_after = pg.evaluate("document.querySelector('#chk-wire').checked")
    assert wire_after is not wire_before, ('前进键改绑后，旧 W 的线框快捷键应仍可用', wire_before, wire_after)
    pg.keyboard.press('w')
    pg.evaluate("__dbg.FLY.state='hover'; __dbg.FLY.alt=14; __dbg.FLY.pitch=0; __dbg.FLY.comp=0")
    pg.keyboard.press('c')
    pg.wait_for_function("() => __dbg.fp.active", timeout=10000)
    x0, z0 = pg.evaluate("[__dbg.FLY.x, __dbg.FLY.z]")
    pg.keyboard.down('[')
    try:
        pg.wait_for_function("([x,z]) => Math.abs(__dbg.FLY.x-x)+Math.abs(__dbg.FLY.z-z)>0.3", arg=[x0,z0], timeout=15000)
    finally:
        pg.keyboard.up('[')
    pg.keyboard.press('c')
    # active 同步切换，解锁异步完成；先等旧输入释放，再验证下一次按压。
    pg.wait_for_function("() => !__dbg.fp.active && !__dbg.fp.locked && !document.pointerLockElement", timeout=10000)
    pg.keyboard.down('[')
    assert pg.evaluate("__dbg.keys.w") is True, '自定义前进键没有映射到 FPV 飞行动作'
    pg.keyboard.up('[')
    pg.keyboard.down('w')
    assert pg.evaluate("__dbg.keys.w") is False, '旧前进键仍然生效'
    pg.keyboard.up('w')

    pg.keyboard.down('m')
    assert pg.evaluate("__dbg.rig.gunOn") is True, '新机炮键没有接入按住输入'
    pg.keyboard.up('m')
    assert pg.evaluate("__dbg.rig.gunOn") is False, '松开自定义机炮键后扳机未释放'
    pg.keyboard.down('g')
    assert pg.evaluate("__dbg.rig.gunOn") is False, '旧机炮键仍触发开火'
    pg.keyboard.up('g')

    pg.evaluate("document.querySelector('#keybind-list [data-keybinding=rocket]').click()")
    pg.keyboard.down('m')
    pg.keyboard.down('m')
    assert pg.evaluate("__dbg.rig.gunOn") is False, '冲突捕获结束后长按事件误触发原动作'
    pg.keyboard.up('m')
    H.step(pg, 0.05)
    # 冲突反馈读取专属持久状态；FPV延迟方位toast可合法覆盖全局短提示。
    conflict = pg.evaluate("""() => ({rocket:document.querySelector('#keybind-list [data-keybinding=rocket]').textContent,
        status:document.querySelector('#keybind-status').textContent,
        gunCode:__dbg.HOST.keyBindings.get('gun'),rocketCode:__dbg.HOST.keyBindings.get('rocket'),
        owner:__dbg.HOST.keyBindings.actionForCode('KeyM'),capturing:__dbg.HOST.keyBindings.isCapturing()})""")
    assert conflict['rocket'] == 'X' and '已分配' in conflict['status'], ('重复键位未被拒绝', conflict)
    assert conflict['gunCode'] == 'KeyM' and conflict['rocketCode'] == 'KeyX' and conflict['owner'] == 'gun' and conflict['capturing'] is False, ('冲突改变了真实绑定或捕获未结束', conflict)

    pg.evaluate("location.reload()")
    pg.wait_for_function("() => !!(window.__dbg && document.querySelector('#keybind-list [data-keybinding=gun]'))", timeout=90000)
    enter_play(pg)
    restored = pg.evaluate("[document.querySelector('#keybind-list [data-keybinding=gun]').textContent, document.querySelector('[data-kb-help=gun]').textContent, document.querySelector('#keybind-list [data-keybinding=forward]').textContent]")
    assert restored == ['M', 'M', '['], ('刷新后本机键位未保留', restored)
    pg.evaluate("document.querySelector('#btn-keybind-reset').click()")
    H.step(pg, 0.05)
    assert pg.evaluate("document.querySelector('#keybind-list [data-keybinding=gun]').textContent") == 'G'
    # 方向键改绑必须让位给新动作，不能同时写入独立的俯仰通道。
    pg.evaluate("__dbg.FLY.state='hover'; __dbg.FLY.alt=14; __dbg.FLY.pitch=0; __dbg.FLY.comp=0")
    pg.keyboard.press('c')
    pg.wait_for_function("() => __dbg.fp.active", timeout=10000)
    pg.keyboard.down('ArrowUp')
    pg.keyboard.down('g')
    pg.keyboard.down('x')
    pg.evaluate("document.querySelector('#keybind-list [data-keybinding=gun]').click()")
    assert pg.evaluate("[__dbg.fp.pitchKeys, __dbg.rig.gunOn, __dbg.rig.rocketOn]") == [0, False, False], '捕获前残留输入没有释放'
    pg.keyboard.up('ArrowUp')
    pg.keyboard.up('g')
    pg.keyboard.up('x')
    pg.keyboard.press('Shift')
    assert pg.evaluate("document.querySelector('#keybind-list [data-keybinding=gun]').classList.contains('pending')"), '修饰键不应结束捕获'
    pg.keyboard.press('ArrowUp')
    pg.keyboard.down('ArrowUp')
    assert pg.evaluate("[__dbg.rig.gunOn, __dbg.fp.pitchKeys]") == [True, 0], '方向键改绑仍同时触发俯仰'
    pg.keyboard.up('ArrowUp')
    assert pg.evaluate("__dbg.rig.gunOn") is False
    pg.keyboard.press('c')
    pg.wait_for_function("() => !__dbg.fp.active && !__dbg.fp.locked && !document.pointerLockElement", timeout=10000)
    pg.evaluate("document.querySelector('#btn-keybind-reset').click()")
    pg.locator('#keybind-list [data-keybinding=gun]').scroll_into_view_if_needed()
    # 首次引导图与旧训练路径也必须读取当前绑定；数字/小键盘键另列文字。
    pg.evaluate("""() => { const k = __dbg.HOST.keyBindings;
      k.bind('takeoff', 'Digit1'); k.bind('gun', 'Numpad1');
      k.bind('fpv', 'KeyH'); k.bind('turnLeft', 'KeyL');
      __dbg.HOST.showKeycard('1-1', true);
    }""")
    card = pg.locator('#keycard')
    flow_text = card.locator('.kc-flow').text_content()
    assert '按 1 起飞' in flow_text, flow_text
    assert 'L/D 转向' in flow_text, flow_text
    assert '起飞/降落：1' in card.locator('.kc-extra').text_content()
    assert '机炮：小键盘 1' in card.locator('.kc-extra').text_content()
    assert card.locator('.kc-cap.on').filter(has_text='第一人称').inner_text().startswith('H')
    assert card.locator('.kc-cap.on').filter(has_text='机炮').count() == 0, '旧 G 键帽仍标记机炮'
    card.screenshot(path=H.output_path('shot_keycard_rebound.png'))
    pg.keyboard.press('Escape')
    pg.evaluate("""() => {
      window.__keybindOldTrain = { mode: __dbg.S.mode, train: __dbg.S._train, guide: __dbg.S._guide };
      __dbg.S.mode='train'; __dbg.S._train=2; __dbg.S._guide=0;
      __dbg.S.running=false; __dbg.FLY.state='ground'; __dbg.FLY.alt=0;
    }""")
    H.step(pg, 0.6)
    assert '按 1 起飞至悬停' in pg.locator('#guide').text_content(), '旧训练步骤没有同步新键位'
    pg.evaluate("""() => { const prev = window.__keybindOldTrain;
      __dbg.S.mode=prev.mode; __dbg.S._train=prev.train; __dbg.S._guide=prev.guide;
      delete window.__keybindOldTrain; document.querySelector('#btn-keybind-reset').click();
    }""")
    H.step(pg, 0.3)
    pg.locator('#panel').screenshot(path=H.output_path('shot_keybindings.png'))
    print('键位重绑/扳机/冲突/持久化/恢复默认通过')

H.guarded_main(run, hard_timeout=240)
print('PASS')
