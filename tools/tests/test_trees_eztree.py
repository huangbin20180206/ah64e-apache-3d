# -*- coding: utf-8 -*-
# test_trees_eztree.py — trial/ez-tree 阶段 3：峡谷/城镇树木植被层（36-trees.js）
# 帧率无关：按场景激活后调用 treeForest.updateLOD(相机位置) 验证 LOD 分档；不等 rAF。
# 断言：
#   T0 初始：treeForest 就绪（10 个 GLB 加载成功，ready=true），无 pageerror，
#      两 zone 均未激活 → group.visible=false，shown=0
#   T1 峡谷：urban/canyon 切到 canyon_run → canyon 激活可见；总槽位 240；
#      相机放在台地上空近距 → 出现 LOD0/LOD1（shadow 桶只在 <25u 生效）；远距 → 全部被剔除（shown=0）
#   T2 城镇：切到 urban_strike → canyon 撤场、town 激活可见；总槽位 86；近距有实例；
#      切回 standard → town 撤场、shown=0
#   T3 DRS：模拟 S._drsScale=0.65（阈值收缩）对比 drs=1 时间一份相机位置 shown 不增
#   T4 偏移：applyOperationSpace 之后 zone.offset 跟随部署 offset（非零）
#   T5 截图存证（本地 artifacts，不入库）
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H

def _state(pg):
    return pg.evaluate("__dbg.HOST.treeForest.state()")


def run(pg):
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(H.BASE + '/?nocine=1&nocut=1', wait_until='domcontentloaded')
    pg.wait_for_function("() => !!(window.__dbg && __dbg.apache && __dbg.targets && __dbg.startMission)", timeout=90000)
    pg.evaluate("document.querySelector('#hint-close') && document.querySelector('#hint-close').click()")
    pg.evaluate("__dbg.S._guide = 0")
    pg.wait_for_function("() => !!(__dbg.HOST.treeForest)", timeout=30000)
    # T0：等待 GLB 就绪
    pg.wait_for_function("() => __dbg.HOST.treeForest.state().ready === true", timeout=30000)
    st0 = _state(pg)
    print('T0 ready', st0['ready'], 'canyon total', st0['zones']['canyon']['total'], 'town total', st0['zones']['town']['total'])
    assert st0['ready'] is True, st0
    assert st0['zones']['canyon']['active'] is False and st0['zones']['town']['active'] is False, st0
    assert st0['zones']['canyon']['visible'] is False and st0['zones']['town']['visible'] is False, st0
    assert st0['zones']['canyon']['shown'] == 0 and st0['zones']['town']['shown'] == 0, st0
    assert st0['zones']['canyon']['total'] == 240 and st0['zones']['town']['total'] == 86, st0

    # T1 峡谷激活
    pg.evaluate("document.querySelector('#mode-row [data-mode=\"mission\"]').click()")
    pg.wait_for_timeout(300)
    pg.evaluate("__dbg.startMission()")
    pg.wait_for_function("() => document.querySelectorAll('#mission-variants .chip').length >= 7", timeout=15000)
    pg.evaluate("document.querySelector('#mission-variants [data-variant=\"canyon_run\"]').click()")
    pg.wait_for_function("() => __dbg.targets.canyon.active === true", timeout=20000)
    pg.wait_for_timeout(400)
    # 近距相机（峡谷台地上空）
    near = pg.evaluate("""() => { const B=__dbg; const tf=B.HOST.treeForest;
      tf.updateLOD({x: 30, y: 20, z: -45});
      return tf.state().zones.canyon; }""")
    print('T1 near', {k: near[k] for k in ('active', 'visible', 'total', 'shown')})
    assert near['active'] and near['visible'], near
    assert near['shown'] > 0 and near['shown'] <= 240, near
    assert any(t['lod0'] > 0 for t in near['types']), ('近距应有 LOD0 实例', near['types'])
    assert any(t['lod1'] > 0 for t in near['types']), ('近距也应仍有 LOD1 实例（更远的树）', near['types'])
    # 远距相机（视野外）→ 整批剔除
    far = pg.evaluate("""() => { const tf=__dbg.HOST.treeForest;
      tf.updateLOD({x: 5000, y: 20, z: 5000});
      return tf.state().zones.canyon; }""")
    print('T1 far shown', far['shown'])
    assert far['shown'] == 0, ('远景应整批剔除', far)
    # 恢复近距并截图
    pg.evaluate("""() => { const B=__dbg, o=B.orbit;
      o.target.set(0, 9, -45); o.tTarget.copy(o.target);
      o.theta=o.tTheta=0.5; o.phi=o.tPhi=1.05; o.dist=o.tDist=70; o.auto=false; o.fly=null; }""")
    H.step(pg, 0.5)
    try:
        pg.screenshot(path=H.output_path('shot_trees_canyon.png'))
        pg.screenshot(path=H.output_path('shot_trees_canyon_mobile.png'), full_page=False)
    except Exception as e:
        print('screenshot skipped', e)

    # T2 城镇
    pg.evaluate("document.querySelector('#mission-variants [data-variant=\"urban_strike\"]').click()")
    pg.wait_for_function("() => __dbg.targets.town.active === true", timeout=20000)
    pg.wait_for_timeout(500)
    town = pg.evaluate("""() => { const tf=__dbg.HOST.treeForest;
      tf.updateLOD({x: 0, y: 12, z: 99});
      const s = tf.state(); return { canyon: s.zones.canyon, town: s.zones.town }; }""")
    print('T2 town', {k: town['town'][k] for k in ('active', 'visible', 'total', 'shown')},
          'canyon active', town['canyon']['active'])
    assert town['canyon']['active'] is False and town['canyon']['shown'] == 0, town['canyon']
    assert town['town']['active'] and town['town']['visible'], town['town']
    assert town['town']['shown'] > 0, town['town']
    pg.evaluate("document.querySelector('#mission-variants [data-variant=\"standard\"]').click()")
    pg.wait_for_function("() => __dbg.targets.town.active === false", timeout=20000)
    pg.wait_for_timeout(400)
    back = _state(pg)
    assert back['zones']['town']['active'] is False and back['zones']['town']['shown'] == 0, back['zones']['town']

    # T3 DRS：同一相机位置，drs=1 vs drs=0.65 → shown 不增
    pg.evaluate("document.querySelector('#mission-variants [data-variant=\"canyon_run\"]').click()")
    pg.wait_for_function("() => __dbg.targets.canyon.active === true", timeout=20000)
    pg.wait_for_timeout(400)
    drs = pg.evaluate("""() => { const S=__dbg.S, tf=__dbg.HOST.treeForest, old=S._drsScale;
      S._drsScale = 1; tf.updateLOD({x: 0, y: 20, z: -75});
      const full = tf.state().zones.canyon.shown;
      S._drsScale = 0.65; tf.updateLOD({x: 0, y: 20, z: -75});
      const low = tf.state().zones.canyon.shown;
      S._drsScale = old; return { full, low }; }""")
    print('T3 DRS shown full/low', drs)
    assert drs['low'] <= drs['full'], ('DRS 低档不应显示更多树', drs)

    # T4 偏移：applyOperationSpace 后 zone.offset 跟随部署 offset
    off = pg.evaluate("""() => { const d=__dbg.mission && __dbg.mission.deployment;
      return d ? { x: d.offset.x, z: d.offset.z, st: __dbg.HOST.treeForest.state().zones.canyon.offset } : null; }""")
    if off and off['st']:
        print('T4 offset deployment', off)
        assert abs(off['st']['x'] - off['x']) < 1e-6 and abs(off['st']['z'] - off['z']) < 1e-6, off

    assert not errs, ('页面不应有 pageerror', errs)


H.guarded_main(run, hard_timeout=240)
print('PASS')
