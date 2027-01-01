# -*- coding: utf-8 -*-
"""D7 战区地形细节法线（2026-12-31）：静态断言 + 真实 THREE 着色器链回归 + heightToNormal 性质。"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _run_node(script: str):
    res = subprocess.run(
        ["node", "--input-type=module", "-"],
        input=script, cwd=ROOT, capture_output=True, text=True,
        encoding="utf-8", timeout=60,
    )
    assert res.returncode == 0, res.stdout + res.stderr
    return res.stdout


def test_theater_source_has_chained_normal_injection():
    out = _run_node(r"""
import fs from 'node:fs';
import assert from 'node:assert/strict';
const theater = fs.readFileSync('src/app/31-theater.js', 'utf8');
// 既有断言保持
assert.ok(theater.includes('attachGroundEnhancement(terrainMat, { theater: true })'), '必须保留地形增强挂载');
assert.ok(theater.includes('vThWorld') && theater.includes('theater-material-roles-v2'), '必须保留合批材质标识');
// 新法线注入
assert.ok(!theater.includes('Math.random'), '31-theater.js 不得使用 Math.random');
assert.ok(theater.includes('heightToNormal(cv'), '法线贴图应由 heightToNormal 从细节画布生成');
assert.ok(theater.includes('function attachTerrainNormal(mat)'), '需有独立的法线链式注入函数');
assert.ok(theater.includes('mat.userData.theaterNormal = true'), '标记法线已挂载');
assert.ok(theater.includes('|theater-normal-v1'), '缓存键需追加法线后缀');
assert.ok(theater.includes('uThNormal') && theater.includes('uThNrmAmt'), '需有法线贴图/强度 uniform');
assert.ok(theater.includes("'#include <normal_fragment_maps>'") && theater.includes('normal = normalize((viewMatrix * vec4(thNw, 0.0)).xyz)'),
  '需在 normal_fragment_maps 之后扰动法线并转回视空间');
assert.ok(theater.includes("console.warn('[theater] 地形法线着色器锚点未命中，保留几何法线')"), '锚点缺失需告警');
// 注入顺序：增强 → 细节 → 法线
const iGround = theater.indexOf('attachGroundEnhancement(terrainMat, { theater: true })');
const iDetail = theater.indexOf('attachTerrainDetail(terrainMat);', iGround);
const iNormal = theater.indexOf('attachTerrainNormal(terrainMat);', iDetail);
assert.ok(iGround > 0 && iDetail > iGround && iNormal > iDetail, '注入顺序应为 增强→细节→法线');
// 细节与法线两处都必须保留前一个 onBeforeCompile / cacheKey 的链式包装
assert.equal(theater.split('const baseCompile = mat.onBeforeCompile, baseKey = mat.customProgramCacheKey;').length - 1, 2,
  '细节与法线注入都必须保存前一个 onBeforeCompile/customProgramCacheKey');
assert.ok((theater.match(/baseCompile\.call\(this, sh, renderer\)/g) || []).length >= 2, '链式调用前一个 compile');
assert.ok((theater.match(/baseKey\.call\(mat\)/g) || []).length >= 2, '链式调用前一个 cacheKey');
// 契约：heightToNormal 依赖已登记
const contracts = JSON.parse(fs.readFileSync('docs/module-contracts.md', 'utf8').split('```json-contracts\n')[1].split('```')[0]);
assert.ok(contracts['31-theater.js'].depends['00-utils.js'].includes('heightToNormal'),
  '31-theater.js 契约需声明 00-utils heightToNormal 依赖');
console.log('STATIC OK');
""")
    assert "STATIC OK" in out


def test_normal_injection_chains_onto_real_standard_shader():
    out = _run_node(r"""
import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = n => fs.readFileSync('src/app/' + n, 'utf8');
const THREE = await import('data:text/javascript;base64,' + fs.readFileSync('src/three.module.min.js').toString('base64'));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const PI = Math.PI, TAU = PI * 2;
const mulberry32 = new Function(read('00-utils.js').split('const _rnd')[0] + '; return mulberry32;')();

// 假 2D 画布（与 v6_g1_drive 同思路）
function fakeCanvasFactory() {
  return () => {
    const cv = { width: 64, height: 64 };
    const ctx = new Proxy({
      getImageData: (_x, _y, w, h) => { const d = new Uint8ClampedArray(w * h * 4); d.fill(128); return { data: d }; },
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      createPattern: () => ({ setTransform() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
    }, {
      get(t, k) { if (k in t) return t[k]; if (typeof k === 'string') return () => {}; return t[k]; },
      set(t, k, v) { t[k] = v; return true; },
    });
    cv.getContext = () => ctx;
    return cv;
  };
}
const document = { createElement: fakeCanvasFactory() };
let fbmCalls = 0, h2nCalls = 0, h2nCv = null, globalRnd = 0;
const fbmInto = (_x, _w, _h, opt) => { fbmCalls++; };
const heightToNormal = (cv, strength) => { h2nCalls++; h2nCv = cv; assert.ok(strength > 0.5 && strength < 8, '法线强度应在合理范围'); return { width: 256, height: 256 }; };
const _loadPropModels = () => new Proxy({}, { get: () => new Promise(() => {}) });

const HOST = {};
new Function('HOST', 'BASE_C', read('69-operations.js'))(HOST, { x: 0, z: 75 });
new Function('HOST', read('91-levels.js'))(HOST);

const ground = [];
const W = { scene: new THREE.Scene(), attachGroundEnhancement(mat) {
  ground.push(mat);
  mat.customProgramCacheKey = () => 'ground_atmo_v1_theater';
  mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n// ground'); };
} };
new Function('THREE', 'HOST', 'PI', 'TAU', 'clamp', 'smoothstep', 'mulberry32', 'fbmInto', 'heightToNormal', '_loadPropModels', 'document', 'rnd',
  read('31-theater.js'))(THREE, HOST, PI, TAU, clamp, smoothstep, mulberry32, fbmInto, heightToNormal, _loadPropModels, document, () => { globalRnd++; return 0.5; });

const t = HOST.makeTheater(W);
const levels = HOST.levels.list.filter(l => HOST.operations.make(l));
const nrmTexs = [];
let disposed = 0;
for (const level of levels.slice(0, 3)) {
  t.apply(HOST.operations.make(level));
  const mat = ground[ground.length - 1];
  assert.ok(mat.userData.theaterDetail, '细节注入仍在');
  assert.ok(mat.userData.theaterNormal, '法线注入应挂到同一地形材质');
  const key = mat.customProgramCacheKey();
  assert.equal(key, 'ground_atmo_v1_theater|theater-detail-v1|theater-normal-v1', '缓存键三层链：' + key);
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  const warn = console.warn; let warned = 0; console.warn = () => { warned++; };
  mat.onBeforeCompile(sh, null);
  console.warn = warn;
  assert.equal(warned, 0, 'r160 标准着色器锚点应全部命中');
  assert.ok(sh.fragmentShader.includes('// ground'), '地形增强最先注入（链式保留）');
  assert.ok(sh.fragmentShader.includes('texture2D(uThDetail, vThDetW / 4.5)') && sh.vertexShader.includes('vThDetW = (modelMatrix'), '细节采样仍在');
  assert.ok(sh.uniforms.uThNormal.value.isTexture && sh.uniforms.uThNrmAmt.value > 0.2 && sh.uniforms.uThNrmAmt.value < 3, '法线贴图与强度 uniform');
  assert.ok(sh.vertexShader.includes('vThNrmP = (modelMatrix * vec4(transformed, 1.0)).xz') && sh.vertexShader.includes('vThNrmW = normalize(mat3(modelMatrix) * objectNormal)'),
    '顶点侧世界坐标与法线 varying 注入');
  assert.ok(sh.fragmentShader.includes('varying vec2 vThNrmP') && sh.fragmentShader.includes('uniform sampler2D uThNormal'), '片元侧声明注入');
  assert.ok(sh.fragmentShader.includes('texture2D(uThNormal, vThNrmP / 4.5)'), '细尺度法线采样');
  assert.ok(sh.fragmentShader.includes('mat2(0.8, -0.6, 0.6, 0.8) * vThNrmP / 17.0 + 0.37'), '粗尺度旋转采样');
  assert.ok(sh.fragmentShader.includes('mat2(0.8, 0.6, -0.6, 0.8) * thN2'), '旋转采样的斜率需转回世界轴');
  assert.ok(sh.fragmentShader.includes('normal = normalize((viewMatrix * vec4(thNw, 0.0)).xyz)'), '扰动后转回视空间');
  assert.ok(sh.fragmentShader.indexOf('uThNormal') > -1 && sh.vertexShader.indexOf('#include <begin_vertex>') > 0, '锚点仍存在');
  // 注入位置：紧跟 normal_fragment_maps 之后（normal 已在 normal_fragment_begin 声明）、光照之前
  const iBegin = sh.fragmentShader.indexOf('#include <normal_fragment_begin>');
  const iMaps = sh.fragmentShader.indexOf('#include <normal_fragment_maps>');
  const iInject = sh.fragmentShader.indexOf('float thNrmK');
  const iEmissive = sh.fragmentShader.indexOf('#include <emissivemap_fragment>');
  assert.ok(iBegin > 0 && iInject > iMaps && iInject > iBegin && iInject < iEmissive, '扰动代码须位于 normal 声明之后、光照之前');
  nrmTexs.push(sh.uniforms.uThNormal.value);
  sh.uniforms.uThNormal.value.addEventListener('dispose', () => disposed++);
}
assert.ok(nrmTexs.length === 3 && nrmTexs.every(x => x === nrmTexs[0]), '法线贴图跨战区共享一份');
assert.equal(h2nCalls, 1, 'heightToNormal 只调用一次');
assert.equal(fbmCalls, 1, '细节 fBm 仍只生成一次');
assert.equal(h2nCv && h2nCv.width, 256, '法线基于 256² 细节画布生成');
assert.equal(globalRnd, 0, '不消耗全局 rnd');
t.dispose();
assert.equal(disposed, 0, 'clear() 不释放共享法线贴图（与细节同生命周期）');

// 锚点缺失：告警并保持原样，不注入 uniform
t.apply(HOST.operations.make(levels[0]));
const mat = ground[ground.length - 1];
const shBad = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: '#define STANDARD\nvoid main(){}' };
const msgs = [];
const warn = console.warn; console.warn = m => { msgs.push(String(m)); };
mat.onBeforeCompile(shBad, null);
console.warn = warn;
assert.ok(msgs.some(m => m.includes('地形法线着色器锚点未命中')), '法线锚点未命中应 console.warn：' + msgs.join(' | '));
assert.equal(shBad.uniforms.uThNormal, undefined, '锚点未命中不得注入 uniform');
assert.equal(shBad.fragmentShader, '#define STANDARD\nvoid main(){}', '锚点未命中片元着色器保持原样');
t.dispose();
console.log('CHAIN OK');
""")
    assert "CHAIN OK" in out


def test_height_to_normal_output_properties():
    out = _run_node(r"""
import fs from 'node:fs';
import assert from 'node:assert/strict';
const utils = fs.readFileSync('src/app/00-utils.js', 'utf8');

// 最小 2D 画布替身：仅支持 heightToNormal / canvas2d 所需的 createImageData/putImageData/getImageData
function makeDoc() {
  return { createElement() {
    const cv = { width: 0, height: 0, _img: null };
    const ctx = {
      createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; },
      putImageData(img) { cv._img = img; },
      getImageData(x, y, w, h) { return cv._img; },
    };
    cv.getContext = () => ctx;
    return cv;
  } };
}
const heightToNormal = new Function('document', utils + '\nreturn heightToNormal;')(makeDoc());
const N = 64, TAU = Math.PI * 2;
const mk = fn => {
  const d = new Uint8ClampedArray(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const v = Math.max(0, Math.min(255, fn(i, j)));
    const k = (j * N + i) * 4; d[k] = d[k + 1] = d[k + 2] = v; d[k + 3] = 255;
  }
  return { width: N, height: N, getContext: () => ({ getImageData: () => ({ data: d }) }) };
};
// 周期高度场（与 wrap 采样一致）
const hcv = mk((i, j) => 128 + 55 * Math.sin(i * TAU * 2 / N) * Math.cos(j * TAU * 2 / N) + 22 * Math.sin(j * TAU * 5 / N));
const out = heightToNormal(hcv, 1.5);
const d = out.getContext('2d').getImageData(0, 0, N, N).data;
let rMin = 255, rMax = 0, gMin = 255, gMax = 0, bMin = 255, finite = true;
for (let i = 0; i < N * N; i++) {
  const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], a = d[i * 4 + 3];
  for (const v of [r, g, b, a]) if (!Number.isFinite(v)) finite = false;
  rMin = Math.min(rMin, r); rMax = Math.max(rMax, r);
  gMin = Math.min(gMin, g); gMax = Math.max(gMax, g);
  bMin = Math.min(bMin, b); assert.equal(a, 255);
}
assert.ok(finite, '法线像素不得有 NaN');
assert.ok(rMin < 118 && rMax > 138, 'R 通道应围绕 128 起伏：' + rMin + '..' + rMax);
assert.ok(gMin < 118 && gMax > 138, 'G 通道应围绕 128 起伏：' + gMin + '..' + gMax);
assert.ok(bMin > 170, 'B 通道应偏高（法线朝外）：' + bMin);
// 平坦高度场 → 标准法线 (128,128,255)
const flat = mk(() => 128);
const fd = heightToNormal(flat, 2.0).getContext('2d').getImageData(0, 0, N, N).data;
for (let i = 0; i < N * N; i++) {
  assert.equal(fd[i * 4], 128); assert.equal(fd[i * 4 + 1], 128); assert.equal(fd[i * 4 + 2], 255);
}
console.log('H2N OK');
""")
    assert "H2N OK" in out
