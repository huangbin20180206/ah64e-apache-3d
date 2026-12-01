// 审核 71–82 修复（g5）的无浏览器驱动：在 node 里用最小桩直接求值
// 79-weather / 80-music / 76-mobile 源码，输出时序/状态摘要（JSON）给
// test_hark_2026_11_30_g5.py 断言。只读源码，不依赖 dist。
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../../src/app');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

// —— 公共工具（与 00-utils 同义的最小实现）——
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (rate, dt) => 1 - Math.pow(1 - clamp(rate, 0, 0.999), dt * 60);
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const TAU = Math.PI * 2;

// ============ 79-weather ============
function weather() {
  const THREE = {
    PlaneGeometry: function () {},
    Color: function () { this.multiplyScalar = () => this; },
    MeshBasicMaterial: function (o) { Object.assign(this, o); },
    InstancedMesh: function (g, m, n) { this.material = m; this.instanceMatrix = { array: new Float32Array(16 * n), needsUpdate: false }; },
  };
  const HOST = {};
  const sfx = [];
  const audio = { setWind() {}, playSfxFar(k) { sfx.push(k); }, playSfx(k) { sfx.push(k); }, state: () => ({}) };
  const W = { scene: { add() {} }, camera: { position: { x: 0, z: 0 } },
    skyMat: { uniforms: { uSand: { value: 0 }, uLflash: { value: 0 } } }, fogBase: { d: 0.01 } };
  const windVec = () => [1, 0];
  new Function('THREE', 'HOST', 'rnd', 'TAU', 'lerp', 'damp', 'clamp', 'windVec', read('79-weather.js'))(
    THREE, HOST, rnd, TAU, lerp, damp, clamp, windVec);
  const out = {};
  const dt = 1 / 60;
  // #4 双脉冲：强制立即闪一次，逐帧记录 uLflash 的「亮段」数
  {
    const wx = HOST.makeWeather(null, W, audio);
    wx.setWeather('storm');
    wx._nextFlash = 0;
    let pulses = 0, prevOn = false;
    for (let i = 0; i < 40; i++) {
      wx.update(dt, i * dt);
      if (i > 0 && wx._nextFlash > 0.5) {} // 下一闪远在 2.5s 后，不干扰
      const on = W.skyMat.uniforms.uLflash.value > 0;
      if (on && !prevOn) pulses++;
      prevOn = on;
    }
    out.stormPulses = pulses;
  }
  // #9 离开雷暴清掉挂起雷声
  {
    const wx = HOST.makeWeather(null, W, audio);
    wx.setWeather('storm');
    wx._nextFlash = 0;
    wx.update(dt, 0);                 // 触发闪电 → _thunderD > 0
    const pending = wx._thunderD > 0;
    wx.setWeather('none');
    const cleared = wx._thunderD === 0 && wx._flashT === 0 && wx._flash2 === 0;
    sfx.length = 0;
    wx.setWeather('storm');
    wx._nextFlash = 99;               // 回到雷暴后不再新闪
    wx.update(dt, 0);
    out.thunder = { pending, cleared, immediateSfx: sfx.length };
  }
  // #8 沙暴淡出：关掉后沙尘仍可见若干帧、不透明度随 _sand 下降、uSand 与 _sand 一致
  {
    const wx = HOST.makeWeather(null, W, audio);
    wx.setWeather('sand');
    for (let i = 0; i < 180; i++) wx.update(dt, i * dt);
    const full = { sand: wx._sand, vis: wx.dust.visible, op: wx._dustMat.opacity, uSand: W.skyMat.uniforms.uSand.value };
    wx.setWeather('none');
    wx.update(dt, 3);
    const after1 = { sand: wx._sand, vis: wx.dust.visible, op: wx._dustMat.opacity, uSand: W.skyMat.uniforms.uSand.value };
    let framesVisible = 1;
    for (let i = 0; i < 300 && wx.dust.visible; i++) { wx.update(dt, 3 + i * dt); if (wx.dust.visible) framesVisible++; }
    out.sandFade = { full, after1, framesVisible, endVis: wx.dust.visible, endUSand: W.skyMat.uniforms.uSand.value, fogMul: W.weatherFogMul };
    // #11 直接写实例矩阵：平移分量写进 instanceMatrix.array
    const wx2 = HOST.makeWeather(null, W, audio);
    wx2.setWeather('sand');
    for (let i = 0; i < 30; i++) wx2.update(dt, i * dt);
    const A = wx2.dust.instanceMatrix.array;
    out.dustMatrixWritten = A[15] === 1 && A[16 + 15] === 1 && wx2._d === undefined;
  }
  return out;
}

// ============ 80-music ============
function music() {
  const HOST = {};
  let bufCount = 0, srcCount = 0;
  const node = () => ({ connect(n) { return n || node(); }, start() {}, stop() {},
    frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
    gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, Q: { value: 0 } });
  const ctx = {
    currentTime: 0, sampleRate: 8000,
    createGain: node, createOscillator: node, createBiquadFilter: node,
    createBuffer(ch, len, sr) { bufCount++; const d = new Float32Array(len); return { sampleRate: sr, getChannelData: () => d }; },
    createBufferSource() { srcCount++; return node(); },
  };
  const audio = { ctx, musicBus: node(), setLoopGain() {}, playSample() {}, state: () => ({}) };
  new Function('HOST', read('80-music.js'))(HOST);
  const out = {};
  // #5 胜利后 1.6s 内开新一局：战斗配乐不应被 update 切回 ambient
  {
    const m = HOST.makeMusic(audio);
    m._ctx = ctx; m._bus = node();       // 不走 start()（避免 setInterval 挂住进程）
    ctx.currentTime = 10;
    m.setMode('victory');
    ctx.currentTime = 10.5;
    m.setMode('battle');
    ctx.currentTime = 13;
    m.update(0.016);
    out.afterVictoryBattle = m.mode;
    // 正常胜利仍会自动回 ambient
    m.setMode('victory');
    ctx.currentTime = 15;
    m.update(0.016);
    out.victoryAutoAmbient = m.mode;
  }
  // #13 定时器被节流后不追帧：一次 _schedule 只排出前瞻窗内的少量节拍
  {
    const m = HOST.makeMusic(audio);
    m._ctx = ctx; m._bus = node();
    ctx.currentTime = 100;
    m.setMode('battle');
    ctx.currentTime = 160;               // 60 秒没调度（后台标签）
    let beats = 0;
    const orig = m._playBeat.bind(m);
    m._playBeat = (b, t) => { beats++; if (t < ctx.currentTime) out.pastBeat = true; orig(b, t); };
    m._schedule();
    out.catchupBeats = beats;
    // #12 共享噪声 buffer：多拍后 AudioBuffer 只建 1 个
    bufCount = 0; srcCount = 0;
    for (let i = 0; i < 20; i++) { ctx.currentTime += 0.5; m._schedule(); }
    out.noiseBuffers = bufCount;
    out.noiseSources = srcCount;
  }
  return out;
}

// ============ 76-mobile ============
function mobile() {
  const rafQ = [];
  const requestAnimationFrame = f => { rafQ.push(f); return rafQ.length; };
  const mk = () => {
    const ls = {};
    return { ls, style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
      addEventListener(t, f) { (ls[t] = ls[t] || []).push(f); },
      fire(t, e) { for (const f of ls[t] || []) f(e); },
      setPointerCapture() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 112, height: 112 }) };
  };
  const els = { 'mstick-l': mk(), 'mstick-lk': mk(), 'mstick-r': mk(), 'mstick-rk': mk() };
  const UI = id => els[id] || null;
  const keys = {};
  const FLY = { state: 'hover', fp: false, alt: 14, userAlt: null };
  const document = { addEventListener() {}, body: { classList: { toggle() {}, contains: () => false } } };
  const win = {};
  const performance = { now: () => 0 };
  new Function('UI', 'keys', 'FLY', 'clamp', 'document', 'addEventListener', 'requestAnimationFrame',
    'performance', 'setInterval', 'window', 'MutationObserver',
    read('76-mobile.js') + '\nreturn mobileSticks;')(
    UI, keys, FLY, clamp, document, () => {}, requestAnimationFrame, performance, () => 0, win, function () {});
  const r = els['mstick-r'];
  const ev = (x, y) => ({ pointerId: 1, clientX: x, clientY: y, preventDefault() {} });
  const out = {};
  // 按下即满偏下拉（dy=+34），手指不动，跑 1 秒 rAF（60 帧 × 16.67ms）
  r.fire('pointerdown', ev(56, 56 + 50));
  // 大量 move 事件但不推进时间：旧版每事件 -1.7u，新版不变
  for (let i = 0; i < 50; i++) r.fire('pointermove', ev(56, 56 + 50));
  out.afterMovesNoTime = FLY.userAlt;
  let ts = 0;
  for (let i = 0; i < 60 && rafQ.length; i++) { ts += 1000 / 60; const f = rafQ.shift(); f(ts); }
  out.afterOneSecond = FLY.userAlt;
  r.fire('pointerup', ev(56, 56 + 50));
  // 松手后积分循环自停：再跑若干帧高度不变
  const held = FLY.userAlt;
  for (let i = 0; i < 10 && rafQ.length; i++) { ts += 16; const f = rafQ.shift(); f(ts); }
  out.afterRelease = FLY.userAlt;
  out.heldStable = held === FLY.userAlt;
  out.rafLeft = rafQ.length;
  return out;
}

process.stdout.write(JSON.stringify({ weather: weather(), music: music(), mobile: mobile() }));
