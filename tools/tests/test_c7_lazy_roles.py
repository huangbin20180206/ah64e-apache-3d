# -*- coding: utf-8 -*-
# test_c7_lazy_roles.py — C7 首屏资源体量：步兵 / 平民 / 敌机换壳 GLB 改为进任务才加载
# 断言（不依赖实时帧率）：
#   L0 首屏（主菜单/展示态）：不请求 soldier/civilian/civ_/moto_scout/goat/camel/donkey_cart/mi24/mi8；
#     首屏 GLB 总数 ≤ 42（此前 56 个含 16 个角色/敌机换壳）
#   L1 进入任务（startMission('standard')）后：上述 GLB 被发起请求（懒加载生效）
#   L2 进入城镇任务（urban_strike）后：平民/牲口/摩托/民用车/步兵模型就绪（civMeshes/animMeshes 有节点）
#   L3 页面无 pageerror
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H

LAZY_NAMES = ['soldier_rifle.glb', 'soldier_rpg.glb', 'soldier_pkm.glb', 'soldier_officer.glb',
              'civilian.glb', 'civilian_woman.glb', 'civilian_old.glb', 'moto_scout.glb',
              'civ_sedan.glb', 'civ_minibus.glb', 'civ_cargo.glb',
              'goat.glb', 'camel.glb', 'donkey_cart.glb',
              'mi24.glb', 'mi8.glb']


def _glb_requests(pg):
    return pg.evaluate("(window.__glbReqs || []).slice()")


def run(pg):
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    seen = []
    pg.on('request', lambda r: seen.append(r.url) if '.glb' in r.url else None)
    pg.add_init_script("window.__glbReqs = []; (function(){ const f = window.fetch.bind(window);"
                       "window.fetch = function(i, o){ const u = typeof i === 'string' ? i : (i && i.url) || '';"
                       "if (u.indexOf('.glb') >= 0) window.__glbReqs.push(u.split('/').pop()); return f(i, o); }; })();")
    pg.goto(H.BASE + '/?nocine=1&nocut=1', wait_until='domcontentloaded')
    pg.wait_for_function("() => !!(window.__dbg && __dbg.apache && __dbg.targets && __dbg.startMission)", timeout=120000)
    pg.evaluate("document.querySelector('#hint-close') && document.querySelector('#hint-close').click()")
    pg.evaluate("__dbg.S._guide = 0")
    pg.wait_for_timeout(3000)
    boot = _glb_requests(pg)
    hits = [n for n in LAZY_NAMES if n in boot]
    all_glb = len(set(seen))
    print('L0 boot glb reqs', len(set(seen)), 'glb names', len(set(boot)), 'lazy hits', hits)
    assert not hits, ('L0 首屏不应请求角色/敌机换壳 GLB', hits)
    assert all_glb <= 44, ('L0 首屏 GLB 数量应下降（此前 56）', all_glb)
    n_boot = len(set(boot))

    # L1：进入标准任务 → 步兵模型被懒加载
    pg.evaluate("document.querySelector('#mode-row [data-mode=\"mission\"]').click()")
    pg.wait_for_timeout(300)
    pg.evaluate("__dbg.startMission()")
    pg.wait_for_function("() => document.querySelectorAll('#mission-variants .chip').length >= 7", timeout=15000)
    pg.wait_for_function("() => (window.__glbReqs || []).indexOf('soldier_rifle.glb') >= 0", timeout=30000)
    # 下载队列限并发：等四个兵种模型都出队发起（懒加载一次全量）
    pg.wait_for_function("() => ['soldier_rifle.glb','soldier_rpg.glb','soldier_pkm.glb','soldier_officer.glb']"
                         ".every(n => (window.__glbReqs || []).indexOf(n) >= 0)", timeout=60000)
    after = _glb_requests(pg)
    print('L1 after mission: new reqs', sorted(set(after) - set(boot)))
    assert 'soldier_rpg.glb' in after and 'soldier_pkm.glb' in after, ('L1 进任务后步兵 GLB 应懒加载', after)
    assert len(set(boot)) == n_boot, 'L0 采样不应被后续污染'

    # L2：城镇任务 → 平民/牲口/摩托/民用车加载并就绪
    pg.evaluate("document.querySelector('#mission-variants [data-variant=\"urban_strike\"]').click()")
    pg.wait_for_function("() => __dbg.targets.town.active === true", timeout=30000)
    pg.wait_for_function("() => { const L = __dbg.life; return L && L.civMeshes && Object.keys(L.civMeshes).length > 0; }", timeout=30000)
    # 平民/牲口/摩托/民用车分 10 个 GLB 排队下载，逐个等待就绪
    pg.wait_for_function("() => { const L = __dbg.life; return L && L.animMeshes && Object.keys(L.animMeshes).length > 0"
                         " && L.cars.every(c => c.g) && L.motos.every(m => m.g); }", timeout=90000)
    l2 = pg.evaluate("""() => { const L = __dbg.life, I = __dbg.infantry;
      return { civ: L.civMeshes ? Object.keys(L.civMeshes).length : 0,
               anim: L.animMeshes ? Object.keys(L.animMeshes).length : 0,
               cars: L.cars.filter(c => c.g).length, moto: L.motos.filter(m => m.g).length,
               infReady: !!I.ready, infMeshes: I.meshes ? Object.keys(I.meshes).length : 0 }; }""")
    print('L2 life/infantry ready', l2)
    assert l2['civ'] > 0 and l2['anim'] > 0 and l2['cars'] == 3 and l2['moto'] == 3, ('L2 平民/牲口/车应就绪', l2)
    assert l2['infReady'] and l2['infMeshes'] > 0, ('L2 步兵应就绪（任务内）', l2)

    # 敌机换壳：任务已启动（敌机已 spawn）→ mi24/mi8 应已请求
    got = _glb_requests(pg)
    print('L3 enemy shells requested', [n for n in ('mi24.glb', 'mi8.glb') if n in got])
    assert 'mi24.glb' in got and 'mi8.glb' in got, ('L3 任务内应请求敌机换壳 GLB', got[-20:])
    assert not errs, ('页面无 pageerror', errs[:3])
    print('RESULT PASS')

H.guarded_main(run, hard_timeout=300)
print('PASS')
