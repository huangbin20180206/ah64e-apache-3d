'use strict';
// 运行真实夜视模型及接线；材质桩记录 shader 更新次数，无浏览器依赖。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.resolve(__dirname, '../..');
function runtime() {
  const ctx = { HOST: {}, composer: {}, S: { env: 'night', weather: 'clear' },
    ENV_PRESETS: { day: { hemi: 1.4 }, night: { hemi: 0.14 } },
    apache: { root: { position: { x: 0, y: 8, z: 0 } } },
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    targets: { targets: [], town: null, canyon: null },
  };
  vm.createContext(ctx);
  for (const name of ['94-nightvision.js', '70-nightops.js', '70-battlefield.js']) {
    let src = fs.readFileSync(path.join(root, 'src/app', name), 'utf8');
    if (name === '70-battlefield.js') src = src.split('function _gamepadIntent(')[0];
    vm.runInContext(src, ctx, { filename: name });
  }
  ctx.nightVision = ctx.HOST.nightVision = ctx.HOST.makeNightVision();
  ctx.nightVision.setMode('whitehot');
  return ctx;
}
function material(mapped) {
  const m = { userData: {}, emissiveIntensity: 0.15, emissiveMap: mapped ? { id: '原贴图' } : null,
    updates: 0, emissive: { value: 0x112233, getHex() { return this.value; },
      setRGB() { this.value = 0xffffff; }, setHex(v) { this.value = v; } } };
  Object.defineProperty(m, 'needsUpdate', { set(v) { if (v) this.updates++; } });
  return m;
}
function target(m, over = {}) {
  return Object.assign({ alive: true, type: 'tank', pos: { x: 0, y: 0, z: 60 },
    group: { visible: true, traverse(fn) { fn({ isMesh: true, material: m }); } } }, over);
}
function matState(m) { return { color: m.emissive.getHex(), intensity: m.emissiveIntensity,
  mapped: !!m.emissiveMap, updates: m.updates }; }
const out = { materials: [] };
for (const mapped of [false, true]) {
  const c = runtime(), m = material(mapped), t = target(m), originalMap = m.emissiveMap;
  c.targets.targets = [t];
  c._tickNightVision(1 / 60); const first = matState(m);
  for (let i = 0; i < 5; i++) c._tickNightVision(1 / 60);
  const stable = matState(m);
  t.group.visible = false; c._tickNightVision(1 / 60); const removed = matState(m);
  c._tickNightVision(1 / 60); const removedStable = matState(m);
  t.group.visible = true; c._tickNightVision(1 / 60);
  c.nightVision.setMode('off'); c._tickNightVision(1 / 60); const off = matState(m);
  c._tickNightVision(1 / 60); const offStable = matState(m);
  out.materials.push({ mapped, first, stable, removed, removedStable, off, offStable,
    originalMapRestored: m.emissiveMap === originalMap });
}
// 命中闪烁接管颜色后退出夜视，保持新颜色，同时归还夜视移除的贴图。
{
  const c = runtime(), m = material(true), t = target(m), originalMap = m.emissiveMap;
  c.targets.targets = [t]; c._tickNightVision(1 / 60);
  m.emissive.setHex(0x442200); m.emissiveIntensity = 1;
  c.nightVision.setMode('off'); c._tickNightVision(1 / 60);
  out.hitOwnership = { ...matState(m), originalMapRestored: m.emissiveMap === originalMap };
}
// 热表与锁定评分必须消费同一环境、目标高度和遮挡结果。
out.scoring = [];
for (const type of ['tank', 'plane']) for (const weather of ['clear', 'storm', 'sand'])
  for (const terrain of ['open', 'town', 'canyon']) for (const covered of [false, true]) {
    const c = runtime(), m = material(false);
    const t = target(m, { type, pos: { x: 0, y: type === 'plane' ? 24 : 0, z: 60 } });
    c.S.weather = weather; c.targets.targets = [t]; const rays = [];
    if (terrain !== 'open') c.targets[terrain] = { active: true, occluded(...args) { rays.push(args); return covered; } };
    c._tickNightVision(1 / 60);
    const hot = c.nightVision.state().hot;
    const score = c._nightVisibility(t, c.apache.root.position);
    const y = type === 'plane' ? 24 : 0.8;
    const expected = c.nightVision.visibility({ temp: type === 'plane' ? 64 : 72,
      dist: Math.hypot(60, y - 8), ambient: 0.1, rain: weather === 'storm' ? 0.8 : 0,
      fog: weather === 'sand' ? 0.9 : 0, cover: terrain !== 'open' && covered ? 1 : 0, facing: 1 });
    out.scoring.push({ type, weather, terrain, covered, score, expected,
      heat: hot.length ? hot[0].heat : 0, rays, y });
  }
{
  const c = runtime(); let snapshots = 0;
  const state = c.nightVision.state.bind(c.nightVision);
  c.nightVision.state = () => { snapshots++; return state(); };
  c._tickNightVision(1 / 60);
  c.nightVision.setMode('off'); c._tickNightVision(1 / 60);
  out.modeSnapshots = snapshots;
}
process.stdout.write(JSON.stringify(out));
