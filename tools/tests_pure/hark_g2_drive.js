// 2026-11-30 g2 修复批（2x/3x 审核）行为驱动：无浏览器，直接抽出类/方法在 node 里跑。
// 输出一个 JSON 摘要，由 test_hark_2026_11_30_g2.py 断言。
const fs = require('fs'), path = require('path'), url = require('url');
const root = path.resolve(__dirname, '../../src/app');
const rd = f => fs.readFileSync(path.join(root, f), 'utf8');
// 抽出顶层 class 源码（从 "class X {" 到第一处行首 "}"）
const cls = (src, name) => {
  const m = src.match(new RegExp('^class ' + name + ' \\{[\\s\\S]*?\\n\\}\\n', 'm'));
  if (!m) throw new Error('找不到 class ' + name);
  return m[0];
};

(async () => {
  const THREE = await import(url.pathToFileURL(path.resolve(root, '../three.module.min.js')).href);
  const utils = 'const PI = Math.PI, TAU = Math.PI * 2;\n' +
    'const clamp = (v, a, b) => Math.max(a, Math.min(b, v));\n' +
    'const rnd = (a, b) => b === undefined ? (a === undefined ? 0.5 : a * 0.5) : (a + b) / 2;\n';
  const out = {};

  // ---------- 1：GrassImprint 按时间低频淡出、淡完停止上传 ----------
  {
    const mkCtx = () => {
      const ctx = { fills: [], globalCompositeOperation: 'source-over', fillStyle: '', strokeStyle: '', lineWidth: 1 };
      ctx.fillRect = () => { if (ctx.globalCompositeOperation === 'destination-out') ctx.fills.push(ctx.fillStyle); };
      for (const k of ['clearRect', 'save', 'restore', 'translate', 'rotate', 'beginPath', 'arc', 'fill', 'stroke'])
        ctx[k] = () => {};
      ctx.createRadialGradient = () => ({ addColorStop() {} });
      return ctx;
    };
    const run = (fps, idleSec) => {
      const ctx = mkCtx();
      const doc = { createElement: () => ({ getContext: () => ctx }) };
      const T = {
        CanvasTexture: function () { let n = 0; Object.defineProperty(this, 'needsUpdate', { set(v) { if (v) n++; }, get() { return false; } }); this.uploads = () => n; },
        MeshBasicMaterial: function () { this.color = { setScalar() {} }; },
        Mesh: function () { this.position = {}; this.rotation = {}; },
        PlaneGeometry: function () {},
      };
      const GI = new Function('THREE', 'document', utils + cls(rd('21-washground.js'), 'GrassImprint') + '\nreturn GrassImprint;')(T, doc);
      const g = new GI({ add() {} });
      const dt = 1 / fps;
      for (let i = 0; i < fps * 2; i++) g.update(dt, 0.5, 0.2, 0, 0);          // 接地盖章 2 s
      const up0 = g.tex.uploads();
      const fills0 = ctx.fills.length;
      for (let i = 0; i < Math.round(fps * idleSec); i++) g.update(dt, 0, 5, 0, 0);   // 离地
      const alphas = ctx.fills.slice(fills0).map(s => +String(s).match(/rgba\(0,0,0,([\d.]+)\)/)[1]);
      const remain = alphas.reduce((r, a) => r * (1 - a), 1);
      return { uploads: g.tex.uploads() - up0, remain, clean: g._clean, maxA: Math.max(0, ...alphas) };
    };
    const a60 = run(60, 12), a144 = run(144, 12), long = run(60, 60);
    // 后 10 s（40~60 s 已清空）不应再有任何上传
    const tail = (() => {
      const r1 = run(60, 45), r2 = run(60, 60);
      return r2.uploads - r1.uploads;
    })();
    out.grass = { up60: a60.uploads, remain60: a60.remain, remain144: a144.remain, maxA60: a60.maxA, cleanAfter60: long.clean, tailUploads: tail };
  }

  // ---------- 8：WashTracks 累积量随淡出衰减 ----------
  {
    const WT = new Function('THREE', utils + cls(rd('21-washground.js'), 'WashTracks') + '\nreturn WashTracks;')(THREE);
    const fake = { _fadeT: 0, N: 8, _acc: 2.0, tex: {}, cx: { save() {}, restore() {}, fillRect() {}, globalCompositeOperation: '', globalAlpha: 1, fillStyle: '' } };
    for (let i = 0; i < 100; i++) WT.prototype.update.call(fake, 0.5);   // 50 s → 16 次淡出
    out.tracksAcc = fake._acc;
  }

  // ---------- 16：WashDecal 悬停不动时跳过沙丘贴合 ----------
  {
    let duneCalls = 0;
    const WD = new Function('THREE', 'duneH', utils + cls(rd('22-washdecal.js'), 'WashDecal') + '\nreturn WashDecal;')(THREE, () => { duneCalls++; return 0.3; });
    const N = 50, P = { count: N, getX: () => 0.1, getY: () => 0.2, setZ() {}, needsUpdate: false };
    const fake = {
      uniforms: { uTime: {}, uWash: {}, uAlt: {}, uWind: { value: { set() {} } } },
      mesh: { position: { set() {} }, scale: { setScalar() {} }, visible: true, geometry: { attributes: { position: P }, computeVertexNormals() {} } },
      _dune: true, _rad: 10, _water: false, _lx: NaN, _lz: NaN, _lr: NaN,
    };
    WD.prototype.update.call(fake, 0, 0.5, 1, 3, 4, 0, 0); const c1 = duneCalls;
    WD.prototype.update.call(fake, 0, 0.5, 1, 3.004, 4, 0, 0); const c2 = duneCalls - c1;
    WD.prototype.update.call(fake, 0, 0.5, 1, 3.5, 4, 0, 0); const c3 = duneCalls - c1 - c2;
    WD.prototype.setDune.call(fake, true);
    WD.prototype.update.call(fake, 0, 0.5, 1, 3.5, 4, 0, 0); const c4 = duneCalls - c1 - c2 - c3;
    out.decal = { first: c1, still: c2, moved: c3, afterSetDune: c4 };
  }

  // ---------- 3：AirTargets.reset 清零姿态 ----------
  {
    const AT = new Function('THREE', 'HOST', 'disposeObject3D', utils + cls(rd('26-airtargets.js'), 'AirTargets') + '\nreturn AirTargets;')(THREE, {}, () => {});
    const g = new THREE.Group(); g.rotation.set(2.3, 0, 1.7);
    const t = { type: 'drone', hp0: 1, g, base: new THREE.Vector3(1, 2, 3), pos: new THREE.Vector3() };
    AT.prototype.reset.call({ list: [t], wrecks: [], scene: { remove() {} } });
    out.airReset = [g.rotation.x, g.rotation.y, g.rotation.z];
  }

  // ---------- 7 / 17：Infantry 空实例隐藏、reset 清速度缓存 ----------
  {
    const inf = rd('27-infantry.js');
    const head = inf.match(/^const INF_WALK_N[^\n]*/m)[0] + '\n' + inf.match(/^const _ifV[\s\S]*?;$/m)[0] + '\n';
    const Inf = new Function('THREE', utils + head + cls(inf, 'Infantry') + '\nreturn Infantry;')(THREE);
    const mk = () => { const im = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 4); im.visible = true; return im; };
    const meshes = { sidle: mk(), sa: mk(), sw0: mk() };
    const men = [{ k: 's', alive: true, st: 'idle', t: 0, ph: 0, ry: 0, x: 0, z: 0, walk: false }];
    const self = { meshes, men };
    Inf.prototype._draw.call(self);
    const v1 = Object.fromEntries(Object.entries(meshes).map(([k, m]) => [k, [m.count, m.visible]]));
    const hv = new THREE.Vector3(5, 0, 0);
    const self2 = { men: [], _rpgs: [], _tracers: [], _hp: new THREE.Vector3(9, 9, 9), _hv: hv };
    Inf.prototype.reset.call(self2);
    const cnt = Inf.prototype.aliveCount.call({ men: [{ alive: true }, { alive: false }, { alive: true }] });
    out.infantry = { draw: v1, hpCleared: self2._hp === null, hvLen: hv.length(), alive: cnt };
  }

  // ---------- 13：BattleLife.bulletHit 车身 1.0~1.4u 可命中，人/牲口仍守 1.0u ----------
  {
    const life = rd('27-life.js');
    const head = life.match(/^const CIV_H [\s\S]*?;/m)[0] + '\n' + life.match(/^const ANIMAL_DEF = \{[\s\S]*?\n\};/m)[0] + '\n';
    const BL = new Function('THREE', 'HOST', utils + head + cls(life, 'BattleLife') + '\nreturn BattleLife;')(THREE, {});
    let carKill = 0, civKill = 0;
    const self = {
      townOn: true, civs: [{ alive: true, x: 5, z: 5, k: 'c' }], motos: [], animals: [],
      cars: [{ alive: true, g: {}, ry: 0, x: 0, z: 0, half: 1.2, hp: 1 }],
      _killCar() { carKill++; }, _killCiv() { civKill++; }, _scare() {}, _motoOn: () => true,
    };
    const hitCar = BL.prototype.bulletHit.call(self, new THREE.Vector3(0, 1.2, 0.5));
    const hitHighCiv = BL.prototype.bulletHit.call(self, new THREE.Vector3(5, 1.2, 5));
    const hitAbove = BL.prototype.bulletHit.call(self, new THREE.Vector3(0, 1.5, 0.5));
    out.life = { hitCar, carKill, hitHighCiv, civKill, hitAbove };
  }

  // ---------- 5：updateContact 离开停机位淡出 ----------
  {
    const smoothstep = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
    const w = rd('30-world.js');
    const body = w.match(/updateContact\(alt, hx, hz\) \{([\s\S]*?)\n    \},/)[1];
    const csMat = { opacity: 0 };
    const f = new Function('csMat', 'smoothstep', 'alt', 'hx', 'hz', body);
    f(csMat, smoothstep, 0, 0, 0); const atPad = csMat.opacity;
    f(csMat, smoothstep, 1.5, 0, 75); const away = csMat.opacity;
    f(csMat, smoothstep, 6, 0, 0); const high = csMat.opacity;
    out.contact = { atPad, away, high };
  }

  process.stdout.write(JSON.stringify(out));
})().catch(e => { console.error(e && e.stack || e); process.exit(1); });
