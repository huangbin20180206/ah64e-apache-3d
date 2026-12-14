# -*- coding: utf-8 -*-
"""单机可玩性总监升级端到端回归：生涯战备整备、实时连击动量条、无尽波次主题与战术空投、三星差距战报。"""
import hashlib
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = Path(os.environ.get('APACHE_CAREER_EVIDENCE', H.output_path('career-playability')))


def run(pg):
    response = pg.request.get(H.BASE + '/index.html')
    html_hash = hashlib.sha256((ROOT / 'dist/index.html').read_bytes()).hexdigest()
    assert response.ok and hashlib.sha256(response.body()).hexdigest() == html_hash, '浏览器服务与构建不一致'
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
    pg.click('#levelmap .lm-sb-unlock')
    assert pg.locator('.lm-cr-btn[data-upgrade][aria-pressed="true"]').count() == 0
    assert pg.locator('.lm-cr-btn[data-upgrade="salvo_rack"]').is_disabled()
    pg.click('#levelmap .lm-sb-unlock')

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
    assert pg.evaluate("""() => {
      const panel = document.querySelector('#panel');
      const meter = document.querySelector('#hud-combo-meter').getBoundingClientRect();
      const service = document.querySelector('#service-actions').getBoundingClientRect();
      return (panel.classList.contains('hide') || meter.right <= panel.getBoundingClientRect().left)
        && (!service.height || meter.bottom <= service.top || meter.right <= service.left);
    }"""), '连击条不应遮挡右侧控制面板'
    pg.screenshot(path=str(OUT_DIR / '02-combat-combo-hud.jpg'), type='jpeg', quality=88)

    # 连击中断后再次进入 2 连击，本局已经拿到的保档资格仍有效。
    H.step(pg, 9.2)
    pg.evaluate("""() => {
      for (const t of __dbg.targets.targets.filter(t => t.alive).slice(0, 2)) __dbg.targets.destroy(t, 3);
    }""")
    H.step(pg, 0.1)
    assert pg.evaluate("__dbg.arcade.comboStatus().combo === 2 && document.querySelector('#hud-combo-meter').dataset.keep === '1'")

    # 3. 带伤清场返航结算，验证三星差距指引与飞行员生涯战报
    pg.evaluate("""() => {
      __dbg.targets._heliDmg = 5;
      const t = __dbg.targets.targets.find(x => x.alive);
      if (t) {
        const rest = __dbg.targets.targets.filter(x => x.alive);
        for (const item of rest) __dbg.targets.destroy(item, 3);
      }
      const original = __dbg.arcade.onMissionDone;
      __dbg.arcade.onMissionDone = function(opts) {
        window.__missionDoneOpts = { ...opts };
        return original.call(this, opts);
      };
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
      doneScoreMul: __dbg.arcade.coeffs(window.__missionDoneOpts).scoreMul,
      doneCareerScoreMul: window.__missionDoneOpts?._careerMods?.scoreMul || 1,
    })""")
    assert int(debrief['stars']) < 3, ('带伤≥5 应拿不到 3★ 以触发三星差距指引', debrief)
    assert '距离 3★ 还差' in debrief['gap'], debrief
    assert '当前军衔' in debrief['career'] and '扩容干扰弹舱' in debrief['career'], debrief
    assert abs(debrief['doneScoreMul'] - 1.3) < 1e-6, ('结算奖励必须读取本局挑战协议快照', debrief)
    assert debrief['doneCareerScoreMul'] == 1.3, debrief
    for selector in ('.mstar-gap', '.mcareer-summary'):
        assert pg.locator('#mission-body .mission-summary ' + selector).is_visible(), selector
    assert not pg.locator('.mission-report').evaluate('(report) => report.open')
    pg.screenshot(path=str(OUT_DIR / '03-debrief-star-gap.jpg'), type='jpeg', quality=88)

    # 4. 启动无尽生存，清空第 1 波地面与敌机，验证第 2 波主题轮换与战术空投三选一
    pg.evaluate("""() => {
      __dbg.career.toggleMutator('night_ops');
      document.querySelector('#weather-row [data-weather="storm"]').click();
      document.querySelector('#res-map')?.click();
    }""")
    pg.wait_for_function("() => document.body.classList.contains('lm-open')", timeout=8000)
    pg.click('#levelmap .lm-endless-btn')
    pg.wait_for_function("() => __dbg.mission && __dbg.mission.variant === 'endless'", timeout=10000)
    assert pg.evaluate("__dbg.S.env === 'night' && __dbg.S.weather === 'none' && __dbg.mission._waveTheme.env === 'night'")
    pg.evaluate("document.querySelector('#env-row [data-env=day]').click()")
    assert pg.evaluate("__dbg.S.env === 'night'")
    pg.evaluate("""() => {
      __dbg.FLY.state = 'hover';
      __dbg.FLY.alt = 18;
      __dbg.S.running = true; __dbg.S.spin = 1.0;
      __dbg.beginMission();
      __dbg.targets._heliDmg = 5;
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
        env: __dbg.S.env,
        themeEnv: __dbg.mission._waveTheme.env,
        damage: __dbg.targets._heliDmg,
      };
    }""")
    assert endless['wave'] == 2, endless
    assert endless['theme']['name'] == '装甲突击', endless
    assert endless['dropHidden'] is False, endless
    assert endless['choices'] == ['rearm_fuel', 'field_repair', 'overdrive'], endless
    assert endless['bestWave'] >= 2, endless
    assert endless['env'] == 'night' and endless['themeEnv'] == 'night', ('夜间突防必须覆盖后续波次环境', endless)
    assert endless['damage'] == 5, ('换波不能自动修复机体', endless)

    pg.screenshot(path=str(OUT_DIR / '04-endless-wave-drop.jpg'), type='jpeg', quality=88)
    assert pg.evaluate("""() => {
      const drop = document.querySelector('#endless-drop-bar').getBoundingClientRect();
      const feedback = document.querySelector('#sortie-feedback').getBoundingClientRect();
      const panel = document.querySelector('#panel').getBoundingClientRect();
      return (drop.right <= feedback.left || drop.bottom <= feedback.top || drop.top >= feedback.bottom)
        && (document.querySelector('#panel').classList.contains('hide') || drop.right <= panel.left);
    }"""), '空投栏不应覆盖右侧控制面板或行动消息'
    pg.set_viewport_size({'width': 900, 'height': 800})
    assert pg.evaluate("""() => {
      const d = document.querySelector('#endless-drop-bar').getBoundingClientRect();
      const p = document.querySelector('#panel').getBoundingClientRect();
      return document.querySelector('#panel').classList.contains('hide')
        || d.right <= p.left || d.left >= p.right || d.bottom <= p.top || d.top >= p.bottom;
    }"""), '900px 桌面下空投栏不得覆盖控制面板'
    assert pg.locator('#endless-drop-bar .ed-btn').evaluate_all('''buttons => buttons.length === 3 &&
      buttons.every(b => b.clientWidth >= 180 && b.getBoundingClientRect().bottom <= innerHeight)'''), '窄桌面空投选项应有足够的阅读宽度'
    pg.screenshot(path=str(OUT_DIR / '04-drop-900x800.jpg'), type='jpeg', quality=88)
    # 桌面窗口缩小时保留原有面板状态，先用真实开关收起它。
    if not pg.locator('#panel').evaluate("el => el.classList.contains('hide')"):
        pg.click('#btn-panel')
    for width, height in [(667, 375), (320, 568)]:
        pg.set_viewport_size({'width': width, 'height': height})
        pg.wait_for_function("""() => [...document.querySelectorAll('#endless-drop-bar button')].every(btn => {
          const r = btn.getBoundingClientRect();
          return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight &&
            btn.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
        })""", timeout=4000)
        pg.screenshot(path=str(OUT_DIR / f'04-drop-{width}x{height}.jpg'), type='jpeg', quality=88)
    pg.set_viewport_size({'width': 1280, 'height': 800})

    # 暂时折叠后仍可重新展开。无效选择不能消耗本波领取资格。
    pg.click('#endless-drop-bar .ed-close')
    assert not pg.locator('#endless-drop-bar .ed-grid').is_visible()
    pg.click('#endless-drop-bar .ed-close')
    assert pg.locator('#endless-drop-bar .ed-grid').is_visible()
    assert pg.evaluate("__dbg.HOST.pickEndlessDrop('invalid')") is False
    pg.click('#endless-drop-bar .ed-btn[data-drop="overdrive"]')
    after_drop = pg.evaluate("""() => ({
      dropHidden: document.getElementById('endless-drop-bar')?.hidden,
      waveMul: __dbg.mission._endlessWaveMul,
      comboWinAdd: __dbg.mission._endlessComboWinAdd,
      flares: __dbg.samwar.state().flares,
    })""")
    assert after_drop['dropHidden'] is True, after_drop
    assert after_drop['waveMul'] == 1.495, after_drop
    assert after_drop['comboWinAdd'] == 4, after_drop
    assert after_drop['flares'] == 10, after_drop
    assert pg.evaluate("__dbg.HOST.pickEndlessDrop('overdrive')") is False
    assert pg.evaluate("__dbg.mission._endlessWaveMul") == after_drop['waveMul']
    pg.evaluate("__dbg.targets._heliDmg = 12")
    H.step_until(pg, "() => __dbg.mission.phase === 'failed'", 2.0, chunk=0.3, label='无尽损伤结算')
    records = pg.locator('.mission-summary .mcareer-summary').inner_text(timeout=3000)
    assert records.count('新纪录') == 2, records
    pg.screenshot(path=str(OUT_DIR / '05-endless-records.jpg'), type='jpeg', quality=88)
    pg.evaluate("__dbg.startLevel('1-1')")
    assert pg.evaluate("!__dbg.mission._careerMods.forceNight && __dbg.mission._careerMods.scoreMul === 1.3 && __dbg.career.state().mutators.includes('night_ops')")

    # 简报中从训练变体切至普通任务时，重新启用训练期豁免的夜间协议。
    pg.evaluate("__dbg.startMission('train_flight');")
    training_mods = pg.evaluate("__dbg.mission._careerMods")
    assert training_mods['forceNight'] is False and training_mods['scoreMul'] == 1.3, training_mods
    pg.evaluate("__dbg.setMissionVariant('standard');")
    standard_mods = pg.evaluate("__dbg.mission._careerMods")
    assert standard_mods['forceNight'] is True and standard_mods['scoreMul'] == 1.56, standard_mods

    # 使用真实帧顺序，在清波判定点从正油量跨到零。不得授予下一波奖金或纪录。
    fuel_clear = pg.evaluate("""() => {
      __dbg.career.toggleMutator('iron_hull');
      __dbg.startMission('endless');
      __dbg.FLY.state = 'hover'; __dbg.FLY.alt = 18;
      __dbg.beginMission();
      for (const t of __dbg.targets.targets) if (t.alive) __dbg.targets.destroy(t, 3);
      for (const u of __dbg.enemyAir.units) { u.on = false; u.phase = 'down'; u.hp = 0; }
      const m = __dbg.mission;
      m.wave = 4; m._t = 0.49; __dbg.resources.fuel = 0.001;
      const score = __dbg.arcade.score;
      __dbg.step(0.02, 0.02);
      return { phase: m.phase, reason: m.failedReason, wave: m.wave, best: __dbg.career.state().stats.bestEndlessWave,
        drop: !!m._pendingDropWave, bonus: __dbg.arcade.score - score };
    }""")
    assert fuel_clear == {'phase': 'failed', 'reason': 'fuel', 'wave': 4, 'best': 4, 'drop': False, 'bonus': 0}, fuel_clear

    summary = {
        'index_sha256': html_hash,
        'fuel_clear': fuel_clear,
        'hangar': hangar,
        'combo': combo,
        'debrief': debrief,
        'records': records,
        'endless_wave2': endless,
        'after_drop': after_drop,
        'training_variant_switch': {'training': training_mods, 'standard': standard_mods},
    }
    (OUT_DIR / 'summary.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding='utf-8')
    print('CAREER_PLAYABILITY_BROWSER_PASS', json.dumps(summary, ensure_ascii=False))


if __name__ == '__main__':
    H.guarded_main(run, hard_timeout=240)
