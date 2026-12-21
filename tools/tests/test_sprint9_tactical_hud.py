# -*- coding: utf-8 -*-
"""Sprint 9 战术 HUD 与雷达反馈端到端验证。"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H


def _screenshot(pg, name):
    # 证据图隐藏仅用于启动过渡的加载层与一次性 toast；不改变状态/场景。
    pg.evaluate("document.getElementById('loading')?.remove(); document.getElementById('toast')?.classList.remove('show')")
    pg.screenshot(path=os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', name)),
                  type='jpeg', quality=86)


def _active(pg, variant):
    pg.evaluate("__dbg.startMission(%r)" % variant)
    H.step(pg, 0.2)
    pg.evaluate("__dbg.FLY.state='hover'; __dbg.FLY.alt=14; __dbg.FLY.x=0; __dbg.FLY.z=0; "
                "__dbg.FLY.yaw=0; __dbg.FLY.pitch=0; __dbg.FLY.comp=0; __dbg.S._alt=0; __dbg.S.running=true")
    pg.evaluate("__dbg.beginMission()")
    H.step(pg, 0.6)
    assert pg.evaluate("__dbg.mission.phase") == 'active'


def run(pg):
    pg.goto(H.BASE + '/?nocine=1&nocut=1', wait_until='domcontentloaded')
    pg.wait_for_function("() => !!(window.__dbg && window.__dbg.HOST && window.__dbg.HOST.makeTactical)", timeout=90000)
    pg.evaluate("__dbg.S._guide=0; __dbg.S.mode='mission'; document.getElementById('panel')?.classList.add('hide')")

    _active(pg, 'convoy_escort')
    pg.wait_for_function("() => !document.getElementById('tactical-hud').hidden", timeout=5000)
    convoy = pg.evaluate("({hidden: document.getElementById('tactical-hud').hidden, "
                         "title: document.getElementById('tactical-hud-title').textContent, "
                         "main: document.getElementById('tactical-hud-main').textContent, "
                         "sub: document.getElementById('tactical-hud-sub').textContent})")
    assert convoy['title'] == '车队护航' and '完好度' in convoy['main'] and '行进' in convoy['main'], convoy
    convoy_marker_pixels = pg.evaluate("""() => {
      const c = document.getElementById('tac-radar-cv'), d = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      let n = 0; for (let i=0; i<d.length; i+=4) if (d[i]===255 && d[i+1]===184 && d[i+2]===77 && d[i+3]===255) n++;
      return n;
    }""")
    assert convoy_marker_pixels >= 2, ('TSD 应显示可见的车队实时标记', convoy_marker_pixels)
    _screenshot(pg, 'shot_sprint9_convoy.jpg')
    pg.evaluate("__dbg.targets.targets.forEach(t => { if (t.alive) __dbg.targets.destroy(t, 3); })")
    H.step(pg, 0.8)
    convoy_clear = pg.evaluate("document.getElementById('tactical-hud-sub').textContent")
    assert '护送' in convoy_clear or '抵达' in convoy_clear, convoy_clear

    _active(pg, 'multi_rescue')
    rescue = pg.evaluate("({title: document.getElementById('tactical-hud-title').textContent, "
                        "main: document.getElementById('tactical-hud-main').textContent, "
                        "sub: document.getElementById('tactical-hud-sub').textContent})")
    assert rescue['title'] == '多人质撤离' and '1 / 3' in rescue['main'] and '人质' in rescue['sub'], rescue
    _screenshot(pg, 'shot_sprint9_rescue.jpg')

    _active(pg, 'low_radar_run')
    pg.evaluate("__dbg.FLY.x=0; __dbg.FLY.z=82; __dbg.FLY.alt=30; __dbg.S._alt=0")
    H.step(pg, 1.2)
    radar = pg.evaluate("({title: document.getElementById('tactical-hud-title').textContent, "
                       "main: document.getElementById('tactical-hud-main').textContent, "
                       "sub: document.getElementById('tactical-hud-sub').textContent, "
                       "canvas: document.getElementById('tac-radar-cv').width})")
    assert radar['title'] == '低空盲区突防' and '暴露' in radar['main'] and ('8u' in radar['sub'] or '安全高度' in radar['sub']), radar
    assert radar['canvas'] > 0
    pg.set_viewport_size({'width': 390, 'height': 844})
    H.step(pg, 0.8)
    pg.evaluate("document.getElementById('tactical-hud').scrollIntoView({block:'nearest'})")
    H.step(pg, 0.2)
    mobile = pg.evaluate("""() => {
      const a = document.getElementById('mission').getBoundingClientRect();
      const b = document.getElementById('tactical-hud').getBoundingClientRect();
      return {a: [a.left,a.top,a.right,a.bottom], b: [b.left,b.top,b.right,b.bottom],
        contained: b.left >= a.left && b.right <= a.right && b.top >= a.top,
        bounded: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight};
    }""")
    assert mobile['contained'], ('战术 HUD 应位于任务卡内部，不应浮层覆盖内容', mobile)
    assert mobile['bounded'], ('窄屏战术 HUD 超出视口', mobile)
    _screenshot(pg, 'shot_sprint9_low-radar-mobile.jpg')
    print('Sprint 9 战术 HUD / 雷达覆盖圈反馈通过：车队、人质、低空突防及窄屏布局')


H.guarded_main(run, hard_timeout=180)
print('PASS')
