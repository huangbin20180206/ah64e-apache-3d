# -*- coding: utf-8 -*-
"""Sprint 4 操控升级端到端验证：街机快飞开关持久化 + 径向轮盘 + Dual-Rumble 档位 + 陀螺仪降级。"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H


def run(pg):
    pg.goto(H.BASE + '/?nocine=1&nocut=1', wait_until='domcontentloaded')
    pg.wait_for_function("() => !!(window.__dbg && __dbg.HOST.keyBindings && __dbg.HOST.radialWheel && __dbg.HOST.gyroState)", timeout=90000)
    pg.evaluate("__dbg.S._guide=0; __dbg.S.mode='show'; __dbg.S.running=false")
    H.step(pg, 0.3)

    # A) 街机快飞默认关闭；勾选后持久化到 localStorage 并写回 S.arcadeFly
    st0 = pg.evaluate("({arcade: __dbg.S.arcadeFly, checked: document.getElementById('chk-arcade').checked})")
    assert st0 == {'arcade': False, 'checked': False}, ('街机快飞默认应关闭', st0)
    pg.evaluate("document.getElementById('chk-arcade').click()")
    H.step(pg, 0.1)
    st1 = pg.evaluate("({arcade: __dbg.S.arcadeFly, saved: localStorage.getItem('ah64_arcade_fly')})")
    assert st1 == {'arcade': True, 'saved': '1'}, ('勾选后应持久化', st1)
    pg.evaluate("document.getElementById('chk-arcade').click()")
    H.step(pg, 0.1)
    assert pg.evaluate("localStorage.getItem('ah64_arcade_fly')") == '0', '取消勾选应持久化关闭'

    # B) 街机快飞一键起飞：冷机按 T 也应置 running + _autoTO
    pg.evaluate("__dbg.FLY.state='ground'; __dbg.S.running=false; __dbg.S.spin=0; __dbg.S._autoTO=false")
    pg.evaluate("document.getElementById('chk-arcade').click()")
    H.step(pg, 0.1)
    pg.keyboard.press('t')
    H.step(pg, 0.2)
    ato = pg.evaluate("({running: __dbg.S.running, auto: __dbg.S._autoTO})")
    assert ato['running'] is True and ato['auto'] is True, ('街机快飞冷机按 T 应热机并排队自动起飞', ato)
    # 等转速到位后自动离地（真实 loop 推进）
    H.step_until(pg, "() => __dbg.FLY.state !== 'ground'", 30, chunk=0.5, label='arcade auto takeoff')
    pg.evaluate("__dbg.FLY.state='ground'; __dbg.S.running=false; __dbg.S._autoTO=false; document.getElementById('chk-arcade').click()")
    H.step(pg, 0.2)

    # C) 径向轮盘：Backquote 呼出 → 方向键选扇区 → Enter 提交（选机位/夜视/武器）
    pg.evaluate("__dbg.S.weaponSel='gun'; __dbg.S._reducedMotion=false")
    pg.keyboard.down('`')
    H.step(pg, 0.15)
    w0 = pg.evaluate("__dbg.HOST.radialWheel.state()")
    assert w0['open'] is True, ('按 ` 应呼出径向轮盘', w0)
    assert pg.evaluate("__dbg.S._radialOpen === true"), '轮盘打开应置 S._radialOpen 供 loop 轻微慢动作'
    assert pg.evaluate("document.getElementById('radial-wheel').style.display") == 'block'
    # 顺时针两下：首次落 0 号（机炮），再进一格 → 火箭
    pg.keyboard.press('ArrowRight')
    pg.keyboard.press('ArrowRight')
    pg.keyboard.press('Enter')
    H.step(pg, 0.1)
    w1 = pg.evaluate("({open: __dbg.HOST.radialWheel.state().open, sel: __dbg.S.weaponSel})")
    assert w1 == {'open': False, 'sel': 'rk'}, ('Enter 应提交第一格并切主武器为火箭', w1)
    # Esc 取消不改状态
    pg.keyboard.down('`')
    H.step(pg, 0.1)
    pg.keyboard.press('Escape')
    H.step(pg, 0.1)
    assert pg.evaluate("__dbg.HOST.radialWheel.state().open") is False
    assert pg.evaluate("__dbg.S.weaponSel") == 'rk', 'Esc 取消不应改主武器'
    pg.keyboard.up('`')
    pg.evaluate("__dbg.S.weaponSel='gun'")

    # D) 陀螺仪：无 requestPermission 的环境下勾选应授权成功；模拟拒绝时静默降级
    g = pg.evaluate("""() => new Promise(resolve => {
      const prev = window.DeviceOrientationEvent;
      const fake = {}; fake.requestPermission = () => Promise.resolve('denied');
      window.DeviceOrientationEvent = fake;
      __dbg.HOST.requestGyroAim(true, ok => { window.DeviceOrientationEvent = prev; resolve({ ok, aim: __dbg.S.gyroAim, checked: document.getElementById('chk-gyro').checked }); });
    })""")
    assert g['ok'] is False and g['aim'] is False and g['checked'] is False, ('陀螺仪拒绝时应静默降级并回弹复选框', g)
    g2 = pg.evaluate("""() => new Promise(resolve => {
      const prev = window.DeviceOrientationEvent;
      const fake = {}; fake.requestPermission = () => Promise.resolve('granted');
      window.DeviceOrientationEvent = fake;
      __dbg.HOST.requestGyroAim(true, ok => { const aim = __dbg.S.gyroAim; __dbg.HOST.requestGyroAim(false, () => { window.DeviceOrientationEvent = prev; resolve({ ok, aim, off: __dbg.S.gyroAim }); }); });
    })""")
    assert g2 == {'ok': True, 'aim': True, 'off': False}, ('陀螺仪授权成功应开启、关闭应复位', g2)

    # E) Dual-Rumble 档位：注入假手柄，验证强弱频 profile 与总开关
    r = pg.evaluate("""() => {
      const calls = [];
      const fake = __dbg.HOST.makeGamepad({ playEffect: (type, p) => { calls.push({ type, s: p.strongMagnitude, w: p.weakMagnitude, d: p.duration }); return true; } });
      fake.rumble(0.5, 45, 'gun'); fake.rumble(1, 220, 'hit');
      return calls;
    }""")
    assert r[0]['type'] == 'dual-rumble' and r[0]['w'] > r[0]['s'], ('机炮应弱高频主导', r[0])
    assert r[1]['s'] > r[1]['w'], ('中弹应强低频主导', r[1])
    pg.evaluate("document.getElementById('chk-padrumble').click()")
    H.step(pg, 0.1)
    assert pg.evaluate("__dbg.S.padRumble") is False and pg.evaluate("localStorage.getItem('ah64_pad_rumble')") == '0'
    pg.evaluate("document.getElementById('chk-padrumble').click()")
    H.step(pg, 0.1)

    # F) 移动端拇指热区：触屏媒体查询内扩伪元素命中区。
    # A6：原运行时注入的 #s4-input-css 样式已迁入 product.css 静态表（首屏内联），
    # 改从文档样式表汇总文本（桌面视口下 computed 为 none，故查规则文本）。
    hot = pg.evaluate("""() => {
      let text = '';
      for (const sheet of Array.from(document.styleSheets)) {
        try { for (const r of Array.from(sheet.cssRules || [])) text += r.cssText + ' '; } catch (_) {}
      }
      return { has: text.includes('#mstick-l::after'), text };
    }""")
    assert hot['has'] and 'inset: -16px' in hot['text'], ('摇杆应保留扩大的拇指热区伪元素', hot['has'])
    assert '#radial-btn' in hot['text'] and '#radial-wheel' in hot['text'], '轮盘与长按按钮样式应已在文档样式表'
    print('Sprint 4 端到端通过：街机快飞/轮盘/陀螺仪降级/Dual-Rumble/拇指热区')


H.guarded_main(run, hard_timeout=240)
print('PASS')
