// 实际THREE网格与18关真实部署验证，不依赖浏览器或渲染替身。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = name => fs.readFileSync(path.join(root, 'src/app', name), 'utf8');
const THREE = await import('data:text/javascript;base64,' + Buffer.from(fs.readFileSync(path.join(root, 'src/three.module.min.js'))).toString('base64'));
const albedoFnText = read('31-theater.js').match(/function theaterAlbedoPatch\([\s\S]*?\n  \}/)?.[0];
assert.ok(albedoFnText, '战区远景地表需要确定性的宽尺度反照率变化函数');
assert.match(read('31-theater.js'), /theaterAlbedoPatch\(pos\.getX\(i\), pos\.getZ\(i\), h\)/,
  '远景反照率函数必须接入实际地形顶点色');
const theaterAlbedoPatch = new Function(albedoFnText + '\nreturn theaterAlbedoPatch;')();
let albedoMin = Infinity, albedoMax = -Infinity, adjacentDelta = 0;
for (let x = -240; x <= 240; x += 5) for (let z = -160; z <= 260; z += 5) {
  const c = theaterAlbedoPatch(x, z, Math.max(0, 12 * Math.sin(x * 0.01) * Math.cos(z * 0.01)));
  const east = theaterAlbedoPatch(x + 5, z, 0);
  assert.ok(Number.isFinite(c) && c >= 0.92 && c <= 1.03, '地表反照率变化需有界且有限');
  albedoMin = Math.min(albedoMin, c); albedoMax = Math.max(albedoMax, c);
  adjacentDelta = Math.max(adjacentDelta, Math.abs(c - east));
}
assert.ok(albedoMax - albedoMin >= 0.055, '大尺度地表明暗应有足够辨识差');
assert.ok(adjacentDelta <= 0.04, '相邻网格不得出现突兀色块边界');
const HOST = {}, PI = Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mulberry32 = new Function(read('00-utils.js') + '; return mulberry32;')();
new Function('HOST', 'BASE_C', read('69-operations.js'))(HOST, { x: 0, z: 75 });
new Function('HOST', read('91-levels.js'))(HOST);
const document = { createElement: () => ({ getContext: () => ({ fillRect() {}, strokeRect() {}, fillText() {} }) }) };
const pending = [];
const _loadPropModels = () => new Proxy({}, { get: () => new Promise(resolve => pending.push(resolve)) });
new Function('THREE', 'HOST', 'PI', 'clamp', 'smoothstep', 'mulberry32', '_loadPropModels', 'document', read('31-theater.js'))(THREE, HOST, PI, clamp, smoothstep, mulberry32, _loadPropModels, document);
const scene = new THREE.Scene(), t = HOST.makeTheater({ scene });
let heightSamples = 0, roadSamples = 0, maxError = 0, maxBatches = 0;
for (const level of HOST.levels.list) {
  const d = HOST.operations.make(level); t.apply(d); scene.updateMatrixWorld(true);
  const state = t.state(); maxBatches = Math.max(maxBatches, state.batches);
  const mesh = scene.children[0].children[0];
  for (let k = 0; k < 100; k++) {
    const x = d.offset.x - 240 + k * 43 % 480, z = d.offset.z - 160 + k * 61 % 420;
    const hits = new THREE.Raycaster(new THREE.Vector3(x, 200, z), new THREE.Vector3(0, -1, 0)).intersectObject(mesh);
    if (!hits.length) { assert.equal(d.profile, 'canyon'); continue; }
    const error = Math.abs(hits[0].point.y - .006 - t.groundHeightAt(x, z));
    maxError = Math.max(error, maxError); assert.ok(error < 0.00003, level.id + ' 网格高度不符'); heightSamples++;
  }
  for (let x = -44; x <= 44; x += 11) for (let z = -20; z <= 120; z += 10) assert.equal(t.groundHeightAt(d.offset.x + x, d.offset.z + z), 0, level.id + ' 目标区起伏');
  for (const r of state.roadSegments) for (let i = 0; i <= 30; i++) {
    const x = r.a.x + (r.b.x - r.a.x) * i / 30, z = r.a.z + (r.b.z - r.a.z) * i / 30;
    assert.ok(t.groundHeightAt(x, z) < .01, level.id + ' 道路埋山'); roadSamples++;
    for (const w of state.waterAreas) {
      const dx = x - w.x, dz = z - w.z, u = dx * Math.cos(w.angle) - dz * Math.sin(w.angle), v = dx * Math.sin(w.angle) + dz * Math.cos(w.angle);
      assert.ok(Math.abs(u) >= w.w / 2 + r.width / 2 || Math.abs(v) >= w.depth / 2 + r.width / 2, level.id + ' 道路落水');
    }
  }
  assert.ok(state.batches <= 5, level.id + ' 多余程序化批次');
  if (d.profile === 'rail') {
    // 从真实合批网格按顶点色找出枕木和钢轨，避免源码映射正确但几何仍越界。
    const tieColor = new THREE.Color(0x51473b), railColor = new THREE.Color(0x8c9290);
    const ties = new THREE.Box3(), rails = new THREE.Box3(), point = new THREE.Vector3();
    let tieVertices = 0, railVertices = 0;
    scene.children[0].traverse(o => {
      if (!o.isMesh || !o.geometry.attributes.color) return;
      const colors = o.geometry.attributes.color, positions = o.geometry.attributes.position;
      for (let i = 0; i < colors.count; i++) {
        const matches = c => Math.abs(colors.getX(i) - c.r) < 1e-6
          && Math.abs(colors.getY(i) - c.g) < 1e-6 && Math.abs(colors.getZ(i) - c.b) < 1e-6;
        point.fromBufferAttribute(positions, i).applyMatrix4(o.matrixWorld);
        if (matches(tieColor)) { ties.expandByPoint(point); tieVertices++; }
        if (matches(railColor)) { rails.expandByPoint(point); railVertices++; }
      }
    });
    assert.equal(tieVertices, 48 * 36, '48根枕木必须实际存在于网格');
    assert.equal(railVertices, 2 * 36, '双轨必须实际存在于网格');
    assert.ok(ties.min.z >= rails.min.z && ties.max.z <= rails.max.z, '枕木不得延伸到钢轨纵向范围外');
    assert.ok(ties.min.x < rails.min.x && ties.max.x > rails.max.x, '枕木须横跨双轨');
  }
  if (d.profile === 'outpost' || d.profile === 'mesa') {
    // 关卡专属地标：观测塔（tower）必须以专属顶点色出现在合批网格中，
    // 且剪影有分段塔身（顶点沿高度超过单一 box 高度 20u 才可能达成的 24u）。
    const towerDark = new THREE.Color(0x5b6650), towerTrim = new THREE.Color(0x8f9779);
    let towerDarkV = 0, towerTrimV = 0, towerMaxY = 0, towerMinY = Infinity, point = new THREE.Vector3();
    scene.children[0].traverse(o => {
      if (!o.isMesh || !o.geometry.attributes.color) return;
      const colors = o.geometry.attributes.color, positions = o.geometry.attributes.position;
      for (let i = 0; i < colors.count; i++) {
        const isDark = Math.abs(colors.getX(i) - towerDark.r) < 1e-6 && Math.abs(colors.getY(i) - towerDark.g) < 1e-6 && Math.abs(colors.getZ(i) - towerDark.b) < 1e-6;
        const isTrim = Math.abs(colors.getX(i) - towerTrim.r) < 1e-6 && Math.abs(colors.getY(i) - towerTrim.g) < 1e-6 && Math.abs(colors.getZ(i) - towerTrim.b) < 1e-6;
        if (!isDark && !isTrim) continue;
        point.fromBufferAttribute(positions, i).applyMatrix4(o.matrixWorld);
        if (isDark) towerDarkV++; else towerTrimV++;
        towerMaxY = Math.max(towerMaxY, point.y); towerMinY = Math.min(towerMinY, point.y);
      }
    });
    assert.ok(towerDarkV >= 24 * 3, '观测塔塔身专属色顶点必须实际存在（塔身≥3 段 box）');
    assert.ok(towerTrimV >= 72, '观测塔瞭望台/平台专属色顶点必须实际存在');
    assert.ok(towerMaxY - towerMinY > 22, '观测塔剪影总高须超过旧单一塔身 20u（分段塔身）');
  }
  if (d.profile === 'saltflat' || d.profile === 'badlands') {
    // 关卡专属地标：信号桅杆（mast）专属顶点色；细高单柱（宽≤3u）+
    // 分段横担（顶点 X 范围超过柱宽才可能达成的 ≥8u 横向展开）。
    const mastDark = new THREE.Color(0x6e7a72), mastTrim = new THREE.Color(0xa9b3a4);
    let mastDarkV = 0, mastTrimV = 0, mastMaxY = 0, mastMinY = Infinity, mastXRange = 0;
    let mastMinX = Infinity, mastMaxX = -Infinity, point = new THREE.Vector3();
    scene.children[0].traverse(o => {
      if (!o.isMesh || !o.geometry.attributes.color) return;
      const colors = o.geometry.attributes.color, positions = o.geometry.attributes.position;
      for (let i = 0; i < colors.count; i++) {
        const isDark = Math.abs(colors.getX(i) - mastDark.r) < 1e-6 && Math.abs(colors.getY(i) - mastDark.g) < 1e-6 && Math.abs(colors.getZ(i) - mastDark.b) < 1e-6;
        const isTrim = Math.abs(colors.getX(i) - mastTrim.r) < 1e-6 && Math.abs(colors.getY(i) - mastTrim.g) < 1e-6 && Math.abs(colors.getZ(i) - mastTrim.b) < 1e-6;
        if (!isDark && !isTrim) continue;
        point.fromBufferAttribute(positions, i).applyMatrix4(o.matrixWorld);
        if (isDark) mastDarkV++; else mastTrimV++;
        mastMaxY = Math.max(mastMaxY, point.y); mastMinY = Math.min(mastMinY, point.y);
        mastMinX = Math.min(mastMinX, point.x); mastMaxX = Math.max(mastMaxX, point.x);
      }
    });
    mastXRange = mastMaxX - mastMinX;
    assert.ok(mastDarkV >= 24 * 3, '桅杆塔柱专属色顶点必须实际存在（柱段≥3 段 box）');
    assert.ok(mastTrimV >= 72, '桅杆横担/灯台专属色顶点必须实际存在');
    assert.ok(mastMaxY - mastMinY > 24, '桅杆剪影总高须超过 24u（分段高柱）');
    assert.ok(mastXRange >= 8, '桅杆横担须横向展开（信号桁架），非单一细柱');
  }
  assert.equal(t.apply(d), false, '同部署必须幂等');
}
// 释放旧图后异步源模型抵达，不能重新追加到任何旧场景。
t.apply(null); const shared = new THREE.Group(), sharedGeo = new THREE.BoxGeometry(), sharedMat = new THREE.MeshBasicMaterial();
shared.add(new THREE.Mesh(sharedGeo, sharedMat)); let sourceDisposed = 0;
sharedGeo.addEventListener('dispose', () => sourceDisposed++); sharedMat.addEventListener('dispose', () => sourceDisposed++);
for (const resolve of pending) resolve(shared); await Promise.resolve();
assert.equal(scene.children.length, 0); assert.equal(sourceDisposed, 0);
// 专用峡谷外缘25u缓坡：边缘约10u，外缘归零；中线不被通用地形覆盖。
const cd = HOST.operations.make(HOST.levels.list.find(l => l.scene.profile === 'canyon')); t.apply(cd);
assert.ok(t.groundHeightAt(cd.offset.x + 120, cd.offset.z - 70) > 9);
assert.equal(t.groundHeightAt(cd.offset.x + 145, cd.offset.z - 70), 0);
assert.equal(t.groundHeightAt(cd.offset.x + 36, cd.offset.z - 56), 0);
t.dispose(); assert.equal(scene.children.length, 0);
const pd = HOST.operations.make(HOST.levels.list.find(l => l.scene.profile === 'pass')); t.apply(pd);
let peak = { x: 0, z: 0, h: 0 };
for (let x = -230; x < 230; x += 5) for (let z = -150; z < 265; z += 5) {
  const h = t.groundHeightAt(pd.offset.x + x, pd.offset.z + z);
  if (h > peak.h) peak = { x: pd.offset.x + x, z: pd.offset.z + z, h };
}
assert.ok(peak.h > 20);
assert.equal(t.occluded(peak.x - 70, 1, peak.z, peak.x + 70, 1, peak.z), true);
assert.equal(t.occluded(peak.x - 70, 100, peak.z, peak.x + 70, 100, peak.z), false);
const fly = { x: peak.x, z: peak.z, alt: 0, state: 'hover' };
assert.equal(t.collide(fly, .016), 'strike'); assert.ok(fly.alt >= peak.h);
let disposed = 0;
scene.children[0].traverse(o => { if (o.geometry) o.geometry.addEventListener('dispose', () => disposed++); });
t.dispose(); assert.ok(disposed >= 3); assert.equal(scene.children.length, 0);
// 独立驱动实际sync源码，验证每帧缓存早退与环境切换均无法重显旧山环。
const scenery = read('31-scenery.js'), begin = scenery.indexOf('S.sync = function'), end = scenery.indexOf('  return S;', begin);
const names = ['hills', 'trees', 'shore', 'meadow', 'apron', 'lamps', 'padGrass'];
const S = { _key: '', resetTrees() {} };
for (const name of names) S[name] = { visible: true, material: { color: new THREE.Color() }, userData: { place() {} } };
S.hills.geometry = { attributes: { color: { setXYZ() {} } }, userData: { haze: [] } };
const ENV_PRESETS = { day: { ground: 0x556644, hemi: .8, horizon: 0x889999, sunI: 1 }, dusk: { ground: 0x556644, hemi: .4, horizon: 0x889999, sunI: .5 } };
new Function('S', 'HOST', 'ENV_PRESETS', 'clamp', '_c1', '_c2', '_c3', scenery.slice(begin, end))(S, HOST, ENV_PRESETS, clamp, new THREE.Color(), new THREE.Color(), new THREE.Color());
HOST.S = { _mission: { deployment: cd } }; S.sync('grass', 'day', true);
for (const name of names) assert.equal(S[name].visible, false);
S.hills.visible = true; S.sync('grass', 'day', true); assert.equal(S.hills.visible, false);
S.sync('grass', 'dusk', true); for (const name of names) assert.equal(S[name].visible, false);
HOST.S._mission = null; S.sync('grass', 'day', false); assert.equal(S.hills.visible, true); assert.equal(S.trees.visible, true);
console.log(JSON.stringify({ levels: HOST.levels.list.length, heightSamples, roadSamples, maxError, maxBatches, albedoMin, albedoMax, adjacentDelta,
  albedoVariation: albedoMax - albedoMin, staleAsyncRoots: scene.children.length, sceneryRestore: true, mountainCollisionAndOcclusion: true, disposedGeometries: disposed }));
