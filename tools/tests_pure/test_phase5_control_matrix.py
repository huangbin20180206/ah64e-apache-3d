# -*- coding: utf-8 -*-
"""第五阶段：操控与设备适配矩阵纯测（10 秒持续输入、3 次断连复位防误发、多源并发隔离）。"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_phase5_sustained_input_disconnect_and_multisource():
    script = r"""
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const read = p => fs.readFileSync(p, 'utf8');

const ctx = vm.createContext({ Math, Number, Object, Array, Set });
vm.runInContext(read('src/app/01-host.js') + '\n' + read('src/app/94-gamepad-core.js') + '\n' + read('src/app/95-gamepad.js') + '; this.HOST = HOST;', ctx);
const HOST = ctx.HOST;

// 1. 10 秒（600 帧 @ 60Hz）持续输入：方向 + 机炮(X) + 火箭(Y) 稳定保持，无丢帧无重复边沿，松手立即清零
{
  const gp = HOST.makeGamepad();
  const mkBtns = (downIdx) => {
    const arr = new Array(17).fill(false);
    for (const i of downIdx) arr[i] = true;
    return arr;
  };
  let cannonEdges = 0, rocketEdges = 0;
  for (let frame = 0; frame < 600; frame++) {
    const out = gp.sample({ connected: true, axes: [0.8, -0.6, 0.5, 0], buttons: mkBtns([2, 3]) }, frame * 16.67);
    assert.equal(out.connected, true);
    assert.equal(gp._armed, true);
    assert.equal(out.held.cannon, true, '第 ' + frame + ' 帧应保持机炮按住');
    assert.equal(out.held.rocket, true, '第 ' + frame + ' 帧应保持火箭按住');
    assert.ok(out.axes.moveX > 0.4 && out.axes.moveY > 0.2, '持续推杆轴值应保持');
    if (out.intents.includes('cannon')) cannonEdges++;
    if (out.intents.includes('rocket')) rocketEdges++;
  }
  assert.equal(cannonEdges, 1, '10 秒按住只能产生 1 次 cannon 上升沿');
  assert.equal(rocketEdges, 1, '10 秒按住只能产生 1 次 rocket 上升沿');

  // 释放后立即归零
  const rel = gp.sample({ connected: true, axes: [0, 0, 0, 0], buttons: mkBtns([]) }, 10050);
  assert.equal(rel.held.cannon, false);
  assert.equal(rel.held.rocket, false);
  assert.ok(rel.axes.moveX === 0);
  assert.ok(rel.axes.moveY === 0);
  assert.ok(rel.axes.viewX === 0);
}

// 2. 3 次断连复位与重连防误发循环：按住中拔线 -> 仍按住重连必须屏蔽 -> 全松手后重新武装
{
  const gp = HOST.makeGamepad();
  const heldBtns = new Array(17).fill(false);
  heldBtns[2] = true; heldBtns[3] = true;
  const idleBtns = new Array(17).fill(false);

  for (let round = 0; round < 3; round++) {
    // 正常按住中
    let out = gp.sample({ connected: true, axes: [0.9, 0, 0, 0], buttons: heldBtns }, round * 1000 + 10);
    assert.equal(out.held.cannon, true);
    // 突发断连
    out = gp.sample(null, round * 1000 + 20);
    assert.equal(out.connected, false);
    assert.equal(out.held.cannon, false);
    assert.equal(out.axes.moveX, 0);
    // 仍按住按键与偏杆重连：必须未武装且绝不误开火
    out = gp.sample({ connected: true, axes: [0.9, 0, 0, 0], buttons: heldBtns }, round * 1000 + 30);
    assert.equal(gp._armed, false, '第 ' + round + ' 轮重连未松手前不得武装');
    assert.equal(out.held.cannon, false);
    assert.equal(out.held.rocket, false);
    assert.equal(out.axes.moveX, 0);
    // 全松手回中：重新武装
    out = gp.sample({ connected: true, axes: [0, 0, 0, 0], buttons: idleBtns }, round * 1000 + 40);
    assert.equal(gp._armed, true, '全松手回中后应重新武装');
  }
}

// 3. HOST.makeHeldInputs 多源并发与失焦清场（3 轮并发交替 + 整体清理）
{
  const held = HOST.makeHeldInputs(['gun', 'rocket']);
  for (let round = 0; round < 3; round++) {
    held.set('keyboard', 'gun', true);
    held.set('gamepad', 'gun', true);
    held.set('touch', 'gun', true);
    assert.equal(held.state.gun, true);
    held.set('keyboard', 'gun', false);
    assert.equal(held.state.gun, true, '松开 keyboard 时 gamepad/touch 仍应保持扳机');
    held.set('gamepad', 'gun', false);
    assert.equal(held.state.gun, true);
    held.set('touch', 'gun', false);
    assert.equal(held.state.gun, false, '全部源松开后扳机释放');
  }
  // 失焦/暂停全清
  held.set('panel', 'rocket', true);
  held.set('gamepad', 'gun', true);
  held.clear();
  assert.equal(held.state.gun, false);
  assert.equal(held.state.rocket, false);
}

console.log('phase5_control_matrix OK');
"""
    r = subprocess.run(
        ["node", "-e", script],
        cwd=ROOT,
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=30,
    )
    assert r.returncode == 0, f"phase5_control_matrix 纯测失败:\n{r.stderr}\n{r.stdout}"
    assert "phase5_control_matrix OK" in r.stdout
