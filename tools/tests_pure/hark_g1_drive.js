// ============================================================
// hark_g1_drive.js — 审核 g1（2026-11-30，0x/1x 文件）修复的 node 纯逻辑驱动器
// 用法：node hark_g1_drive.js <case>，输出一行 JSON 供 test_hark_2026_11_30_g1.py 断言
//   dune   ：15-terrain duneFarH 外缘无断崖（g1#3）
//   segbox ：16-town townSegBox 零分配实现与旧数组实现逐位一致（g1#6）
//   aa     ：16-targets AA 曳光命中结算按预判（g1#1）——抽出飞行循环做蒙特卡洛
// ============================================================
'use strict';
const fs = require('fs');
const path = require('path');

const APP = path.join(__dirname, '..', '..', 'src', 'app');
const read = f => fs.readFileSync(path.join(APP, f), 'utf8');
// THREE 桩：只在顶层定义里被引用（new THREE.X 出现在函数体内，不执行）
const STUB = new Proxy({}, { get: () => function () {} });

// 从源码中按"function 名(" 起、到行首 "}" 止抽出顶层函数文本
function extractFn(src, name) {
  const i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('找不到函数 ' + name);
  const j = src.indexOf('\n}', i);
  return src.slice(i, j + 2);
}

function caseDune() {
  const code = read('00-utils.js') + '\n' + read('05-config.js') + '\n' + read('15-terrain.js') + '\n;return duneFarH;';
  const duneFarH = new Function('THREE', 'document', 'window', code)(STUB, {}, {});
  let outside = 0, jump = 0;
  for (let i = 0; i < 3600; i++) {
    const a = i / 3600 * Math.PI * 2;
    const h = r => duneFarH(Math.sin(a) * r, Math.cos(a) * r);
    outside = Math.max(outside, Math.abs(h(49.6)), Math.abs(h(51)), Math.abs(h(60)));
    // 旧门限 48 与新门限 49.5 两处都不得出现阶跃
    jump = Math.max(jump, Math.abs(h(47.99) - h(48.01)), Math.abs(h(49.49) - h(49.51)));
  }
  return { outside, jump };
}

function caseSegbox() {
  const src = read('16-town.js');
  const fn = new Function(extractFn(src, 'townSegBox') + '\n;return townSegBox;')();
  if (/\[\s*bx\s*-\s*ax/.test(extractFn(src, 'townSegBox'))) return { error: '仍在分配数组' };
  // 旧实现（基线 01d4c97 原文）作参照
  function oldSeg(ax, ay, az, bx, by, bz, x0, y0, z0, x1, y1, z1) {
    let t0 = 0, t1 = 1;
    const d = [bx - ax, by - ay, bz - az], o = [ax, ay, az];
    const lo = [x0, y0, z0], hi = [x1, y1, z1];
    for (let k = 0; k < 3; k++) {
      if (Math.abs(d[k]) < 1e-9) { if (o[k] < lo[k] || o[k] > hi[k]) return false; continue; }
      let ta = (lo[k] - o[k]) / d[k], tb = (hi[k] - o[k]) / d[k];
      if (ta > tb) { const s = ta; ta = tb; tb = s; }
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
      if (t0 > t1) return false;
    }
    return true;
  }
  let seed = 12345;
  const r = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  let mism = 0, hits = 0;
  const N = 200000;
  for (let n = 0; n < N; n++) {
    const q = () => (r() - 0.5) * 20;
    // 约 1/4 用例让线段某轴平行（覆盖 1e-9 分支）
    const ax = q(), ay = q(), az = q();
    const bx = r() < 0.08 ? ax : q(), by = r() < 0.08 ? ay : q(), bz = r() < 0.08 ? az : q();
    const x0 = q(), y0 = q(), z0 = q();
    const x1 = x0 + r() * 8, y1 = y0 + r() * 8, z1 = z0 + r() * 8;
    const a = fn(ax, ay, az, bx, by, bz, x0, y0, z0, x1, y1, z1);
    const b = oldSeg(ax, ay, az, bx, by, bz, x0, y0, z0, x1, y1, z1);
    if (a !== b) mism++;
    if (a) hits++;
  }
  return { n: N, mism, hits };
}

// AA：复刻 16-targets 飞行循环的判定条件（从源码抽出 if 条件表达式执行），
// 机体静止悬停、曳光按开火时朝向直飞，统计预判命中/不中两组的实际命中率
function caseAA() {
  const src = read('16-targets.js');
  const m = src.match(/\n\s*if \((tr\.will && !tr\.hit && \(tr\.m\.position\.distanceTo\(heliPos\) < 0\.9 \|\| tr\.t >= tr\.life\))\) \{/);
  if (!m) return { error: '未找到预判结算条件' };
  const V = class {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    distanceTo(o) { return Math.hypot(this.x - o.x, this.y - o.y, this.z - o.z); }
  };
  const cond = new Function('tr', 'heliPos', 'return ' + m[1] + ';');
  let seed = 777;
  const r = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const heliPos = new V(0, 10, 0);
  const stat = { will: [0, 0], wont: [0, 0] };
  for (let n = 0; n < 4000; n++) {
    const will = r() < 0.3;
    const from = new V((r() - 0.5) * 80, 1, (r() - 0.5) * 80);
    const dist = from.distanceTo(heliPos);
    const dir = new V((heliPos.x - from.x) / dist, (heliPos.y - from.y) / dist, (heliPos.z - from.z) / dist);
    const tr = { will, hit: false, t: 0, life: dist / 40, v: 40, m: { position: from } };
    let hit = false;
    for (let f = 0; f < 600 && !hit; f++) {
      const dt = 1 / 60;
      tr.t += dt;
      if (tr.will) {   // 弱制导：同源码，指向机体
        const d = tr.m.position.distanceTo(heliPos) || 1;
        dir.x = (heliPos.x - tr.m.position.x) / d; dir.y = (heliPos.y - tr.m.position.y) / d; dir.z = (heliPos.z - tr.m.position.z) / d;
      }
      tr.m.position.x += dir.x * tr.v * dt; tr.m.position.y += dir.y * tr.v * dt; tr.m.position.z += dir.z * tr.v * dt;
      if (cond(tr, heliPos)) { tr.hit = true; hit = true; }
      else if (tr.t >= tr.life) break;
    }
    const k = will ? 'will' : 'wont';
    stat[k][0]++; if (hit) stat[k][1]++;
  }
  return { willRate: stat.will[1] / stat.will[0], wontRate: stat.wont[1] / stat.wont[0] };
}

const c = process.argv[2];
const out = c === 'dune' ? caseDune() : c === 'segbox' ? caseSegbox() : c === 'aa' ? caseAA() : { error: '未知用例 ' + c };
process.stdout.write(JSON.stringify(out));
