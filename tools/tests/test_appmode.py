# -*- coding: utf-8 -*-
# test_appmode.py — P1（2026-10-13）：主菜单 / 展示 / 游戏 模式隔离
#   M0 默认自动化入口（webdriver）= legacy all：无主菜单，面板全部分节可见（既有测试零改动的前提）
#   M1 ?launch=1 → 主菜单：入口卡可见，面板/HUD 隐藏；菜单期间 T/空格 不驱动机体
#   M2 按 1 → 展示：#show，S.mode=show，五个分页互斥显示分节；游戏 HUD（分数/RWR）隐藏
#   M3 知识页：点卡片 → 解说牌出现、镜头目标移向部件
#   M4 ⌂ → 主菜单；点「游戏」→ #play，S.mode=mission 且战役地图打开（P2：选关后才下发简报）；展示专属分节隐藏
#   M5 游戏中返回主菜单 → 任务被清理（S.mode=show、无任务残留）；#show 直达
import json
from pathlib import Path
import pw_harness as H


def vis(pg, sel):
    return pg.evaluate("(s) => { const e = document.querySelector(s); if (!e) return null;"
                       " const r = e.getBoundingClientRect(); return getComputedStyle(e).display !== 'none' && r.width > 0 && r.height > 0; }", sel)


def run(pg):
    pg.wait_for_function("() => !!(window.__dbg && __dbg.apache && __dbg.step)", timeout=90000)
    # M0
    m0 = pg.evaluate("[document.body.className, getComputedStyle(document.getElementById('launcher')).display,"
                     " [...document.querySelectorAll('#panel .sec')].filter(s => getComputedStyle(s).display !== 'none').length]")
    assert 'app-all' in m0[0] and m0[1] == 'none', m0
    assert m0[2] == pg.evaluate("document.querySelectorAll('#panel .sec').length"), m0
    print('M0 ok', m0)

    # M1
    pg.goto(H.BASE + '/?launch=1&nocine=1&nocut=1', wait_until='domcontentloaded')
    pg.wait_for_function("() => !!(window.__dbg && __dbg.apache && __dbg.step)", timeout=90000)
    H.step(pg, 1)
    assert 'app-menu' in pg.evaluate("document.body.className")
    assert vis(pg, '#ln-show') and vis(pg, '#ln-play') and not vis(pg, '#panel') and not vis(pg, '#hud')
    pg.keyboard.press('t'); pg.keyboard.press(' '); H.step(pg, 0.5)
    st = pg.evaluate("[__dbg.S.running, __dbg.FLY.state]")
    assert st == [False, 'ground'], st
    print('M1 ok')

    # M2
    pg.keyboard.press('1'); H.step(pg, 0.5)
    r = pg.evaluate("[document.body.className, location.hash, __dbg.S.mode]")
    assert 'app-show' in r[0] and r[1] == '#show' and r[2] == 'show', r
    seen = {}
    for tab in ['fly', 'body', 'env', 'arm', 'know']:
        pg.click('#ptabs [data-tab="%s"]' % tab)
        ids = pg.evaluate("[...document.querySelectorAll('#panel .sec')].filter(s => getComputedStyle(s).display !== 'none')"
                          ".map(s => s.querySelector('h3').textContent)")
        assert ids, tab
        seen[tab] = ids
    assert '模式' not in sum(seen.values(), []), seen
    assert seen['arm'] == ['挂载与武备', '练习靶场'], seen
    assert not vis(pg, '#hud-score') and not vis(pg, '#hud-rwr') and vis(pg, '#hud-rpm')
    print('M2 ok', seen)

    # M3
    pg.click('#ptabs [data-tab="know"]')
    t0 = pg.evaluate("__dbg.orbit.target.toArray()")
    pg.click('#know-list .kcard[data-k="0"]'); H.step(pg, 1.5)
    k = pg.evaluate("[getComputedStyle(document.getElementById('label-info')).display, document.querySelector('#label-info b').textContent, __dbg.orbit.target.toArray()]")
    assert k[0] == 'block' and 'APG-78' in k[1], k
    assert abs(k[2][1] - t0[1]) > 0.5, (t0, k[2])   # 雷达在桅顶：目标点明显抬高
    print('M3 ok', k)

    # M4
    pg.click('#btn-home'); H.step(pg, 0.5)
    assert 'app-menu' in pg.evaluate("document.body.className") and pg.evaluate("location.hash") == ''
    assert pg.evaluate("getComputedStyle(document.getElementById('label-info')).display") == 'none'
    pg.click('#ln-play'); H.step(pg, 0.5)
    r = pg.evaluate("[document.body.className, location.hash, __dbg.S.mode, document.getElementById('levelmap').classList.contains('show')]")
    assert 'app-play' in r[0] and r[1] == '#play' and r[2] == 'mission' and r[3], r
    pg.click('#levelmap .lm-close'); H.step(pg, 0.2)
    assert not vis(pg, '#specs') and not vis(pg, '#ptabs') and vis(pg, '#mode-row') and not vis(pg, '#scheme-row')
    assert not vis(pg, '#mode-row [data-mode="show"]')
    print('M4 ok')

    # M5
    pg.click('#btn-home'); H.step(pg, 0.5)
    r = pg.evaluate("[__dbg.S.mode, !!__dbg.mission]")
    assert r == ['show', False], r
    pg.evaluate("location.hash = '#show'"); H.step(pg, 0.5)
    assert 'app-show' in pg.evaluate("document.body.className")
    print('M5 ok')

    # M6：真实游戏任务的窄屏顶部必须可读、按钮可点，不能只检查canvas尺寸。
    mobile = H.browser.new_context(viewport={'width':390,'height':844}, has_touch=True, is_mobile=True)
    metrics = []
    try:
        mp = mobile.new_page()
        mp.goto(H.BASE + '/?launch=1&nocine=1&nocut=1#play/1-1', wait_until='domcontentloaded')
        mp.wait_for_function("() => !!(window.__dbg && __dbg.apache && __dbg.S._mission)", timeout=90000)
        mp.evaluate("__dbg.S._guide=0; __dbg.S._qManual=true; document.querySelector('#hint-close')?.click(); document.activeElement?.blur()")
        mp.keyboard.press('t')
        H.step_until(mp, "() => __dbg.FLY.state==='hover' && __dbg.S._mission.phase==='active'", 35, chunk=.5)
        for width,height in [(390,844),(320,844),(600,844),(844,390)]:
            mp.set_viewport_size({'width':width,'height':height})
            # 等真实布局连续两帧，而不是依赖截图排队期间的偶然重排。
            mp.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
            for panel_open in [True,False]:
                if mp.evaluate("!document.querySelector('#panel').classList.contains('hide')") != panel_open:
                    mp.locator('#btn-panel').click()
                if panel_open:
                    mp.wait_for_function("() => {const r=document.querySelector('#panel').getBoundingClientRect();return r.x>=0&&Math.abs(r.right-(innerWidth-12))<.5}",timeout=5000)
                else:
                    mp.wait_for_function("() => document.querySelector('#mission').getBoundingClientRect().width>0 && document.querySelector('#panel').getBoundingClientRect().x>=innerWidth",timeout=5000)
                state = mp.evaluate("""() => {
                  const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom}};
                  const top=document.querySelector('#top'),hud=document.querySelector('#hud');
                  const items=[...hud.children].filter(e=>getComputedStyle(e).display!=='none').map(e=>({text:e.textContent,box:rect(e)}));
                  const buttons=[...document.querySelectorAll('#top-right button')].filter(e=>getComputedStyle(e).display!=='none').map(e=>{
                    const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
                    return {id:e.id,box:rect(e),hit:!!hit&&(hit===e||e.contains(hit))};
                  });
                  return {width:innerWidth,height:innerHeight,top:rect(top),brand:rect(document.querySelector('#brand')),hud:rect(hud),items,buttons,
                    panelOpen:!document.querySelector('#panel').classList.contains('hide'),panel:rect(document.querySelector('#panel')),
                    mission:rect(document.querySelector('#mission')),guide:rect(document.querySelector('#guide')),
                    guideText:document.querySelector('#guide').textContent,fire:rect(document.querySelector('#mfire'))};
                }""")
                metrics.append(state)
                Path(H.output_path('mobile-top-layout-metrics.json')).write_text(json.dumps(metrics,ensure_ascii=False,indent=2),encoding='utf-8')
                mp.screenshot(path=H.output_path('mobile-top-%d-%s.jpg' % (width,'panel' if panel_open else 'flight')),quality=90)
                assert state['brand']['y']<=20 and state['top']['bottom']<=116, ('M6: 顶部被挤成纵列',state)
                assert state['hud']['height']<=56 and len(state['items'])>=8, ('M6: 遥测被隐藏或纵向挤压',state)
                assert all('%%' not in i['text'] for i in state['items']), ('M6: 遥测百分号重复',state)
                assert all(i['box']['height']<=16 and i['box']['x']>=0 and i['box']['right']<=width for i in state['items']), ('M6: 遥测换行或越界',state)
                assert len(state['buttons'])>=5 and all(b['hit'] and b['box']['x']>=0 and b['box']['right']<=width for b in state['buttons']), ('M6: 顶部按钮被遮挡或越界',state)
                overlay=state['panel'] if panel_open else state['mission']
                assert overlay['y']>=state['top']['bottom']+(6 if width<=600 else 0), ('M6: 面板覆盖顶部读数',state)
                if not panel_open:
                    assert '第 3 步' in state['guideText'], ('M6: 真实训练教练提示未出现',state)
                    assert state['guide']['width']>=(width-25 if height>520 else 320) and state['guide']['height']<=100, ('M6: 长教练提示被挤成纵列',state)
                    assert state['guide']['y']>=state['top']['bottom']+8 and state['guide']['bottom']<=state['fire']['y']-6, ('M6: 教练提示遮挡顶部或操作键',state)
                    a,b=state['guide'],state['mission']
                    assert not (a['x']<b['right'] and b['x']<a['right'] and a['y']<b['bottom'] and b['y']<a['bottom']), ('M6: 教练提示与任务卡重叠',state)
        print('M6 窄屏游戏HUD/按钮/面板避让 OK:',len(metrics),'组布局')
    finally:
        mobile.close()


H.guarded_main(run, hard_timeout=200)
