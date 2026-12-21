# -*- coding: utf-8 -*-
"""阶段四：完整自然任务端到端浏览器验收（无靶标销毁作弊 / 无状态瞬移）。"""
import hashlib
import json
import math
import os
import sys
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H

ROOT = Path(__file__).resolve().parents[2]
READY = "() => !!(window.__dbg && __dbg.apache && __dbg.step && __dbg.targets && __dbg.progress && __dbg.HOST && __dbg.HOST.sortie)"
OUT_DIR = Path(H.output_path('stage4-natural-e2e'))


def fresh_save(**extra):
    base = dict(
        schema_version=3,
        levels={'1-1': {'best': 'A', 'bestScore': 850, 'stars': 2, 'clears': 1}},
        extraUnlocked=[],
        migratedFrom=None,
        allUnlocked=False,
        campaignIntel={},
    )
    base.update(extra)
    return base


def reload_with_save(pg, save):
    pg.evaluate(
        "s => { localStorage.setItem('ah64_progress', JSON.stringify(s)); localStorage.removeItem('ah64_campaign'); }",
        save,
    )
    pg.goto('about:blank')
    pg.goto(H.BASE + '/?launch=1&nocine=1&nocut=1#play', wait_until='domcontentloaded')
    pg.wait_for_function(READY, timeout=90000)
    pg.wait_for_function("() => Number(getComputedStyle(document.getElementById('loading')).opacity) < 0.01", timeout=20000)
    pg.evaluate("document.querySelector('#hint-close')?.click(); if (__dbg.audio) __dbg.audio.enabled = false;")
    H.step(pg, 0.25)


def fp_aim(pg, tx, tz, ty=0.9, level=False):
    """在 FPV 下将航向与俯仰朝向目标，不瞬移机体位置。"""
    pg.evaluate(
        """([tx, tz, ty, level]) => {
          const F = __dbg.FLY, fp = __dbg.fp;
          fp.vYaw = Math.atan2(tx - F.x, tz - F.z);
          if (level) {
            fp.vPitch = 0;
          } else {
            const hd = Math.max(4, Math.hypot(tx - F.x, tz - F.z));
            const dy = Math.max(1, F.alt - ty);
            fp.vPitch = Math.min(1.65, Math.atan2(dy, hd) / 0.55);
          }
        }""",
        [tx, tz, ty, level],
    )
    H.step(pg, 0.35)


def fp_fly_to_standoff(pg, tx, tz, min_d=24.0, max_d=42.0, max_sec=28.0):
    """在 FPV 下用真实 W/S 键接近或拉开到交战距离，并保持安全悬停高度。"""
    elapsed = 0.0
    while elapsed < max_sec:
        info = pg.evaluate(
            "([tx, tz]) => ({ d: Math.hypot(tx - __dbg.FLY.x, tz - __dbg.FLY.z), alt: __dbg.FLY.alt })",
            [tx, tz],
        )
        d, alt = info['d'], info['alt']
        if min_d <= d <= max_d:
            break
        if alt < 10.0:
            pg.keyboard.down('r')
            H.step(pg, 0.4)
            pg.keyboard.up('r')
        fp_aim(pg, tx, tz, level=True)
        key = 'w' if d > max_d else 's'
        pg.keyboard.down(key)
        H.step(pg, 0.5)
        pg.keyboard.up(key)
        elapsed += 0.5
    H.step(pg, 0.7)
    return pg.evaluate("([tx, tz]) => Math.hypot(tx - __dbg.FLY.x, tz - __dbg.FLY.z)", [tx, tz])


def run(pg):
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    page_errors, console_errors, network_errors = [], [], []
    pg.on('pageerror', lambda err: page_errors.append(str(err)))
    pg.on('console', lambda msg: console_errors.append(msg.text) if msg.type == 'error' else None)
    pg.on('requestfailed', lambda req: network_errors.append(f"requestfailed {req.url} {req.failure}"))
    pg.on('response', lambda res: network_errors.append(f"HTTP {res.status} {res.url}") if res.status >= 400 else None)

    pg.wait_for_function(READY, timeout=90000)
    resp = pg.request.get(H.BASE + '/index.html')
    assert resp.ok, resp.status
    bundle_hash = hashlib.sha256((ROOT / 'dist' / 'index.html').read_bytes()).hexdigest()
    assert hashlib.sha256(resp.body()).hexdigest() == bundle_hash, 'HTTP 服务与当前 dist/index.html 不一致'

    # ---- Phase A: 2-1 自然完整任务闭环（选关→起飞→巡航→三武器实弹交战→清场→返航落地结算→2-2 解锁）----
    reload_with_save(pg, fresh_save())
    assert pg.evaluate("__dbg.progress.isUnlocked('2-1') && !__dbg.progress.isUnlocked('2-2')"), '前置解锁态异常'

    pg.wait_for_function("() => document.querySelector('#levelmap .lm-preview-btn[data-preview=\"2-1\"]') !== null", timeout=15000)
    pg.locator('#levelmap .lm-preview-btn[data-preview="2-1"]').click()
    pg.locator('#levelmap .lm-preview-start').click()
    pg.wait_for_function("() => __dbg.mission && __dbg.mission.levelId === '2-1' && __dbg.mission.phase === 'briefing'", timeout=15000)
    H.step(pg, 0.25)

    # 真实点击任务准备切换，验证有效再切回 direct
    pg.locator('.mission-preparation input[name="mission-prep-route"][value="flank"]').click()
    assert pg.evaluate("__dbg.mission.preparation.routeId") == 'flank'
    pg.locator('.mission-preparation input[name="mission-prep-route"][value="direct"]').click()
    assert pg.evaluate("__dbg.mission.preparation.routeId") == 'direct'
    pg.evaluate("document.querySelector('#keycard .kc-dismiss')?.click(); if (document.activeElement) document.activeElement.blur();")
    pg.screenshot(path=str(OUT_DIR / 'shot_2_1_briefing.png'))

    # 自然按键 T：自动启动旋翼并爬升起飞（不注入 S.running/S.spin）
    pg.keyboard.press('t')
    H.step(pg, 0.1)
    assert pg.evaluate("__dbg.S._autoTO === true && __dbg.S.running === true"), '按键 T 应触发自动起飞'
    assert pg.evaluate("__dbg.HOST.missionPreparation.locked() === true"), '起飞锁定后准备控件必须锁定'
    H.step_until(pg, "() => __dbg.FLY.state === 'hover' && __dbg.FLY.alt > 4 && __dbg.mission.phase === 'active'", 35, chunk=1.5, label='2-1自然起飞')
    pg.screenshot(path=str(OUT_DIR / 'shot_2_1_takeoff.png'))

    # 自然巡航出动到集结点
    pg.locator('#sortie-cruise').click()
    pg.evaluate("if (document.activeElement) document.activeElement.blur();")
    assert pg.evaluate("__dbg.HOST.sortie.state().on === true"), '巡航按钮未接通'
    H.step_until(pg, "() => __dbg.mission.rallyReached && !__dbg.HOST.sortie.state().on", 180, chunk=6.0, label='2-1自然巡航至集结点')

    init_ammo = pg.evaluate("({gun: __dbg.rig.gunAmmo, rk: __dbg.rig.rocketAmmo, hf: __dbg.rig.hfAmmo, alive: __dbg.targets.targets.filter(t => t.alive && !t.benched).length})")
    assert init_ammo['alive'] == 8, init_ammo

    # 切入第一人称座舱（KeyC），用真实航行与三武器实弹交战
    pg.keyboard.press('c')
    pg.wait_for_function("() => !!(__dbg.fp && __dbg.fp.active)", timeout=8000)

    # 找到首个目标并飞入交战距离
    first = pg.evaluate("""() => {
      const F = __dbg.FLY;
      const alive = __dbg.targets.targets.filter(t => t.alive && !t.benched)
        .sort((a, b) => Math.hypot(a.pos.x - F.x, a.pos.z - F.z) - Math.hypot(b.pos.x - F.x, b.pos.z - F.z));
      return alive.length ? {x: alive[0].pos.x, z: alive[0].pos.z, type: alive[0].type} : null;
    }""")
    fp_fly_to_standoff(pg, first['x'], first['z'], min_d=24.0, max_d=42.0, max_sec=28.0)
    fp_aim(pg, first['x'], first['z'], level=False)

    # 1) 机炮实弹点射（KeyG）
    pg.keyboard.down('g')
    H.step(pg, 0.7)
    pg.keyboard.up('g')
    gun_after = pg.evaluate("__dbg.rig.gunAmmo")
    assert gun_after < init_ammo['gun'], ('KeyG 未消耗机炮弹药', init_ammo['gun'], gun_after)

    # 2) 火箭弹实弹齐射（KeyX）
    pg.keyboard.down('x')
    H.step(pg, 0.45)
    pg.keyboard.up('x')
    rk_after = pg.evaluate("__dbg.rig.rocketAmmo")
    assert rk_after < init_ammo['rk'], ('KeyX 未消耗火箭弹', init_ammo['rk'], rk_after)

    # 3) 地狱火导弹锁定发射（KeyF）并抓拍战斗截图
    tank = pg.evaluate("""() => {
      const F = __dbg.FLY;
      const alive = __dbg.targets.targets.filter(t => t.alive && !t.benched && (t.type === 'tank' || t.type === 'truck'))
        .sort((a, b) => Math.hypot(a.pos.x - F.x, a.pos.z - F.z) - Math.hypot(b.pos.x - F.x, b.pos.z - F.z));
      return alive.length ? {x: alive[0].pos.x, z: alive[0].pos.z, type: alive[0].type} : null;
    }""")
    if tank:
        fp_fly_to_standoff(pg, tank['x'], tank['z'], min_d=26.0, max_d=44.0, max_sec=12.0)
        fp_aim(pg, tank['x'], tank['z'], level=False)
    pg.keyboard.press('f')
    H.step(pg, 0.35)
    hf_after = pg.evaluate("__dbg.rig.hfAmmo")
    assert hf_after < init_ammo['hf'], ('KeyF 未发射地狱火', init_ammo['hf'], hf_after)
    pg.screenshot(path=str(OUT_DIR / 'shot_2_1_combat.png'))
    H.step(pg, 2.2)

    # 自然战斗循环清空 2-1 全部 8 个地面目标（不使用 targets.destroy 作弊）
    for _ in range(32):
        next_t = pg.evaluate("""() => {
          const F = __dbg.FLY;
          const alive = __dbg.targets.targets.filter(t => t.alive && !t.benched);
          if (!alive.length) return null;
          const hf = __dbg.rig.hfAmmo;
          const prio = { tank: 0, truck: 1, barrel: 2 };
          alive.sort((a, b) => {
            if (hf > 0 && prio[a.type] !== prio[b.type]) return prio[a.type] - prio[b.type];
            return Math.hypot(a.pos.x - F.x, a.pos.z - F.z) - Math.hypot(b.pos.x - F.x, b.pos.z - F.z);
          });
          const t = alive[0];
          return { x: t.pos.x, z: t.pos.z, type: t.type, left: alive.length, hf, gun: __dbg.rig.gunAmmo, rk: __dbg.rig.rocketAmmo, alt: F.alt };
        }""")
        if not next_t:
            break
        if next_t['alt'] < 8.0:
            pg.keyboard.down('r')
            H.step(pg, 0.6)
            pg.keyboard.up('r')
        fp_fly_to_standoff(pg, next_t['x'], next_t['z'], min_d=24.0, max_d=42.0, max_sec=16.0)
        fp_aim(pg, next_t['x'], next_t['z'], level=False)
        if next_t['hf'] > 0 and next_t['type'] in ('tank', 'truck'):
            pg.keyboard.press('f')
            H.step(pg, 2.2)
        else:
            pg.keyboard.down('g')
            if next_t['rk'] > 0:
                pg.keyboard.down('x')
            H.step(pg, 0.9)
            pg.keyboard.up('x')
            pg.keyboard.up('g')
            H.step(pg, 0.3)

    H.step_until(pg, "() => !__dbg.rig.hasPendingDamage()", 8.0, chunk=0.4, label='等待在途弹体落定')
    if pg.evaluate("!!(__dbg.fp && __dbg.fp.active)"):
        pg.keyboard.press('c')
        pg.wait_for_function("() => !(__dbg.fp && __dbg.fp.active)", timeout=8000)

    mid_state = pg.evaluate("""() => ({
      alive: __dbg.targets.targets.filter(t => t.alive && !t.benched).length,
      hits: __dbg.mission.hits,
      hitsBy: __dbg.mission.hitsBy,
      returning: __dbg.mission.returning,
      phase: __dbg.mission.phase,
      unlocked22: __dbg.progress.isUnlocked('2-2'),
      ammo: {gun: __dbg.rig.gunAmmo, rk: __dbg.rig.rocketAmmo, hf: __dbg.rig.hfAmmo}
    })""")
    used_total = (init_ammo['gun'] - mid_state['ammo']['gun']) + (init_ammo['rk'] - mid_state['ammo']['rk']) + (init_ammo['hf'] - mid_state['ammo']['hf'])
    assert mid_state['alive'] == 0, ('自然实弹战斗应清空全部 8 个目标', mid_state)
    assert mid_state['hits'] > 0 and used_total > 0, (mid_state, used_total)
    assert mid_state['returning'] is True and mid_state['phase'] == 'active', mid_state
    assert mid_state['unlocked22'] is False, '返航落地前不得解锁 2-2'

    # 安装进度写入探针并执行自然返航与落地归队
    pg.evaluate("""() => {
      window.__e2eProgressWrites = [];
      const orig = Storage.prototype.setItem;
      Storage.prototype.setItem = function(k, v) {
        if (k === 'ah64_progress') window.__e2eProgressWrites.push(JSON.parse(v));
        return orig.call(this, k, v);
      };
      window.__restoreE2eSpy = () => { Storage.prototype.setItem = orig; };
    }""")
    pg.locator('#sortie-return').click()
    pg.evaluate("if (document.activeElement) document.activeElement.blur();")
    assert pg.evaluate("__dbg.HOST.sortie.state().on && __dbg.HOST.sortie.state().returning"), '返航按钮未接通'
    H.step_until(pg, "() => !__dbg.HOST.sortie.state().on && Math.hypot(__dbg.FLY.x, __dbg.FLY.z) < 8", 180, chunk=6.0, label='2-1自然返航回坪')
    if pg.evaluate("__dbg.FLY.state === 'hover'"):
        pg.keyboard.press('t')
    H.step_until(pg, "() => __dbg.mission && __dbg.mission.phase === 'done'", 18, chunk=0.4, label='2-1落地归队结算')
    pg.screenshot(path=str(OUT_DIR / 'shot_2_1_complete.png'))
    H.step(pg, 2.0)

    done_state = pg.evaluate("""() => {
      const writes = window.__e2eProgressWrites ? window.__e2eProgressWrites.length : -1;
      if (window.__restoreE2eSpy) window.__restoreE2eSpy();
      return {
        writes,
        clears21: __dbg.progress.rec('2-1').clears,
        stars21: __dbg.progress.rec('2-1').stars,
        unlocked22: __dbg.progress.isUnlocked('2-2'),
        hp: __dbg.S.hp,
      };
    }""")
    assert done_state['writes'] == 1, ('结算写入次数必须严格等于 1', done_state)
    assert done_state['clears21'] == 1 and done_state['unlocked22'] is True, done_state

    # N 键推进下一关 2-2
    pg.evaluate("if (document.activeElement) document.activeElement.blur();")
    pg.keyboard.press('n')
    pg.wait_for_function("() => __dbg.mission && __dbg.mission.levelId === '2-2' && __dbg.mission.phase === 'briefing'", timeout=10000)
    next_level = pg.evaluate("__dbg.mission.levelId")

    # ---- Phase B: 阶段 3 扩展验证（4-2 准备界面 + 5-4 -> 5-5 战役连续性）----
    reload_with_save(pg, fresh_save(allUnlocked=True, campaignIntel={'5-4': {'version': 1, 'radarSuppressed': True}}))
    pg.wait_for_function("() => document.querySelector('#levelmap .lm-preview-btn[data-preview=\"4-2\"]') !== null", timeout=15000)
    pg.locator('#levelmap .lm-preview-btn[data-preview="4-2"]').click()
    pg.locator('#levelmap .lm-preview-start').click()
    pg.wait_for_function("() => __dbg.mission && __dbg.mission.levelId === '4-2' && __dbg.mission.phase === 'briefing'", timeout=15000)

    pg.locator('.mission-preparation input[name="mission-prep-route"][value="flank"]').click()
    pg.locator('.mission-preparation input[name="mission-prep-loadout"][value="unguided"]').click()
    H.step(pg, 0.2)
    prep_42 = pg.evaluate("""() => ({
      prep: __dbg.mission.preparation,
      ammo: __dbg.HOST.missionPreparation.ammo(__dbg.mission),
      ammoText: document.querySelector('.mission-preparation .preparation-ammo')?.textContent || '',
    })""")
    assert prep_42['prep']['routeId'] == 'flank' and prep_42['prep']['loadoutId'] == 'unguided', prep_42
    # 4-2 是纯低空航路任务，没有坦克目标；无地狱火挂载只保留基础 38 枚火箭。
    assert prep_42['ammo']['hellfire'] == 0 and prep_42['ammo']['gun'] == 1200 and prep_42['ammo']['rocket'] == 38, prep_42
    assert '火箭 38' in prep_42['ammoText'] and '地狱火 0' in prep_42['ammoText'], prep_42
    pg.screenshot(path=str(OUT_DIR / 'shot_4_2_prep.png'))

    # 验证 5-4 -> 5-5 战役连续性
    pg.evaluate("document.querySelector('#btn-levelmap').click()")
    pg.locator('#levelmap .lm-preview-btn[data-preview="5-5"]').click()
    preview_status = pg.locator('#levelmap .campaign-intel').get_attribute('data-status')
    preview_copy = pg.locator('#levelmap .lm-preview .campaign-intel-copy').text_content()
    expected_55 = '已确认：5-4 高原雷达站与防空发射车均已摧毁；山口低空入口已打开，但雷暴纵队威胁仍在。'
    assert preview_status == 'confirmed' and preview_copy == expected_55, (preview_status, preview_copy)
    pg.locator('#levelmap .lm-preview-start').click()
    pg.wait_for_function("() => __dbg.mission && __dbg.mission.levelId === '5-5' && __dbg.mission.phase === 'briefing'", timeout=15000)
    briefing_copy = pg.locator('#mission-body .campaign-intel-copy').text_content()
    assert briefing_copy == preview_copy, (preview_copy, briefing_copy)

    assert not page_errors and not console_errors and not network_errors, (
        '页面零报错约束失败', page_errors, console_errors, network_errors
    )

    summary = {
        'bundle_sha256': bundle_hash,
        'phaseA_2_1': {
            'init_ammo': init_ammo,
            'after_combat': mid_state,
            'done_state': done_state,
            'next_level': next_level,
        },
        'phaseB_4_2_prep': prep_42,
        'phaseB_5_5_intel': {'status': preview_status, 'copy': briefing_copy},
    }
    (OUT_DIR / 'summary.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding='utf-8')
    print('NATURAL_MISSION_E2E_PASS', json.dumps(done_state, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    H.guarded_main(run, hard_timeout=300)
