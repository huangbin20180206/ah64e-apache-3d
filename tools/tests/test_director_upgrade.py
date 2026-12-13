# -*- coding: utf-8 -*-
"""制作人级全面升级与复核修复浏览器端到端综合验收（真实 dist + 截图留档）。"""
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H


def run(pg):
    pg.wait_for_function("() => !!(window.__dbg && __dbg.apache && __dbg.rig && __dbg.fp && __dbg.HOST.serviceActions)", timeout=90000)
    pg.wait_for_function("() => Number(getComputedStyle(document.getElementById('loading')).opacity) < 0.01", timeout=20000)
    pg.evaluate("document.querySelector('#hint-close')?.click()")

    # 1. 水面世界法线 + 旋翼盘径向渲染验证（无 console/pageerror）
    pg.evaluate("""() => {
      __dbg.HOST.appMode.set('show');
      document.querySelector('#terrain-row [data-terrain="water"]')?.click();
      __dbg.S.running = true; __dbg.S.spin = 1.0;
      __dbg.orbit.dist = __dbg.orbit.tDist = 24; __dbg.orbit.phi = __dbg.orbit.tPhi = 1.12; __dbg.orbit.fly = null;
    }""")
    H.step(pg, 0.35)
    pg.wait_for_timeout(120)
    pg.screenshot(path=H.output_path('shot_water_and_rotor.png'))

    # 2. 进入标准战役任务 3-2（空优），验证战术雷达敌机显示、play 机务面板展开不遮挡任务卡
    pg.evaluate("""() => {
      __dbg.progress._mem.allUnlocked = true;
      __dbg.HOST.appMode.set('play');
      document.querySelector('#levelmap .lm-close')?.click();
      __dbg.startLevel('3-2');
    }""")
    pg.wait_for_function("() => __dbg.mission && __dbg.mission.levelId === '3-2'", timeout=15000)
    pg.locator('#service-toggle').click()
    pg.wait_for_function("() => !document.getElementById('service-panel').hidden", timeout=5000)
    overlap = pg.evaluate("""() => {
      const r = id => document.getElementById(id).getBoundingClientRect();
      const inter = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y));
      const p = r('service-panel'), m = r('mission'), panel = r('panel');
      return { p, m, panel, areaMission: inter(p, m), areaPanel: inter(p, panel) };
    }""")
    assert overlap['areaMission'] == 0 and overlap['areaPanel'] == 0, ('play 模式机务面板与任务卡或右侧面板重叠', overlap)
    pg.screenshot(path=H.output_path('shot_play_service_open.png'))
    pg.locator('#service-close').click()

    # 起飞、推进任务并查战术雷达能否看见敌机（不再假报空域净空）
    pg.evaluate("""() => {
      const d = __dbg.mission.deployment;
      __dbg.beginMission();
      __dbg.FLY.state = 'hover';
      __dbg.FLY.x = d.rally.x; __dbg.FLY.z = d.rally.z; __dbg.FLY.alt = 18;
      __dbg.S.running = true; __dbg.S.spin = 1.0;
    }""")
    H.step(pg, 0.4)
    pg.wait_for_timeout(300)
    radar_cnt = pg.evaluate("document.getElementById('tac-radar-cnt')?.textContent || ''")
    assert '空域净空' not in radar_cnt and '威胁' in radar_cnt, ('3-2 战术雷达漏报敌机/威胁', radar_cnt)
    pg.screenshot(path=H.output_path('shot_radar_populated.png'))

    # 3. FPV IHADSS 全分辨率清晰平显 + 俯冲 0 视差 + Tab 手切目标 + 屏外后方箭头方向
    pg.evaluate("__dbg.fp.enter()")
    pg.wait_for_function("() => __dbg.fp.active", timeout=8000)
    pg.evaluate("""() => {
      __dbg.fp.vPitch = 1.1;
      for (let i = 0; i < 30; i++) __dbg.step(1/30, 1/30);
    }""")
    H.step(pg, 0.2)
    pg.wait_for_timeout(120)
    aim_err = pg.evaluate("""() => {
      const camFwd = __dbg.fp.aimDir.clone().set(0, 0, -1).applyQuaternion(__dbg.W.camera.quaternion).normalize();
      const aim = __dbg.fp.aimDir.clone().normalize();
      const angleDeg = Math.acos(Math.max(-1, Math.min(1, camFwd.dot(aim)))) * 180 / Math.PI;
      const cv = document.getElementById('fp-ihadss');
      const ctx = cv.getContext('2d');
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const data = ctx.getImageData(Math.floor(cv.width * 0.44), Math.floor(38 * dpr), Math.floor(cv.width * 0.12), Math.floor(170 * dpr)).data;
      let lit = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 10) lit++;
      return { angleDeg, lit, w: cv.width, h: cv.height, dofActive: __dbg.composer._dofActive };
    }""")
    assert aim_err['angleDeg'] < 1.0, ('FPV 俯冲准星视线仍存在视差', aim_err)
    assert aim_err['lit'] > 20 and aim_err['w'] >= 1280, ('IHADSS 平显未在顶部航向带渲染像素', aim_err)
    pg.screenshot(path=H.output_path('shot_fpv_ihadss_hd.png'))

    # Tab 切目标 + FPV 下开启航线巡航不断崖坠地
    pg.keyboard.press('Tab')
    H.step(pg, 0.1)
    pg.evaluate("""() => {
      const h = __dbg.mission.deployment.home;
      __dbg.FLY.x = h.x; __dbg.FLY.z = h.z; __dbg.FLY.alt = 24;
      document.getElementById('sortie-cruise')?.click();
    }""")
    H.step(pg, 0.3)
    cruise = pg.evaluate("({ fp: __dbg.fp.active, state: __dbg.FLY.state, alt: __dbg.FLY.alt, on: __dbg.HOST.sortie.state().on })")
    assert not cruise['fp'] and cruise['state'] == 'hover' and cruise['alt'] > 12 and cruise['on'], (
        'FPV 中切换航线巡航发生坠地或意外中断', cruise)

    # 4. 火箭落地溅射 + FARP 进度条可见 + limited_ammo 下 HF 离线与提示一致
    pg.evaluate("""() => {
      __dbg.HOST.sortie.stop();
      __dbg.startMission('limited_ammo');
      __dbg.beginMission();
      const T = __dbg.targets;
      const tr = T.targets.find(t => t.alive && t.type === 'truck') || T.targets.find(t => t.alive);
      tr.hp = tr.hp0 = 4;
      const before = tr.hp;
      T.splash(tr.pos.x + 2.5, tr.pos.z, 4.5, 2, null, true, { x: 0, y: 0, z: 1 });
      window.__splashDmg = before - tr.hp;
      __dbg.damageSys.sys.weapons = 100; __dbg.damageSys.recompute();
      __dbg.rig._hfOff = true; __dbg.rig.hfAmmo = 4;
    }""")
    assert pg.evaluate("window.__splashDmg > 0"), '火箭落地溅射未造成范围伤害'
    pg.keyboard.press('f')
    toast_txt = pg.evaluate("document.getElementById('toast')?.textContent || ''")
    assert '离线' in toast_txt and '无法维修' in toast_txt, ('limited_ammo 下 HF 离线按 F 提示仍矛盾', toast_txt)
    pg.evaluate("""() => {
      __dbg.damageSys.reset();
      __dbg.startMission('standard');
      __dbg.beginMission();
      const r = __dbg.resources;
      r.fuel = 40;
      __dbg.FLY.state = 'ground'; __dbg.FLY.x = 0; __dbg.FLY.z = 0; __dbg.FLY.alt = 0;
    }""")
    H.step(pg, 1.5)
    pg.wait_for_timeout(120)
    farp_ui = pg.evaluate("""() => {
      const el = document.getElementById('farp-hud');
      const bar = el.querySelector('.farp-bar');
      return { shown: el.style.display, active: el.classList.contains('rtb-active'), barDisplay: getComputedStyle(bar).display };
    }""")
    assert farp_ui['active'] and farp_ui['barDisplay'] != 'none', ('FARP 进度条仍未显示', farp_ui)
    pg.screenshot(path=H.output_path('shot_farp_and_hf_offline.png'))

    # 5. SEAD 雷达/SAM 设施纳入锁定 + 4-2 夜间铁路与 5-2 水库视觉留档
    for lvl in ['4-2', '5-2', '3-1']:
        assert pg.evaluate("id => __dbg.startLevel(id)", lvl), lvl
        pg.evaluate("""() => {
          const d = __dbg.mission.deployment, F = __dbg.FLY, O = __dbg.orbit;
          __dbg.beginMission(); F.state = 'hover'; F.alt = 24; F.x = d.rally.x; F.z = d.rally.z;
          __dbg.S.running = true; __dbg.S.spin = 1;
          O.target.set(d.rally.x, 2, d.rally.z); O.tTarget.copy(O.target);
          O.theta = O.tTheta = 0.55; O.phi = O.tPhi = 1.1; O.dist = O.tDist = 75; O.fly = null;
        }""")
        H.step(pg, 0.35)
        pg.wait_for_timeout(100)
        if lvl == '3-1':
            sead_cnt = pg.evaluate("__dbg.narrative ? __dbg.narrative.strikeTargets().length : 0")
            assert sead_cnt >= 2, ('3-1 SEAD 设施未进入锁定候选', sead_cnt)
        shot_file = H.output_path('shot_mission_%s.png' % lvl)
        pg.screenshot(path=shot_file)
        from PIL import Image
        im = Image.open(shot_file).convert('RGB')
        iw, ih = im.size
        px = list(im.crop((iw // 4, ih // 4, 3 * iw // 4, 3 * ih // 4)).get_flattened_data() if hasattr(Image.Image, 'get_flattened_data') else im.crop((iw // 4, ih // 4, 3 * iw // 4, 3 * ih // 4)).getdata())
        rgb_mean = sum((c[0] + c[1] + c[2]) / 3.0 for c in px) / len(px)
        assert rgb_mean > 20, ('场景画面过暗/疑似黑屏', lvl, rgb_mean)

    summary = {'aim_err': aim_err, 'cruise': cruise, 'farp_ui': farp_ui, 'hf_toast': toast_txt, 'radar_cnt': radar_cnt}
    Path(H.output_path('director_upgrade_summary.json')).write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding='utf-8')
    print('DIRECTOR_UPGRADE_BROWSER_PASS', json.dumps(summary, ensure_ascii=False))


H.guarded_main(run, hard_timeout=240)
