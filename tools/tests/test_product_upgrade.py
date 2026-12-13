# -*- coding: utf-8 -*-
"""产品升级：真实键鼠/触屏入口、暂停冻结、原生设置与焦点闭环。

由 pw_harness 统一启动和收尾；诊断接口仅用于状态准备、读取和时间推进，主操作走真实输入。
运行前请由门禁启动静态服务并构建当前源码。
"""
import base64
import json

import pw_harness as H


READY = "() => !!(window.__dbg && __dbg.apache && __dbg.rig && __dbg.step && __dbg.HOST.uiSession)"


def load_fresh(pg):
    pg.goto(H.BASE + '/?launch=1&nocine=1&nocut=1', wait_until='domcontentloaded')
    pg.wait_for_function(READY, timeout=90000)
    pg.evaluate("localStorage.removeItem('ah64_progress'); localStorage.removeItem('ah64_campaign')")
    pg.reload(wait_until='domcontentloaded')
    pg.wait_for_function(READY, timeout=90000)
    pg.wait_for_function("() => __dbg.S.app === 'menu' && !document.querySelector('#ln-continue').disabled")


def load_fresh_after_assets(pg):
    """地图/展示键盘专项先等启动GLTF及纹理完成，再清档并进入干净菜单。"""
    url = H.BASE + '/?launch=1&nocine=1&nocut=1'
    if pg.url.startswith(H.BASE):
        # pw_harness 已先打开应用；READY 不代表后台模型与嵌入贴图都已收敛。
        pg.wait_for_function(READY, timeout=90000)
    else:
        pg.goto(url, wait_until='domcontentloaded')
        pg.wait_for_function(READY, timeout=90000)
    pg.wait_for_load_state('networkidle', timeout=90000)
    pg.evaluate("localStorage.removeItem('ah64_progress'); localStorage.removeItem('ah64_campaign')")
    pg.goto(url, wait_until='domcontentloaded')
    pg.wait_for_function(READY, timeout=90000)
    pg.wait_for_function("() => __dbg.S.app === 'menu' && !document.querySelector('#ln-continue').disabled")
    pg.wait_for_load_state('networkidle', timeout=90000)


def visible_levels(pg):
    return pg.locator('#levelmap .lm-entry:not([hidden]) .lm-lv').evaluate_all(
        '(nodes) => nodes.map(node => node.dataset.level)')


def assert_tab_boundary(pg, root):
    # 仅聚焦边界，Tab/Shift+Tab 仍由浏览器真实派发；隐藏/禁用项不参与顺序。
    controls = pg.locator(root).locator(
        'button:visible:not([disabled]),a[href]:visible,input:visible:not([disabled]),'
        'select:visible:not([disabled]),textarea:visible:not([disabled]),[tabindex="0"]:visible')
    assert controls.count() > 0, root + ' 没有可操作控件'
    controls.last.focus()
    pg.keyboard.press('Tab')
    assert controls.first.evaluate('(node) => document.activeElement === node'), root + ' Tab 未环绕'
    pg.keyboard.press('Shift+Tab')
    assert controls.last.evaluate('(node) => document.activeElement === node'), root + ' Shift+Tab 未环绕'


def test_workspace(pg):
    load_fresh(pg)
    assert pg.locator('#ln-continue').get_attribute('data-level') == '1-1'
    assert '1-1' in pg.locator('#ln-recommend-title').inner_text()
    pg.locator('#ln-continue').click()
    pg.wait_for_function("() => __dbg.S._mission && __dbg.S._mission.levelId === '1-1' && __dbg.S._mission.phase === 'briefing'")
    pg.locator('#btn-levelmap').click()
    pg.wait_for_function("() => __dbg.HOST.uiSession.paused && document.querySelector('#levelmap').classList.contains('show')")
    assert pg.locator('#levelmap .lm-lv').count() == 18
    assert len(visible_levels(pg)) == 18
    search = pg.locator('#lm-search')
    search.fill('首飞 南部机场')
    assert visible_levels(pg) == ['1-1']
    assert search.evaluate('(node) => document.activeElement === node'), '筛选不得重绘并丢失输入焦点'
    search.fill('不存在的行动甲乙丙')
    assert visible_levels(pg) == []
    assert pg.locator('#levelmap .lm-empty').is_visible()
    assert '0 / 18' in pg.locator('#lm-count').inner_text()
    pg.locator('#levelmap .lm-empty-clear').click()
    assert search.input_value() == ''
    assert len(visible_levels(pg)) == 18
    pg.locator('#levelmap .lm-chapter[data-chapter="5"]').click()
    assert visible_levels(pg) == ['5-1', '5-2', '5-3', '5-4', '5-5']
    pg.locator('#levelmap .lm-clear').click()
    pg.locator('#lm-status').select_option('available')
    assert visible_levels(pg) == ['1-1']
    pg.locator('#lm-status').select_option('uncleared')
    assert len(visible_levels(pg)) == 18
    pg.locator('#lm-status').select_option('stars')
    assert visible_levels(pg) == ['1-1']
    pg.locator('#levelmap .lm-clear').click()
    before = pg.evaluate("({save:localStorage.getItem('ah64_progress'), stars:__dbg.progress.totals().stars, id:__dbg.S._mission.levelId})")
    pg.locator('#levelmap [data-preview="5-5"]').click()
    assert '5-5' in pg.locator('#levelmap .lm-preview').inner_text()
    assert '解锁条件' in pg.locator('#levelmap .lm-preview-unlock').inner_text()
    assert pg.locator('#levelmap .lm-preview-start').is_disabled()
    # ARIA禁用项会被Playwright等待enabled；强制真实指针命中以验证业务守卫无副作用。
    pg.locator('#levelmap .lm-lv[data-level="5-5"]').click(force=True)
    after = pg.evaluate("({save:localStorage.getItem('ah64_progress'), stars:__dbg.progress.totals().stars, id:__dbg.S._mission.levelId})")
    assert before == after and not pg.evaluate("__dbg.progress.isUnlocked('5-5')"), '锁定预览或点击不得解锁/开局/记档'
    assert pg.locator('#levelmap .lm-lv').count() == 18, '筛选必须保留完整任务节点'
    print('PU01 推荐、18节点、中文搜索、章节/状态与锁定预览通过', flush=True)


def test_map_difficulty_radio_keyboard(pg):
    """地图难度radio的方向键导航必须跨同步重绘保留真实焦点。"""
    load_fresh_after_assets(pg)
    pg.locator('#ln-continue').click()
    pg.wait_for_function("() => __dbg.S._mission && __dbg.S._mission.phase === 'briefing'")
    pg.locator('#btn-levelmap').click()
    pg.wait_for_function("() => __dbg.HOST.uiSession.paused && document.querySelector('#levelmap').classList.contains('show')")
    radios = pg.locator('#levelmap .lm-dchip')
    initial = pg.locator('#levelmap .lm-dchip').evaluate_all(
        'nodes=>nodes.map(node=>({key:node.dataset.diff,checked:node.getAttribute("aria-checked"),tabIndex:node.tabIndex}))')
    assert [(item['checked'], item['tabIndex']) for item in initial] == [('false', -1), ('true', 0), ('false', -1)], initial

    def press_and_check(key, expected):
        active = pg.locator('#levelmap .lm-dchip[data-diff="' + expected + '"]')
        pg.evaluate('window.__qaOldMapRadio = document.activeElement')
        pg.keyboard.press(key)
        state = pg.evaluate("""() => { const nodes=[...document.querySelectorAll('#levelmap .lm-dchip')];
            return { selected:nodes.filter(node=>node.getAttribute('aria-checked')==='true').map(node=>node.dataset.diff),
              tabstop:nodes.filter(node=>node.tabIndex===0).map(node=>node.dataset.diff),
              active:document.activeElement.dataset.diff, attached:document.activeElement.isConnected,
              oldDetached:!window.__qaOldMapRadio.isConnected } }""")
        assert state == {'selected': [expected], 'tabstop': [expected], 'active': expected, 'attached': True, 'oldDetached': True}, (key, state)
        assert active.evaluate('node=>document.activeElement===node'), (key, expected, '焦点未落到新节点')

    radios.nth(1).focus()
    press_and_check('ArrowRight', 'veteran')
    press_and_check('ArrowRight', 'rookie')
    press_and_check('Home', 'rookie')
    press_and_check('End', 'veteran')
    pg.locator('#levelmap .lm-dchip[data-diff="standard"]').click()
    print('PU14 地图难度单选组方向键环回、Home/End及重绘焦点通过', flush=True)


def test_show_tabs_keyboard_and_mode_changes(pg):
    """展示分页的初始语义、鼠标/键盘选择及模式往返必须保持同步。"""
    load_fresh_after_assets(pg)
    state = pg.evaluate("""() => {
      const tabs=[...document.querySelectorAll('#ptabs [role=tab]')];
      return {selected:tabs.filter(node=>node.getAttribute('aria-selected')==='true').map(node=>node.dataset.tab),
        tabstop:tabs.filter(node=>node.tabIndex===0).map(node=>node.dataset.tab)};
    }""")
    assert state == {'selected': ['fly'], 'tabstop': ['fly']}, ('启动模板状态', state)

    def assert_tab(selected, visible=True, check_sections=True):
        actual = pg.evaluate("""(selected) => {
          const tabs=[...document.querySelectorAll('#ptabs [role=tab]')];
          const sections=[...document.querySelectorAll('#panel .sec')];
          const expected=sections.filter(section=>(section.dataset.tab||'').split(/\\s+/).includes(selected)).map(section=>section.dataset.tab);
          const shown=sections.filter(section=>section.classList.contains('tab-on')).map(section=>section.dataset.tab);
          return {selected:tabs.filter(node=>node.getAttribute('aria-selected')==='true').map(node=>node.dataset.tab),
            tabstop:tabs.filter(node=>node.tabIndex===0).map(node=>node.dataset.tab),
            sectionsMatch:JSON.stringify(expected)===JSON.stringify(shown),
            visible:getComputedStyle(document.querySelector('#ptabs')).display!=='none'};
        }""", selected)
        assert actual['selected'] == [selected] and actual['tabstop'] == [selected], (selected, actual)
        if check_sections:
            assert actual['sectionsMatch'], (selected, actual, '内容分节与选中页不同步')
        assert actual['visible'] is visible, (selected, actual, '模式显示状态错误')

    pg.locator('#ln-show').click()
    pg.wait_for_function("() => __dbg.HOST.appMode.mode === 'show' && getComputedStyle(document.querySelector('#ptabs')).display !== 'none'")
    assert_tab('fly')
    pg.locator('#ptabs [data-tab="fly"]').focus()
    pg.keyboard.press('ArrowLeft')
    assert_tab('know')
    assert pg.locator('#ptabs [data-tab="know"]').evaluate('(node)=>document.activeElement===node'), '左键环回后焦点未跟随当前tab'
    pg.keyboard.press('ArrowRight')
    assert_tab('fly')
    assert pg.locator('#ptabs [data-tab="fly"]').evaluate('(node)=>document.activeElement===node'), '右键切回后焦点未跟随当前tab'
    pg.locator('#ptabs [data-tab="env"]').click()
    assert_tab('env')
    pg.locator('#ptabs [data-tab="env"]').focus()
    pg.keyboard.press('Tab')
    assert pg.evaluate("!document.activeElement.matches('#ptabs [role=tab]')"), 'Tab离开分页组时不应停在另一分页'
    assert_tab('env')

    pg.locator('#btn-home').click()
    pg.wait_for_function("() => __dbg.HOST.appMode.mode === 'menu'")
    assert_tab('env', visible=False, check_sections=False)
    pg.locator('#ln-play').click()
    pg.wait_for_function("() => __dbg.HOST.appMode.mode === 'play' && document.querySelector('#levelmap').classList.contains('show')")
    assert_tab('env', visible=False, check_sections=False)
    pg.locator('#levelmap .lm-close').click()
    pg.wait_for_function("() => !document.querySelector('#levelmap').classList.contains('show')")
    pg.locator('#btn-home').click()
    pg.wait_for_function("() => __dbg.HOST.appMode.mode === 'menu'")
    pg.locator('#ln-show').click()
    pg.wait_for_function("() => __dbg.HOST.appMode.mode === 'show'")
    assert_tab('env')
    pg.screenshot(path=H.output_path('r12-show-tabs-mode-roundtrip.png'))
    print('PU15 展示分页初始唯一停靠、左右键、鼠标选择、Tab顺序及menu/show/play模式往返通过', flush=True)


def frozen_snapshot(pg):
    return pg.evaluate("""() => { const d=__dbg, m=d.S._mission; return {
        time:d.S.time, elapsed:m.t0 == null ? null : d.S.time-m.t0, phase:m.phase,
        position:[d.FLY.x,d.FLY.z,d.FLY.alt], spin:d.S.spin, running:d.S.running,
        fuel:d.resources.fuel, damage:d.damageSys.state(), heliDamage:d.targets._heliDmg,
        stable:d.HOST.sortie.state().homeStable, triggers:[d.rig.gunOn,d.rig.rocketOn],
        ammo:[d.rig.gunAmmo,d.rig.rocketAmmo], keys:Object.assign({},d.keys)
    }; }""")


def test_pause_and_settings(pg):
    if not pg.locator('#levelmap').evaluate("el => el.classList.contains('show')"):
        pg.locator('#btn-home').click()
        pg.wait_for_function("() => __dbg.HOST.appMode.mode === 'menu'")
        pg.locator('#ln-play').click()
        pg.wait_for_function("() => __dbg.HOST.appMode.mode === 'play' && document.querySelector('#levelmap').classList.contains('show')")
    # 明确从地图原生任务按钮进入简报，再用真实起飞键建立运行状态。
    pg.locator('#levelmap .lm-lv[data-level="1-1"]').click()
    pg.wait_for_function("() => !__dbg.HOST.uiSession.paused && __dbg.S._mission.phase === 'briefing'")
    pg.locator('#btn-pause').focus()
    pg.keyboard.press('t')
    H.step_until(pg, "() => __dbg.FLY.state === 'hover' && __dbg.S._mission.phase === 'active'", 45, chunk=1)
    pg.keyboard.down('g')
    pg.keyboard.down('ArrowUp')
    assert pg.evaluate('__dbg.rig.gunOn && __dbg.keys.arrowup'), '暂停前应真实持有扳机及驾驶输入'
    pg.locator('#btn-pause').click()
    pg.wait_for_function("() => __dbg.HOST.uiSession.paused && !document.querySelector('#pause-dialog').hidden")
    before = frozen_snapshot(pg)
    assert before['triggers'] == [False, False]
    assert not any(before['keys'].values()), before['keys']
    assert H.step(pg, 8) == 0, '暂停时诊断步进也必须停止'
    assert frozen_snapshot(pg) == before, '暂停消耗了时间、位置、燃油、损伤、弹药或归队稳定时间'
    pg.locator('#session-resume').click()
    pg.wait_for_function('() => !__dbg.HOST.uiSession.paused')
    # 物理键仍按住，恢复必须保持释放态，不能重新接通旧扳机。
    assert pg.evaluate('!__dbg.rig.gunOn && !__dbg.rig.rocketOn && !Object.values(__dbg.keys).some(Boolean)')
    ammo = pg.evaluate('__dbg.rig.gunAmmo')
    H.step(pg, 0.4)
    assert pg.evaluate('__dbg.rig.gunAmmo') == ammo
    pg.keyboard.up('g')
    pg.keyboard.up('ArrowUp')
    assert pg.evaluate('__dbg.S.time') > before['time'], '继续后模拟必须能再次推进'

    # harness 会直接静音；先恢复音效后端与当前原生界面选中项的一致状态。
    pg.evaluate("__dbg.audio.enabled = document.querySelector('#sfx-row [data-sfx=on]').classList.contains('on')")
    pg.locator('#btn-pause').click()
    pg.wait_for_function('() => __dbg.HOST.uiSession.paused')
    pg.locator('#session-quality').select_option('0.75')
    assert pg.evaluate('__dbg.S.quality === 0.75 && __dbg.S._qManual')
    assert pg.locator('#session-quality').input_value() == '0.75'
    sound = pg.locator('#session-audio')
    sound_before = sound.is_checked()
    sound.click()
    assert sound.is_checked() is not sound_before
    assert pg.evaluate('__dbg.audio.enabled') is sound.is_checked()
    motion = pg.locator('#session-motion')
    motion.check()
    assert pg.evaluate("__dbg.S._reducedMotion && document.body.classList.contains('reduced-motion') && !__dbg.S.vib")
    motion.uncheck()
    assert pg.evaluate("!__dbg.S._reducedMotion && !document.body.classList.contains('reduced-motion')")
    assert_tab_boundary(pg, '#pause-dialog')
    pg.locator('#session-help').click()
    pg.wait_for_function("() => __dbg.HOST.dialogs.top() === document.querySelector('#hint')")
    assert_tab_boundary(pg, '#hint')
    pg.keyboard.press('Escape')
    pg.wait_for_function("() => !document.querySelector('#hint').classList.contains('show')")
    assert pg.locator('#session-help').evaluate('(node) => document.activeElement === node')
    assert pg.evaluate("__dbg.HOST.uiSession.paused && __dbg.HOST.dialogs.top() === document.querySelector('#pause-dialog')")
    pg.keyboard.press('Escape')
    pg.wait_for_function('() => !__dbg.HOST.uiSession.paused')
    assert pg.locator('#btn-pause').evaluate('(node) => document.activeElement === node')
    print('PU02 暂停冻结、旧输入释放、原生设置及嵌套焦点通过', flush=True)


def observe_mission_starts(pg):
    # 同时统计新任务对象与简报呈现：同id双启动、单次启动重复重建故事均不能漏检。
    pg.evaluate("""() => { const state=__dbg.S, descriptor=Object.getOwnPropertyDescriptor(state,'_mission');
        if (!descriptor || !('value' in descriptor) || !descriptor.configurable) throw Error('任务对象不可观测');
        let current=descriptor.value; window.__qaMissionCreations=0;
        Object.defineProperty(state,'_mission',{configurable:true,enumerable:descriptor.enumerable,
            get() { return current; },
            set(value) { if (value && value!==current) window.__qaMissionCreations++; current=value; }
        });
        window.__qaRestoreMissionObserver=()=>Object.defineProperty(state,'_mission',Object.assign({},descriptor,{value:current}));
        const ui=__dbg.HOST.operationUI; window.__qaBriefingOriginal=ui.briefing; window.__qaBriefingCalls=0;
        ui.briefing=function(...args) { window.__qaBriefingCalls++; return window.__qaBriefingOriginal.apply(this,args); };
    }""")


def restore_mission_observer(pg):
    pg.evaluate('window.__qaRestoreMissionObserver(); __dbg.HOST.operationUI.briefing=window.__qaBriefingOriginal')


def test_failure_retry(pg):
    observe_mission_starts(pg)
    try:
        for key, reason, running in [('Enter', 'timeout', True), ('Space', 'damage', False)]:
            # 重试沿用原旋翼开关；第二次在地面经真实控件关停，单独覆盖Space误启旋风险。
            if not running and pg.evaluate('__dbg.S.running'):
                if pg.locator('#panel').evaluate('(node) => node.classList.contains("hide")'):
                    pg.locator('#btn-panel').click()
                pg.locator('#btn-start').click()
            assert pg.evaluate('__dbg.S.running') is running, key + ' 前置旋翼状态不符'
            pg.evaluate('(reason) => __dbg.failMission(reason)', reason)
            pg.wait_for_function("() => __dbg.S._mission.phase === 'failed' && !!document.querySelector('#res-retry')")
            assert pg.locator('#res-retry').evaluate('(node) => node.tagName === "BUTTON" && node.type === "button"')
            before = pg.evaluate('({running:__dbg.S.running,frozen:!!__dbg.S._mission.frozen,creations:window.__qaMissionCreations,briefings:window.__qaBriefingCalls})')
            assert before['frozen'], '失败结算前置状态必须冻结'
            count = pg.evaluate('window.__qaMissionCreations')
            presentations = pg.evaluate('window.__qaBriefingCalls')
            pg.locator('#res-retry').focus()
            pg.keyboard.press(key)
            pg.wait_for_function("() => __dbg.S._mission.phase === 'briefing' && __dbg.S._mission.levelId === '1-1'")
            assert pg.evaluate('window.__qaMissionCreations') == count + 1, key + ' 重复创建任务对象'
            assert pg.evaluate('window.__qaBriefingCalls') == presentations + 1, key + ' 重复重建任务简报'
            after = pg.evaluate('({running:__dbg.S.running,frozen:!!__dbg.S._mission.frozen,creations:window.__qaMissionCreations,briefings:window.__qaBriefingCalls})')
            assert after['running'] is before['running'], key + ' 额外翻转旋翼开关'
            assert not after['frozen'], key + ' 未解除结算冻结'
            print('PU03 ' + key + ' ' + json.dumps({'before': before, 'after': after}), flush=True)
            assert pg.locator('#res-retry').count() == 0
    finally:
        restore_mission_observer(pg)
    print('PU03 真实失败结算 Enter/Space 各重试一次、解除冻结并保持旋翼开关通过', flush=True)


def test_save_focus(pg):
    pg.locator('#btn-levelmap').click()
    pg.wait_for_function("() => __dbg.HOST.dialogs.top() === document.querySelector('#levelmap')")
    trigger = pg.locator('#levelmap .lm-sb-export')
    trigger.click()
    pg.wait_for_function("() => __dbg.HOST.dialogs.top() === document.querySelector('#save-modal')")
    assert pg.locator('#sm-text').input_value(), '真实导出入口应填入存档代码'
    assert_tab_boundary(pg, '#save-modal')
    pg.keyboard.press('Escape')
    pg.wait_for_function("() => __dbg.HOST.dialogs.top() === document.querySelector('#levelmap')")
    assert trigger.evaluate('(node) => document.activeElement === node'), '存档关闭后未返回导出入口'
    assert pg.evaluate('__dbg.HOST.uiSession.paused'), '关闭子模态不能越过地图恢复模拟'
    print('PU04 存档 Tab/Esc 返回真实调用入口通过', flush=True)


def test_mobile_controls():
    context = H.browser.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
    pg = context.new_page()
    errors = []
    pg.on('pageerror', lambda error: errors.append(str(error)))
    pg.on('console', lambda message: errors.append(message.text) if message.type == 'error' else None)
    try:
        load_fresh(pg)
        pg.locator('#ln-continue').tap()
        pg.wait_for_function("() => __dbg.S._mission && __dbg.S._mission.levelId === '1-1' && !__dbg.HOST.uiSession.paused")
        pg.locator('#btn-pause').tap()
        pg.wait_for_function('() => __dbg.HOST.uiSession.paused')
        pg.locator('#session-resume').tap()
        pg.wait_for_function('() => !__dbg.HOST.uiSession.paused')
        # app-play 小屏收起面板后，浮动启旋键必须走一次原生 click。
        pg.locator('#mf-start').tap()
        assert pg.evaluate('__dbg.S.running'), '触屏启旋未触发或兼容 click 导致二次翻转'
        pg.locator('#mf-start').tap()
        assert not pg.evaluate('__dbg.S.running'), '第二次触屏启旋应关停'
        # 原生Enter在keydown激活；持续按住后重复keydown不能再次翻转一次性动作。
        pg.locator('#mf-start').focus()
        pg.keyboard.down('Enter')
        try:
            assert pg.evaluate('__dbg.S.running'), '浮动启旋按钮的首次Enter未启动旋翼'
            for _ in range(3):
                pg.keyboard.down('Enter')
                assert pg.evaluate('__dbg.S.running'), '重复Enter触发了额外旋翼切换'
        finally:
            pg.keyboard.up('Enter')
        assert pg.evaluate('__dbg.S.running'), 'Enter释放不应再次切换旋翼'
        pg.keyboard.press('Enter')
        assert not pg.evaluate('__dbg.S.running'), '下一次独立Enter应关停旋翼'
        assert not errors, errors
        print('PU05 手机推荐、暂停/继续、单次触屏启旋及Enter重复保护通过', flush=True)
    finally:
        context.close()


def campaign_save(ids, stars):
    return {'schema_version': 3, 'levels': {level: {
        'stars': stars[level], 'bestGrade': 'S', 'bestScore': 4321, 'clears': 1, 'diff': 'standard'
    } for level in ids if stars.get(level, 0) > 0},
        'extraUnlocked': [], 'migratedFrom': None, 'allUnlocked': False, 'campaignIntel': {}}


def test_progress_recommendation(pg):
    load_fresh(pg)
    ids = pg.evaluate('__dbg.HOST.levels.ready().map(level => level.id)')
    partial = {ids[0]: 1}
    cleared = {level: 3 for level in ids}
    cleared[ids[1]] = 2
    perfect = {level: 3 for level in ids}
    for name, stars, expected, label in [
            ('有进度', partial, ids[1], '继续战役'),
            ('全通关待三星', cleared, ids[1], '准备三星挑战'),
            ('全三星', perfect, ids[0], '重返战区')]:
        # 仅准备复杂进度；推荐展示、解锁判断与进入任务均由页面真实入口执行。
        seed = campaign_save(ids, stars)
        pg.evaluate('(save) => localStorage.setItem("ah64_progress", JSON.stringify(save))', seed)
        pg.goto(H.BASE + '/?launch=1&nocine=1&nocut=1', wait_until='domcontentloaded')
        pg.wait_for_function(READY, timeout=90000)
        pg.wait_for_function("() => __dbg.S.app === 'menu' && !document.querySelector('#ln-continue').disabled")
        assert pg.evaluate('__dbg.progress.save_data') == seed
        assert pg.locator('#ln-continue').get_attribute('data-level') == expected, name
        assert expected in pg.locator('#ln-recommend-title').inner_text(), name
        assert label in pg.locator('#ln-continue').inner_text(), name
        assert pg.evaluate('(id) => __dbg.progress.isUnlocked(id)', expected), name + ' 推荐了锁定任务'
        before = pg.evaluate('localStorage.getItem("ah64_progress")')
        pg.locator('#ln-continue').click()
        pg.wait_for_function('(id) => __dbg.S._mission && __dbg.S._mission.levelId === id && __dbg.S._mission.phase === "briefing"', arg=expected)
        assert pg.evaluate('localStorage.getItem("ah64_progress")') == before, name + ' 推荐入口意外改写战果'
        assert pg.evaluate('__dbg.progress.save_data') == seed, name + ' 推荐入口意外修改进度'
    print('PU06 有进度、全通关待三星及全三星推荐真实进入正确任务通过', flush=True)


def test_storage_failure_recovery(pg):
    load_fresh(pg)
    ids = pg.evaluate('__dbg.HOST.levels.ready().map(level => level.id)')
    seed = campaign_save(ids, {ids[0]: 2})
    pg.locator('#ln-continue').click()
    pg.wait_for_function("() => __dbg.S._mission && __dbg.S._mission.phase === 'briefing'")
    pg.locator('#btn-levelmap').click()
    pg.wait_for_function("() => __dbg.HOST.dialogs.top() === document.querySelector('#levelmap')")
    disk_before = pg.evaluate('localStorage.getItem("ah64_progress")')
    # 浏览器真实Storage拒写：不替换progress实例，不绕开导入按钮或_persist错误处理。
    pg.evaluate("""() => {
        if (__dbg.progress.storage !== localStorage) throw Error('未使用浏览器存储');
        const descriptor=Object.getOwnPropertyDescriptor(Storage.prototype,'setItem');
        window.__qaRejectedWrites=0;
        window.__qaRestoreStorage=()=>Object.defineProperty(Storage.prototype,'setItem',descriptor);
        Object.defineProperty(Storage.prototype,'setItem',Object.assign({},descriptor,{value:function(key,value) {
            if (this===localStorage && key==='ah64_progress') {
                window.__qaRejectedWrites++; throw new DOMException('验收夹具拒写','QuotaExceededError');
            }
            return descriptor.value.call(this,key,value);
        }}));
    }""")
    try:
        pg.locator('#levelmap .lm-sb-import').click()
        pg.locator('#sm-text').fill(json.dumps(seed))
        pg.locator('#sm-btn-confirm').click()
        pg.wait_for_function("() => __dbg.HOST.dialogs.top() === document.querySelector('#levelmap')")
        assert pg.evaluate('window.__qaRejectedWrites') == 1, '未经过真实浏览器拒写路径'
        assert pg.evaluate('localStorage.getItem("ah64_progress")') == disk_before, '拒写后本地存档被改变'
        assert pg.evaluate('__dbg.progress.save_data') == seed, '拒写丢失会话内进度'
        status = pg.locator('#levelmap .lm-sb-status')
        assert status.get_attribute('data-state') == 'error'
        assert '写入失败' in status.inner_text() and '本次会话' in status.inner_text()
        assert '已保存' not in status.inner_text(), '拒写时错误宣称已保存'
        pg.locator('#levelmap .lm-sb-export').click()
        code = pg.locator('#sm-text').input_value()
        assert json.loads(base64.b64decode(code).decode('utf-8')) == seed, '拒写后导出未包含会话进度'
        with pg.expect_download() as download_event:
            pg.locator('#sm-btn-download').click()
        download = download_event.value
        assert download.failure() is None and download.suggested_filename.endswith('.json')
        assert json.loads(download.path().read_text(encoding='utf-8')) == seed, '下载备份与会话存档不一致'
        pg.keyboard.press('Escape')
        pg.wait_for_function("() => __dbg.HOST.dialogs.top() === document.querySelector('#levelmap')")
        pg.evaluate('window.__qaRestoreStorage()')
        # 原样导入刚取得的备份，证明恢复后同一份会话战果能够真正写盘。
        pg.locator('#levelmap .lm-sb-import').click()
        pg.locator('#sm-text').fill(code)
        pg.locator('#sm-btn-confirm').click()
        pg.wait_for_function("() => document.querySelector('#levelmap .lm-sb-status').dataset.state === 'saved'")
        assert '已保存' in status.inner_text()
        assert pg.evaluate('JSON.parse(localStorage.getItem("ah64_progress"))') == seed
        pg.goto(H.BASE + '/?launch=1&nocine=1&nocut=1', wait_until='domcontentloaded')
        pg.wait_for_function(READY, timeout=90000)
        assert pg.evaluate('__dbg.progress.save_data') == seed, '恢复保存后重新加载丢失战果'
        assert pg.locator('#ln-continue').get_attribute('data-level') == ids[1]
        pg.locator('#ln-continue').click()
        pg.locator('#btn-levelmap').click()
        pg.wait_for_function("() => document.querySelector('#levelmap .lm-sb-status').dataset.state === 'saved'")
        assert '已读取本地存档' in pg.locator('#levelmap .lm-sb-status').inner_text()
        pg.locator('#levelmap .lm-sb-export').click()
        assert json.loads(base64.b64decode(pg.locator('#sm-text').input_value()).decode('utf-8')) == seed
        pg.keyboard.press('Escape')
    finally:
        pg.evaluate('window.__qaRestoreStorage && window.__qaRestoreStorage()')
    print('PU07 浏览器拒写准确反馈、会话导出/下载、恢复保存与重载读取通过', flush=True)


def test_fpv_pause_mouse(pg):
    load_fresh(pg)
    pg.locator('#ln-continue').click()
    pg.wait_for_function("() => __dbg.S._mission && __dbg.S._mission.phase === 'briefing'")
    pg.locator('#btn-pause').focus()
    pg.keyboard.press('t')
    H.step_until(pg, "() => __dbg.FLY.state === 'hover' && __dbg.S._mission.phase === 'active'", 45)
    pg.keyboard.press('c')
    pg.wait_for_function('() => __dbg.fp.active')
    pg.wait_for_function('() => !!document.pointerLockElement || !__dbg.fp._plAcq')
    # 仅安排无指针锁定的备用输入环境；暂停、移动、继续全部走真实浏览器输入。
    pg.evaluate("""() => {
        window.__qaFpvUnlocked=!document.pointerLockElement;
        if (document.pointerLockElement) {
            const unlocked=()=>{
                if (document.pointerLockElement) return;
                window.__qaFpvUnlocked=true;
                document.removeEventListener('pointerlockchange',unlocked);
            };
            document.addEventListener('pointerlockchange',unlocked);
            document.exitPointerLock();
        }
    }""")
    pg.wait_for_function('() => window.__qaFpvUnlocked && __dbg.fp.active && !document.pointerLockElement')
    pg.mouse.move(1040, 710)
    assert pg.evaluate('__dbg.fp.cursor && __dbg.fp.cursor.on && Math.abs(__dbg.fp.cursor.x) > 0.12'), '暂停前未建立真实备用鼠标输入'
    H.step(pg, 0.1)
    # 键盘暂停保持光标在画布内，避免mouseleave代替暂停清理而让回归检查失效。
    pg.keyboard.press('Escape')
    pg.wait_for_function('() => __dbg.HOST.uiSession.paused')
    assert pg.evaluate('__dbg.fp.active && !document.pointerLockElement'), '暂停前置必须保持无指针锁定FPV'
    assert pg.evaluate('__dbg.fp.cursor && !__dbg.fp.cursor.on'), '暂停未释放原有备用瞄准输入'
    snapshot = '({time:__dbg.S.time,yaw:__dbg.fp.vYaw,pitch:__dbg.fp.vPitch,cursor:Object.assign({},__dbg.fp.cursor)})'
    paused = pg.evaluate(snapshot)
    pg.mouse.move(90, 710)
    pg.mouse.move(1170, 745)
    assert pg.evaluate(snapshot) == paused, '暂停期间真实鼠标移动污染了瞄准输入'
    assert H.step(pg, 1) == 0
    assert pg.evaluate(snapshot) == paused, '暂停期间FPV模拟仍在推进'
    pg.locator('#session-resume').click()
    pg.wait_for_function('() => !__dbg.HOST.uiSession.paused')
    assert pg.evaluate('__dbg.fp.active && !document.pointerLockElement && !__dbg.fp.cursor.on'), '恢复重新接通了暂停期间的备用鼠标输入'
    H.step(pg, 0.5)
    resumed = pg.evaluate(snapshot)
    assert resumed['time'] > paused['time'], '恢复后FPV时间未推进'
    assert resumed['yaw'] == paused['yaw'] and resumed['pitch'] == paused['pitch'], '暂停期间鼠标位置导致恢复后瞄准漂移'
    assert not resumed['cursor']['on']
    print('PU08 无指针锁定FPV暂停清除备用瞄准、鼠标移动隔离与恢复无漂移通过', flush=True)


def test_photo_and_next_shortcuts(pg):
    load_fresh(pg)
    pg.locator('#ln-show').click()
    pg.wait_for_function("() => __dbg.S.app === 'show' && !__dbg.HOST.uiSession.paused")
    if pg.locator('#panel').evaluate('(node) => node.classList.contains("hide")'):
        pg.locator('#btn-panel').click()
    pg.locator('#ptabs [data-tab="env"]').click()
    pg.locator('#photo-btn').click()
    pg.wait_for_function("() => __dbg.S._photo && document.body.classList.contains('photo-mode')")
    assert pg.locator('#photo-exit').is_visible(), '摄影模式入口未显示真实退出按钮'
    running = pg.evaluate('__dbg.S.running')
    pg.keyboard.press('Escape')
    pg.wait_for_function("() => !__dbg.S._photo && !document.body.classList.contains('photo-mode')")
    assert not pg.locator('#photo-exit').is_visible(), '摄影Escape后退出按钮仍然可见'
    assert pg.evaluate("!__dbg.HOST.uiSession.paused && document.querySelector('#pause-dialog').hidden && !__dbg.HOST.dialogs.top()"), '摄影Escape额外打开了暂停'
    assert pg.evaluate('__dbg.S.running') is running, '退出摄影额外翻转旋翼'

    load_fresh(pg)
    # 仅准备前置进度；从真实推荐进入非训练2-1，避免Esc被训练跳过路径消费。
    training = ['1-1', '1-2', '1-3', '1-4']
    seed = campaign_save(training, {level: 1 for level in training})
    pg.evaluate('(save) => localStorage.setItem("ah64_progress",JSON.stringify(save))', seed)
    pg.goto(H.BASE + '/?launch=1&nocine=1&nocut=1', wait_until='domcontentloaded')
    pg.wait_for_function(READY, timeout=90000)
    recommended = pg.locator('#ln-continue').get_attribute('data-level')
    assert recommended == '2-1', '四训练关完成后应推荐2-1，实际为 ' + str(recommended)
    pg.locator('#ln-continue').click()
    pg.wait_for_function("() => __dbg.S._mission && __dbg.S._mission.levelId === '2-1' && __dbg.S._mission.phase === 'briefing'")
    assert pg.evaluate("!/^train_/.test(__dbg.S._mission.variant) && !__dbg.S._train"), '快捷键前置不得处于训练路径'
    # 安排已确认目标、返回友军坪的复杂状态，仍由生产tick稳定归队并真实结算。
    pg.evaluate("""() => {
        const m=__dbg.S._mission,F=__dbg.FLY,d=m.deployment;
        if (!d) throw Error('非训练关缺少归队部署');
        F.state='hover';F.alt=14;__dbg.beginMission();
        if (m.phase!=='active') throw Error('PU09出动准备未通过实际离地门禁');
        __dbg.HOST.sortie.stop(); m.returning=true;
        F.x=d.home.x;F.z=d.home.z;F.state='ground';F.alt=0;F.userAlt=null;F.auto=false;F.pitch=0;F.roll=0;
    }""")
    H.step_until(pg, "() => __dbg.S._mission.phase === 'done' && !!document.querySelector('#res-next')", 6, chunk=0.2)
    assert pg.evaluate("__dbg.progress.last.next === '2-2' && __dbg.progress.isUnlocked('2-2') && __dbg.S._mission.frozen"), '2-1真实结算后未冻结或未提供已解锁的下一关2-2'
    observe_mission_starts(pg)
    snapshot = '({id:__dbg.S._mission.levelId,phase:__dbg.S._mission.phase,frozen:__dbg.S._mission.frozen,running:__dbg.S.running,creations:window.__qaMissionCreations,briefings:window.__qaBriefingCalls,hash:location.hash})'
    try:
        before = pg.evaluate(snapshot)
        pg.locator('#btn-pause').focus()
        pg.keyboard.press('Escape')
        pg.wait_for_function("() => __dbg.HOST.uiSession.paused && !document.querySelector('#pause-dialog').hidden")
        pg.locator('#session-resume').focus()
        pg.keyboard.press('n')
        assert pg.evaluate(snapshot) == before, '暂停内N创建任务或进入下一关'
        assert pg.evaluate("__dbg.HOST.dialogs.top() === document.querySelector('#pause-dialog')"), '暂停内N后焦点栈丢失暂停对话框'
        pg.locator('#session-help').click()
        pg.wait_for_function("() => __dbg.HOST.dialogs.top() === document.querySelector('#hint')")
        pg.locator('#hint-close').focus()
        pg.keyboard.press('Shift+n')
        assert pg.evaluate(snapshot) == before, '嵌套帮助对话框内N进入下一关'
        assert pg.evaluate("__dbg.HOST.uiSession.paused && __dbg.HOST.dialogs.top() === document.querySelector('#hint')"), '帮助内N意外关闭暂停或改变顶层对话框'
        pg.keyboard.press('Escape')
        pg.wait_for_function("() => __dbg.HOST.dialogs.top() === document.querySelector('#pause-dialog')")
        pg.keyboard.press('Escape')
        pg.wait_for_function('() => !__dbg.HOST.uiSession.paused && !__dbg.HOST.dialogs.top()')
        pg.keyboard.press('Shift+n')
        pg.wait_for_function("() => __dbg.S._mission.levelId === '2-2' && __dbg.S._mission.phase === 'briefing'")
        after = pg.evaluate(snapshot)
        assert after['creations'] == before['creations'] + 1, '恢复后N重复创建下一关任务'
        assert after['briefings'] == before['briefings'] + 1, '恢复后N重复呈现下一关简报'
        assert after['running'] is before['running'], '下一关N额外翻转旋翼'
        assert not after['frozen'], '下一关沿用旧结算冻结'
    finally:
        restore_mission_observer(pg)
    print('PU09 摄影Escape单次退出、暂停及嵌套帮助隔离N、恢复后N仅启动一次通过', flush=True)


def test_preview_reveal(pg):
    load_fresh(pg)
    pg.locator('#ln-play').click()
    pg.wait_for_function("() => __dbg.HOST.appMode.mapOpen")
    for width, height in [(390, 844), (667, 375)]:
        pg.set_viewport_size({'width': width, 'height': height})
        pg.locator('#levelmap [data-preview="5-5"]').click()
        pg.wait_for_function("""() => { const h=document.querySelector('.lm-preview-title'),r=h.getBoundingClientRect();
            return document.activeElement===h && r.top>=0 && r.bottom<=innerHeight; }""")
        assert '5-5' in pg.locator('.lm-preview').inner_text()
        pg.screenshot(path=H.output_path(f'pu10-preview-{width}x{height}.png'))
    pg.set_viewport_size({'width': 1280, 'height': 800})
    preview = pg.locator('#levelmap [data-preview="5-4"]')
    preview.scroll_into_view_if_needed()
    scroll = pg.locator('#levelmap').evaluate('(node) => node.scrollTop')
    preview.click()
    assert pg.locator('#levelmap').evaluate('(node) => node.scrollTop') == scroll, '桌面主动预览改变地图滚动'
    assert preview.evaluate('(node) => document.activeElement===node'), '桌面预览抢走按钮焦点'
    pg.locator('#levelmap .lm-close').focus()
    pg.keyboard.press('Control+Home')
    pg.wait_for_function("() => document.querySelector('#levelmap').scrollTop===0")
    pg.locator('#lm-search').focus()
    pg.mouse.move(600, 650)
    pg.mouse.wheel(0, 80)
    pg.wait_for_function("() => document.querySelector('#levelmap').scrollTop>0")
    scroll = pg.locator('#levelmap').evaluate('(node) => node.scrollTop')
    # 空白搜索触发真实input和原筛选路径，保持全部节点，避免内容收缩自然夹紧滚动。
    pg.keyboard.type(' ')
    assert pg.locator('#levelmap').evaluate('(node) => node.scrollTop') == scroll, '筛选重新定位了地图'
    assert pg.locator('#lm-search').evaluate('(node) => document.activeElement===node')
    print('PU10 双窄屏末章主动预览可见与焦点、桌面及筛选滚动保持通过', flush=True)


def test_copy_feedback(pg):
    pg.locator('#levelmap .lm-sb-export').click()
    pg.wait_for_function("() => __dbg.HOST.dialogs.top()===document.querySelector('#save-modal')")
    # 只替换浏览器边界依赖，生产onclick仍由真实click执行；完整恢复原属性描述符。
    pg.evaluate("""() => {
        const clip=Object.getOwnPropertyDescriptor(navigator,'clipboard');
        const command=Object.getOwnPropertyDescriptor(document,'execCommand');
        window.__qaRestoreCopy=()=>{
            if(clip) Object.defineProperty(navigator,'clipboard',clip); else delete navigator.clipboard;
            if(command) Object.defineProperty(document,'execCommand',command); else delete document.execCommand;
        };
    }""")
    try:
        for api, fallback, success in [('success', 'false', True), ('reject', 'false', False),
                                       ('reject', 'throw', False), ('reject', 'true', True),
                                       ('missing', 'false', False)]:
            pg.evaluate("""mode => {
                window.__qaCopyCalls={api:0,fallback:0};
                Object.defineProperty(navigator,'clipboard',{configurable:true,value:mode.api==='missing'?undefined:{
                    writeText(){window.__qaCopyCalls.api++;return mode.api==='success'?Promise.resolve():Promise.reject(Error('验收拒绝'));}
                }});
                Object.defineProperty(document,'execCommand',{configurable:true,value(){
                    window.__qaCopyCalls.fallback++; if(mode.fallback==='throw')throw Error('验收异常'); return mode.fallback==='true';
                }});
                document.querySelector('#toast').textContent='等待本次复制反馈';
            }""", {'api': api, 'fallback': fallback})
            pg.locator('#sm-btn-copy').click()
            pg.wait_for_function("() => document.querySelector('#toast').textContent!=='等待本次复制反馈'")
            result = pg.evaluate("""() => {const t=document.querySelector('#sm-text');return {
                message:document.querySelector('#toast').textContent,focused:document.activeElement===t,
                start:t.selectionStart,end:t.selectionEnd,length:t.value.length,calls:window.__qaCopyCalls};}""")
            assert ('已复制' in result['message']) is success, result
            assert ('手动复制' in result['message']) is not success, result
            assert result['calls']=={'api': 0 if api=='missing' else 1, 'fallback': 0 if api=='success' else 1}
            if not success:
                assert result['focused'] and result['start']==0 and result['end']==result['length']>0, result
    finally:
        pg.evaluate('window.__qaRestoreCopy()')
    pg.keyboard.press('Escape')
    print('PU11 真实复制点击的API成功、拒绝、回退false/异常/成功与选区保留通过', flush=True)


def orbit_targets(pg):
    return pg.evaluate("({theta:__dbg.orbit.tTheta,phi:__dbg.orbit.tPhi,dist:__dbg.orbit.tDist,target:__dbg.orbit.tTarget.toArray()})")


def test_knowledge_and_orbit_pause(pg):
    load_fresh(pg)
    pg.locator('#ln-show').click()
    pg.locator('#ptabs [data-tab="know"]').click()
    pg.locator('#know-list .kcard').first.click()
    pg.wait_for_function('() => __dbg.HOST.appMode.know===0 && !!__dbg.orbit.fly')
    pg.locator('#btn-pause').click()
    pg.wait_for_function('() => __dbg.HOST.uiSession.paused')
    snapshot = "({know:__dbg.HOST.appMode.know,explode:document.querySelector('#explode').value,orbit:[__dbg.orbit.tTheta,__dbg.orbit.tPhi,__dbg.orbit.tDist,...__dbg.orbit.tTarget.toArray()]})"
    before = pg.evaluate(snapshot)
    pg.locator('#session-quality').focus()
    pg.keyboard.press('Home')
    pg.keyboard.press('ArrowDown')
    pg.keyboard.press('ArrowLeft')
    pg.keyboard.press('ArrowRight')
    assert pg.evaluate(snapshot)==before, '暂停画质select的原生方向键穿透到知识导航'
    assert pg.locator('#session-quality').input_value()!='auto', '画质select原生键盘选择未工作'
    pg.locator('#session-resume').click()
    pg.wait_for_function('() => !__dbg.HOST.uiSession.paused')
    pg.keyboard.press('ArrowRight')
    pg.wait_for_function('() => __dbg.HOST.appMode.know===1')
    # 知识聚焦尚在飞行时，真实返回菜单必须接管动画和菜单目标。
    assert pg.evaluate('!!__dbg.orbit.fly')
    pg.locator('#btn-home').click()
    pg.wait_for_function("() => __dbg.S.app==='menu' && !__dbg.orbit.fly && __dbg.orbit.tDist===40 && __dbg.orbit.auto")
    pg.locator('#ln-show').click()
    pg.locator('#ptabs [data-tab="fly"]').click()
    # 画布右下区域避让控制面板；mousedown产生真实pointer capture。
    pg.mouse.move(700, 500)
    pg.mouse.down()
    try:
        pg.wait_for_function('() => __dbg.orbit._ptr.size===1')
        pointer = pg.evaluate('Array.from(__dbg.orbit._ptr.keys())[0]')
        assert pg.locator('#gl').evaluate('(node,id)=>node.hasPointerCapture(id)', pointer)
        pg.keyboard.press('Escape')
        pg.wait_for_function('() => __dbg.HOST.uiSession.paused')
        assert pg.evaluate('__dbg.orbit._ptr.size===0 && __dbg.orbit._last===null && __dbg.orbit._pinch===0')
        assert not pg.locator('#gl').evaluate('(node,id)=>node.hasPointerCapture(id)', pointer)
        paused = orbit_targets(pg)
        pg.mouse.move(1160, 730)
        pg.mouse.wheel(0, 120)
        assert orbit_targets(pg)==paused, '暂停期间鼠标或滚轮积累了Orbit目标'
    finally:
        pg.mouse.up()
    pg.locator('#session-resume').click()
    pg.wait_for_function('() => !__dbg.HOST.uiSession.paused')
    resumed = orbit_targets(pg)
    pg.mouse.move(700, 500)
    assert orbit_targets(pg)==resumed, '恢复后的未按下移动重新接通旧拖拽'
    pg.mouse.down()
    try:
        pg.mouse.move(770, 525, steps=3)
        assert orbit_targets(pg)!=resumed, '恢复后新手势无法拖拽'
    finally:
        pg.mouse.up()
    print('PU12 知识暂停导航隔离、原生select、恢复翻页、菜单接管与Orbit捕获释放通过', flush=True)


def test_narrow_keycard():
    context = H.browser.new_context(viewport={'width': 320, 'height': 568}, has_touch=False)
    pg = context.new_page()
    errors = []
    pg.on('pageerror', lambda error: errors.append(str(error)))
    pg.on('console', lambda message: errors.append(message.text) if message.type=='error' else None)
    try:
        for width, height, close in [(320, 568, 'button'), (667, 375, 'Enter')]:
            pg.set_viewport_size({'width': width, 'height': height})
            pg.goto(H.BASE+'/?launch=1&nocine=1&keycard=1', wait_until='domcontentloaded')
            pg.wait_for_function(READY, timeout=90000)
            assert pg.evaluate("matchMedia('(pointer:fine)').matches")
            pg.evaluate("""() => {localStorage.removeItem('ah64_keycard');
                for(const id of ['1-1','1-2','1-3','1-4'])__dbg.progress.record(id,'B',0,{},'standard');}""")
            pg.locator('#ln-play').click()
            pg.locator('#levelmap button.lm-lv[data-level="2-1"]').click()
            pg.wait_for_function("() => __dbg.HOST.keycardOpen() && document.querySelector('#keycard').classList.contains('show')")
            pg.wait_for_function("() => Number(getComputedStyle(document.querySelector('#keycard')).opacity)>=0.99")
            assert pg.evaluate("__dbg.mission.levelId==='2-1' && __dbg.HOST.cutsceneState.state().step==='tour'")
            assert pg.evaluate("""() => {const title=document.querySelector('#keycard .kc-k'),r=title.getBoundingClientRect();
                return title.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));}"""), '导览覆盖键位卡标题'
            # 首轮长读超过2-1完整目标导览时长；真实rAF独立于__dbg.step。
            reading = pg.evaluate("""(readMs) => new Promise(resolve => {
                const snapshot=()=>({cut:__dbg.HOST.cutsceneState.state(),
                    camera:[__dbg.orbit.tTheta,__dbg.orbit.tPhi,__dbg.orbit.tDist,...__dbg.orbit.tTarget.toArray()]});
                const before=snapshot(),start=performance.now();let frames=0;
                function sample(){frames++;const elapsedMs=performance.now()-start;
                    if(frames>=20 && elapsedMs>=readMs)
                    resolve({before,after:snapshot(),frames,elapsedMs});else requestAnimationFrame(sample);}
                requestAnimationFrame(sample);
            })""", 24000 if width==320 else 3000)
            assert reading['before']==reading['after'], reading
            print(f'PU13 {width}x{height} 实际阅读 {reading["elapsedMs"]:.0f}ms / {reading["frames"]} rAF帧，导览时间与镜头目标冻结', flush=True)
            # 修饰键本身也不得落入cutscene默认跳过分支；Shift+Tab保留卡内焦点环绕。
            cut_before = pg.evaluate('__dbg.HOST.cutsceneState.state()')
            for key in ['Shift', 'Control', 'Alt', 'Meta']:
                pg.keyboard.press(key)
                assert pg.evaluate('__dbg.HOST.keycardOpen()'), key+'误关闭键位卡'
                assert pg.evaluate('__dbg.HOST.cutsceneState.state()')==cut_before, key+'穿透并改变导览'
            pg.locator('#keycard .kc-box').focus()
            for target in ['.kc-dismiss', '.kc-box']:
                pg.keyboard.press('Shift+Tab')
                assert pg.locator('#keycard '+target).evaluate('(node) => document.activeElement===node'), 'Shift+Tab未在卡内环绕'
                assert pg.evaluate('__dbg.HOST.keycardOpen()')
                assert pg.evaluate('__dbg.HOST.cutsceneState.state()')==cut_before, 'Shift+Tab穿透并跳过导览'
            assert not pg.locator('#briefing-modal').is_visible(), '长读期间导览进入任务确认'
            assert pg.evaluate("""() => {const b=document.querySelector('#keycard .kc-box'),r=b.getBoundingClientRect();
                return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight
                    && b.scrollWidth<=b.clientWidth+1 && document.documentElement.scrollWidth<=innerWidth;}"""), '首次键位卡横向溢出'
            pg.screenshot(path=H.output_path(f'pu13-keycard-{width}x{height}-top.png'))
            pg.keyboard.press('PageDown')
            pg.wait_for_function("() => document.querySelector('#keycard .kc-box').scrollTop>0")
            pg.keyboard.press('End')
            pg.wait_for_function("() => {const b=document.querySelector('#keycard .kc-box');return b.scrollTop+b.clientHeight>=b.scrollHeight-2;}")
            pg.screenshot(path=H.output_path(f'pu13-keycard-{width}x{height}-bottom.png'))
            assert pg.evaluate("""() => {const b=document.querySelector('#keycard .kc-dismiss'),r=b.getBoundingClientRect();
                return b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));}"""), '导览覆盖键位卡关闭按钮'
            for key in ['ArrowDown', 'ArrowUp', 'PageUp', 'End', 'Space', 'Home']:
                pg.keyboard.press(key)
                assert pg.evaluate('__dbg.HOST.keycardOpen()'), key+'误关闭阅读卡'
            assert not pg.evaluate('__dbg.S.running'), '阅读按键透传到旋翼'
            if close=='button':
                pg.locator('#keycard .kc-dismiss').click()
            else:
                pg.keyboard.press('Enter')
            pg.wait_for_function('() => !__dbg.HOST.keycardOpen()')
            assert not pg.evaluate('__dbg.S.running'), '关闭键位卡的输入透传到旋翼'
            pg.wait_for_function('(before) => __dbg.HOST.cutsceneState.state().t>before', arg=reading['after']['cut']['t'])
            assert pg.evaluate("__dbg.HOST.cutsceneState.state().step==='tour'"), '关闭后未恢复真实导览'
            pg.locator('#btn-tour-skip').click()
            pg.wait_for_function('() => !__dbg.HOST.cutsceneState.isOn()')
            # 只准备再次显示卡片，关闭与重复keydown均由真实键盘产生。
            pg.evaluate("__dbg.HOST.releaseGameplayInput(); __dbg.HOST.showKeycard('1-1',true)")
            pg.wait_for_function('() => __dbg.HOST.keycardOpen()')
            pg.keyboard.down('g')
            try:
                pg.wait_for_function('() => !__dbg.HOST.keycardOpen()')
                assert not pg.evaluate('__dbg.rig.gunOn'), '关闭键位卡的G首次按下开火'
                for _ in range(2):
                    pg.keyboard.down('g')
                    assert not pg.evaluate('__dbg.rig.gunOn'), '关闭键位卡的G重复按下穿透开火'
            finally:
                pg.keyboard.up('g')
            assert not pg.evaluate('__dbg.rig.gunOn'), '关闭卡片的整次G按压释放前后应保持停火'
            pg.keyboard.down('g')
            try:
                assert pg.evaluate('__dbg.rig.gunOn'), '松开后的新G按压未恢复武器输入'
            finally:
                pg.keyboard.up('g')
            assert not pg.evaluate('__dbg.rig.gunOn'), '新G按压释放后未停火'
        assert not errors, errors
        print('PU13 双窄屏2-1真实导览键位卡命中、长读rAF冻结及恢复、布局留图与整次G按压隔离通过', flush=True)
    finally:
        context.close()


def run(pg):
    test_workspace(pg)
    test_map_difficulty_radio_keyboard(pg)
    test_show_tabs_keyboard_and_mode_changes(pg)
    test_pause_and_settings(pg)
    test_failure_retry(pg)
    test_save_focus(pg)
    test_mobile_controls()
    test_progress_recommendation(pg)
    test_storage_failure_recovery(pg)
    test_fpv_pause_mouse(pg)
    test_photo_and_next_shortcuts(pg)
    test_preview_reveal(pg)
    test_copy_feedback(pg)
    test_knowledge_and_orbit_pause(pg)
    test_narrow_keycard()


if __name__ == '__main__':
    H.guarded_main(run, hard_timeout=300)
