// v6-g1 画质/效率打磨（src/app 00..35）：真实源码 + 真实 three 的 node 回归（无浏览器）。
// 每项独立 try/catch，输出 { passed, failures, metrics }，供 test_v6_g1_polish.py 逐项断言。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = n => fs.readFileSync(path.join(root, 'src/app', n), 'utf8');
const THREE = await import('data:text/javascript;base64,' + Buffer.from(fs.readFileSync(path.join(root, 'src/three.module.min.js'))).toString('base64'));
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
const smoothstep = (e0, e1, x) => { if (e0 === e1) return x < e0 ? 0 : 1; const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const smin = (a, b, k) => { const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h); };
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2, PI = Math.PI;
const mulberry32 = new Function(read('00-utils.js').split('const _rnd')[0] + '; return mulberry32;')();

// 计数型假 2D 画布：记录绘制调用，getImageData 回中灰
function fakeCanvasFactory(stats) {
  return () => {
    const cv = { width: 64, height: 64 };
    const ctx = new Proxy({
      getImageData: (_x, _y, w, h) => { const d = new Uint8ClampedArray(w * h * 4); d.fill(128); return { data: d }; },
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      createRadialGradient: () => ({ addColorStop() {} }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createPattern: () => ({ setTransform() {} }),
    }, {
      get(t, k) {
        if (k in t) return t[k];
        if (typeof k === 'string' && /^[a-z]/.test(k) && !['fillStyle', 'strokeStyle', 'lineWidth', 'globalAlpha', 'globalCompositeOperation', 'lineCap', 'font', 'textAlign', 'imageSmoothingEnabled'].includes(k)) {
          return (...a) => { stats[k] = (stats[k] || 0) + 1; };
        }
        return t[k];
      },
      set(t, k, v) { t[k] = v; return true; },
    });
    cv.getContext = () => ctx;
    return cv;
  };
}

const results = {}, metrics = {};
function check(name, fn) {
  try { fn(); results[name] = true; } catch (e) { results[name] = String(e && e.stack || e); }
}

// ---------- E1：草地压痕消退节流（21-washground GrassImprint） ----------
function runImprint(fps) {
  const stats = {};
  const document = { createElement: fakeCanvasFactory(stats) };
  const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
  const src = read('21-washground.js');
  const GrassImprint = new Function('THREE', 'document', 'clamp', 'rnd', 'TAU', 'duneH', 'tex', 'canvas2d', 'smoothstep', 'lerp',
    src + '\nreturn GrassImprint;')(THREE, document, clamp, rnd, TAU, () => 0, () => new THREE.Texture(), null, smoothstep, lerp);
  const scene = new THREE.Scene();
  const g = new GrassImprint(scene);
  const dt = 1 / fps;
  for (let t = 0; t < 1.0; t += dt) g.update(dt, 1, 0.1, 0, 0);          // 接地盖章 1s
  const v0 = g.tex.version, clear0 = stats.clearRect || 0;
  const perSecond = [];
  let last = v0;
  for (let s = 0; s < 30; s++) {
    for (let k = 0; k < fps; k++) g.update(dt, 0, 20, 0, 0);            // 离地 30s
    perSecond.push(g.tex.version - last); last = g.tex.version;
  }
  return { uploads: g.tex.version - v0, perSecond, clears: (stats.clearRect || 0) - clear0, stamps: g.state().stamps, visible: g.state().visible };
}
check('grass_imprint_fade_throttled_and_terminates', () => {
  const a = runImprint(60), b = runImprint(120);
  metrics.imprint60 = { uploads: a.uploads, clears: a.clears };
  metrics.imprint120 = { uploads: b.uploads, clears: b.clears };
  assert.ok(a.stamps >= 2, '接地期间应盖章');
  assert.ok(a.uploads > 0, '离地后应开始消退');
  // 原实现：离地 4s 后每帧上传 → 30s 内 ~1560 次（60fps）/ ~3120 次（120fps）
  assert.ok(a.uploads <= 30 * 4 + 2, '消退上传应 ≤4Hz：' + a.uploads);
  assert.equal(a.clears, 1, '残留 <1% 时应整图清零一次');
  assert.deepEqual(a.perSecond.slice(15), new Array(15).fill(0), '清零后不得再上传');
  assert.ok(Math.abs(a.uploads - b.uploads) <= 1, '消退档数应与帧率无关：60fps ' + a.uploads + ' / 120fps ' + b.uploads);
  assert.ok(a.visible, '压痕层保持常开（既有浏览器测试约定）');
});

// ---------- Q1：远景沙丘外缘无陡崖（15-terrain duneFarH） ----------
check('dune_far_outer_edge_continuous', () => {
  const T = new Function('THREE', 'WIND', 'TAU', 'smin', 'smoothstep', 'clamp', 'canvas2d', 'fbmInto', 'fbmCanvas', 'heightToNormal', 'tex', 'rnd',
    read('15-terrain.js') + '\nreturn {duneFarH};')(THREE, { dir: 2.3 }, TAU, smin, smoothstep, clamp);
  let edge = 0, peak = 0, grad = 0;
  for (let a = 0; a < TAU; a += 0.004) {
    const sx = Math.sin(a), cz = Math.cos(a);
    edge = Math.max(edge, T.duneFarH(sx * 47.97, cz * 47.97));
    let prev = T.duneFarH(sx * 30, cz * 30);
    for (let r = 30.1; r <= 50; r += 0.1) {
      const h = T.duneFarH(sx * r, cz * r);
      peak = Math.max(peak, h); grad = Math.max(grad, Math.abs(h - prev) / 0.1); prev = h;
    }
  }
  metrics.duneFar = { edge, peak, maxGrad: grad };
  assert.ok(edge < 0.05, 'r→48 外缘应已淡出到 0：' + edge);
  assert.ok(grad < 3.0, '径向最大坡度应 <3（原外缘断崖 ~71）：' + grad);
  assert.ok(peak > 5, '沙丘环本体不能被削没：' + peak);
  for (let r = 32; r < 48; r += 1) assert.equal(T.duneFarH(0, r), 0, '基地扇区（+Z 方向）保持平地');
  for (let r = 48.01; r < 60; r += 0.5) assert.equal(T.duneFarH(r * 0.6, r * 0.8), 0, 'r>48 恒为 0 的契约不变');
});

// ---------- Q3：阴影纹素在光空间对齐（32-envpreset syncWorldLighting） ----------
check('shadow_texel_snap_in_light_space', () => {
  const { ENV_PRESETS, sunVector } = new Function('THREE', 'DEG', read('20-scene.js') + ';return {ENV_PRESETS,sunVector};')(THREE, Math.PI / 180);
  const HOST = { groundHeightAt: () => 0 };
  const { syncWorldLighting, applyPreset } = new Function('THREE', 'HOST', 'smoothstep', 'clamp', 'ENV_PRESETS', 'sunVector', 'TERRAINS', 'terrainFog',
    read('32-envpreset.js') + ';return {syncWorldLighting,applyPreset};')(THREE, HOST, smoothstep, clamp, ENV_PRESETS, sunVector, { grass: {} }, () => null);
  const W = { scene: new THREE.Scene(), sun: new THREE.DirectionalLight(), contact: new THREE.Group(), csMat: { opacity: 0 },
    fill: new THREE.DirectionalLight(), rim: new THREE.DirectionalLight(), hemi: new THREE.HemisphereLight(),
    envKeyRef: { v: 'day' }, terrainKey: 'grass', panels: [], bakeEnv() {}, skyMat: { uniforms: {} } };
  W.sunFar = new THREE.DirectionalLight(); W.sunFar.castShadow = true; W.sunFar.visible = true;
  W.sun.shadow.mapSize.set(2048, 2048); W.sunFar.shadow.mapSize.set(1024, 1024);
  W.scene.add(W.sun, W.sun.target, W.sunFar, W.sunFar.target, W.contact);
  for (const key of ['uZenith', 'uHorizon', 'uGround', 'uSunCol']) W.skyMat.uniforms[key] = { value: new THREE.Color() };
  for (const key of ['uSunI', 'uHaze', 'uCloud', 'uStars']) W.skyMat.uniforms[key] = { value: 0 };
  W.skyMat.uniforms.uSunDir = { value: new THREE.Vector3() };
  let worst = 0, worstFar = 0;
  for (const env of ['day', 'dusk']) {
    applyPreset(W, null, env);
    const P = new THREE.Vector3(103.3, 0, 311.7), v = new THREE.Vector3();
    let ref = null, refFar = null;
    const frac = (x) => x - Math.round(x);
    for (let i = 0; i < 240; i++) {
      const F = { x: 100 + i * 0.037, z: 300 + i * 0.023, alt: 12 + (i % 7) * 0.01, yaw: 0 };
      syncWorldLighting(W, F, {});
      W.scene.updateMatrixWorld(true);
      W.sun.shadow.updateMatrices(W.sun); W.sunFar.shadow.updateMatrices(W.sunFar);
      const sc = W.sun.shadow.camera, texel = (sc.right - sc.left) / W.sun.shadow.mapSize.x;
      v.copy(P).applyMatrix4(sc.matrixWorldInverse);
      const f = [frac(v.x / texel), frac(v.y / texel)];
      if (!ref) ref = f; else worst = Math.max(worst, Math.abs(frac(f[0] - ref[0])), Math.abs(frac(f[1] - ref[1])));
      const fc = W.sunFar.shadow.camera, ft = (fc.right - fc.left) / W.sunFar.shadow.mapSize.x;
      v.copy(P).applyMatrix4(fc.matrixWorldInverse);
      const ff = [frac(v.x / ft), frac(v.y / ft)];
      if (!refFar) refFar = ff; else worstFar = Math.max(worstFar, Math.abs(frac(ff[0] - refFar[0])), Math.abs(frac(ff[1] - refFar[1])));
      // 机体必须仍在阴影视锥内
      v.set(F.x, F.alt, F.z).applyMatrix4(sc.matrixWorldInverse);
      assert.ok(Math.abs(v.x) < sc.right && Math.abs(v.y) < sc.top, '机体出阴影视锥');
    }
  }
  metrics.shadowSnap = { worstTexelPhaseDrift: worst, worstFarPhaseDrift: worstFar };
  assert.ok(worst < 1e-3, '近景阴影：固定地面点的纹素相位应恒定（原世界轴取整会漂移）：' + worst);
  assert.ok(worstFar < 1e-3, '远景级联：纹素相位应恒定：' + worstFar);
  // 高度小幅变化时投影矩阵不应每帧重建（半宽取台阶）
  let rebuilds = 0;
  const sc = W.sun.shadow.camera, orig = sc.updateProjectionMatrix.bind(sc);
  sc.updateProjectionMatrix = () => { rebuilds++; orig(); };
  for (let i = 0; i < 120; i++) syncWorldLighting(W, { x: 100, z: 300, alt: 12 + i * 0.02, yaw: 0 }, {});
  metrics.shadowSnap.projRebuilds = rebuilds;
  assert.ok(rebuilds <= 5, '爬升 2.4u 期间投影重建应只在台阶处发生（原每帧 120 次）：' + rebuilds);
});

// ---------- Q2：湖面逐像素波浪法线（30-world 水面着色器） ----------
check('water_fragment_per_pixel_wave_normal', () => {
  const fakeMap = () => { const t = new THREE.Texture(); return t; };
  const ctx = vm.createContext({
    THREE: { ...THREE, ShaderChunk: { ...THREE.ShaderChunk },
      PMREMGenerator: class { compileEquirectangularShader() {} fromScene() { return { texture: new THREE.Texture(), dispose() {} }; } } },
    PI, TAU, clamp, smoothstep, DEG: PI / 180, GROUND_Y: 0, WATER_Y: -0.5, WIND: { dir: 2.3 },
    HOST: { S: { time: 0 } }, TERRAINS: { pad: { farTint: 0xffffff } }, DUNE_BASE: 0xcbb287, desertEnvDim: () => 1,
    duneH: () => 0, duneFarH: () => 0, terrainFog: (_t, p) => p.fog, addBox() {},
    makeHelipad: () => ({ map: fakeMap(), normalMap: fakeMap(), roughnessMap: fakeMap() }),
    makeFarGround: () => fakeMap(), makeContactShadow: () => fakeMap(), console, Math, Map, Set, Array, Number, Float32Array,
  });
  vm.runInContext(read('20-scene.js') + '\n' + read('30-world.js'), ctx);
  const W = ctx.buildWorld({ capabilities: { getMaxAnisotropy: () => 8 } });
  const m = W.lake.material, fs = m.fragmentShader, vs = m.vertexShader;
  // 网格本身只有圆心 + 边缘：顶点法线无法承载波浪（这正是逐像素法线的理由）
  assert.ok(W.lake.geometry.attributes.position.count <= 140, '湖面仍是三角扇');
  assert.ok(/float waveWind\(vec2 p\)/.test(fs) && /float wave\(vec2 p\)/.test(vs), '顶点/片元共用同一份波高函数');
  assert.ok(/waveWind\(wq \+ vec2\(we, 0\.0\)\)/.test(fs) && /vec3\(-wdx, 0\.0, wdy\) \* wK/.test(fs), '片元逐像素求波浪梯度');
  assert.ok(/smoothstep\(40\.0, 180\.0, vDepth\)/.test(fs), '远处淡出防闪烁');
  assert.ok(!/wave\(wq/.test(fs), '尾流同心波不得进入逐像素法线（防靶环高光）');
  // 片元里的 n 必须由梯度构造，且后续高光/菲涅耳用的是它
  const nDecl = fs.indexOf('vec3 n = normalize(normalize(vNormal) + vec3(-wdx');
  assert.ok(nDecl > 0 && fs.indexOf('float ndv = max(dot(n, viewDir)') > nDecl, '菲涅耳读逐像素法线');
});

// ---------- Q4：战区地形细节图（31-theater） ----------
check('theater_terrain_detail_shared_and_injected', () => {
  const HOST = {};
  new Function('HOST', 'BASE_C', read('69-operations.js'))(HOST, { x: 0, z: 75 });
  new Function('HOST', read('91-levels.js'))(HOST);
  const stats = {};
  const document = { createElement: fakeCanvasFactory(stats) };
  let fbmCalls = 0, fbmRand = null, globalRnd = 0;
  const fbmInto = (_x, _w, _h, opt) => { fbmCalls++; fbmRand = opt && opt.rand; };
  const _loadPropModels = () => new Proxy({}, { get: () => new Promise(() => {}) });
  const ground = [];
  const W = { scene: new THREE.Scene(), attachGroundEnhancement(mat) {
    ground.push(mat);
    mat.customProgramCacheKey = () => 'ground_atmo_v1_theater';
    mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n// ground'); };
  } };
  new Function('THREE', 'HOST', 'PI', 'TAU', 'clamp', 'smoothstep', 'mulberry32', 'fbmInto', '_loadPropModels', 'document', 'rnd',
    read('31-theater.js'))(THREE, HOST, PI, TAU, clamp, smoothstep, mulberry32, fbmInto, _loadPropModels, document, () => { globalRnd++; return 0.5; });
  const t = HOST.makeTheater(W);
  const levels = HOST.levels.list.filter(l => HOST.operations.make(l));
  const texs = [];
  let disposed = 0;
  for (const level of levels.slice(0, 3)) {
    t.apply(HOST.operations.make(level));
    const mat = ground[ground.length - 1];
    assert.ok(mat.userData.theaterDetail, '战区地形挂上细节');
    assert.ok(/ground_atmo_v1_theater\|theater-detail-v1/.test(mat.customProgramCacheKey()), '程序缓存键区分：' + mat.customProgramCacheKey());
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    const warn = console.warn; let warned = 0; console.warn = () => { warned++; };
    mat.onBeforeCompile(sh, null);
    console.warn = warn;
    assert.equal(warned, 0, 'three r160 标准着色器锚点应全部命中');
    assert.ok(sh.fragmentShader.includes('// ground'), '地形增强先注入（链式保留）');
    assert.ok(sh.fragmentShader.includes('texture2D(uThDetail, vThDetW / 4.5)') && sh.vertexShader.includes('vThDetW = (modelMatrix'), '细节采样注入');
    assert.ok(sh.uniforms.uThDetail.value.isTexture && sh.uniforms.uThDetGain.value > 0.5 && sh.uniforms.uThDetGain.value < 2, '细节贴图与均值增益');
    texs.push(sh.uniforms.uThDetail.value);
    sh.uniforms.uThDetail.value.addEventListener('dispose', () => disposed++);
  }
  t.dispose();
  metrics.theaterDetail = { theaters: texs.length, fbmCalls, disposed };
  assert.ok(texs.length === 3 && texs.every(x => x === texs[0]), '细节贴图跨战区共享一份');
  assert.equal(fbmCalls, 1, '细节图只生成一次');
  assert.equal(typeof fbmRand, 'function', 'fBm 用独立种子');
  assert.equal(globalRnd, 0, '不消耗全局 rnd');
  assert.equal(disposed, 0, 'clear() 不释放共享细节贴图');
});

// ---------- E2：scenery.sync 稳态早退、强制重同步语义不变 ----------
check('scenery_sync_steady_state_and_force_resync', () => {
  const scenery = read('31-scenery.js'), begin = scenery.indexOf('S.sync = function'), end = scenery.indexOf('  return S;', begin);
  const names = ['hills', 'trees', 'shore', 'meadow', 'apron', 'lamps', 'padGrass'];
  let resets = 0;
  const S = { _key: '', resetTrees() { resets++; } };
  for (const n of names) S[n] = { visible: true, material: { color: new THREE.Color() }, userData: { place() {} } };
  S.hills.geometry = { attributes: { color: { setXYZ() {} } }, userData: { haze: [] } };
  const ENV_PRESETS = { day: { ground: 0x556644, hemi: .8, horizon: 0x889999, sunI: 1 }, dusk: { ground: 0x556644, hemi: .4, horizon: 0x889999, sunI: .5 } };
  const HOST = { S: { _mission: null } };
  new Function('S', 'HOST', 'ENV_PRESETS', 'clamp', '_c1', '_c2', '_c3', scenery.slice(begin, end))(S, HOST, ENV_PRESETS, clamp, new THREE.Color(), new THREE.Color(), new THREE.Color());
  assert.equal(S.sync('grass', 'day', false), true);
  const k = S._key;
  for (let i = 0; i < 100; i++) assert.equal(S.sync('grass', 'day', false), false);
  assert.equal(S._key, k); assert.equal(resets, 1, '稳态不得重复复位树木');
  S._key = ''; assert.equal(S.sync('grass', 'day', false), true, "_key='' 仍强制重同步（70-sortie 约定）");
  assert.equal(S.sync('grass', 'dusk', false), true); assert.equal(S.sync('pad', 'dusk', false), true);
  assert.equal(S.sync('pad', 'dusk', true), true);
  HOST.S._mission = { deployment: {} };
  assert.equal(S.sync('pad', 'dusk', true), true);
  const arr = S._opHide; S.hills.visible = true;
  assert.equal(S.sync('pad', 'dusk', true), false); assert.equal(S.hills.visible, false, '部署期缓存早退前仍强制隐藏');
  assert.ok(arr && S._opHide === arr, '隐藏名单只建一次');
  assert.equal(resets, 6, '只有 6 次真实变化才复位');
});

// ---------- E3：树木受爆只上传活动段 ----------
check('tree_blast_uploads_only_dirty_ranges', () => {
  const stats = {};
  const document = { createElement: fakeCanvasFactory(stats) };
  const ENV_PRESETS = new Function('THREE', 'DEG', read('20-scene.js') + ';return ENV_PRESETS;')(THREE, PI / 180);
  const T3 = { ...THREE,
    TextureLoader: class { load(_u, cb) { cb(new THREE.Texture()); } },
    GLTFLoader: class { load() {} } };
  const rnd = mulberry32(7);
  const buildWorldScenery = new Function('THREE', 'document', 'HOST', 'ENV_PRESETS', 'GROUND_Y', 'clamp', 'lerp', 'rnd',
    read('31-scenery.js') + '\nreturn buildWorldScenery;')(T3, document, { S: {} }, ENV_PRESETS, 0, clamp, lerp, (a = 1, b) => b === undefined ? rnd() * a : a + rnd() * (b - a));
  const W = { scene: new THREE.Scene(), farMat: new THREE.MeshStandardMaterial() };
  const S = buildWorldScenery(W);
  S.sync('pad', 'day', false);
  const geo = S.trees.geometry, pa = geo.attributes.position, ca = geo.attributes.color;
  assert.ok(S.trees.isMesh && !S.trees.isInstancedMesh, '真实树线已替换兜底');
  // 取第 40 棵树的根部（4 个顶点 x/z 平均）作为爆心
  const b = 40 * 12; let cx = 0, cz = 0;
  for (let k = 0; k < 4; k++) { cx += pa.getX(b + k); cz += pa.getZ(b + k); }
  cx /= 4; cz /= 4;
  pa.clearUpdateRanges(); ca.clearUpdateRanges();
  const n = S.blast(cx, 0, cz, 1);
  assert.ok(n >= 1, '机炮击毁级爆炸应波及至少 1 棵树');
  const v0 = pa.version;
  S.updateTrees(1 / 60);
  assert.ok(pa.version > v0, '活动树应触发上传');
  const total = pa.updateRanges.reduce((s, r) => s + r.count, 0);
  metrics.treeUpload = { trees: n, ranges: pa.updateRanges.length, floats: total, full: pa.array.length };
  assert.ok(pa.updateRanges.length >= 1 && total === n * 36, '只上传活动树的 12 顶点段：' + total + ' vs ' + n * 36);
  assert.ok(pa.updateRanges.every(r => r.start % 36 === 0 && r.count % 36 === 0), '段按整棵树对齐');
  assert.deepEqual(ca.updateRanges.map(r => [r.start, r.count]), pa.updateRanges.map(r => [r.start, r.count]), '颜色段同步');
  // 复位：整块上传（不带局部段）
  pa.clearUpdateRanges(); ca.clearUpdateRanges();
  S.resetTrees();
  assert.equal(pa.updateRanges.length, 0, 'resetTrees 整块上传');
});

const failures = Object.entries(results).filter(([, v]) => v !== true).map(([k, v]) => ({ name: k, error: v }));
process.stdout.write(JSON.stringify({ passed: Object.values(results).filter(v => v === true).length, failures, results: Object.fromEntries(Object.entries(results).map(([k, v]) => [k, v === true])), metrics }));
