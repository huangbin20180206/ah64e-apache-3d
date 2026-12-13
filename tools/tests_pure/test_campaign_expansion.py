# -*- coding: utf-8 -*-
"""Stage 3 战役机制扩面回归：任务准备（4-2/5-2/5-4）与战役连续性（5-4 -> 5-5）。"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_campaign_expansion_preparation_and_continuity():
    script = r"""
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const read = p => fs.readFileSync(p, 'utf8');

// 1. 任务准备扩展至 4-2 / 5-2 / 5-4（保留 2-1 / 3-1，2-2 仍为非准备关）
{
  const HOST = {};
  const ctx = vm.createContext({ HOST, Math, Number, Object, Array });
  vm.runInContext(read('src/app/05-config.js'), ctx);
  vm.runInContext(read('src/app/91-levels.js'), ctx);
  vm.runInContext(read('src/app/69-operations.js'), ctx);

  const ops = HOST.operations;
  const expected = {
    '2-1': { tanks: 2, unguidedRk: 42 },
    '3-1': { tanks: 3, unguidedRk: 44 },
    '4-2': { tanks: 3, unguidedRk: 44 },
    '5-2': { tanks: 2, unguidedRk: 42 },
    '5-4': { tanks: 3, unguidedRk: 44 },
  };
  for (const [id, spec] of Object.entries(expected)) {
    const lvl = HOST.levels.byId(id);
    assert.equal(ops.supportsPreparation(lvl), true, id + ' 应支持任务准备');
    for (const routeId of ['direct', 'flank']) {
      for (const loadoutId of ['hellfire', 'unguided']) {
        const prep = ops.preparation(lvl, { routeId, loadoutId });
        assert.equal(prep.routeId, routeId);
        assert.equal(prep.loadoutId, loadoutId);
        assert.equal(prep.ammo.rocket, loadoutId === 'unguided' ? spec.unguidedRk : 38);
        assert.equal(prep.ammo.hellfire, loadoutId === 'unguided' ? 0 : 8);
        const dep = ops.make(lvl, prep);
        assert.equal(dep.route.length, routeId === 'flank' ? 3 : 2);
        for (const pt of dep.route) {
          assert.ok(pt.x >= dep.bounds.minX && pt.x <= dep.bounds.maxX);
          assert.ok(pt.z >= dep.bounds.minZ && pt.z <= dep.bounds.maxZ);
        }
      }
    }
  }
  assert.equal(ops.supportsPreparation(HOST.levels.byId('2-2')), false, '非准备关 2-2 保持不变');
}

// 2. 战役连续性扩展至 5-4 -> 5-5：92-progress + 70-mission(missionContinuityResult) + 70-operationui
{
  const HOST = {};
  const store = {};
  const storage = {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
  };
  const ctx = vm.createContext({
    HOST, Math, Number, Object, Array, JSON, parseInt,
    Buffer, encodeURIComponent, decodeURIComponent,
  });
  vm.runInContext(read('src/app/91-levels.js'), ctx);
  vm.runInContext(read('src/app/92-progress.js'), ctx);

  const p = HOST.makeProgress({ storage, levels: HOST.levels });
  p.record('3-1', 'A', 900, {}, 'standard', { version: 1, radarSuppressed: true });
  p.record('5-4', 'A', 950, {}, 'standard', { version: 1, radarSuppressed: true });
  p.record('3-3', 'A', 700, {}, 'standard', { version: 1, radarSuppressed: true });
  assert.deepEqual(Object.assign({}, p.campaignIntel('3-1')), { version: 1, radarSuppressed: true });
  assert.deepEqual(Object.assign({}, p.campaignIntel('5-4')), { version: 1, radarSuppressed: true });
  assert.equal(p.campaignIntel('3-3'), null);

  // 导出再导入后保留双段情报
  const p2 = HOST.makeProgress({ storage: { getItem: () => null, setItem() {} }, levels: HOST.levels });
  assert.equal(p2.importData(p.exportCode()), true);
  assert.deepEqual(Object.assign({}, p2.campaignIntel('5-4')), { version: 1, radarSuppressed: true });

  // 70-mission missionContinuityResult 仅接受真实 3-1 / 5-4 sead_strike
  const fnSrc = read('src/app/70-mission.js').match(/function missionContinuityResult\(m\) \{[\s\S]*?\n\}/)[0];
  const collector = new Function('narrative', fnSrc + '; return missionContinuityResult;');
  const obsOk = { state: () => ({ radarAlive: false, strikes: [{ key: 'sam', alive: false }] }) };
  const obsAlive = { state: () => ({ radarAlive: true, strikes: [{ key: 'sam', alive: false }] }) };
  assert.deepEqual(collector(obsOk)({ levelId: '5-4', variant: 'sead_strike' }), { version: 1, radarSuppressed: true });
  assert.equal(collector(obsAlive)({ levelId: '5-4', variant: 'sead_strike' }), null);
  assert.equal(collector(obsOk)({ levelId: '3-3', variant: 'sead_strike' }), null);

  // 70-operationui 文案验证（5-5 已知 / 未知 / 未解锁 undefined 隐藏，且 3-2 文案保持不变）
  const makeEl = (tag) => {
    const el = {
      tagName: tag.toUpperCase(),
      children: [],
      dataset: {},
      classList: { add() {}, remove() {}, toggle() {} },
      setAttribute() {},
      append(...args) { for (const a of args) this.children.push(a); },
      appendChild(a) { this.children.push(a); return a; },
      prepend(a) { this.children.unshift(a); return a; },
      querySelector(sel) {
        if (sel === '.operation-place') return this.children.find(c => c.className === 'operation-place') || { classList: { add() {} } };
        return null;
      },
      querySelectorAll() { return []; },
      addEventListener() {},
      remove() {},
    };
    return el;
  };
  const uiCtx = vm.createContext({
    HOST: {},
    UI: () => null,
    document: { createElement: makeEl, querySelector: () => null, querySelectorAll: () => [], body: { classList: { toggle() {}, remove() {} } } },
  });
  vm.runInContext(read('src/app/70-operationui.js'), uiCtx);
  const oui = uiCtx.HOST.operationUI;
  const lvl55 = HOST.levels.byId('5-5');
  const collectTexts = (node) => {
    let arr = node.textContent ? [node.textContent] : [];
    for (const c of node.children || []) arr = arr.concat(collectTexts(c));
    return arr;
  };
  const boxConf = makeEl('div');
  oui.preview(boxConf, lvl55, { clears: 0 }, { version: 1, radarSuppressed: true });
  assert.ok(collectTexts(boxConf).some(t => t.includes('已确认：5-4 高原雷达站与防空发射车均已摧毁')));

  const boxUnk = makeEl('div');
  oui.preview(boxUnk, lvl55, { clears: 0 }, null);
  assert.ok(collectTexts(boxUnk).some(t => t.includes('情报未知：战役档没有 5-4 的已确认压制结果')));

  const boxLocked = makeEl('div');
  oui.preview(boxLocked, lvl55, { clears: 0 }, undefined);
  assert.equal(collectTexts(boxLocked).some(t => t.includes('情报')), false, '未解锁时不得展示情报块');
}

console.log('campaign_expansion OK');
"""
    r = subprocess.run(
        ["node", "-e", script],
        cwd=ROOT,
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=30,
    )
    assert r.returncode == 0, f"campaign_expansion 纯测失败:\n{r.stderr}\n{r.stdout}"
    assert "campaign_expansion OK" in r.stdout
