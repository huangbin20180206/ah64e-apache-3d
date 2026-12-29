"""短横屏第一人称布局。使用普通关卡并验证实际绘出的航向带及控件命中。"""
import json
from pathlib import Path

import pw_harness as H


def run(_):
    context = H.browser.new_context(viewport={'width': 667, 'height': 375}, has_touch=True, is_mobile=True)
    try:
        pg = context.new_page()
        pg.add_init_script("localStorage.setItem('ah64_progress', JSON.stringify({schema_version:3, levels:{}, allUnlocked:true}))")
        pg.goto(H.BASE + '/?launch=1&nocine=1&nocut=1#play/2-1', wait_until='domcontentloaded')
        pg.wait_for_function("() => window.__dbg?.apache && __dbg.mission?.levelId === '2-1'", timeout=90000)
        H.wait_startup(pg)
        pg.evaluate("document.querySelector('#hint-close')?.click(); document.activeElement?.blur()")
        pg.keyboard.press('t')
        H.step_until(pg, "() => __dbg.FLY.state === 'hover' && __dbg.mission.phase === 'active'", 35, chunk=.5)
        pg.screenshot(path=H.output_path('takeoff.jpg'), quality=90)
        pg.keyboard.press('c')
        pg.wait_for_selector('body.app-play.sortie-visible.fp-mode #sortie-nav', timeout=15000)
        rows = []
        for width, height in [(667, 375), (844, 390)]:
            pg.set_viewport_size({'width': width, 'height': height})
            pg.wait_for_function('''() => __dbg.fp.active && document.querySelector('#fp-ihadss').width === innerWidth''')
            pg.evaluate('() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))')
            row = pg.evaluate('''() => {
              const byId = id => document.getElementById(id);
              const rect = id => byId(id).getBoundingClientRect();
              const nav = rect('sortie-nav'), slot = rect('brand'), hud = rect('hud');
              const area = byId('fp-ihadss').getContext('2d').getImageData(slot.x, 0, slot.width, hud.top).data;
              let green = 0;
              for (let i = 0; i < area.length; i += 4) {
                if (area[i+1] > 120 && area[i+1] > area[i]*1.4 && area[i+3] > 65) green++;
              }
              const blocked = ['sortie-cruise','sortie-return','service-toggle',
                ...['w','a','s','d','r','q'].map(k => 'fp-touch-' + k)].filter(id => {
                const b = rect(id);
                return b.width < 1 || b.height < 1 || !byId(id).contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
              });
              const info = rect('fp-info');
              const overlaps = ['guide','sortie-feedback','btn-views','service-toggle','fp-touch','fp-touch-rq',
                ...Array.from(document.querySelectorAll('button[id]'), b => b.id)].filter(id => {
                const b = rect(id);
                return b.width && b.height && info.left < b.right && info.right > b.left &&
                  info.top < b.bottom && info.bottom > b.top && getComputedStyle(byId(id)).visibility !== 'hidden';
              });
              const clipped = [...byId('fp-info').children].some(el => {
                const b = el.getBoundingClientRect();
                return !b.width || b.left < info.left || b.right > info.right || b.bottom > info.bottom;
              });
              return {info:info.toJSON(), guide:rect('guide').toJSON(), feedback:rect('sortie-feedback').toJSON(),
                overlaps:[...new Set(overlaps)], clipped, width: innerWidth, height: innerHeight, classes:document.body.className,
                nav:nav.toJSON(), hudTop:hud.top, green, blocked};
            }''')
            pg.screenshot(path=H.output_path(f'fpv-{width}x{height}.png'))
            assert row['nav']['width'] and row['nav']['height'] and row['nav']['top'] > row['hudTop'], row
            assert row['green'] > 100 and not row['blocked'], row
            rows.append(row)
        Path(H.output_path('layout.json')).write_text(json.dumps(rows, indent=2), encoding='utf8')
        for row in rows:
            assert row['info']['left'] >= 0 and row['info']['bottom'] <= row['height'], row
            assert not row['overlaps'] and not row['clipped'], row
    finally:
        context.close()


if __name__ == '__main__':
    H.guarded_main(run, hard_timeout=180)
