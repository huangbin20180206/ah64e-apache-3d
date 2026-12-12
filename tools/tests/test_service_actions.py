# -*- coding: utf-8 -*-
"""机务处置统一入口：四视口真实点击/Enter、处置计时与装填门控。"""
import os
import sys
import time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H

VIEWPORTS = [(320, 568), (390, 844), (667, 375), (844, 390)]


def run(root_page):
    from playwright.sync_api import expect
    browser = root_page.context.browser
    errors = []

    def watch(page):
        page.on('pageerror', lambda error: errors.append('pageerror: %s' % error))
        page.on('console', lambda message: errors.append('console.error: %s' % message.text)
                if message.type == 'error' else None)

    for width, height in VIEWPORTS:
        context = browser.new_context(viewport={'width': width, 'height': height},
                                      is_mobile=True, has_touch=True, device_scale_factor=1)
        page = context.new_page()
        watch(page)
        page.goto(H.BASE + '/?nocine=1&nocut=1', wait_until='domcontentloaded')
        page.wait_for_function(
            "() => !!(window.__dbg && __dbg.HOST.serviceActions && __dbg.rig && __dbg.damageSys)",
            timeout=60000)
        page.evaluate("__dbg.S._guide=0; __dbg.HOST.appMode.set('show'); document.querySelector('#hint-close')?.click()")
        toggle = page.locator('#service-toggle')
        expect(toggle).to_be_visible()
        assert page.locator('#service-panel').is_hidden()
        toggle.click()
        panel = page.locator('#service-panel')
        expect(panel).to_be_visible()
        box = panel.bounding_box()
        assert box and box['x'] >= 0 and box['y'] >= 0
        assert box['x'] + box['width'] <= width + 1, ('机务面板横向溢出', width, height, box)
        assert box['y'] + box['height'] <= height + 1, ('机务面板纵向溢出', width, height, box)
        guide_box = page.locator('#guide').bounding_box()
        if width <= 600 and guide_box and page.locator('#guide').evaluate("e => getComputedStyle(e).opacity !== '0'"):
            assert guide_box['width'] >= min(200, width - 24), ('窄屏提示条过窄', width, height, guide_box)
        for action_id in ('service-cycle', 'service-reboot', 'service-power', 'service-reload', 'service-close'):
            rect = page.locator('#' + action_id).bounding_box()
            assert rect and rect['width'] >= 44 and rect['height'] >= 44, (
                '按钮命中区不足 44px', width, height, action_id, rect)

        # 服务提示与按钮标签读取当前键位映射；没有映射的旧动作保留默认键名。
        labels = page.evaluate("""() => {
            const keys = __dbg.HOST.keyBindings, old = keys.display;
            const damage = __dbg.damageSys, wasJammed = damage.jammed, oldCooldown = damage.wcCool;
            keys.display = action => ({cycle:'C', reboot:'B', power:'P', reload:'R'})[action] || '';
            damage.jammed = true; damage.wcCool = 0;
            __dbg.HOST.serviceActions.sync();
            const value = {
                cycle: document.getElementById('service-cycle').textContent,
                reboot: document.getElementById('service-reboot').textContent,
                power: document.getElementById('service-power').textContent,
                reload: document.getElementById('service-reload').textContent,
                guidance: __dbg.HOST.serviceActions.state().guidance
            };
            damage.jammed = wasJammed; damage.wcCool = oldCooldown;
            keys.display = old;
            __dbg.HOST.serviceActions.sync();
            return value;
        }""")
        assert 'C' in labels['cycle'] and 'B' in labels['reboot']
        assert 'P' in labels['power'] and 'R' in labels['reload'], labels
        assert '按 C' in labels['guidance'], labels

        # 鼠标/触控 click 与 Enter 都只触发一次，并保持全局飞行键隔离。
        page.evaluate("__dbg.damageSys.mitigate=false")
        page.locator('#service-power').click()
        assert page.evaluate('__dbg.damageSys.mitigate') is True
        page.locator('#service-power').focus()
        page.keyboard.press('Enter')
        assert page.evaluate('__dbg.damageSys.mitigate') is False, 'Enter 应单次恢复功率，不得双触发'
        assert page.evaluate("__dbg.S.running") is False, '按钮 Enter 不得冒泡成全局空格启旋'

        # 浏览器真实重复 keydown：不依赖最终开关状态（偶数次切换可能掩盖重复执行）。
        def assert_one_held_activation(button_id, key):
            button = page.locator('#' + button_id)
            button.focus()
            page.evaluate("""id => {
                const button = document.getElementById(id);
                const probe = window.__task4HeldProbe = { clicks: 0, repeats: 0 };
                const clicked = () => probe.clicks++;
                const keyed = event => { if (event.repeat) probe.repeats++; };
                button.addEventListener('click', clicked);
                button.addEventListener('keydown', keyed);
                probe.cleanup = () => {
                    button.removeEventListener('click', clicked);
                    button.removeEventListener('keydown', keyed);
                };
            }""", button_id)
            for _ in range(4):
                page.keyboard.down(key)
            page.keyboard.up(key)
            probe = page.evaluate("""() => {
                const probe = window.__task4HeldProbe;
                probe.cleanup();
                return {clicks: probe.clicks, repeats: probe.repeats};
            }""")
            assert probe['repeats'] == 3, ('应产生真实长按重复keydown', button_id, key, probe)
            assert probe['clicks'] == 1, ('长按仅首次按键允许原生激活', button_id, key, probe)

        assert_one_held_activation('service-power', 'Enter')
        assert page.evaluate('__dbg.damageSys.mitigate') is True
        assert_one_held_activation('service-power', 'Space')
        assert page.evaluate('__dbg.damageSys.mitigate') is False
        assert_one_held_activation('service-reload', 'Enter')
        assert page.evaluate('__dbg.rig.gunAmmo') == 1200
        assert page.evaluate('__dbg.S.running') is False, '长按机务按钮不得触发启旋'

        def assert_one_held_toggle(key, expected_open):
            toggle.focus()
            page.evaluate("""() => {
                const button = document.getElementById('service-toggle');
                const probe = window.__task4ToggleProbe = { clicks: 0, repeats: 0 };
                const clicked = () => probe.clicks++;
                const keyed = event => { if (event.repeat) probe.repeats++; };
                button.addEventListener('click', clicked);
                button.addEventListener('keydown', keyed);
                probe.cleanup = () => {
                    button.removeEventListener('click', clicked);
                    button.removeEventListener('keydown', keyed);
                };
            }""")
            for _ in range(4):
                page.keyboard.down(key)
            page.keyboard.up(key)
            probe = page.evaluate("""() => {
                const probe = window.__task4ToggleProbe;
                probe.cleanup();
                return {clicks: probe.clicks, repeats: probe.repeats,
                        hidden: document.getElementById('service-panel').hidden};
            }""")
            assert probe['repeats'] == 3, ('入口应产生真实长按重复keydown', key, probe)
            assert probe['clicks'] == 1, ('入口长按仅首次按键允许原生激活', key, probe)
            assert probe['hidden'] is (not expected_open), ('入口长按状态应只切换一次', key, probe)

        # 当前面板关闭：Enter 只打开一次；Space 再只关闭一次。
        page.evaluate("__dbg.HOST.serviceActions.close(); __dbg.HOST.serviceActions.sync()")
        assert_one_held_toggle('Enter', True)
        assert_one_held_toggle('Space', False)
        toggle.click()
        assert page.locator('#service-panel').is_visible(), '长按入口断言后应恢复打开机务面板'
        power_box = page.locator('#service-power').bounding_box()
        page.evaluate("__dbg.damageSys.mitigate=false")
        page.touchscreen.tap(power_box['x'] + power_box['width'] / 2, power_box['y'] + power_box['height'] / 2)
        assert page.evaluate('__dbg.damageSys.mitigate') is True, '触屏命中应与 click 入口一致'
        page.locator('#service-power').click()
        assert page.evaluate('__dbg.damageSys.mitigate') is False
        page.locator('#service-close').click()
        assert page.locator('#service-panel').is_hidden()

        # 卡壳上膛沿用 damageSys 计时器：真实点击开始、模拟 3 秒后解卡并进入冷却。
        page.evaluate("(() => { const d=__dbg.damageSys; d.jammed=true; d.wcCool=0; d.rng=()=>0.5; })()")
        page.evaluate('__dbg.HOST.serviceActions.sync()')
        expect(page.locator('#service-alert')).to_be_visible()
        assert '卡壳' in page.locator('#service-alert').inner_text()
        toggle.click()
        assert page.locator('#service-alert').is_hidden(), '展开操作时隐藏收起态徽标'
        page.locator('#service-cycle').click()
        assert page.evaluate('__dbg.damageSys.state().jamBusy') is True
        assert page.locator('#service-cycle').is_disabled(), '上膛进行中应禁用重复激活'
        H.step(page, 3.2)
        jam = page.evaluate('__dbg.damageSys.state()')
        assert jam['jammed'] is False and jam['jamBusy'] is False and jam['jamCool'] > 0, jam
        page.evaluate("(() => { const d=__dbg.damageSys; d.jammed=true; d.wcCool=4; })()")
        page.locator('#service-cycle').click()
        assert '冷却中' in page.locator('#toast').inner_text(), '冷却期间应反馈原上膛冷却状态'
        page.evaluate("(() => { const d=__dbg.damageSys; d.jammed=false; d.wcCool=0; })()")
        page.evaluate("(() => { const d=__dbg.damageSys; d.jammed=true; d.wcCool=0; })()")
        page.keyboard.press('n')
        assert page.evaluate('__dbg.damageSys.state().jamBusy') is True, 'N 键应走统一上膛入口'
        H.step(page, 3.2)
        page.evaluate("(() => { const d=__dbg.damageSys; d.jammed=false; d.wcCool=0; })()")

        # 航电 Enter 重启：航电读数进入全黑，完成后修复并保留原冷却。
        page.evaluate("(() => { const d=__dbg.damageSys; d.t=0; d.abCool=0; d.abState=null; d.sys.avionics=60; d.recompute(); })()")
        toggle.click()
        page.evaluate('__dbg.HOST.serviceActions.sync()')
        expect(page.locator('#service-alert')).to_be_visible()
        assert '航电失效' in page.locator('#service-alert').inner_text()
        toggle.click()
        assert page.locator('#service-alert').is_hidden()
        page.locator('#service-reboot').focus()
        page.keyboard.press('Enter')
        assert page.evaluate('__dbg.damageSys.state().rebootBusy') is True
        H.step(page, 2.2)
        avionics = page.evaluate('__dbg.damageSys.state()')
        assert avionics['rebootBusy'] is False and avionics['rebootCool'] > 0
        assert avionics['sys']['avionics'] == 40, avionics
        page.evaluate("(() => { const d=__dbg.damageSys; d.abCool=0; d.abState=null; d.sys.avionics=60; d.recompute(); })()")
        page.keyboard.press('i')
        assert page.evaluate('__dbg.damageSys.state().rebootBusy') is True, 'I 键应走统一航电重启入口'
        H.step(page, 2.2)
        page.evaluate("(() => { const d=__dbg.damageSys; d.abCool=0; d.sys.avionics=0; d.recompute(); })()")

        # 引擎降功率继续驱动既有冷却与 powerCap；点击按钮后温度下降，再点恢复。
        page.evaluate("(() => { const d=__dbg.damageSys; d.sys.engine=30; d.overheat=1; d.mitigate=false; d.recompute(); })()")
        toggle.click()
        page.evaluate('__dbg.HOST.serviceActions.sync()')
        expect(page.locator('#service-alert')).to_be_visible()
        assert '超温' in page.locator('#service-alert').inner_text()
        toggle.click()
        assert page.locator('#service-alert').is_hidden()
        page.locator('#service-power').click()
        assert page.evaluate('__dbg.damageSys.mitigate') is True
        H.step(page, 1.2)
        engine = page.evaluate('({heat:__dbg.damageSys.state().overheat, cap:__dbg.damageSys.fx().powerCap})')
        assert engine['heat'] < 1 and engine['cap'] < 1, engine
        page.keyboard.press('u')
        assert page.evaluate('__dbg.damageSys.mitigate') is False, 'U 键应与面板共用恢复功率入口'
        page.keyboard.press('u')
        assert page.evaluate('__dbg.damageSys.mitigate') is True, 'U 键应与面板共用降功率入口'

        # requestWeaponReload 的任务门控保持原样，包括 limited_ammo 文案和库存不变。
        page.evaluate("(() => { __dbg.rig.gunAmmo=300; __dbg.rig.rocketAmmo=8; __dbg.rig.hfAmmo=2; __dbg.S._mission={phase:'active',variant:'limited_ammo'}; })()")
        before = page.evaluate('[__dbg.rig.gunAmmo,__dbg.rig.rocketAmmo,__dbg.rig.hfAmmo]')
        page.locator('#service-reload').click()
        assert page.evaluate('[__dbg.rig.gunAmmo,__dbg.rig.rocketAmmo,__dbg.rig.hfAmmo]') == before
        assert '禁止补弹' in page.locator('#toast').inner_text()
        assert '受限弹药' in page.locator('#toast').inner_text()
        page.keyboard.press('v')
        assert page.evaluate('[__dbg.rig.gunAmmo,__dbg.rig.rocketAmmo,__dbg.rig.hfAmmo]') == before
        assert '不可手动装填' in page.locator('#toast').inner_text()
        page.evaluate("__dbg.S._mission=null; __dbg.damageSys.reset(); __dbg.rig.gunAmmo=300;")
        page.locator('#service-reload').click()
        assert page.evaluate('__dbg.rig.gunAmmo') == 1200

        # 失焦和过场均立即关闭；过场期间同一动作入口拒绝输入。
        page.evaluate("dispatchEvent(new Event('blur'))")
        assert page.locator('#service-panel').is_hidden()
        toggle.click()
        page.evaluate("(() => { const h=__dbg.HOST, previous=h.cutsceneState; h.cutsceneState={isOn:()=>true}; h.serviceActions.syncBlock(); window.__task4CutBlocked=!h.serviceActions.action('power'); h.cutsceneState=previous; })()")
        assert page.locator('#service-panel').is_hidden()
        assert page.evaluate('window.__task4CutBlocked') is True

        # 暂停、菜单、失焦均收起快捷面板；再次打开后可正常使用。
        toggle.click()
        page.evaluate("document.body.classList.add('session-paused')")
        assert page.locator('#service-panel').is_hidden()
        page.evaluate("document.body.classList.remove('session-paused'); __dbg.HOST.appMode.set('menu')")
        assert page.locator('#service-panel').is_hidden()
        page.evaluate("__dbg.HOST.appMode.set('show')")
        toggle.click()
        assert page.locator('#service-panel').is_visible()
        page.screenshot(path=H.output_path('shot_service_actions_open_%dx%d.png' % (width, height)))
        page.locator('#service-close').click()
        assert page.locator('#service-panel').is_hidden()
        page.screenshot(path=H.output_path('shot_service_actions_%dx%d.png' % (width, height)))

        # 真实 play 模式下机务按钮与展开面板不得溢出视口，且不得遮挡 #mission 或 #guide。
        page.evaluate("(() => { __dbg.HOST.appMode.set('play'); document.querySelector('#levelmap .lm-close')?.click(); __dbg.startLevel('1-1'); })()")
        page.wait_for_function("() => document.body.classList.contains('app-play') && !!document.getElementById('mission')?.offsetHeight", timeout=10000)
        toggle.click()
        expect(panel).to_be_visible()
        play_boxes = page.evaluate("""() => {
          const rect = id => {
            const el = document.getElementById(id);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: r.left, y: r.top, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
          };
          const inter = (a, b) => {
            if (!a || !b || a.w <= 0 || a.h <= 0 || b.w <= 0 || b.h <= 0) return 0;
            const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.x, b.x));
            const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y));
            return x * y;
          };
          const t = rect('service-toggle'), p = rect('service-panel'), m = rect('mission'), g = rect('guide');
          return { t, p, m, g, tm: inter(t, m), pm: inter(p, m), tg: inter(t, g), pg: inter(p, g) };
        }""")
        assert play_boxes['t']['w'] > 0 and play_boxes['p']['x'] >= 0 and play_boxes['p']['y'] >= 0, play_boxes
        assert play_boxes['p']['right'] <= width + 1 and play_boxes['p']['bottom'] <= height + 1, play_boxes
        assert play_boxes['tm'] == 0 and play_boxes['pm'] == 0 and play_boxes['tg'] == 0 and play_boxes['pg'] == 0, (
            'play 模式下机务入口或面板遮挡了任务卡/提示条', width, height, play_boxes)
        page.locator('#service-close').click()
        print('PASS viewport %dx%d: hit targets/click/Enter, jam/reboot/engine/reload, close rules' % (width, height))
        page.close()
        context.close()
    assert not errors, '页面控制台/脚本错误: %s' % errors[:5]


if __name__ == '__main__':
    H.guarded_main(run, hard_timeout=300)
