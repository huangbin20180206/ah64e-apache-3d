# -*- coding: utf-8 -*-
"""阶段四：威胁状态与交战反馈可读性浏览器端到端专项。"""
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H


def run(pg):
    pg.wait_for_function("() => !!(window.__dbg && __dbg.apache && __dbg.samwar && __dbg.enemyAir && __dbg.threatFeedback)", timeout=90000)
    pg.wait_for_function("() => Number(getComputedStyle(document.getElementById('loading')).opacity) < 0.01", timeout=20000)
    pg.evaluate("document.querySelector('#hint-close')?.click()")

    # 进入 3-1 SEAD 关卡（既有 SAM/雷达，也有敌机）
    pg.evaluate("""() => {
      __dbg.progress._mem.allUnlocked = true;
      __dbg.HOST.appMode.set('play');
      document.querySelector('#levelmap .lm-close')?.click();
      __dbg.startLevel('3-1');
    }""")
    pg.wait_for_function("() => __dbg.mission && __dbg.mission.levelId === '3-1'", timeout=15000)

    # 起飞并悬停在距敌方基地 ~28u 处（触发真实 SAM 状态链 & 敌机接敌）
    pg.evaluate("""() => {
      const m = __dbg.mission;
      const bc = __dbg.targets && __dbg.targets.baseCenter ? __dbg.targets.baseCenter : { x: 0, z: 45 };
      __dbg.beginMission();
      __dbg.FLY.state = 'hover';
      __dbg.FLY.x = bc.x; __dbg.FLY.z = bc.z - 28; __dbg.FLY.alt = 18;
      __dbg.S.running = true; __dbg.S.spin = 1.0;
      __dbg.samwar._scanT = 0.05;
    }""")

    seen = {}
    for _ in range(90):
        H.step(pg, 0.55)
        snap = pg.evaluate("""() => {
          const tf = __dbg.threatFeedback.state();
          const rwr = document.getElementById('hud-rwr');
          const cue = document.getElementById('hud-threat-cue');
          return {
            topId: tf.top.id,
            tier: tf.top.tier,
            activeIds: tf.active.map(x => x.id),
            rwrText: rwr ? rwr.textContent : '',
            rwrThreatId: rwr ? rwr.dataset.threatId : '',
            cueHidden: cue ? cue.hidden : true,
            cueText: cue ? cue.textContent : '',
            sam: __dbg.samwar.state(),
          };
        }""")
        seen[snap['topId']] = snap
        if 'sam_track' in seen and 'sam_lock' in seen and 'sam_incoming' in seen:
            break

    assert 'sam_track' in seen, ('未观测到真实 SAM track 状态', list(seen.keys()))
    assert 'sam_lock' in seen, ('未观测到真实 SAM lock 状态', list(seen.keys()))
    assert 'sam_incoming' in seen, ('未观测到真实 SAM incoming 状态', list(seen.keys()))

    inc = seen['sam_incoming']
    assert inc['rwrText'] == '来袭' and inc['rwrThreatId'] == 'sam_incoming', inc
    assert inc['cueHidden'] is False and '导弹来袭' in inc['cueText'], inc

    # 验证反制：按 J 投放干扰弹，直至真实诱骗或至少验证并发敌机+SAM 排序
    pg.keyboard.press('KeyJ')
    pg.evaluate("""() => {
      // 确保同帧也存在敌机 attack 并发，验证优先级（sam_incoming > air_attack）
      const u = __dbg.enemyAir && __dbg.enemyAir.units && __dbg.enemyAir.units[0];
      if (u) { u.on = true; u.phase = 'attack'; u.x = __dbg.FLY.x + 26; u.z = __dbg.FLY.z + 10; }
    }""")
    H.step(pg, 0.55)
    concurrent = pg.evaluate("""() => ({
      tf: __dbg.threatFeedback.state(),
      cueHidden: document.getElementById('hud-threat-cue')?.hidden,
      cueText: document.getElementById('hud-threat-cue')?.textContent || '',
    })""")
    ids = [x['id'] for x in concurrent['tf']['active']]
    assert 'air_attack' in ids, ('并发敌机 attack 应在活跃威胁列表中', ids)
    if 'sam_incoming' in ids:
        assert concurrent['tf']['top']['id'] == 'sam_incoming', ('sam_incoming 应高于 air_attack', ids)

    # 切入 FPV 确认 IHADSS 平显叠加绘制无异常、无遮挡报错
    pg.evaluate("__dbg.fp.enter()")
    pg.wait_for_function("() => __dbg.fp.active", timeout=8000)
    H.step(pg, 0.25)
    pg.screenshot(path=H.output_path('shot_threat_feedback_fpv.png'))
    pg.evaluate("__dbg.fp.exit()")

    # 重试任务：验证旧威胁反馈立刻清零，不残留旧来袭提示
    pg.evaluate("__dbg.retryMission()")
    pg.wait_for_function("() => __dbg.mission && __dbg.mission.phase === 'briefing'", timeout=8000)
    H.step(pg, 0.55)
    after_retry = pg.evaluate("""() => ({
      tf: __dbg.threatFeedback.state(),
      cueHidden: document.getElementById('hud-threat-cue')?.hidden,
    })""")
    assert after_retry['tf']['top']['id'] == 'clear', ('重试后威胁反馈必须归零', after_retry)
    assert after_retry['cueHidden'] is True, ('重试后 HUD 威胁条必须隐藏', after_retry)

    # 门禁/隔离运行指定 APACHE_TEST_OUT 时输出到临时目录，避免覆写仓库内已归档的证据文件
    out_dir = Path(H.output_path('stage2-threat-feedback')) if os.environ.get('APACHE_TEST_OUT') else Path('docs/evidence/stage2-threat-feedback')
    out_dir.mkdir(parents=True, exist_ok=True)
    pg.screenshot(path=str(out_dir / 'shot_after_retry_clear.png'))
    Path(out_dir / 'summary.json').write_text(
        json.dumps({'seen': list(seen.keys()), 'concurrent_ids': ids, 'after_retry': after_retry['tf']['top']['id']}, ensure_ascii=False, indent=2),
        encoding='utf-8',
    )
    print('THREAT_FEEDBACK_BROWSER_PASS', list(seen.keys()), ids)


if __name__ == '__main__':
    H.guarded_main(run, hard_timeout=240)
