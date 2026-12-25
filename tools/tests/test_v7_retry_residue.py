# -*- coding: utf-8 -*-
"""v7-auto：人工验收单 P7 的浏览器自动化——重试后不得残留上一局的座舱损伤与击毁特写。

P7a FPV 中弹（真实 onHeliHit 受击链）→ 风挡裂纹 + 红闪可见 → 退出 FPV → 重试任务 →
    新局 S._crack/_redStrobe/_emi 归零，再进 FPV 时 #cockpit-fx 无裂纹、无红闪。
P7b localStorage ah64_killcam='all'，击毁一个非最终目标触发特写（遮幅 + 慢动作）→ 立即重试 →
    新局简报无遮幅（#killcam-bars 非 on、body 无 kc-on）、无慢动作/顿帧，镜头 FOV 复原。
说明：特写默认在 webdriver 下禁用（KC.allow），本测试显式打开 HOST.killcam.allow 以复现真人路径。
不改 src。
"""
import pw_harness as H

READY = "() => !!(window.__dbg && __dbg.apache && __dbg.HOST.levels && __dbg.step && __dbg.progress && __dbg.fp && __dbg.HOST.killcam)"
URL = H.BASE + '/?launch=1&nocine=1&nocut=1#play'
CK = """() => { const el = document.getElementById('cockpit-fx'); const S = __dbg.S;
  const o = el ? { display: el.style.display, crack: el.children[1].style.opacity, red: el.children[2].style.opacity } : null;
  return { el: o, crack: S._crack || 0, red: S._redStrobe || 0, emi: S._emi || 0, fp: !!__dbg.fp.active,
           phase: __dbg.mission && __dbg.mission.phase }; }"""
KCS = """() => { const K = __dbg.HOST.killcam, bars = document.getElementById('killcam-bars');
  return { on: !!K.on, bars: !!(bars && bars.classList.contains('on')), body: document.body.classList.contains('kc-on'),
           slowmo: __dbg.S._slowmo || 0, hitstop: __dbg.S._hitstop || 0, fov: __dbg.W.camera.fov, fov0: K.fov0,
           phase: __dbg.mission && __dbg.mission.phase }; }"""


def prepare(pg):
    pg.wait_for_function(READY, timeout=90000)
    pg.evaluate("""() => { __dbg.S._guide = 0; __dbg.S._train = 0;
      const b = document.querySelector('#hint-close'); if (b) b.click();
      for (const L of __dbg.HOST.levels.ready()) __dbg.progress.record(L.id, 'B', 0, {}, 'standard');
      if (document.activeElement) document.activeElement.blur(); }""")


def takeoff(pg, lid):
    assert pg.evaluate('(id) => __dbg.startLevel(id)', lid) is True, ('开局失败', lid)
    H.step(pg, .25)
    pg.evaluate("() => { __dbg.S.running = true; __dbg.S.spin = 1; if (document.activeElement) document.activeElement.blur(); }")
    pg.keyboard.press('t')
    H.step_until(pg, "() => __dbg.FLY.state === 'hover' && __dbg.FLY.alt > 4", 25, chunk=2, label='真实 T 起飞')


def p7a_crack_retry(pg):
    takeoff(pg, '2-1')
    pg.keyboard.press('c')
    H.step(pg, .2)
    assert pg.evaluate("__dbg.fp.active"), 'P7a: C 应进入第一人称'
    pg.evaluate("""() => { const p = __dbg.apache.root.position;
      __dbg.targets.onHeliHit(5, { x: p.x, y: p.y + 4, z: p.z + 6 }); }""")
    H.step(pg, 1 / 30)
    hurt = pg.evaluate(CK)
    print('P7a 受伤:', hurt, flush=True)
    assert hurt['crack'] > 0.05 and hurt['red'] > 0, ('P7a: 受击应出现裂纹与红闪', hurt)
    assert hurt['el'] and hurt['el']['display'] == 'block' and float(hurt['el']['crack'] or 0) > 0, ('P7a: 座舱裂纹层应可见', hurt)
    pg.keyboard.press('c')
    H.step(pg, .2)
    assert not pg.evaluate("__dbg.fp.active"), 'P7a: 再按 C 应退出第一人称'
    pg.evaluate("() => __dbg.retryMission()")
    H.step(pg, .25)
    fresh = pg.evaluate(CK)
    print('P7a 重试后:', fresh, flush=True)
    assert fresh['crack'] == 0 and fresh['red'] == 0 and fresh['emi'] == 0, ('P7a: 重试后座舱损伤状态应清零', fresh)
    # 新局再进第一人称：起飞后按 C，裂纹/红闪层均不可见
    pg.evaluate("() => { __dbg.S.running = true; __dbg.S.spin = 1; if (document.activeElement) document.activeElement.blur(); }")
    pg.keyboard.press('t')
    H.step_until(pg, "() => __dbg.FLY.state === 'hover' && __dbg.FLY.alt > 4", 25, chunk=2, label='重试后起飞')
    pg.keyboard.press('c')
    H.step(pg, .5)
    again = pg.evaluate(CK)
    print('P7a 新局 FPV:', again, flush=True)
    assert again['fp'], 'P7a: 新局应能进入第一人称'
    el = again['el']
    if el is not None:
        assert el['display'] in ('none', '') or (float(el['crack'] or 0) == 0 and float(el['red'] or 0) == 0), ('P7a: 新局不得残留裂纹/红闪', again)
        assert float(el['crack'] or 0) == 0 and float(el['red'] or 0) == 0, ('P7a: 新局裂纹/红闪透明度应为 0', again)
    pg.keyboard.press('c')
    H.step(pg, .2)
    print('P7a PASS: FPV 受伤→重试无裂纹/红闪', flush=True)


def p7b_killcam_retry(pg):
    pg.evaluate("() => { localStorage.setItem('ah64_killcam', 'all'); }")
    takeoff(pg, '2-1')
    assert pg.evaluate("__dbg.mission.phase") == 'active', ('P7b: 起飞后任务应激活', pg.evaluate(KCS))
    pg.evaluate("() => { const K = __dbg.HOST.killcam; K.allow = true; K.last = -1e9; }")
    hit = pg.evaluate("""() => { const T = __dbg.targets;
      const live = T.targets.filter(t => t.alive && !t.benched && t.type !== 'barrel');
      if (T.aliveCount < 2 || !live.length) return { ok: false, alive: T.aliveCount };
      T.destroy(live[0], 3); return { ok: true, type: live[0].type, alive: T.aliveCount }; }""")
    print('P7b 击毁:', hit, flush=True)
    assert hit['ok'], ('P7b: 需要至少两个存活目标以触发非最终特写', hit)
    H.step(pg, 1 / 30)
    on = pg.evaluate(KCS)
    print('P7b 特写中:', on, flush=True)
    assert on['on'] and on['bars'] and on['body'] and on['slowmo'] > 0, ('P7b: all 模式击毁应进入特写（遮幅+慢动作）', on)
    pg.evaluate("() => __dbg.retryMission()")
    now = pg.evaluate(KCS)
    print('P7b 重试当帧:', now, flush=True)
    assert not now['on'] and not now['body'] and now['slowmo'] == 0 and now['hitstop'] == 0, ('P7b: 重试应立即收起特写与慢动作', now)
    H.step(pg, .5)
    pg.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
    later = pg.evaluate(KCS)
    print('P7b 重试后 0.5s:', later, flush=True)
    assert later['phase'] == 'briefing', ('P7b: 重试后应回到简报', later)
    assert not later['on'] and not later['bars'] and not later['body'], ('P7b: 简报不得残留遮幅', later)
    assert later['slowmo'] == 0 and later['hitstop'] == 0, ('P7b: 简报不得残留慢动作', later)
    assert abs(later['fov'] - 42) > 1e-3 or abs(later['fov0'] - 42) < 1e-3, ('P7b: 特写 FOV(42) 不得带入新局', later)
    pg.evaluate("() => { localStorage.removeItem('ah64_killcam'); }")
    print('P7b PASS: killcam all 击毁→重试无遮幅/慢动作残留', flush=True)


def run(pg):
    prepare(pg)
    p7a_crack_retry(pg)
    p7b_killcam_retry(pg)
    print('V7 retry residue OK: P7 裂纹/红闪/特写重试无残留', flush=True)


if __name__ == '__main__':
    H.guarded_main(run, base_url=URL, hard_timeout=300)
