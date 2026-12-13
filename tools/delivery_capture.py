# -*- coding: utf-8 -*-
"""交付截图与真实帧采样；先构建并启动 dist 服务，使用 APACHE_TEST_PORT/OUT。"""
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent / 'tests'))
import pw_harness as H

READY = '() => !!(window.__dbg && __dbg.apache && __dbg.HOST.keyBindings)'


def ready(pg):
    pg.wait_for_function(READY, timeout=90000)
    pg.wait_for_function("() => Number(getComputedStyle(document.getElementById('loading')).opacity) < .01", timeout=15000)
    pg.evaluate("__dbg.audio.enabled=false; __dbg.S._qManual=true; __dbg.S._guide=0")


def sample(pg, name):
    # 切换画质/首次加载会编译着色器；保留冷采样，另测预热后的持续帧率。
    pg.wait_for_timeout(2000)
    value = pg.evaluate('''() => new Promise(resolve => {
      const renderer=__dbg.renderer, prior=renderer.info.autoReset;
      const frames=[]; let first=0, last=0;
      const tick=now=>{
        if (!first) { first=last=now; renderer.info.autoReset=false; renderer.info.reset(); }
        else { frames.push(now-last); last=now; }
        if (now-first<8000) { requestAnimationFrame(tick); return; }
        const sorted=frames.slice().sort((a,b)=>a-b), n=frames.length;
        const quantile=p=>+sorted[Math.min(n-1,Math.floor(p*n))].toFixed(2);
        const gl=renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info');
        const result={fps:+(1000*n/(last-first)).toFixed(1), p50Ms:quantile(.5), p95Ms:quantile(.95),
          p99Ms:quantile(.99), maxMs:quantile(1), sampleFrames:n, durationMs:+(last-first).toFixed(1),
          warmupMs:2000, framesOver50Ms:frames.filter(x=>x>50).length, framesOver100Ms:frames.filter(x=>x>100).length,
          draws:Math.round(renderer.info.render.calls/n), triangles:Math.round(renderer.info.render.triangles/n),
          quality:__dbg.S.quality, width:innerWidth, height:innerHeight,
          renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)};
        renderer.info.autoReset=prior; renderer.info.reset(); resolve(result);
      }; requestAnimationFrame(tick);
    })''')
    value['scenario'] = name
    return value


def run(pg):
    ready(pg)
    pg.screenshot(path=H.output_path('delivery-menu.jpg'), quality=90)
    pg.locator('#ln-show').click()
    pg.evaluate("document.querySelector('#hint-close')?.click()")
    pg.locator('#btn-start').click()
    H.step_until(pg, '() => __dbg.S.spin>=__dbg.FLY.MIN_SPIN', 12)
    pg.keyboard.press('t')
    H.step_until(pg, "() => __dbg.FLY.state==='hover'", 15)
    pg.screenshot(path=H.output_path('delivery-takeoff.jpg'), quality=90)
    ammo = pg.evaluate('__dbg.rig.gunAmmo')
    pg.keyboard.down('g')
    try:
        H.step(pg, .5)
        pg.screenshot(path=H.output_path('delivery-fire.jpg'), quality=90)
    finally:
        pg.keyboard.up('g')
    assert pg.evaluate('__dbg.rig.gunAmmo') < ammo, '真实键盘开火未消耗弹药'
    assert pg.evaluate('__dbg.rig.gunOn') is False, '松键后仍在开火'
    # 等场景稳定后按真实 rAF 测量；不使用同步步进估计性能。
    pg.evaluate("const q=document.querySelector('#sel-quality'); q.value='1'; q.dispatchEvent(new Event('change',{bubbles:true})); __dbg.orbit.auto=false")
    metrics = [sample(pg, 'desktop-hover')]
    pg.evaluate("__dbg.nightVision.setMode('whitehot')")
    H.step(pg, .2)
    metrics.append(sample(pg, 'desktop-whitehot'))
    pg.screenshot(path=H.output_path('delivery-whitehot.jpg'), quality=90)
    pg.evaluate("__dbg.nightVision.reset(); document.querySelector('#keybind-list [data-keybinding=gun]').scrollIntoView({block:'center'})")
    pg.screenshot(path=H.output_path('delivery-controls.jpg'), quality=90)
    pg.close()
    mobile = H.browser.new_context(viewport={'width':844,'height':390}, has_touch=True, is_mobile=True)
    try:
        mp = mobile.new_page()
        issues=[]
        mp.on('pageerror', lambda err: issues.append(str(err)))
        mp.on('console', lambda msg: issues.append(msg.text) if msg.type=='error' else None)
        mp.goto(H.BASE+'/?launch=1&nocine=1&nocut=1#show', wait_until='domcontentloaded')
        ready(mp)
        mp.evaluate("document.querySelector('#hint-close')?.click(); if(!document.querySelector('#panel').classList.contains('hide')) document.querySelector('#btn-panel').click()")
        metrics.append(sample(mp, 'touch-landscape'))
        mp.screenshot(path=H.output_path('delivery-touch-landscape.jpg'), quality=90)
        mp.set_viewport_size({'width':390,'height':844})
        mp.screenshot(path=H.output_path('delivery-touch-portrait.jpg'), quality=90)
        mp.evaluate("document.querySelector('#btn-panel').click(); document.querySelector('#keybind-list [data-keybinding=gun]').scrollIntoView({block:'center'})")
        target=mp.locator('#keybind-list [data-keybinding=gun]').bounding_box()
        assert target and target['height']>=44, target
        mp.screenshot(path=H.output_path('delivery-touch-controls.jpg'), quality=90)
        assert not issues, issues
    finally:
        mobile.close()
    report={'measured_at':datetime.now(timezone.utc).isoformat(), 'metrics':metrics,
            'checks':{'takeoff':True,'keyboard_fire_release':True,'touch_target_44px':True,'mobile_console_errors':0}}
    Path(H.output_path('delivery-metrics.json')).write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps(report,ensure_ascii=False))


H.guarded_main(run, base_url=H.BASE+'/?launch=1&nocine=1&nocut=1', hard_timeout=180)
