# -*- coding: utf-8 -*-
"""v7-auto：人工验收单 U5 的浏览器自动化（真实按钮点击 + 真实方向键 + 游戏时间步进）。

U5a 航线巡航接通后用方向键接管：按钮在接管当帧即复位（aria-pressed=false、文案回「航线巡航」），
    且之后的导航面板刷新不会把它写回「接管驾驶」。
U5b FARP 补给：在当前部署的友军起降区低空稳定悬停 → 进度条出现并递增 → 补给到 100%（满弹）
    后进度条隐藏（#farp-hud 去掉 rtb-active，.farp-bar 计算样式 display:none）。
不改 src；起飞走真实 T 键，接通走真实按钮。
"""
import pw_harness as H

READY = "() => !!(window.__dbg && __dbg.apache && __dbg.HOST.levels && __dbg.HOST.sortie && __dbg.step && __dbg.progress && __dbg.resources)"
URL = H.BASE + '/?launch=1&nocine=1&nocut=1#play'
BTN = """() => { const b = document.getElementById('sortie-cruise');
  return { on: __dbg.HOST.sortie.state().on, pressed: b.getAttribute('aria-pressed'), text: b.textContent.trim(),
           auto: !!__dbg.FLY.auto }; }"""
FARP = """() => { const el = document.getElementById('farp-hud'), bar = el.querySelector('.farp-bar'),
  fill = document.getElementById('farp-hud-fill'), rs = __dbg.resources.state();
  return { display: el.style.display, active: el.classList.contains('rtb-active'),
           bar: getComputedStyle(bar).display, fill: fill.style.width, text: document.getElementById('farp-hud-txt').textContent,
           rtbOn: !!rs.rtbOn, rtbP: rs.rtbP || 0, resupplied: !!rs.resupplied, gun: __dbg.rig.gunAmmo }; }"""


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


def u5a_cruise_takeover(pg):
    takeoff(pg, '2-1')
    H.step(pg, .25)
    # 键盘激活按钮（真实 Enter 键→浏览器原生 click）：SwiftShader 下鼠标点击要等合成帧，
    # 单帧数秒时 locator.click 会超时；键盘激活走同一 onclick 入口
    pg.evaluate("() => document.getElementById('sortie-cruise').focus()")
    pg.keyboard.press('Enter')
    on = pg.evaluate(BTN)
    print('U5a 接通:', on, flush=True)
    assert on['on'] and on['pressed'] == 'true' and on['text'] == '接管驾驶', ('U5a: 接通后按钮应为按下态「接管驾驶」', on)
    pg.evaluate("() => document.activeElement && document.activeElement.blur()")
    H.step(pg, 1.0)
    assert pg.evaluate(BTN)['on'], 'U5a: 巡航应保持接通'
    pg.keyboard.down('ArrowUp')
    H.step(pg, 1 / 30)                 # 接管当帧
    now = pg.evaluate(BTN)
    pg.keyboard.up('ArrowUp')
    print('U5a 方向键接管当帧:', now, flush=True)
    assert not now['on'] and not now['auto'], ('U5a: 方向键应立即断开巡航', now)
    assert now['pressed'] == 'false', ('U5a: 接管当帧按钮 aria-pressed 应复位', now)
    assert now['text'] == '航线巡航', ('U5a: 接管当帧按钮文案应回到「航线巡航」', now)
    texts = set()
    for _ in range(6):                 # 导航面板节流刷新多轮后仍保持复位
        H.step(pg, .25)
        texts.add(pg.evaluate(BTN)['text'])
    assert texts == {'航线巡航'}, ('U5a: 后续面板刷新不得把按钮写回接管态', texts)
    print('U5a PASS: 方向键接管后按钮立即复位', flush=True)


def u5b_farp_resupply(pg):
    # 与 test_resources R4 同一稳定悬停条件，但在战役部署的真实 home（偏移后的友军起降区）
    info = pg.evaluate("""() => { const m = __dbg.mission, d = m.deployment;
      return { home: d.home, forbid: !!(m._careerMods && m._careerMods.forbidRtb), variant: m.variant }; }""")
    print('U5b 部署:', info, flush=True)
    if info['forbid'] or info['variant'] == 'limited_ammo':
        raise AssertionError('U5b: 所选关卡禁补给，测试前提不成立 %s' % info)
    pg.evaluate("() => { __dbg.rig.gunAmmo = Math.max(0, __dbg.rig.gunAmmo - 600); __dbg.S._ga = -1; }")
    pg.evaluate("""(h) => { const F = __dbg.FLY, g = __dbg.HOST.groundHeightAt(h.x, h.z);
      F.state = 'hover'; F.x = h.x + 1.5; F.z = h.z; F.alt = g + 2; F.yaw = 0; F.pitch = 0; F.roll = 0;
      F.comp = 0; F.fp = true; F.auto = false; F.userAlt = null; __dbg.S._alt = 0; }""", info['home'])
    H.step_until(pg, "() => __dbg.resources.state().rtbOn === true", 8, chunk=.25, label='进入补给窗口')
    H.step(pg, .5)
    mid = pg.evaluate(FARP)
    print('U5b 补给中:', mid, flush=True)
    assert mid['display'] == 'block' and mid['active'] and mid['bar'] != 'none', ('U5b: 补给中进度条应显示', mid)
    assert mid['fill'] not in ('', '0%'), ('U5b: 进度条应有进度', mid)
    H.step_until(pg, "() => __dbg.resources.state().resupplied === true", 12, chunk=.25, label='补给完成')
    H.step(pg, .5)
    done = pg.evaluate(FARP)
    print('U5b 补给完成:', done, flush=True)
    assert done['gun'] >= 1000, ('U5b: 补给后应满弹', done)
    assert not done['active'] and done['bar'] == 'none', ('U5b: 补给到 100% 后进度条应隐藏', done)
    assert '再装填' not in done['text'], ('U5b: 补给完成后不应残留进度文案', done)
    # v7-final：仍停在坪上悬停时提示条改写「补给完成」，不再提示「悬停 3 秒完成补给」
    assert done['display'] == 'block' and '补给完成' in done['text'], ('U5b: 满油满弹悬停时应提示补给完成', done)
    assert '悬停' not in done['text'] and '秒完成补给' not in done['text'], ('U5b: 补给完成后不应再提示悬停补给', done)
    H.step(pg, 1.5)
    later = pg.evaluate(FARP)
    assert '补给完成' in later['text'] and not later['active'], ('U5b: 继续悬停不应重复补给或回退文案', later)
    print('U5b PASS: 补给进度条出现→完成后隐藏，文案改为补给完成', flush=True)


def run(pg):
    prepare(pg)
    u5a_cruise_takeover(pg)
    u5b_farp_resupply(pg)
    print('V7 sortie/farp OK: U5 巡航接管按钮复位 + FARP 补给条隐藏', flush=True)


if __name__ == '__main__':
    H.guarded_main(run, base_url=URL, hard_timeout=240)
