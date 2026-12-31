# -*- coding: utf-8 -*-
"""WP2 界面缺口与交互保护（2026-12-31）：换关二次确认、fp-tip 重绑刷新、无尽阵亡再战、
简报返回地图、触屏 44px 命中区。"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H

READY = "() => !!(window.__dbg && __dbg.apache && __dbg.rig && __dbg.step && __dbg.HOST.uiSession)"


def run(pg):
    pg.goto(H.BASE + '/?launch=1&nocine=1&nocut=1', wait_until='domcontentloaded')
    pg.wait_for_function(READY, timeout=90000)
    pg.evaluate("localStorage.removeItem('ah64_progress'); localStorage.removeItem('ah64_campaign')")
    pg.reload(wait_until='domcontentloaded')
    pg.wait_for_function(READY, timeout=90000)
    pg.wait_for_function("() => __dbg.S.app === 'menu' && !document.querySelector('#ln-continue').disabled")
    pg.evaluate("document.querySelector('#hint-close')?.click()")

    # ---- 简报阶段「返回战役地图」 ----
    pg.locator('#ln-continue').click()
    pg.wait_for_function("() => __dbg.S._mission && __dbg.S._mission.levelId === '1-1' && __dbg.S._mission.phase === 'briefing'")
    pg.wait_for_function("() => { const b = document.getElementById('btn-mission-map'); return b && getComputedStyle(b).display !== 'none'; }")
    pg.locator('#btn-mission-map').click()
    pg.wait_for_function("() => document.querySelector('#levelmap').classList.contains('show')")
    assert pg.evaluate("__dbg.S._mission.phase") == 'briefing', '返回地图不应丢弃简报态任务'
    pg.locator('#levelmap .lm-close').click()
    pg.wait_for_function("() => !document.querySelector('#levelmap').classList.contains('show')")
    print('WP2-6 简报返回战役地图 OK', flush=True)

    # ---- 任务进行中地图换关两段式确认 ----
    pg.evaluate("__dbg.progress.record('1-1', 'B', 0, {}, 'standard')")
    assert pg.evaluate("__dbg.progress.isUnlocked('2-1')")
    pg.locator('#btn-pause').focus()
    pg.keyboard.press('t')
    H.step_until(pg, "() => __dbg.FLY.state === 'hover' && __dbg.S._mission.phase === 'active'", 45, chunk=1)
    # 起飞后控制面板自动收起；经真实顶栏按钮重新展开再点「战役地图」
    if pg.locator('#panel').evaluate('n => n.classList.contains("hide")'):
        pg.locator('#btn-panel').click()
        pg.wait_for_function("() => !document.querySelector('#panel').classList.contains('hide')")
    pg.locator('#btn-levelmap').click()
    pg.wait_for_function("() => document.querySelector('#levelmap').classList.contains('show')")
    before = pg.evaluate("({id: __dbg.S._mission.levelId, phase: __dbg.S._mission.phase})")
    target = pg.locator('#levelmap .lm-lv[data-level="2-1"]')
    target.click()
    first = pg.evaluate("""() => ({id: __dbg.S._mission.levelId, phase: __dbg.S._mission.phase,
        open: document.querySelector('#levelmap').classList.contains('show'),
        armed: document.querySelector('#levelmap .lm-lv[data-level="2-1"]').classList.contains('session-confirm'),
        text: document.querySelector('#levelmap .lm-lv[data-level="2-1"]').textContent})""")
    assert (first['id'], first['phase']) == (before['id'], before['phase']), ('第一次点击不得切关', before, first)
    assert first['open'] and first['armed'] and '确认放弃本局' in first['text'], first
    target.click()
    pg.wait_for_function("() => __dbg.S._mission.levelId === '2-1' && __dbg.S._mission.phase === 'briefing'")
    assert not pg.evaluate("document.querySelector('#levelmap').classList.contains('show')"), '确认后地图应关闭'
    print('WP2-1 地图换关二次确认 OK', flush=True)

    # ---- 简报中直接切关不需确认（无战果可丢） ----
    if pg.locator('#panel').evaluate('n => n.classList.contains("hide")'):
        pg.locator('#btn-panel').click()
        pg.wait_for_function("() => !document.querySelector('#panel').classList.contains('hide')")
    pg.locator('#btn-levelmap').click()
    pg.wait_for_function("() => document.querySelector('#levelmap').classList.contains('show')")
    pg.locator('#levelmap .lm-lv[data-level="1-1"]').click()
    pg.wait_for_function("() => __dbg.S._mission.levelId === '1-1' && __dbg.S._mission.phase === 'briefing'")
    print('WP2-1 简报直切不拦截 OK', flush=True)

    # ---- 无尽阵亡结算卡「再战无尽 / 战役地图」 ----
    pg.evaluate("__dbg.startMission('endless')")
    pg.wait_for_function("() => __dbg.S._mission.variant === 'endless' && __dbg.S._mission.phase === 'briefing'")
    pg.evaluate("__dbg.FLY.state = 'hover'; __dbg.FLY.alt = 20; __dbg.beginMission()")
    pg.wait_for_function("() => __dbg.S._mission.phase === 'active'")
    pg.evaluate("__dbg.failMission('damage')")
    pg.wait_for_function("() => __dbg.S._mission.phase === 'failed' && !!document.querySelector('#mission-body .mact #res-endless')")
    labels = pg.evaluate("[...document.querySelectorAll('#mission-body .mact .chip')].map(b => [b.id, b.textContent])")
    assert labels == [['res-endless', '再战无尽'], ['res-map', '战役地图']], labels
    pg.locator('#mission-body .mact #res-endless').click()
    pg.wait_for_function("() => __dbg.S._mission.phase === 'briefing' && __dbg.S._mission.variant === 'endless'")
    assert not pg.locator('#mission-body .mact').count(), '再战后旧操作条应移除'
    print('WP2-4 无尽阵亡再战 OK', flush=True)

    # ---- fp-tip 随键位重绑刷新 ----
    if pg.locator('#panel').evaluate('(n) => n.classList.contains("hide")'):
        pg.locator('#btn-panel').click()
    pg.locator('#keybind-list [data-keybinding=hellfire]').scroll_into_view_if_needed()
    pg.locator('#keybind-list [data-keybinding=hellfire]').click()
    pg.keyboard.press('m')
    H.step(pg, 0.05)
    tip_hf = pg.evaluate("document.querySelector('#fp-tip [data-kb-help=hellfire]').textContent")
    assert tip_hf == 'M', ('fp-tip 未随重绑刷新', tip_hf)
    pg.evaluate("document.querySelector('#btn-keybind-reset').click()")
    H.step(pg, 0.05)
    assert pg.evaluate("document.querySelector('#fp-tip [data-kb-help=hellfire]').textContent") == 'F'
    tip = pg.evaluate("document.getElementById('fp-tip').textContent")
    for kw in ['W/S', 'A/D', 'R/Q', 'Z/E', '左键', '右键', 'F 地狱火', 'C 退出']:
        assert kw in tip, ('fp-tip 文本漂移', kw, tip)
    print('WP2-2 fp-tip 重绑刷新 OK', flush=True)

    # ---- 画质「极致」档：可见 chip / 暂停页 select / 提示口径一致 ----
    # play 面板只平铺 play 标签；切到展示模式，可见画质 chips 走真实点击
    pg.evaluate("__dbg.HOST.appMode.set('show')")
    pg.wait_for_function("() => __dbg.S.app === 'show' && __dbg.HOST.appMode.mode === 'show'")
    if pg.locator('#panel').evaluate('n => n.classList.contains("hide")'):
        pg.locator('#btn-panel').click()
        pg.wait_for_function("() => !document.querySelector('#panel').classList.contains('hide')")
    pg.locator('#ptabs [data-tab="env"]').click()
    chip = pg.locator('#qual-row .chip[data-q="2"]')
    chip.scroll_into_view_if_needed()
    chip.click()
    pg.wait_for_function("() => __dbg.S.quality === 2 && __dbg.S._qManual")
    q2 = pg.evaluate("""() => ({hint: document.getElementById('qual-hint').textContent,
        on: [...document.querySelectorAll('#qual-row .chip.on')].map(c => c.dataset.q),
        sel: document.getElementById('sel-quality').value})""")
    assert q2['on'] == ['2'] and q2['sel'] == '2', q2
    assert '极致' in q2['hint'], q2
    pg.locator('#btn-pause').click()
    pg.wait_for_function("() => __dbg.HOST.uiSession.paused")
    assert pg.locator('#session-quality').input_value() == '2', '暂停页画质 select 未同步极致档'
    opts = pg.locator('#session-quality option').evaluate_all('nodes => nodes.map(n => n.value)')
    assert opts == ['auto', '0.75', '1', '1.5', '2'], opts
    pg.locator('#session-quality').select_option('1.5')
    assert pg.evaluate('__dbg.S.quality') == 1.5
    pg.locator('#session-resume').click()
    pg.wait_for_function("() => !__dbg.HOST.uiSession.paused")
    print('WP2-5 画质极致档 OK', q2, flush=True)

    # ---- 触屏 44px 命中区 ----
    ctx = H.browser.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
    mp = ctx.new_page()
    try:
        mp.goto(H.BASE + '/?launch=1&nocine=1&nocut=1#play', wait_until='domcontentloaded')
        mp.wait_for_function("() => !!(window.__dbg && __dbg.apache && document.getElementById('btn-tour'))", timeout=90000)
        mp.evaluate("document.querySelector('#hint-close')?.click(); document.querySelector('#levelmap .lm-close')?.click()")
        mp.wait_for_timeout(400)
        rects = mp.evaluate("""() => [...document.querySelectorAll('#top-right > button')].filter(e => {
            const s = getComputedStyle(e); return s.display !== 'none' && e.getBoundingClientRect().width > 0;
          }).map(e => { const r = e.getBoundingClientRect(); return [e.id, r.width, r.height, r.left, r.right]; })""")
        assert len(rects) >= 5, rects
        for rid, w, h, left, right in rects:
            assert w >= 44 and h >= 44, ('顶栏图标不足 44px', rid, w, h)
            assert left >= 0 and right <= 390.5, ('顶栏图标越界', rid, left, right)
        assert mp.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), '顶栏横向溢出'
        # 图鉴关闭按钮在触屏上下文达到 44px
        mp.evaluate("__dbg.HOST.armory.open()")
        mp.wait_for_function("() => document.getElementById('armory')?.classList.contains('on')", timeout=5000)
        ax = mp.evaluate("(() => { const r = document.querySelector('#armory .arm-x').getBoundingClientRect(); return [r.width, r.height]; })()")
        assert ax[0] >= 44 and ax[1] >= 44, ('图鉴关闭按钮不足 44px', ax)
        print('WP2-3 触屏 44px OK', rects[:3], 'arm-x', ax, flush=True)
    finally:
        ctx.close()
    print('WP2 UI upgrade 全部通过', flush=True)


if __name__ == '__main__':
    H.guarded_main(run, hard_timeout=300)
