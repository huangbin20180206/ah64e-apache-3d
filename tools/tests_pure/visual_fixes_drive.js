// ============================================================
// visual_fixes_drive.js — 画面硬伤 + 快赢工作包（2026-12-31）静态/纯逻辑驱动
// 用法：node visual_fixes_drive.js <case>；输出 JSON 到 stdout
// 不依赖浏览器：静态读取 src/app 源码 + 真实 THREE 对象做数值校验。
// ============================================================
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(ROOT, 'src', 'app', f), 'utf8');
const loadTHREE = async () => {
  const b64 = fs.readFileSync(path.join(ROOT, 'src', 'three.module.min.js')).toString('base64');
  return (await import('data:text/javascript;base64,' + b64)).default || await import('data:text/javascript;base64,' + b64);
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// 与 00-utils.js 的 JS 版 smoothstep 完全一致（支持 e0>e1 的旧行为，仅用于桩）
const smoothstep = (e0, e1, x) => {
  if (e0 === e1) return x < e0 ? 0 : 1;
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

const cases = {
  // 1) 4 处反向 smoothstep：旧写法必须消失、翻转后的等价写法必须存在；
  //    同时扫描 4 个 GLSL 宿主文件里的字面量反向 smoothstep（白名单由 pytest 侧把关）。
  smoothstep_static() {
    const files = ['40-post.js', '20-scene.js', '31-theater.js', '30-world.js'];
    const src = Object.fromEntries(files.map(f => [f, read(f)]));
    const oldPresent = {
      postVignette: src['40-post.js'].includes('smoothstep(0.86, 0.18'),
      skyHorizon: src['20-scene.js'].includes('smoothstep(0.0, -0.13'),
      theaterRim: src['31-theater.js'].includes('smoothstep(-11, -16.5'),
      waterShallow: src['30-world.js'].includes('smoothstep(12.0 + shoreNz * 2.8, 0.0'),
    };
    const newPresent = {
      postVignette: src['40-post.js'].includes('1.0 - smoothstep(0.18, 0.86, r2 * 1.55)'),
      skyHorizon: src['20-scene.js'].includes('1.0 - smoothstep(-0.13, 0.0, h)'),
      theaterRim: src['31-theater.js'].includes('1 - smoothstep(-16.5, -11, bz)'),
      waterShallow: src['30-world.js'].includes('1.0 - smoothstep(0.0, 12.0 + shoreNz * 2.8, r)'),
    };
    const reversedLiterals = [];
    const re = /smoothstep\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,/g;
    for (const f of files) {
      src[f].split('\n').forEach((ln, i) => {
        let m;
        re.lastIndex = 0;
        while ((m = re.exec(ln))) {
          if (parseFloat(m[1]) >= parseFloat(m[2])) reversedLiterals.push(`${f}:${i + 1}:${m[0]}`);
        }
      });
    }
    return { oldPresent, newPresent, reversedLiterals };
  },

  // 2) 夜空星星：格内随机偏移点状星（fract(sp) + hash(c)/hash(c+7.1) + length(f-0.2-0.6r)），
  //    保留闪烁/高度淡化/uStars 乘子，且不再用整格恒定的 hash(floor(sp)) 填色。
  stars_shader() {
    const scene = read('20-scene.js');
    const start = scene.indexOf('if (uStars > 0.001 && h > 0.0)');
    const end = scene.indexOf('}', start);
    const block = start >= 0 && end > start ? scene.slice(start, end) : '';
    return {
      found: !!block,
      hasFloor: /vec2\s+c\s*=\s*floor\(sp\)/.test(block),
      hasFract: /fract\(sp\)/.test(block),
      hasTwoHashes: /hash\(c\)/.test(block) && /hash\(c\s*\+\s*(?:vec2\(7\.1\)|7\.1)\)/.test(block),
      hasOffsetPoint: /length\(f\s*-\s*0\.2\s*-\s*0\.6\s*\*\s*r\)/.test(block),
      pointSmoothstep: /1\.0\s*-\s*smoothstep\(0\.02,\s*0\.09,\s*length\(/.test(block),
      oldGridFill: block.includes('hash(floor(sp))'),
      twinkle: /uTime\s*\*\s*2\.6/.test(block),
      heightFade: /smoothstep\(0\.02,\s*0\.22,\s*h\)/.test(block),
      uStarsMul: /uStars/.test(block),
    };
  },

  // 3) 补光颜色随预设：applyPreset 后 W.fill.color == color(horizon).lerp(color(sunCol), 0.35)
  async fill_color() {
    const THREE = await loadTHREE();
    const DEG = Math.PI / 180;
    const { ENV_PRESETS, sunVector } = new Function('THREE', 'DEG', read('20-scene.js') + ';return {ENV_PRESETS,sunVector};')(THREE, DEG);
    const { applyPreset } = new Function('THREE', 'HOST', 'smoothstep', 'ENV_PRESETS', 'sunVector', 'TERRAINS', 'terrainFog',
      read('32-envpreset.js') + ';return {applyPreset};')(THREE, {}, smoothstep, ENV_PRESETS, sunVector, { grass: {} }, () => null);
    const W = {
      scene: new THREE.Scene(), sun: new THREE.DirectionalLight(), fill: new THREE.DirectionalLight(),
      rim: new THREE.DirectionalLight(), hemi: new THREE.HemisphereLight(),
      envKeyRef: { v: 'day' }, terrainKey: 'grass', panels: [], bakeEnv() {}, fogBase: {},
      skyMat: { uniforms: {} },
    };
    const U = W.skyMat.uniforms;
    for (const key of ['uZenith', 'uHorizon', 'uGround', 'uSunCol']) U[key] = { value: new THREE.Color() };
    for (const key of ['uSunI', 'uHaze', 'uCloud', 'uStars']) U[key] = { value: 0 };
    U.uSunDir = { value: new THREE.Vector3() };
    const rows = [];
    for (const key of Object.keys(ENV_PRESETS)) {
      applyPreset(W, null, key);
      const P = ENV_PRESETS[key];
      const exp = new THREE.Color(P.horizon).lerp(new THREE.Color(P.sunCol), 0.35);
      const got = W.fill.color;
      const diff = Math.max(Math.abs(got.r - exp.r), Math.abs(got.g - exp.g), Math.abs(got.b - exp.b));
      rows.push({ key, diff, got: [got.r, got.g, got.b], exp: [exp.r, exp.g, exp.b], intensity: W.fill.intensity });
    }
    return { presets: Object.keys(ENV_PRESETS), rows };
  },

  // 4) 天气粒子随环境明度缩放：k=clamp(sun.intensity/3.3+hemi.intensity*0.3,0.18,1.2)；
  //    无 sun/hemi 的世界不抛错；k 变化小于阈值时不重复写材质色。
  async weather_light() {
    const THREE = await loadTHREE();
    let seed = 20260827;
    const ctx = vm.createContext({
      THREE, HOST: {}, Float32Array, Math,
      rnd: () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; },
      TAU: Math.PI * 2, lerp: (a, b, k) => a + (b - a) * k,
      damp: (k, dt) => 1 - Math.pow(k, dt),
      clamp, windVec: () => [1, 2],
    });
    vm.runInContext(read('05-config.js') + '\n' + read('79-weather.js'), ctx);
    const makeWorld = (withLights) => {
      const w = {
        scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(),
        skyMat: { uniforms: { uSand: { value: 0 }, uLflash: { value: 0 }, uSnow: { value: 0 } } },
      };
      if (withLights) { w.sun = new THREE.DirectionalLight(); w.hemi = new THREE.HemisphereLight(); }
      return w;
    };
    const w = ctx.HOST.makeWeather(null, makeWorld(true), null, 0.75);
    const baseDust = w.dust.material.color.clone();
    const baseRain = w.rain.material.color.clone();
    const expected = (sun, hemi) => clamp(sun / 3.3 + hemi * 0.3, 0.18, 1.2);
    const maxDiff = (a, b) => Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b));
    const run = (sun, hemi) => {
      w.W.sun.intensity = sun; w.W.hemi.intensity = hemi;
      w.update(1 / 60, 1);
      const k = expected(sun, hemi);
      return {
        k,
        dustDiff: maxDiff(w.dust.material.color, baseDust.clone().multiplyScalar(k)),
        rainDiff: maxDiff(w.rain.material.color, baseRain.clone().multiplyScalar(k)),
        dust: [w.dust.material.color.r, w.dust.material.color.g, w.dust.material.color.b],
        rain: [w.rain.material.color.r, w.rain.material.color.g, w.rain.material.color.b],
      };
    };
    const day = run(3.3, 0.62);       // 1.186
    const night = run(0.55, 0.12);    // 0.20267
    const low = run(0, 0);            // 0.18
    const high = run(10, 2);          // 1.2
    // 缓存：同一 k 连续 update 不重复写材质色；k 变化超过阈值才写。
    const day2 = run(3.3, 0.62);
    let dustCopies = 0, rainCopies = 0;
    const dCopy = w.dust.material.color.copy, rCopy = w.rain.material.color.copy;
    w.dust.material.color.copy = function (s) { dustCopies++; return dCopy.call(this, s); };
    w.rain.material.color.copy = function (s) { rainCopies++; return rCopy.call(this, s); };
    for (let i = 0; i < 5; i++) w.update(1 / 60, 2 + i / 60);
    const steady = { dustCopies, rainCopies };
    w.W.sun.intensity = 2.6; w.W.hemi.intensity = 0.32;   // dusk
    w.update(1 / 60, 3);
    const afterChange = { dustCopies, rainCopies };
    const duskExpected = expected(2.6, 0.32);
    const duskDiff = maxDiff(w.dust.material.color, baseDust.clone().multiplyScalar(duskExpected));
    // 无 sun/hemi 的旧测试世界：不抛错、不改颜色（保持既有纯测契约）
    const w2 = ctx.HOST.makeWeather(null, makeWorld(false), null, 0.75);
    const base2 = w2.dust.material.color.clone();
    let threw = false;
    try { w2.update(1 / 60, 1); } catch (e) { threw = true; }
    const noLightDiff = maxDiff(w2.dust.material.color, base2);
    return {
      baseDust: [baseDust.r, baseDust.g, baseDust.b], baseRain: [baseRain.r, baseRain.g, baseRain.b],
      day, night, low, high, day2, steady, afterChange, duskDiff, duskExpected, noLightThrew: threw, noLightDiff,
    };
  },

  // 5) 远景地标 proxy 颜色：spec[4] 向 0xe2dccb lerp 35%，任何战区都不再与地面同色
  async proxy_color() {
    const THREE = await loadTHREE();
    const theater = read('31-theater.js');
    const m = theater.match(/const proxyMat = new THREE\.MeshLambertMaterial\(\{([^}]*)\}\);/);
    const exprOk = !!m && /new THREE\.Color\(spec\[4\]\)\.lerp\(new THREE\.Color\(0xe2dccb\),\s*0\.35\)/.test(m[1]);
    const tbl = theater.slice(theater.indexOf('const profiles = {'), theater.indexOf('};', theater.indexOf('const profiles = {')));
    const hexes = [...tbl.matchAll(/^\s+\w+: \[[^\n]*?(0x[0-9a-fA-F]{6})\],\s*$/gm)].map(x => x[1]);
    const rows = [];
    if (m) {
      const make = new Function('THREE', 'spec', 'return new THREE.MeshLambertMaterial({' + m[1] + '});');
      for (const h of hexes) {
        const hex = Number(h);
        const col = make(THREE, [0, '', '', '', hex]).color;
        const exp = new THREE.Color(hex).lerp(new THREE.Color(0xe2dccb), 0.35);
        const diff = Math.max(Math.abs(col.r - exp.r), Math.abs(col.g - exp.g), Math.abs(col.b - exp.b));
        const raw = new THREE.Color(hex);
        const delta = Math.max(Math.abs(col.r - raw.r), Math.abs(col.g - raw.g), Math.abs(col.b - raw.b));
        rows.push({ hex: h, diff, delta });
      }
    }
    return { hasProxyMat: !!m, exprOk, expr: m ? m[1].trim() : '', profileCount: hexes.length, rows };
  },

  // 6) 热成像（D4）：本批不改——守护仍在 ACES 之后、权重保持 0.3/0.59/0.11
  thermal_guard() {
    const post = read('40-post.js');
    const acesIdx = post.indexOf('col = aces(col);');
    const thermalIdx = post.indexOf('if (uThermal > 0.5)');
    return {
      acesAfterFlare: acesIdx > post.indexOf('uFlare > 0.001'),
      thermalAfterAces: thermalIdx > acesIdx,
      keepsWeights: post.includes('dot(col, vec3(0.3, 0.59, 0.11))'),
    };
  },
};

(async () => {
  const name = process.argv[2];
  if (!cases[name]) { console.error('未知用例: ' + name); process.exit(2); }
  const out = await cases[name]();
  process.stdout.write(JSON.stringify(out));
})().catch(e => { console.error(e && e.stack || e); process.exit(1); });
