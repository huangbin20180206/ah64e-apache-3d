// ============================================================
// tools/gen_tree_planting.mjs — 离线烘焙树木种植数据表（trial/ez-tree）
// ============================================================
// 用固定种子（LCG，非 Math.random）在峡谷（canyon_run）台地顶面与城镇
// （urban_strike）外环空地生成种植点，排除：峡谷谷底/岩壁/雷达站/中线禁区，
// 城镇建筑/道路/道具/基地围墙/外环人车路线。结果写成固定数据表
// src/app/36-tree-data.js（运行时只读，不做任何随机）。
//
// 坐标均为关卡部署偏移前的「本地坐标」：峡谷为 canyonHeight 坐标系；
// 城镇为 TOWN_CENTER 相对坐标（与 16-town 建筑表一致）。
// 运行时按 targets.canyon.offset / targets.town._operationOffset 平移。
//
// 用法：node tools/gen_tree_planting.mjs           # 生成并写入
//       node tools/gen_tree_planting.mjs --check   # 与现有数据表比对
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const OUT = path.join(ROOT, 'src', 'app', '36-tree-data.js');
const CHECK = process.argv.includes('--check');

const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// ---- 读取峡谷高度函数（vm 只提供纯数学全局）----
const cvCtx = { console, Math, PI: Math.PI, TAU: Math.PI * 2 };
cvCtx.smoothstep = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
vm.createContext(cvCtx);
vm.runInContext(read('src/app/16-valley.js'), cvCtx);
const canyonHeight = vm.runInContext('canyonHeight', cvCtx);
const canyonNearest = vm.runInContext('canyonNearest', cvCtx);
const canyonPointAt = vm.runInContext('canyonPointAt', cvCtx);

// ---- 读取城镇常量（16-town.js 的 TOWN_BUILDINGS / 05-config BASE_C）----
const conf = read('src/app/05-config.js');
const baseM = conf.match(/const BASE_C = \{ x: (-?\d+(?:\.\d+)?), z: (-?\d+(?:\.\d+)?) \}/);
const BASE_C = { x: +baseM[1], z: +baseM[2] };
const town = read('src/app/16-town.js');
const bldM = town.match(/const TOWN_BUILDINGS = \[([\s\S]*?)\n\];/);
const TOWN_BUILDINGS = [...bldM[1].matchAll(/\[\s*(-?[\d.]+),\s*(-?[\d.]+),\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)/g)]
  .map(m => ({ x: +m[1], z: +m[2], w: +m[3], d: +m[4] }));
const TOWN_CENTER = { x: BASE_C.x, z: BASE_C.z + 24 };

// 确定性 LCG（与 Math.random 无关）
function lcg(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// 树型表（与 gen_trees.mjs 的 TREE_SPECS 顺序一致）：0 aspen_small 1 oak_small
// 2 ash_small 3 pine_small 4 pine_medium
const TYPES = 5;
// 树型原始高度（EZ-Tree 模型单位，从 assets/trees/*.glb POSITION.max[1] 实测）
const TREE_MODEL_H = [40.2, 53.0, 49.3, 40.9, 51.1];
// 目标世界高度（u，1u≈2.27m）：与 31-scenery 树线 4~12.5u 同量级，城镇不盖过建筑(2.3~5.8u)
const TREE_TARGET_H = [7.6, 6.6, 7.8, 6.8, 10.2];
function treeScale(type, jitter) {
  return +((TREE_TARGET_H[type] / TREE_MODEL_H[type]) * jitter).toFixed(3);
}

// ---------- 峡谷（canyon_run）：台地顶面 ----------
function plantCanyon() {
  const rng = lcg(20270101);
  const radars = [];
  for (const f of [0.36, 0.68]) {
    const p = canyonPointAt(f);
    let best = null;
    for (const side of [1, -1]) {
      const x = p.x - p.dirz * 13 * side, z = p.z + p.dirx * 13 * side;
      const h = canyonHeight(x, z);
      if (!best || h > best.h) best = { x, z, h };
    }
    radars.push(best);
  }
  const MIN_PATH_D = 13.5;   // 距峡谷中线 ≥13.5（谷底半宽 4~6 + 岩壁 6）
  const SPACING = 4.2;
  const LIMIT = 240;
  const out = [];
  let tries = 0;
  while (out.length < LIMIT && tries < 80000) {
    tries++;
    const x = -112 + rng() * 224;
    const z = -116 + rng() * (116 - 19);   // z ∈ [-116, -19]
    if (x < -118 || x > 118) continue;
    const h = canyonHeight(x, z);
    if (h < 9.0) continue;                 // 只种台地顶面（≥9u），谷底/岩壁不种
    const hx = canyonHeight(x + 0.8, z), hz = canyonHeight(x, z + 0.8);
    if (Math.hypot(hx - h, hz - h) / 0.8 > 0.25) continue;   // 排除陡坡/崖边
    if (canyonNearest(x, z).d < MIN_PATH_D) continue;
    if (radars.some(r => Math.hypot(x - r.x, z - r.z) < 8)) continue;
    if (out.some(t => Math.hypot(t[0] - x, t[1] - z) < SPACING)) continue;
    const type = z > -60 ? (rng() < 0.62 ? 3 : 4) : (rng() < 0.5 ? 1 : 2);   // 南段偏松、北段偏阔
    const scale = treeScale(type, 0.82 + rng() * 0.36);
    const rot = Math.round(rng() * 6283) / 1000;
    out.push([+x.toFixed(1), +z.toFixed(1), +h.toFixed(1), type, +scale.toFixed(2), rot]);
  }
  return out;
}

// ---------- 城镇（urban_strike）：外环空地 ----------
function plantTown() {
  const rng = lcg(20270102);
  const BC = BASE_C;
  // 基地围墙矩形 x∈[-25,25] z∈[BC.z-16, BC.z+15]，外加缓冲
  const inBase = (x, z) => Math.abs(x) < 27 && z > BC.z - 18 && z < BC.z + 17;
  // 城镇道具（16-targetprops.placeTownProps 坐标，TOWN_CENTER 相对）：石质建筑/摊位/棕榈/废墟/抽油机/高炮
  // 等实体占位，种植必须避让；半径取各自占地半径 + 余量。
  const PROPS = [
    ['gas', 22.0, 0.5, 4.5], ['house1', -22.5, -4.5, 2.6], ['house3', -27.5, -4.5, 2.6],
    ['house6', -32.0, -4.8, 2.6], ['house2', -22.5, 4.8, 2.6], ['house5', -27.0, 5.0, 2.6],
    ['house4', -32.0, 5.0, 2.6], ['mosque', -7.0, 15.6, 7.1], ['shoprow', 8.0, 14.4, 6.0],
    ['stall', -13.6, 12.4, 2.0], ['stall', -11.8, 12.5, 2.0], ['stall', 13.4, 12.3, 2.0],
    ['palm', -16.5, 13.5, 2.0], ['palm', 16.8, 13.8, 2.0], ['palm', -19.0, -8.5, 2.0],
    ['palm', 19.2, -8.2, 2.0], ['palm', 25.6, -4.2, 2.0], ['palm', 25.8, 5.4, 2.0],
    ['palm', -2.6, 19.6, 2.0], ['palm', 3.4, 18.8, 2.0], ['rubble', -8.0, -11.6, 2.4],
    ['rubble', 9.0, -12.0, 2.4], ['pumpjack', 32.0, 9.0, 3.0], ['pumpjack', 33.5, -8.5, 3.0],
    ['zu23t', 21.0, 13.5, 3.0], ['container', 15.8, -9.0, 2.6], ['wreck', -17.6, -2.6, 2.0],
  ];
  const blocked = (lx, lz) => {
    for (const [name, px, pz, r] of PROPS) if (Math.hypot(lx - px, lz - pz) < r) return true;
    for (const b of TOWN_BUILDINGS) if (Math.abs(lx - b.x) < b.w / 2 + 1.8 && Math.abs(lz - b.z) < b.d / 2 + 1.8) return true;
    if (Math.abs(lx) < 2.4) return true;                       // 主街
    if (Math.abs(lz) < 2.2) return true;                       // 横街
    if (lz > 8.2 && lz < 11.2) return true;                    // 北巷
    if (Math.abs(lx) < 2.4 && lz < -7) return true;            // 南口
    // 外环路（ring ±17 / ±9.7）附近留空
    if (Math.abs(Math.abs(lx) - 17) < 2.6 && lz > -2.5 && lz < 12) return true;
    if (Math.abs(lz - 9.7) < 2.6 && Math.abs(lx) < 19.5) return true;
    // 西郊村落（x-22~-32, z-8~+7）与东郊抽油机（x+32~+34）附近留空
    if (lx > -34 && lx < -20 && lz > -8 && lz < 8) return true;
    if (Math.hypot(lx - 32, lz - 9) < 4 || Math.hypot(lx - 33.5, lz + 8.5) < 4) return true;
    return false;
  };
  const out = [];
  const SPACING = 3.8;
  const LIMIT = 140;
  let tries = 0;
  while (out.length < LIMIT && tries < 80000) {
    tries++;
    const a = rng() * Math.PI * 2, r = 16 + rng() * 20;    // 以城镇中心 r 16~36 外环
    const x = TOWN_CENTER.x + Math.cos(a) * r, z = TOWN_CENTER.z + Math.sin(a) * r;
    if (inBase(x, z)) continue;
    if (blocked(x - TOWN_CENTER.x, z - TOWN_CENTER.z)) continue;
    if (out.some(t => Math.hypot(t[0] - x, t[1] - z) < SPACING)) continue;
    const type = rng() < 0.3 ? 4 : (rng() < 0.45 ? 0 : (rng() < 0.6 ? 2 : 1));
    const scale = treeScale(type, 0.78 + rng() * 0.32);
    const rot = Math.round(rng() * 6283) / 1000;
    out.push([+x.toFixed(1), +z.toFixed(1), 0, type, +scale.toFixed(2), rot]);   // 城镇地面 y=0
  }
  return out;
}

const canyon = plantCanyon();
const townP = plantTown();
const payload = { canyon, town: townP };
const digest = createHash('sha256').update(JSON.stringify(payload)).digest('hex');

const js = `// ============================================================
// 36-tree-data.js — 树木种植数据表（离线烘焙，固定种子，自动生成）
// ============================================================
// 由 tools/gen_tree_planting.mjs 生成，请勿手改。每条记录：
//   [x, z, y, type, scale, rotY]
//   x/z/y：种植点本地坐标（峡谷=canyonHeight 坐标系；城镇=TOWN_CENTER 相对坐标）
//   type：0 aspen_small / 1 oak_small / 2 ash_small / 3 pine_small / 4 pine_medium
//   scale：模型整体缩放（EZ-Tree 原尺寸约 40u 高 → 缩放后约 11~18u≈25~40m）
//   rotY：绕 Y 轴转角（弧度）
// 表哈希（sha256 前 16 位）：${digest.slice(0, 16)}
// 运行时按关卡部署偏移平移（峡谷 targets.canyon.offset；城镇 targets.town._operationOffset）。
// ============================================================
const TREE_TYPES = ['aspen_small', 'oak_small', 'ash_small', 'pine_small', 'pine_medium'];
const TREE_PLANTING = ${JSON.stringify(payload)};
`;

if (CHECK) {
  if (!fs.existsSync(OUT)) { console.error('[gen_tree_planting] 缺少 ' + OUT); process.exit(1); }
  const cur = fs.readFileSync(OUT, 'utf8');
  const curData = JSON.parse(cur.match(/const TREE_PLANTING = (\{.*\});/)[1]);
  const same = JSON.stringify(curData) === JSON.stringify(payload);
  if (!same) { console.error('[gen_tree_planting] --check 不一致'); process.exit(1); }
  console.log(`[gen_tree_planting] --check 通过：canyon ${canyon.length} / town ${townP.length} 与数据表一致；hash ${digest.slice(0, 16)}`);
} else {
  fs.writeFileSync(OUT, js);
  console.log(`[gen_tree_planting] 写出 ${OUT}: canyon ${canyon.length} 棵 / town ${townP.length} 棵；hash ${digest.slice(0, 16)}`);
}
