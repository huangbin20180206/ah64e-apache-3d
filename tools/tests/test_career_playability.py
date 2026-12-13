# -*- coding: utf-8 -*-
"""单机可玩性总监升级端到端回归：生涯战备整备、实时连击动量条、无尽波次主题与战术空投、三星差距战报。"""
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / 'docs' / 'evidence' / 'director-playability-2026-12-13'


def run(pg):
    pg.wait_for_function("() => !!(window.__dbg && __dbg.apache && __dbg.career && __dbg.arcade && __dbg.samwar)", timeout=90000)
    pg.wait_for_function("() => Number(getComputedStyle(document.getElementById('loading')).opacity) < 0.01", timeout=20000)
    pg.evaluate("""() => {
      localStorage.removeItem('ah64_career_v1');
      localStorage.removeItem('ah64_progress');
      document.querySelector('#hint-close')?.click();
      if (__dbg.career) __dbg.career.reset();
      if (__dbg.progress) __dbg.progress.reset();
      if (__dbg.audio) __dbg.audio.enabled = false;
      __dbg.HOST.appMode.set('play');
    }""")
    pg.wait_for_function("() => document.body.classList.contains('lm-open')", timeout=15000)
    H.step(pg, 0.2)

    # 1. 打开飞行员战备整备抽屉，开启演练特权，装备 2 项改装并启用 1 项战术协议
    pg.click('#lm-career-toggle')
    pg.evaluate("""() => {
      const m = document.querySelector('#levelmap .lm-sb-manage');
      if (m && getComputedStyle(m).display !== 'none') m.click();
    }""")
    pg.click('#levelmap .lm-sb-unlock')
    pg.click('.lm-cr-btn[data-upgrade="chaff_pack"]')
    pg.click('.lm-cr-btn[data-upgrade="salvo_rack"]')
    pg.click('.lm-cr-btn[data-mutator="ace_aggro"]')
    hangar = pg.evaluate("""() => {
      const s = __dbg.career.state();
      const m = __dbg.career.activeModifiers(__dbg.progress.totals().stars, __dbg.progress.isAllUnlocked());
      const drawer = document.getElementById('lm-career-drawer');
      return {
        open: drawer ? !drawer.hidden : false,
        equipped: s.equipped,
        mutators: s.mutators,
        scoreMul: m.scoreMul,
        flareBonus: m.flareBonus,
        comboWindowAdd: m.comboWindowAdd,
      };
    }""")
    assert hangar['open'] is True, hangar
    assert hangar['equipped'] == ['chaff_pack', 'salvo_rack'], hangar
    assert hangar['mutators'] == ['ace_aggro'], hangar
    assert hangar['flareBonus'] == 4 and hangar['comboWindowAdd'] == 3 and hangar['scoreMul'] == 1.3, hangar

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    pg.screenshot(path=str(OUT_DIR / '01-campaign-hangar.jpg'), type='jpeg', quality=88)

    # 2. 进入 2-1，验证局内改装生效 + 实时连击动量条显示与保档提示
    pg.evaluate("__dbg.startLevel('2-1');")
    pg.wait_for_function("() => __dbg.mission && __dbg.mission.levelId === '2-1'", timeout=15000)
    snap21 = pg.evaluate("""() => ({
      flares: __dbg.samwar.state().flares,
      mods: __dbg.mission._careerMods,
    })""")
    assert snap21['flares'] == 10, ('扩容干扰弹舱应使 2-1 初始干扰弹达到 10 发', snap21)

    pg.evaluate("""() => {
      __dbg.FLY.state = 'hover';
      __dbg.FLY.alt = 18;
      __dbg.S.running = true; __dbg.S.spin = 1.0;
      __dbg.beginMission();
      const alive = __dbg.targets.targets.filter(t => t.alive);
      for (let i = 0; i < 5 && i < alive.length; i++) {
        __dbg.targets.destroy(alive[i], 3);
      }
    }""")
    H.step(pg, 0.25)
    combo = pg.evaluate("""() => {
      const meter = document.getElementById('hud-combo-meter');
      return {
        hidden: meter ? meter.hidden : true,
        keep: meter ? meter.dataset.keep : '',
        text: meter ? meter.textContent : '',
        combo: __dbg.arcade.state().combo,
        st: __dbg.arcade.comboStatus(),
      };
    }""")
    assert combo['hidden'] is False and combo['combo'] >= 5 and combo['keep'] == '1', combo
    assert '保档已激活' in combo['text'], combo
    pg.screenshot(path=str(OUT_DIR / '02-combat-combo-hud.jpg'), type='jpeg', quality=88)

    # 3. 带伤清场返航结算，验证三星差距指引与飞行员生涯战报
    pg.evaluate("""() => {
      __dbg.targets._heliDmg = 5;
      const t = __dbg.targets.targets.find(x => x.alive);
      if (t) {
        const rest = __dbg.targets.targets.filter(x => x.alive);
        for (const item of rest) __dbg.targets.destroy(item, 3);
      }
    }""")
    H.step(pg, 0.6)
    pg.evaluate("""() => {
      const d = __dbg.mission.deployment;
      __dbg.FLY.state = 'ground';
      __dbg.FLY.x = d.home.x; __dbg.FLY.z = d.home.z; __dbg.FLY.alt = 0;
      __dbg.HOST.sortie.last = { x: d.home.x, z: d.home.z };
    }""")
    H.step_until(pg, "() => __dbg.mission && __dbg.mission.phase === 'done'", 8.0, chunk=0.4, label='2-1归队结算')
    debrief = pg.evaluate("""() => ({
      stars: document.querySelector('#mission-body .mstars')?.dataset.stars,
      gap: document.querySelector('#mission-body .mstar-gap')?.textContent || '',
      career: document.querySelector('#mission-body .mcareer-summary')?.textContent || '',
      medals: __dbg.career.state().medals,
    })""")
    assert int(debrief['stars']) < 3, ('带伤≥5 应拿不到 3★ 以触发三星差距指引', debrief)
    assert '距离 3★ 还差' in debrief['gap'], debrief
    assert '当前军衔' in debrief['career'] and '扩容干扰弹舱' in debrief['career'], debrief
    pg.screenshot(path=str(OUT_DIR / '03-debrief-star-gap.jpg'), type='jpeg', quality=88)

    # 4. 启动无尽生存，清空第 1 波地面与敌机，验证第 2 波主题轮换与战术空投三选一
    pg.evaluate("""() => {
      document.querySelector('#res-map')?.click();
    }""")
    pg.wait_for_function("() => document.body.classList.contains('lm-open')", timeout=8000)
    pg.click('#levelmap .lm-endless-btn')
    pg.wait_for_function("() => __dbg.mission && __dbg.mission.variant === 'endless'", timeout=10000)
    pg.evaluate("""() => {
      __dbg.FLY.state = 'hover';
      __dbg.FLY.alt = 18;
      __dbg.S.running = true; __dbg.S.spin = 1.0;
      __dbg.beginMission();
      for (const t of __dbg.targets.targets) {
        if (t.alive) __dbg.targets.destroy(t, 3);
      }
      for (const u of (__dbg.enemyAir && __dbg.enemyAir.units ? __dbg.enemyAir.units : [])) {
        u.on = false; u.phase = 'down'; u.hp = 0;
      }
    }""")
    H.step(pg, 0.6)
    endless = pg.evaluate("""() => {
      const bar = document.getElementById('endless-drop-bar');
      return {
        wave: __dbg.mission.wave,
        theme: __dbg.mission._waveTheme,
        dropHidden: bar ? bar.hidden : true,
        choices: bar ? [...bar.querySelectorAll('.ed-btn')].map(b => b.dataset.drop) : [],
        bestWave: __dbg.career.state().stats.bestEndlessWave,
      };
    }""")
    assert endless['wave'] == 2, endless
    assert endless['theme']['name'] == '装甲突击', endless
    assert endless['dropHidden'] is False, endless
    assert endless['choices'] == ['rearm_fuel', 'field_repair', 'overdrive'], endless
    assert endless['bestWave'] >= 2, endless

    pg.screenshot(path=str(OUT_DIR / '04-endless-wave-drop.jpg'), type='jpeg', quality=88)

    # 点击选定「战区火控超频」，确认空投条自动收起且超频倍率生效
    pg.click('#endless-drop-bar .ed-btn[data-drop="overdrive"]')
    after_drop = pg.evaluate("""() => ({
      dropHidden: document.getElementById('endless-drop-bar')?.hidden,
      waveMul: __dbg.mission._endlessWaveMul,
      comboWinAdd: __dbg.mission._endlessComboWinAdd,
      flares: __dbg.samwar.state().flares,
    })""")
    assert after_drop['dropHidden'] is True, after_drop
    assert after_drop['waveMul'] > 1.4, after_drop
    assert after_drop['comboWinAdd'] == 4, after_drop
    assert after_drop['flares'] == 10, after_drop

    summary = {
        'hangar': hangar,
        'combo': combo,
        'debrief_stars': debrief['stars'],
        'endless_wave2': endless,
        'after_drop': after_drop,
    }
    (OUT_DIR / 'summary.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding='utf-8')
    print('CAREER_PLAYABILITY_BROWSER_PASS', json.dumps(summary, ensure_ascii=False))


if __name__ == '__main__':
    H.guarded_main(run, hard_timeout=240)
