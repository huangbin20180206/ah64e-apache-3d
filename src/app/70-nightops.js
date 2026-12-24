// ============================================================
// 70-nightops.js — 夜战工具：热成像 FLIR（O 键）+ 照明弹（Y 键）（P5-G3，2026-10-16）
// ============================================================
// 热成像：后期合成里把画面转成单色"白热"图像（40-post uThermal），同时给"有热量"
// 的东西临时加白色自发光——活着的车辆（发动机热）、敌方步兵（人体）、空中目标、
// 敌机、基地设施；于是背景发灰发暗，热目标发白发亮，夜里也一眼能找到人和车。
// 关闭时把改过的材质原样还原。每 0.5 秒重新扫描一次（被击毁的车辆自然"变冷"）。
// 照明弹：从机头前上方射出，升到顶点点燃，挂伞缓慢下落约 25 秒，用一盏常驻点光源
// （空闲亮度 0，不增删 → 不重编材质）照亮周围几十米。每局 4 发，新任务补满。
// 同前缀 70-* 互为同级，可直接用 70-app 的 composer/targets/infantry/air/enemyVis/narrative。
// ============================================================

const NIGHT = { flir: false, scan: 0, mats: new Map(), materialCache: new WeakMap(), flares: 4, fl: null };

function _flirCss() {
  if (document.getElementById('p5-flir-css')) return;
  const st = document.createElement('style');
  st.id = 'p5-flir-css';
  st.textContent = 'body.p5-flir::after{content:attr(data-nv-label);position:fixed;top:116px;left:50%;transform:translateX(-50%);' +
    'font:600 13px/1 monospace;letter-spacing:3px;color:#d8ffd8;text-shadow:0 0 6px #6f6;pointer-events:none;z-index:39;opacity:.85}';
  document.head.appendChild(st);
}

function setFlir(on) {
  const nv = HOST.nightVision;
  if (nv) nv.setMode(on ? 'whitehot' : 'off');
  else NIGHT.flir = !!on;
  _flirCss();
  document.body.classList.toggle('p5-flir', !!on);
  document.body.dataset.nvLabel = on ? 'FLIR · WHT' : '';
  if (composer) composer.thermal = on ? 1 : 0;
  NIGHT.scan = 0;
  if (!on) _flirRestore();
  toast(on ? '热成像开启（白色 = 热：人、车、发动机）—— 再按 O 关闭' : '热成像关闭');
}

// O 键/触屏/手柄统一循环四档；旧 setFlir 仅保留给既有调用方。
// Sprint 4：按模式直接切换（径向轮盘用），与 cycleNightVision 共用同一状态落盘路径。
function setNightVisionMode(mode) {
  const nv = HOST.nightVision;
  if (!nv) { setFlir(mode !== 'off'); return; }
  const m = nv.setMode(mode);
  const on = m !== 'off';
  NIGHT.flir = on;
  _flirCss();
  document.body.classList.toggle('p5-flir', on);
  document.body.dataset.nvLabel = ({ flir: 'FLIR', whitehot: 'WHT', blackhot: 'BLK', off: '' })[m] || '';
  if (composer) { composer.thermal = on ? 1 : 0; composer.thermalPolarity = m === 'blackhot' ? 1 : 0; }
  if (!on) _flirRestore();
  toast('夜视传感器：' + ({ off: '关闭', flir: 'FLIR 前视红外', whitehot: '白热成像', blackhot: '黑热成像' }[m] || m));
  return m;
}
function cycleNightVision() {
  const nv = HOST.nightVision;
  if (!nv) { setFlir(!NIGHT.flir); return; }
  return setNightVisionMode(nv.cycle());
}
HOST.cycleNightVision = cycleNightVision;
HOST.setNightVisionMode = setNightVisionMode;

// 缓存材质去重结果；每次校验节点子项及材质身份，模型/材质被替换立即重建。
function _flirMaterials(obj) {
  let cache = NIGHT.materialCache.get(obj);
  let valid = !!cache;
  if (cache) for (const n of cache.nodes) {
    const children = n.object.children || [];
    if (children.length !== n.children.length || n.material !== n.object.material) { valid = false; break; }
    for (let i = 0; i < children.length; i++) if (children[i] !== n.children[i]) { valid = false; break; }
    if (!valid) break;
    if (Array.isArray(n.material)) {
      if (n.material.length !== n.materials.length) { valid = false; break; }
      for (let i = 0; i < n.material.length; i++) if (n.material[i] !== n.materials[i]) { valid = false; break; }
      if (!valid) break;
    }
  }
  if (valid) return cache.materials;
  cache = { nodes: [], materials: [] };
  const unique = new Set();
  obj.traverse(o => {
    cache.nodes.push({ object: o, children: (o.children || []).slice(), material: o.material,
      materials: Array.isArray(o.material) ? o.material.slice() : null });
    if (!o.isMesh || !o.material) return;
    const materials = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of materials) if (m && m.emissive && !unique.has(m)) {
      unique.add(m); cache.materials.push(m);
    }
  });
  NIGHT.materialCache.set(obj, cache);
  return cache.materials;
}

function _flirHeat(obj, heat, seen) {
  if (!obj) return;
  for (const m of _flirMaterials(obj)) {
    if (!m || !m.emissive || seen.has(m)) continue;
    seen.add(m);
    if (m.userData._bk === undefined) m.userData._bk = m.emissive.getHex();   // 16-targets flashHit 的还原值先记原色
    if (!NIGHT.mats.has(m)) NIGHT.mats.set(m, { e: m.emissive.getHex(), i: m.emissiveIntensity, map: m.emissiveMap || null });
    m.emissive.setRGB(1, 1, 1);
    // 贴图有无改变 shader 分支；只在真正切换时重编，稳定热帧只改 uniform。
    if (m.emissiveMap) { m.emissiveMap = null; m.needsUpdate = true; }
    m.emissiveIntensity = heat;
  }
}

function _flirRestore(keep) {
  for (const [m, b] of NIGHT.mats) {
    if (keep && keep.has(m)) continue;
    // 传感器与命中闪烁共用 _bk；只恢复仍属于自己的白色热态，避免覆盖后续命中反馈。
    if (m.emissive.getHex() === 0xffffff) {
      m.emissive.setHex(b.e);
      m.emissiveIntensity = b.i;
    }
    // 命中闪烁可接管颜色；夜视移除的贴图仍须独立归还，避免退出后丢贴图。
    if (m.emissiveMap === null && b.map) { m.emissiveMap = b.map; m.needsUpdate = true; }
    NIGHT.mats.delete(m);
  }
}

function _flirScan() {
  const nv = HOST.nightVision;
  if (nv && (nv.getMode ? nv.getMode() : nv.state().mode) !== 'off') return;
  const seen = new Set();
  if (targets) for (const t of targets.targets) if (t.alive && t.group.visible) _flirHeat(t.group, 1.6, seen);
  if (infantry && infantry.meshes) for (const k in infantry.meshes) {
    const im = infantry.meshes[k];
    if (im.visible) _flirHeat(im, k === 'dead' ? 1.2 : 2.2, seen);
  }
  if (air) for (const a of air.list) if (a.alive && a.g.visible) _flirHeat(a.g, 1.8, seen);
  if (enemyVis && enemyVis.units) for (const u of enemyVis.units) if (u.g.visible) _flirHeat(u.g, 2.0, seen);
  if (enemyVis && enemyVis.kzUnits) for (const u of enemyVis.kzUnits) if (u.g && u.g.visible) _flirHeat(u.g, 1.95, seen);
  if (narrative && narrative.group && narrative.group.visible) _flirHeat(narrative.group, 0.45, seen);
  _flirRestore(seen);    // 本轮不再"热"的（被击毁/隐藏）还原
}

// 照明弹
function _flareInit() {
  if (NIGHT.fl || !W || !W.scene) return;
  const light = new THREE.PointLight(0xfff1d6, 0, 85, 2);
  light.castShadow = false;
  W.scene.add(light);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xfff6e0, blending: THREE.AdditiveBlending,
    transparent: true, depthWrite: false, fog: false, map: scorchGlowTex() }));
  sp.scale.set(2.2, 2.2, 1); sp.visible = false;
  W.scene.add(sp);
  const chute = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 4, 0, TAU, 0, PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.9, side: THREE.DoubleSide }));
  chute.visible = false;
  W.scene.add(chute);
  NIGHT.fl = { light, sp, chute, on: false, ph: 'up', p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, smk: 0 };
}

let _glowTex = null;
function scorchGlowTex() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,240,200,0.8)');
  gr.addColorStop(1, 'rgba(255,220,160,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  _glowTex = new THREE.CanvasTexture(c);
  return _glowTex;
}

function launchFlare() {
  _flareInit();
  const F = NIGHT.fl;
  if (!F || !apache) return;
  if (F.on) { toast('上一发照明弹还在燃烧'); return; }
  if (NIGHT.flares <= 0) { toast('照明弹已用完（新任务补满）'); return; }
  NIGHT.flares--;
  const hp = apache.root.position;
  const fx = Math.sin(FLY.yaw), fz = Math.cos(FLY.yaw);
  F.p.set(hp.x + fx * 2, hp.y + 0.8, hp.z + fz * 2);
  F.v.set(fx * 9, 13, fz * 9);
  F.ph = 'up'; F.t = 0; F.on = true; F.smk = 0;
  F.sp.visible = false; F.chute.visible = false;
  if (audio) audio.playSfx('rocket', 1);
  toast('照明弹发射——剩余 ' + NIGHT.flares + ' 发');
}

function _tickNightOps(dt) {
  if (NIGHT.flir) {
    NIGHT.scan -= dt;
    if (NIGHT.scan <= 0) { NIGHT.scan = 0.5; _flirScan(); }
  }
  const F = NIGHT.fl;
  if (!F || !F.on) return;
  F.t += dt;
  if (F.ph === 'up') {
    F.v.y -= G_U * dt;   // phys1：旧值 9.8 是按"米"算的，本项目 1 单位=2.27 米 → 重了 2.3 倍
    F.v.x *= 1 - dt * 0.6; F.v.z *= 1 - dt * 0.6;
    F.p.addScaledVector(F.v, dt);
    F.smk -= dt;
    if (F.smk <= 0 && rig) { F.smk = 0.06; rig._puff(F.p.x, F.p.y, F.p.z, { color: 0xd0c8bc, s0: 0.12, s1: 0.5, life: 0.9, base: 0.35, rise: 0.05 }); }
    if (F.v.y <= 0) { F.ph = 'burn'; F.t = 0; F.sp.visible = true; F.chute.visible = true; }
  } else {
    // 挂伞下落 0.55u/s，随风轻飘；最后 3 秒熄灭
    F.p.y -= 0.55 * dt;
    F.p.x += Math.sin(F.t * 0.4) * 0.12 * dt;
    const life = 25, fade = Math.max(0, Math.min(1, (life - F.t) / 3)), ign = Math.min(1, F.t / 0.4);
    const k = fade * ign * (0.88 + rnd() * 0.24);
    F.light.intensity = 900 * k;
    F.sp.material.opacity = k;
    F.sp.scale.setScalar(1.6 + 0.8 * k);
    F.smk -= dt;
    if (F.smk <= 0 && rig) { F.smk = 0.35; rig._puff(F.p.x, F.p.y + 0.2, F.p.z, { color: 0xb8b2a8, s0: 0.25, s1: 1.1, life: 3.5, base: 0.25, rise: 0.15 }); }
    // v6-g3（F9）：按真实地面高度熄灭——战役地图有地形起伏，旧判据 y<0.5（世界绝对高度）
    // 让伞降照明弹钻进山体后仍在地下燃烧到 25s（光源被地形挡住、地面突然变暗）。
    const gy = HOST.groundHeightAt ? HOST.groundHeightAt(F.p.x, F.p.z) : 0;
    if (F.t > life || F.p.y < (Number.isFinite(gy) ? gy : 0) + 0.5) {
      F.on = false; F.light.intensity = 0; F.sp.visible = false; F.chute.visible = false;
    }
  }
  F.light.position.copy(F.p);
  F.sp.position.copy(F.p);
  F.chute.position.set(F.p.x, F.p.y + 0.9, F.p.z);
}

function resetNightOps() {
  NIGHT.flares = 4;
  NIGHT.flir = false;
  if (composer) { composer.thermal = 0; composer.thermalPolarity = 0; }
  document.body.classList.remove('p5-flir');
  document.body.dataset.nvLabel = '';
  _flirRestore();
  const F = NIGHT.fl;
  if (F) { F.on = false; F.light.intensity = 0; F.sp.visible = false; F.chute.visible = false; }
}
