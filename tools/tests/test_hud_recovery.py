# -*- coding: utf-8 -*-
"""航电 HUD 恢复与动态键名接线，使用真实页面与同步游戏步进。"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H


def readings(pg):
    return pg.evaluate("""() => ['hud-threat', 'hud-rwr'].map(id => {
      const el = document.getElementById(id);
      return { text: el.textContent, cached: el.dataset.v };
    })""")


def run(pg):
    pg.goto(H.BASE + '/?nocine=1&nocut=1', wait_until='domcontentloaded')
    pg.wait_for_function("() => !!(window.__dbg && __dbg.damageSys && __dbg.HOST.keyBindings)", timeout=90000)
    pg.evaluate("__dbg.S._guide=0; __dbg.S.mode='show'; __dbg.S.running=false")
    H.step(pg, 0.6)
    before = readings(pg)
    assert all(v['text'] and v['text'] != '---' for v in before), before
    # 只注入 HUD 失效窗口；保留真实 fx 的其他字段与真实帧更新。
    pg.evaluate("""() => {
      const d = __dbg.damageSys;
      window.__hudOriginalFx = d.fx;
      window.__hudFailure = 'hudFail';
      d.fx = function () {
        const value = window.__hudOriginalFx.call(this);
        return Object.assign({}, value, {
          hudFail: window.__hudFailure === 'hudFail',
          hudDead: window.__hudFailure === 'hudDead'
        });
      };
    }""")
    try:
        for flag in ('hudFail', 'hudDead'):
            pg.evaluate("flag => { window.__hudFailure = flag; }", flag)
            H.step(pg, 0.6)
            failed = readings(pg)
            assert all(v['text'] == '---' and v['cached'] == '---' for v in failed), (flag, failed)
            pg.evaluate("window.__hudFailure = ''")
            H.step(pg, 0.6)
            after = readings(pg)
            assert after == before, (flag, before, after)
    finally:
        pg.evaluate("__dbg.damageSys.fx = window.__hudOriginalFx; delete window.__hudOriginalFx; delete window.__hudFailure")

    pg.evaluate("""() => {
      __dbg.HOST.keyBindings.reset();
      __dbg.FLY.state = 'ground'; __dbg.FLY.alt = 0;
      __dbg.S.running = false; __dbg.S._guide = 0;
    }""")
    H.step(pg, 0.6)
    try:
        bound = pg.evaluate("""() => { const k = __dbg.HOST.keyBindings;
          return [k.bind('takeoff', 'KeyB'), k.bind('fpv', 'KeyH'), k.bind('rotor', 'KeyM')].every(v => v.ok);
        }""")
        assert bound, '测试键位设置失败'
        H.step(pg, 0.6)
        labels = pg.evaluate("['btn-fly', 'btn-fp', 'guide'].map(id => document.getElementById(id).textContent)")
        assert labels == ['起飞 (B)', '第一人称 (H)', '按 M 启动旋翼'], labels
        pg.evaluate("__dbg.S.running = true; __dbg.S.spin = 1")
        H.step(pg, 0.6)
        tip = pg.locator('#guide').text_content()
        assert '按 B 起飞' in tip and 'H 第一人称驾驶' in tip, tip
        coach = pg.evaluate("""() => {
          const S = __dbg.S, F = __dbg.FLY, k = __dbg.HOST.keyBindings;
          const oldMode = S.mode, oldMission = S._mission, oldRunning = S.running;
          const oldFly = F.state, oldRotor = k.get('rotor');
          try {
            S.mode = 'mission'; S._mission = { variant: 'train_flight', phase: 'active' };
            S.running = false; F.state = 'ground';
            const bound = k.bind('rotor', 'KeyU');
            return { ok: bound.ok, tip: __dbg.HOST.coachTip() };
          } finally {
            S.mode = oldMode; S._mission = oldMission; S.running = oldRunning;
            F.state = oldFly; k.bind('rotor', oldRotor);
          }
        }""")
        assert coach == {'ok': True, 'tip': '第 1 步：按 U 启动旋翼'}, coach
        pg.screenshot(path=H.output_path('shot_hud_recovery.png'))
    finally:
        pg.evaluate("__dbg.HOST.keyBindings.reset()")
    print('航电失效/重启恢复与改绑后的 HUD 文案同步通过')


H.guarded_main(run, hard_timeout=180)
print('PASS')
