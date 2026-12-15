// ============================================================
// 32-envpreset.js — 环境预设切换（P1-D 拆迁）
// ============================================================
// [P1-D] 原 30-world.js 尾段。applyPreset 把 ENV_PRESETS 应用到
// 世界（天空 uniforms/灯光/雾/面板反光）与渲染器；scene_fog 设场地雾
// 基准密度（WashFX brownout 在此之上叠加）。与 buildWorld（构建期，
// 留在 30）是两个清晰生命周期。逻辑零改动。
// ============================================================

// 应用环境预设到世界与渲染器
function applyPreset(W, renderer, key) {
  const P = ENV_PRESETS[key];
  if (!P) return null;
  W.envKeyRef.v = key;
  const u = W.skyMat.uniforms;
  u.uZenith.value.setHex(P.zenith);
  u.uHorizon.value.setHex(P.horizon);
  u.uGround.value.setHex(P.ground);
  u.uSunCol.value.setHex(P.sunCol);
  u.uSunI.value = P.skySunI;
  u.uHaze.value = P.haze;
  u.uCloud.value = P.cloud;
  u.uStars.value = P.stars || 0;   // 电影镜头包 M1：夜空星星（预设驱动）

  const dir = sunVector(P.sunEl, P.sunAz);
  u.uSunDir.value.copy(dir);
  W.sun.position.copy(dir).multiplyScalar(18);
  W.sun.target.position.set(0, 0.6, 0);
  if (W.sunFar) {
    W.sunFar.position.copy(dir).multiplyScalar(115);
    W.sunFar.target.position.set(0, 0.6, 0);
    W.sunFar.intensity = 0;
  }
  // 切预设时记录新的展示光位；下一帧战区跟随仍沿此方向平移。
  if (W._lightingFollow) {
    const L = W._lightingFollow;
    L.sx = W.sun.position.x; L.sy = W.sun.position.y; L.sz = W.sun.position.z;
    L.tx = W.sun.target.position.x; L.ty = W.sun.target.position.y; L.tz = W.sun.target.position.z;
  }
  W.sun.color.setHex(P.sunCol);
  W.sun.intensity = P.sunI;

  W.fill.intensity = P.fill;
  // 轮廓光单独由预设控制，不再与补光共用倍率；近景机体需要明确的背光边缘，
  // 但所有未显式配置的既有时段仍保持原来的 fill×1.1 行为。
  W.rim.intensity = P.rim != null ? P.rim : P.fill * 1.1;
  W.rim.color.setHex(P.sunCol);
  W.hemi.intensity = P.hemi;
  W.hemi.color.setHex(P.horizon);
  W.hemi.groundColor.setHex(P.ground);
  if (W.groundAtmo) {
    W.groundAtmo.uSunDir.value.copy(dir).normalize();
    W.groundAtmo.uSunCol.value.setHex(P.sunCol);
    const scatterMap = { dusk: 0.42, dawn: 0.36, day: 0.16, overcast: 0.05, night: 0.0, studio: 0.0 };
    W.groundAtmo.uScatter.value = scatterMap[key] != null ? scatterMap[key] : 0.14;
    W.groundAtmo.uMacroAmt.value = key === 'studio' ? 0.0 : 0.085;
    if (W.groundAtmo.uSlopeStrength) W.groundAtmo.uSlopeStrength.value = key === 'studio' ? 0.0 : 0.72;
    if (W.groundAtmo.uValleyFogDensity) {
      const vMap = { dawn: 0.44, dusk: 0.38, afternoon: 0.28, day: 0.24, night: 0.16, studio: 0.0 };
      W.groundAtmo.uValleyFogDensity.value = vMap[key] != null ? vMap[key] : 0.24;
    }
    if (W.groundAtmo.uValleyFogHeight) {
      const hMap = { dawn: 16.0, dusk: 15.0, afternoon: 14.0, day: 14.0, night: 12.0, studio: 14.0 };
      W.groundAtmo.uValleyFogHeight.value = hMap[key] != null ? hMap[key] : 14.0;
    }
  }

  // 环境预设的地面色调只在"停机坪"场景直接生效；其它场地保留各自地面色调
  if (W.terrainKey === 'pad') {
    W.padMat.color.setHex(P.padTint);
    W.padMat.roughness = clamp(1.0 + P.padRough, 0.4, 1.0);
    W.farMat.color.setHex(P.padTint);
    if (W.duneFar) {
      W.duneFar.material.color.copy(W.farMat.color).multiplyScalar(0.78); // 沙丘深一档同步环境
    }
    scene_fog(W, P);
    W.envGround.material.color.setHex(P.padTint).multiplyScalar(0.55);
  } else {
    // 场地雾优先于环境雾（密度取场地值，距离语义不变）；颜色经 terrainFog
    // 混入环境预设雾色（P5-A(D)：夜间沙漠雾转暗、黄昏转暖——不再恒为日间场地色）
    const T = TERRAINS[W.terrainKey];
    const fg = terrainFog(T, P);
    if (fg) scene_fog(W, { fog: fg });
    // 沙漠远景沙丘环随预设协调：基色固定沙漠 farTint（沙色系）× 环境明度 ×
    // "深一档"0.78（与 30-world setTerrain 同一约定；P5-B(B)：不用停机坪
    // padTint——夜间 padTint 的蓝紫会与环外沙地断层。dusk 略暗/night 压暗，
    // 只调明度不换色相，沙丘环读作"背光沙坡"而非色块断层）。
    if (W.terrainKey === 'desert' && W.duneFar) {
      W.duneFar.material.color.setHex(DUNE_BASE).multiplyScalar(desertEnvDim(P) * 0.78);
    }
  }
  for (const p of W.panels) {
    p.material.color.copy(p.userData.baseColor).multiplyScalar(
      p.userData.baseI * (0.35 + P.hemi * 0.9 + P.fill * 0.5));
  }
  W.bakeEnv();
  return P;
}

function scene_fog(W, P) {
  const [c, d] = P.fog;
  W.scene.fog = new THREE.FogExp2(c, d);
  // 记下基准密度：WashFX 的 brownout 在此之上叠加，避免逐帧累积漂移
  W.fogBase.c = c;
  W.fogBase.d = d;
  if (W.groundAtmo && W.groundAtmo.uValleyFogCol) W.groundAtmo.uValleyFogCol.value.setHex(c);
}

// 战区只平移定向光，不改变光向。缓存每个世界的展示状态，稳态不创建临时对象。
function syncWorldLighting(W, F, deployment) {
  let L = W._lightingFollow;
  const sc = W.sun.shadow.camera;
  if (deployment && !L) {
    L = W._lightingFollow = {
      sx: W.sun.position.x, sy: W.sun.position.y, sz: W.sun.position.z,
      tx: W.sun.target.position.x, ty: W.sun.target.position.y, tz: W.sun.target.position.z,
      cx: W.contact.position.x, cy: W.contact.position.y, cz: W.contact.position.z,
      yaw: W.contact.rotation.y, left: sc.left, right: sc.right, top: sc.top, bottom: sc.bottom,
      near: sc.near, far: sc.far, following: false,
    };
  }
  if (!deployment) {
    if (L && L.following) {
      W.sun.position.set(L.sx, L.sy, L.sz); W.sun.target.position.set(L.tx, L.ty, L.tz);
      W.contact.position.set(L.cx, L.cy, L.cz); W.contact.rotation.y = L.yaw;
      sc.left = L.left; sc.right = L.right; sc.top = L.top; sc.bottom = L.bottom;
      sc.near = L.near; sc.far = L.far; sc.updateProjectionMatrix();
      if (W.sunFar) {
        const dx0 = L.sx - L.tx, dy0 = L.sy - L.ty, dz0 = L.sz - L.tz;
        const l0 = Math.max(0.001, Math.hypot(dx0, dy0, dz0));
        W.sunFar.target.position.set(L.tx, L.ty, L.tz);
        W.sunFar.position.set(L.tx + dx0 / l0 * 115, L.ty + dy0 / l0 * 115, L.tz + dz0 / l0 * 115);
        const scFar = W.sunFar.shadow.camera;
        if (scFar.right !== 95 || scFar.far !== 280) {
          scFar.left = -95; scFar.right = 95; scFar.top = 95; scFar.bottom = -95;
          scFar.near = 1; scFar.far = 280; scFar.updateProjectionMatrix();
        }
      }
      L.following = false;
    }
    W.csMat.opacity = 0.75 * (1 - smoothstep(1.2, 4.5, F.alt));
    return;
  }
  const ground = HOST.groundHeightAt ? HOST.groundHeightAt(F.x, F.z) : 0;
  const agl = Math.max(0, F.alt - ground);
  const dx = L.sx - L.tx, dy = L.sy - L.ty, dz = L.sz - L.tz;
  const length = Math.max(.001, Math.hypot(dx, dy, dz));
  // 低角度阳光也须容纳机体到地面的整段光路，避免高度超过旧42u远裁面。
  const distance = Math.max(64, agl / Math.max(.04, Math.abs(dy / length)) + 32);
  const span = Math.max(16, 16 + agl * .5), far = distance * 2 + 64;
  // 按阴影图世界纹素宽度对齐中心，保持定向光方向不变同时消除低空移动时阴影边缘抖动。
  const mapW = (W.sun.shadow && W.sun.shadow.mapSize && W.sun.shadow.mapSize.x) || 2048;
  const texel = (span * 2) / mapW;
  const sx = texel > 1e-6 ? Math.round(F.x / texel) * texel : F.x;
  const sy = texel > 1e-6 ? Math.round(F.alt / texel) * texel : F.alt;
  const sz = texel > 1e-6 ? Math.round(F.z / texel) * texel : F.z;
  W.sun.target.position.set(sx, sy, sz);
  W.sun.position.set(sx + dx / length * distance, sy + dy / length * distance, sz + dz / length * distance);
  if (sc.right !== span || sc.far !== far) {
    sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span;
    sc.near = .5; sc.far = far; sc.updateProjectionMatrix();
  }
  if (W.sunFar && W.sunFar.visible && W.sunFar.castShadow) {
    const farSpan = Math.max(96, span * 3.0);
    const farDist = Math.max(130, distance + 75);
    const farClip = farDist * 2 + 120;
    const farMapW = (W.sunFar.shadow && W.sunFar.shadow.mapSize && W.sunFar.shadow.mapSize.x) || 1024;
    const farTexel = (farSpan * 2) / farMapW;
    const fsx = farTexel > 1e-6 ? Math.round(F.x / farTexel) * farTexel : F.x;
    const fsy = farTexel > 1e-6 ? Math.round(F.alt / farTexel) * farTexel : F.alt;
    const fsz = farTexel > 1e-6 ? Math.round(F.z / farTexel) * farTexel : F.z;
    W.sunFar.target.position.set(fsx, fsy, fsz);
    W.sunFar.position.set(fsx + dx / length * farDist, fsy + dy / length * farDist, fsz + dz / length * farDist);
    const scFar = W.sunFar.shadow.camera;
    if (scFar.right !== farSpan || scFar.far !== farClip) {
      scFar.left = -farSpan; scFar.right = farSpan; scFar.top = farSpan; scFar.bottom = -farSpan;
      scFar.near = 1; scFar.far = farClip; scFar.updateProjectionMatrix();
    }
  }
  W.contact.position.set(F.x, ground, F.z); W.contact.rotation.y = F.yaw;
  W.csMat.opacity = 0.75 * (1 - smoothstep(1.2, 4.5, agl));
  L.following = true;
}
