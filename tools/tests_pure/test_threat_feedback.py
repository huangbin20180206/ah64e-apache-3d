# -*- coding: utf-8 -*-
"""阶段四：威胁状态与交战反馈纯逻辑回归（97-threatfeedback.js + 84-samwar.js activeMissiles）。"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_threat_feedback_chains_concurrency_and_reset():
    script = r"""
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const read = p => fs.readFileSync(p, 'utf8');

const HOST = {};
const ctx = vm.createContext({ HOST, U2M: 2.27, Math, Number, Object, Array });
vm.runInContext(read('src/app/84-samwar.js'), ctx);
vm.runInContext(read('src/app/97-threatfeedback.js'), ctx);

// 1. 84-samwar.js activeMissiles 与诱骗/失锁同步
{
  const sam = HOST.makeSamWar({ seed: 20260917, rng: () => 0.1 });
  const env = {
    dt: 0.05, aaOn: true,
    heli: { x: 0, y: 14, z: 0, vx: 0, vy: 0, vz: 0 },
    sites: [{ id: 's1', x: 0, y: 0.8, z: 42, seeker: 'ir' }],
    siteN: 1, aaRate: 1, aaDmg: 1,
  };
  for (let i = 0; i < 600 && sam.launchN === 0; i++) sam.update(env);
  assert.equal(sam.state().missiles, 1);
  assert.equal(sam.state().activeMissiles, 1);
  assert.equal(sam.dispenseFlare(), true);
  for (let i = 0; i < 40 && !sam.state().decoyed; i++) sam.update(env);
  assert.equal(sam.state().decoyed, true);
  assert.equal(sam.state().activeMissiles, 0, '全弹被诱骗后 activeMissiles 应为 0');
}

// 2. SAM 完整状态链：idle → track → lock → launch(incoming) → decoyed → clear
{
  const tf = HOST.makeThreatFeedback({ cueCool: 3.0 });
  let s = tf.evaluate({ time: 1, sam: { phase: 'idle', missiles: 0, activeMissiles: 0, launchN: 0 }, air: null });
  assert.equal(s.top.id, 'clear');
  assert.equal(s.cleared, true);
  assert.equal(tf.consumeCue(), null);

  s = tf.evaluate({ time: 2, sam: { phase: 'track', missiles: 0, activeMissiles: 0, launchN: 0 }, air: null });
  assert.equal(s.top.id, 'sam_track');
  assert.equal(s.top.ihadss, 'SAM TRACK');
  assert.equal(tf.consumeCue().cue, 'sam_track');

  s = tf.evaluate({ time: 3, sam: { phase: 'lock', missiles: 0, activeMissiles: 0, launchN: 0 }, air: null });
  assert.equal(s.top.id, 'sam_lock');
  assert.equal(tf.consumeCue().cue, 'sam_lock');

  s = tf.evaluate({ time: 4, sam: { phase: 'launch', missiles: 1, activeMissiles: 1, nearest: 20, launchN: 1 }, air: null });
  assert.equal(s.top.id, 'sam_incoming');
  assert.equal(s.top.tier, 4);
  assert.match(s.displayLabel, /导弹来袭.*45m/);
  assert.equal(tf.consumeCue().cue, 'sam_launch');

  s = tf.evaluate({ time: 5, sam: { phase: 'launch', missiles: 1, activeMissiles: 0, decoyed: true, nearest: 18, launchN: 1 }, air: null });
  assert.equal(s.top.id, 'sam_decoyed');
  assert.equal(tf.consumeCue().cue, 'sam_decoyed');

  // 仅当导弹清空且 SAM idle 时才返回 clear
  s = tf.evaluate({ time: 6, sam: { phase: 'idle', missiles: 0, activeMissiles: 0, decoyed: false, lost: false, launchN: 1 }, air: null });
  assert.equal(s.top.id, 'clear');
  assert.equal(s.cleared, true);
}

// 3. 敌机状态链 + 并发优先级 + 绝不假解除（高威胁消退后暴露仍存在的低威胁）
{
  const tf = HOST.makeThreatFeedback({ cueCool: 3.0 });
  // air search(mem) vs clear
  let s = tf.evaluate({
    time: 10,
    sam: { phase: 'idle', missiles: 0, activeMissiles: 0, launchN: 0 },
    air: { units: [{ on: true, phase: 'search', memSearch: true, memOk: true }] },
  });
  assert.equal(s.top.id, 'air_search');
  assert.equal(s.top.ihadss, 'BANDIT MEM');

  // sam_lock (tier 3, weight 80) + air_attack (tier 3, weight 70) + sam_incoming (tier 4, weight 90)
  s = tf.evaluate({
    time: 11,
    sam: { phase: 'lock', missiles: 1, activeMissiles: 1, nearest: 15, launchN: 1 },
    air: { units: [{ on: true, phase: 'attack' }] },
  });
  assert.equal(s.top.id, 'sam_incoming');
  assert.equal(s.count, 3);

  // 导弹来袭解除，但 SAM lock 仍在 + 敌机仍在 attack → 立即落到 sam_lock（而非 clear）
  s = tf.evaluate({
    time: 12,
    sam: { phase: 'lock', missiles: 0, activeMissiles: 0, launchN: 1 },
    air: { units: [{ on: true, phase: 'attack' }] },
  });
  assert.equal(s.top.id, 'sam_lock');
  assert.equal(s.cleared, false);

  // SAM lock 解除，但敌机仍在 attack → 落到 air_attack
  s = tf.evaluate({
    time: 13,
    sam: { phase: 'track', missiles: 0, activeMissiles: 0, launchN: 1 },
    air: { units: [{ on: true, phase: 'attack' }] },
  });
  assert.equal(s.top.id, 'air_attack');
  assert.equal(s.count, 2);

  // 敌机转 evade → air_evade 仍高于 sam_track
  s = tf.evaluate({
    time: 14,
    sam: { phase: 'track', missiles: 0, activeMissiles: 0, launchN: 1 },
    air: { units: [{ on: true, phase: 'evade' }] },
  });
  assert.equal(s.top.id, 'air_evade');

  // 敌机退场，SAM 仍 track → sam_track
  s = tf.evaluate({
    time: 15,
    sam: { phase: 'track', missiles: 0, activeMissiles: 0, launchN: 1 },
    air: { units: [] },
  });
  assert.equal(s.top.id, 'sam_track');
}

// 4. 去重冷却 + 新发射即时提醒 + 电子战失效隐藏与恢复 + reset 清理
{
  const tf = HOST.makeThreatFeedback({ cueCool: 3.0 });
  tf.evaluate({ time: 20, sam: { phase: 'lock', missiles: 0, activeMissiles: 0, launchN: 0 }, air: null });
  assert.equal(tf.consumeCue().cue, 'sam_lock');
  // 快速抖动切回 track 再回 lock（1.0s < 3.0s 冷却）→ 不重复发 sam_lock cue
  tf.evaluate({ time: 20.5, sam: { phase: 'track', missiles: 0, activeMissiles: 0, launchN: 0 }, air: null });
  tf.consumeCue();
  tf.evaluate({ time: 21.0, sam: { phase: 'lock', missiles: 0, activeMissiles: 0, launchN: 0 }, air: null });
  assert.equal(tf.consumeCue(), null, '冷却期内同 cue 不得重复播报');

  // 新导弹 launchN 递增必须绕过冷却立即提示
  tf.evaluate({ time: 21.5, sam: { phase: 'launch', missiles: 1, activeMissiles: 1, nearest: 30, launchN: 1 }, air: null });
  assert.equal(tf.consumeCue().cue, 'sam_launch');
  tf.evaluate({ time: 22.0, sam: { phase: 'launch', missiles: 2, activeMissiles: 2, nearest: 25, launchN: 2 }, air: null });
  assert.equal(tf.consumeCue().cue, 'sam_launch');

  // 电子战失效期间：内部 top 保持真实状态但 display 遮蔽且不发新 cue
  const failSnap = tf.evaluate({
    time: 23, hudUnavailable: true,
    sam: { phase: 'lock', missiles: 0, activeMissiles: 0, launchN: 2 },
    air: { units: [{ on: true, phase: 'attack' }] },
  });
  assert.equal(failSnap.displayLabel, '---');
  assert.equal(failSnap.displayIhadss, '');
  assert.equal(failSnap.top.id, 'sam_lock');
  assert.equal(tf.consumeCue(), null);

  // 恢复后立即显现当前真实状态
  const recSnap = tf.evaluate({
    time: 24, hudUnavailable: false,
    sam: { phase: 'idle', missiles: 0, activeMissiles: 0, launchN: 2 },
    air: { units: [{ on: true, phase: 'attack' }] },
  });
  assert.equal(recSnap.top.id, 'air_attack');
  assert.equal(recSnap.displayIhadss, 'BANDIT ENGAGE');

  // 暂停/reset 清空状态
  tf.reset();
  assert.equal(tf.state().top.id, 'clear');
  assert.equal(tf.state().cleared, true);
  assert.equal(tf.consumeCue(), null);
}

console.log('threat_feedback OK');
"""
    r = subprocess.run(
        ["node", "-e", script],
        cwd=ROOT,
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=30,
    )
    assert r.returncode == 0, f"threat_feedback纯测失败:\n{r.stderr}\n{r.stdout}"
    assert "threat_feedback OK" in r.stdout
