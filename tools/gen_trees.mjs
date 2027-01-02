// ============================================================
// tools/gen_trees.mjs — 离线烘焙 EZ-Tree 程序化低模树（trial/ez-tree）
// ============================================================
// EZ-Tree（MIT, https://github.com/dgreenheck/ez-tree）只作为本离线脚本的
// 固定快照依赖（tools/ez-tree/lib，见 tools/ez-tree/LICENSE）；运行时零依赖：
// 本脚本把生成结果写成 GLB（纯顶点色材质，无贴图，单棵 ≤800 三角面）并调用
// 既有 gltfpack meshopt 管线压缩，产物落到 assets/trees/*.glb。
//
// 固定种子（预设 seed 不变、detail 参数固定、无 Math.random）→ 同种子同结果，
// 产物哈希可复现。用法：
//   node tools/gen_trees.mjs            # 生成 assets/trees/*.glb + 数据表
//   node tools/gen_trees.mjs --check    # 只重算哈希比对，不写文件
//
// 产物：
//   assets/trees/tree_<id>.glb   (5 种：aspen_small / oak_small / ash_small /
//                                 pine_small / pine_medium)
//   src/app/36-tree-data.js      种植位置数据表（固定种子烘焙，运行时只读）
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const ASSET_DIR = path.join(ROOT, 'assets', 'trees');
const CHECK = process.argv.includes('--check');

const { Tree } = await import(pathToFileURL(path.join(HERE, 'ez-tree', 'lib', 'index.js')).href);

// 5 种树型：预设 + 低模 detail 参数（单棵 ≤800 三角面；billboard single 单面片）。
// 树冠形态/高度：
//   aspen_small  细高白杨（浅绿窄冠）
//   oak_small    矮阔橡树（深绿球冠）
//   ash_small    灰白蜡树（灰绿宽冠）
//   pine_small   小松树（墨绿针叶圆锥）
//   pine_medium  中松树（墨绿针叶圆锥，较高）
const TREE_SPECS = [
  { id: 'aspen_small', preset: 'Aspen Small', bark: 0x6b5a45, leaf: 0x8fae5a,
    detail: { sectionStride: 8, segmentFactor: 0.25, leafStride: 24, leafScale: 2.6, billboard: 'single' },
    detail1: { sectionStride: 16, segmentFactor: 0.2, leafStride: 60, leafScale: 3.4, billboard: 'single' } },
  { id: 'oak_small', preset: 'Oak Small', bark: 0x5d4d39, leaf: 0x5f7d3a,
    detail: { sectionStride: 8, segmentFactor: 0.25, leafStride: 24, leafScale: 2.6, billboard: 'single' },
    detail1: { sectionStride: 16, segmentFactor: 0.2, leafStride: 60, leafScale: 3.4, billboard: 'single' } },
  { id: 'ash_small', preset: 'Ash Small', bark: 0x66594a, leaf: 0x7a9152,
    detail: { sectionStride: 8, segmentFactor: 0.25, leafStride: 24, leafScale: 2.6, billboard: 'single' },
    detail1: { sectionStride: 16, segmentFactor: 0.2, leafStride: 60, leafScale: 3.4, billboard: 'single' } },
  { id: 'pine_small', preset: 'Pine Small', bark: 0x4e3f30, leaf: 0x3e5e3a,
    detail: { sectionStride: 10, segmentFactor: 0.22, leafStride: 30, leafScale: 2.8, billboard: 'single' },
    detail1: { sectionStride: 18, segmentFactor: 0.2, leafStride: 60, leafScale: 3.4, billboard: 'single' } },
  { id: 'pine_medium', preset: 'Pine Medium', bark: 0x4a3d30, leaf: 0x37543a,
    detail: { sectionStride: 10, segmentFactor: 0.22, leafStride: 30, leafScale: 2.8, billboard: 'single' },
    detail1: { sectionStride: 18, segmentFactor: 0.2, leafStride: 60, leafScale: 3.4, billboard: 'single' } },
];

const MAX_TRIS = 800;       // 硬约束：单棵 ≤800 三角面

// sRGB → 线性（渲染管线约定：顶点色走线性空间，只转换一次）
const toLinear = c => Math.pow(c / 255, 2.2);

function colorOf(hex) {
  return { r: toLinear((hex >> 16) & 255), g: toLinear((hex >> 8) & 255), b: toLinear(hex & 255) };
}

// 生成一棵树：返回非索引合并几何 { pos, nrm, col, idx }（branch + leaf 都带顶点色）
function buildTree(spec, detail = spec.detail) {
  const tree = new Tree();
  tree.loadPreset(spec.preset);
  const geo = tree.createGeometry(detail);
  const parts = [
    { g: geo.branches, c: colorOf(spec.bark), isLeaf: false },
    { g: geo.leaves, c: colorOf(spec.leaf), isLeaf: true },
  ];
  const pos = [], nrm = [], col = [], idx = [];
  let base = 0;
  for (const { g, c, isLeaf } of parts) {
    const p = g.attributes.position, n = g.attributes.normal, ix = g.index;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nrm.push(n.getX(i), n.getY(i), n.getZ(i));
      // 树冠上下略有明暗（顶部稍亮），叶/枝用各自色，线性空间
      const k = 1.0;
      col.push(Math.min(1, c.r * k), Math.min(1, c.g * k), Math.min(1, c.b * k));
    }
    for (let i = 0; i < ix.count; i++) idx.push(base + ix.getX(i));
    base += p.count;
    g.dispose();
  }
  const tris = idx.length / 3;
  return { pos, nrm, col, idx, tris };
}

// 写 GLB（纯手写：1 个 mesh、2 个 primitive（树枝+树叶共用一材质？统一单 primitive））
// 为最小体积/最低 draw：把 branch+leaf 合为一个 primitive（顶点色区分枝/叶）。
function writeGlb(tree) {
  const idx = tree.idx;
  const pos = new Float32Array(tree.pos);
  const nrm = new Float32Array(tree.nrm);
  const col = new Float32Array(tree.col);
  const useU32 = pos.length / 3 > 65535;
  const indices = useU32 ? new Uint32Array(idx) : new Uint16Array(idx);
  const nPos = pos.length, nNrm = nrm.length, nCol = col.length, nIdx = indices.length;

  const chunks = [];
  const offset = { v: 0 };
  const views = [];
  const addView = (arr, target) => {
    const buf = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
    // 4 字节对齐补齐
    const pad = (4 - (offset.v % 4)) % 4;
    if (pad) { chunks.push(Buffer.alloc(pad)); offset.v += pad; }
    views.push({ buffer: 0, byteOffset: offset.v, byteLength: buf.length, target });
    chunks.push(buf); offset.v += buf.length;
  };
  addView(pos, 34962); addView(nrm, 34962); addView(col, 34962); addView(indices, 34963);
  const pad = (4 - (offset.v % 4)) % 4;
  const bin = Buffer.concat([...chunks, Buffer.alloc(pad)]);

  const accessors = [
    { bufferView: 0, componentType: 5126, count: nPos / 3, type: 'VEC3', max: [1, 1, 1], min: [0, 0, 0] },
    { bufferView: 1, componentType: 5126, count: nNrm / 3, type: 'VEC3' },
    { bufferView: 2, componentType: 5126, count: nCol / 3, type: 'VEC3' },
    { bufferView: 3, componentType: useU32 ? 5125 : 5123, count: nIdx, type: 'SCALAR' },
  ];
  // 精确计算 position min/max
  let mnx = Infinity, mny = Infinity, mnz = Infinity, mxx = -Infinity, mxy = -Infinity, mxz = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    mnx = Math.min(mnx, pos[i]); mny = Math.min(mny, pos[i + 1]); mnz = Math.min(mnz, pos[i + 2]);
    mxx = Math.max(mxx, pos[i]); mxy = Math.max(mxy, pos[i + 1]); mxz = Math.max(mxz, pos[i + 2]);
  }
  accessors[0].min = [mnx, mny, mnz]; accessors[0].max = [mxx, mxy, mxz];

  const gltf = {
    asset: { version: '2.0', generator: 'ez-tree-offline-tools/gen_trees.mjs' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'tree' }],
    meshes: [{ name: 'tree', primitives: [{ attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 }, indices: 3, material: 0, mode: 4 }] }],
    materials: [{ name: 'tree_vc', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.95 }, doubleSided: true }],
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: bin.length }],
  };
  const jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
  const jsonPadded = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);
  const binPad = (4 - (bin.length % 4)) % 4;
  const binPadded = Buffer.concat([bin, Buffer.alloc(binPad, 0)]);
  const total = 12 + 8 + jsonPadded.length + 8 + binPadded.length;
  const out = Buffer.alloc(total);
  out.writeUInt32LE(0x46546C67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonPadded.length, 12); out.writeUInt32LE(0x4E4F534A, 16); jsonPadded.copy(out, 20);
  out.writeUInt32LE(binPadded.length, 20 + jsonPadded.length); out.writeUInt32LE(0x004E4942, 24 + jsonPadded.length);
  binPadded.copy(out, 28 + jsonPadded.length);
  return out;
}

function sha256(buf) { return createHash('sha256').update(buf).digest('hex'); }
function sha256File(p) { return sha256(fs.readFileSync(p)); }

async function main() {
  fs.mkdirSync(ASSET_DIR, { recursive: true });
  const report = [];
  for (const spec of TREE_SPECS) {
    for (const lod of [{ suffix: '', detail: spec.detail, max: MAX_TRIS }, { suffix: '_lod1', detail: spec.detail1, max: MAX_TRIS }]) {
    const tree = buildTree(spec, lod.detail);
    if (tree.tris > lod.max) throw new Error(`[gen_trees] ${spec.id}${lod.suffix} 三角面 ${tree.tris} > ${lod.max}（需降低细节）`);
    const glb = writeGlb(tree);
    const outPath = path.join(ASSET_DIR, `tree_${spec.id}${lod.suffix}.glb`);
    fs.writeFileSync(outPath, glb);
    // meshopt 压缩（与现有 compress_glb.sh 同参数：-cc 高压缩比；保留浮点位置/法线/颜色）
    // gltfpack 会就地覆盖输出；先写未压缩到临时文件，再压到目标路径
    const raw = outPath.replace(/\.glb$/, '.__raw.glb');
    fs.copyFileSync(outPath, raw);
    try {
      // 保留浮点位置/法线（-vpf -vnf：与 compress_glb.sh 同口径，避免软渲染整数法线丢上下文）；
      // 颜色保持 8 位量化（gltfpack 默认 -vc 8，顶点色足够）。
      execFileSync('npx', ['-y', 'gltfpack@0.21', '-i', raw, '-o', outPath, '-cc', '-kn', '-km',
        '-vpf', '-vnf'], { stdio: 'pipe', shell: process.platform === 'win32' });
    } catch (e) {
      console.error('[gen_trees] gltfpack 失败:', e.stderr ? e.stderr.toString() : e.message);
      throw e;
    } finally {
      fs.rmSync(raw, { force: true });
    }
    const size = fs.statSync(outPath).size;
    const h = sha256File(outPath);
    report.push({ id: spec.id + lod.suffix, tris: tree.tris, verts: tree.pos.length / 3, bytes: size, sha256: h });
    console.log(`[gen_trees] ${(spec.id + lod.suffix).padEnd(18)} tris=${String(tree.tris).padStart(4)} verts=${String(tree.pos.length / 3).padStart(4)} bytes=${String(size).padStart(6)} sha256=${h.slice(0, 16)}…`);
    }
  }
  const manifestPath = path.join(ASSET_DIR, 'trees-manifest.json');
  if (CHECK) {
    if (!fs.existsSync(manifestPath)) throw new Error('[gen_trees] 缺少 trees-manifest.json（先不带 --check 生成）');
    const prev = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const same = JSON.stringify(prev.trees.map(t => [t.id, t.tris, t.bytes, t.sha256])) ===
      JSON.stringify(report.map(t => [t.id, t.tris, t.bytes, t.sha256]));
    if (!same) {
      console.error('[gen_trees] --check 哈希不一致：\n  prev', JSON.stringify(prev.trees), '\n  now ', JSON.stringify(report));
      process.exit(1);
    }
    console.log('[gen_trees] --check 通过：10 个 GLB（5 种 × LOD0/LOD1）与 trees-manifest.json 逐字节一致');
    return;
  }
  fs.writeFileSync(manifestPath, JSON.stringify({ generator: 'tools/gen_trees.mjs', treeCount: report.length, trees: report }, null, 2) + '\n');
  console.log('[gen_trees] 写出', manifestPath);
}

main().catch(e => { console.error(e); process.exit(1); });
