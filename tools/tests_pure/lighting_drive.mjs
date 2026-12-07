// 用真实THREE阴影相机与着色器参数同步源码验证远战区照明。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = n => fs.readFileSync(path.join(root, 'src/app', n), 'utf8');
const THREE = await import('data:text/javascript;base64,' + Buffer.from(fs.readFileSync(path.join(root, 'src/three.module.min.js'))).toString('base64'));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const { ENV_PRESETS, sunVector } = new Function('THREE', 'DEG', read('20-scene.js') + ';return {ENV_PRESETS,sunVector};')(THREE, Math.PI / 180);
const HOST = { groundHeightAt: () => 42 };
const { syncWorldLighting, applyPreset } = new Function('THREE', 'HOST', 'smoothstep', 'ENV_PRESETS', 'sunVector', 'TERRAINS', 'terrainFog',
  read('32-envpreset.js') + ';return {syncWorldLighting,applyPreset};')(THREE, HOST, smoothstep, ENV_PRESETS, sunVector, { grass: {} }, () => null);
const W = { scene: new THREE.Scene(), sun: new THREE.DirectionalLight(), contact: new THREE.Group(), csMat: { opacity: 0 },
  fill: new THREE.DirectionalLight(), rim: new THREE.DirectionalLight(), hemi: new THREE.HemisphereLight(),
  envKeyRef: { v: 'day' }, terrainKey: 'grass', panels: [], bakeEnv() {}, skyMat: { uniforms: {} } };
W.scene.add(W.sun, W.sun.target, W.contact);
Object.assign(W.sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: .5, far: 42 });
for (const key of ['uZenith', 'uHorizon', 'uGround', 'uSunCol']) W.skyMat.uniforms[key] = { value: new THREE.Color() };
for (const key of ['uSunI', 'uHaze', 'uCloud', 'uStars']) W.skyMat.uniforms[key] = { value: 0 };
W.skyMat.uniforms.uSunDir = { value: new THREE.Vector3() };
const GrassField = new Function('THREE', read('23-washmedia.js') + ';return GrassField;')(THREE);
const uniforms = { uSun: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() }, uSunI: { value: 0 }, uSky: { value: new THREE.Color() } };
const waterUniforms = { uTime: {}, uWash: {}, uSunDir: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() },
  uSunI: {}, uSky: { value: new THREE.Color() }, uNight: {} };
const worldSrc = read('30-world.js');
const waterSrc = worldSrc.slice(worldSrc.indexOf('  function updateWater('), worldSrc.indexOf('// 水体连续铺到远景'));
const updateWater = new Function('waterUniforms', 'sun', 'hemi', 'ENV_PRESETS', 'envKeyRef', 'scene', 'lake', 'waterMat',
  waterSrc + ';return updateWater;')(waterUniforms, W.sun, W.hemi, ENV_PRESETS, W.envKeyRef, W.scene, {}, {});
const hudSrc = read('70-hud.js').split('  // P14-B+E：')[0];
const camera = W.camera = new THREE.PerspectiveCamera(46, 1.5, .1, 6000);
camera.position.set(20, 60, 40); camera.lookAt(0, 42, 0); camera.updateMatrixWorld();
const S = { env: 'day', weather: 'none', _slowmo: 0, _smokeOcc: 0 };
const composer = { sunPos: new THREE.Vector2(), godCol: new THREE.Color() };
const tickFx = new Function('THREE', 'HOST', 'W', 'S', 'composer', '_v', 'targets', 'ENV_PRESETS', 'clamp', 'lerp', 'KC', 'fp', 'appState',
  hudSrc + ';return _tickPostFx;')(THREE, HOST, W, S, composer, new THREE.Vector3(), null, ENV_PRESETS, clamp, (a, b, t) => a + (b - a) * t, {}, null, { mode: 'play' });
let shadowChecks = 0, projectedGroundChecks = 0;
for (const env of ['day', 'dusk', 'night']) {
  S.env = env; applyPreset(W, null, env);
  const direction = W.sun.position.clone().sub(W.sun.target.position).normalize();
  const skyDirection = W.skyMat.uniforms.uSunDir.value.clone();
  tickFx(0); const screenSun = composer.sunPos.clone();
  for (const agl of [0, 2, 26, 80]) {
    const F = { x: -240, z: 1180, alt: 42 + agl, yaw: .7 };
    syncWorldLighting(W, F, {});
    W.scene.updateMatrixWorld(true); W.sun.shadow.updateMatrices(W.sun);
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(W.sun.shadow.camera.projectionMatrix, W.sun.shadow.camera.matrixWorldInverse));
    assert.ok(frustum.containsPoint(new THREE.Vector3(F.x, F.alt, F.z)), env + '机体超出阴影范围');
    const groundShadow = new THREE.Vector3(F.x - direction.x / direction.y * agl, 42, F.z - direction.z / direction.y * agl);
    assert.ok(frustum.containsPoint(groundShadow), env + '投影地面超出阴影深度'); shadowChecks++;
    // 沿实际太阳反方向投射机体中心及包围轮廓，核验地面接收点，而非只检查空中机体。
    for (const [ox, oz] of [[0, 0], [-4, -6], [-4, 6], [4, -6], [4, 6]]) {
      const h = agl + 2;
      const receiver = new THREE.Vector3(F.x + ox - direction.x / direction.y * h, 42,
        F.z + oz - direction.z / direction.y * h);
      assert.ok(frustum.containsPoint(receiver), env + '机体轮廓的地面投影被裁切');
      projectedGroundChecks++;
    }
    assert.ok(W.sun.position.clone().sub(W.sun.target.position).normalize().distanceTo(direction) < 1e-12);
    assert.deepEqual(W.skyMat.uniforms.uSunDir.value, skyDirection);
    GrassField.prototype.syncLighting.call({ uniforms }, W); updateWater(0, 0); tickFx(0);
    assert.ok(uniforms.uSun.value.distanceTo(direction) < 1e-12, '草地着色器光向漂移');
    assert.ok(waterUniforms.uSunDir.value.distanceTo(direction) < 1e-12, '水面着色器光向漂移');
    assert.ok(composer.sunPos.distanceTo(screenSun) < 1e-12, 'HUD太阳投影漂移');
    assert.deepEqual(W.contact.position.toArray(), [-240, 42, 1180]);
    assert.equal(W.contact.rotation.y, .7);
    assert.equal(W.csMat.opacity, .75 * (1 - smoothstep(1.2, 4.5, agl)));
  }
  // 同一世界切预设后，缓存复用；退出战区恢复最新预设光位和展示阴影参数。
  const cache = W._lightingFollow; syncWorldLighting(W, { alt: 2 }, null);
  assert.equal(cache, W._lightingFollow);
  assert.ok(W.sun.position.distanceTo(sunVector(ENV_PRESETS[env].sunEl, ENV_PRESETS[env].sunAz).multiplyScalar(18)) < 1e-12);
  assert.deepEqual(W.sun.target.position.toArray(), [0, .6, 0]);
  assert.deepEqual(W.contact.position.toArray(), [0, 0, 0]);
  assert.equal(W.contact.rotation.y, 0);
  assert.deepEqual([W.sun.shadow.camera.left, W.sun.shadow.camera.right, W.sun.shadow.camera.far], [-8, 8, 42]);
}
// 不退出部署、不替换世界：捕获跟随状态下连续切预设仍沿旧光向或退出恢复旧光位的问题。
let retainedCache = W._lightingFollow;
const transitions = [];
for (const env of ['day', 'dusk', 'night']) {
  if (env !== 'day') assert.equal(W._lightingFollow.following, true, '切预设前须已在跟随');
  S.env = env; applyPreset(W, null, env);
  const original = sunVector(ENV_PRESETS[env].sunEl, ENV_PRESETS[env].sunAz).multiplyScalar(18);
  const direction = original.clone().sub(new THREE.Vector3(0, .6, 0)).normalize();
  syncWorldLighting(W, { x: 220, z: 1050, alt: 68, yaw: -.4 }, {});
  assert.equal(W._lightingFollow, retainedCache, '连续切换不能重建缓存');
  assert.ok(W.sun.position.clone().sub(W.sun.target.position).normalize().distanceTo(direction) < 1e-12,
    env + '连续切换后仍沿用旧预设方向');
  assert.deepEqual([retainedCache.sx, retainedCache.sy, retainedCache.sz], original.toArray(), env + '展示光位缓存未更新');
  assert.deepEqual([retainedCache.tx, retainedCache.ty, retainedCache.tz], [0, .6, 0]);
  GrassField.prototype.syncLighting.call({ uniforms }, W); updateWater(0, 0);
  assert.ok(uniforms.uSun.value.distanceTo(direction) < 1e-12);
  assert.ok(waterUniforms.uSunDir.value.distanceTo(direction) < 1e-12);
  transitions.push(env);
}
syncWorldLighting(W, { alt: 0 }, null);
assert.equal(retainedCache.following, false);
assert.ok(W.sun.position.distanceTo(sunVector(ENV_PRESETS.night.sunEl, ENV_PRESETS.night.sunAz).multiplyScalar(18)) < 1e-12,
  '退出部署须恢复最后night光位');
assert.deepEqual(W.sun.target.position.toArray(), [0, .6, 0]);
assert.deepEqual(W.contact.position.toArray(), [0, 0, 0]);
assert.deepEqual([W.sun.shadow.camera.left, W.sun.shadow.camera.right, W.sun.shadow.camera.far], [-8, 8, 42]);
const loop = read('70-loop.js');
assert.ok(loop.indexOf('syncWorldLighting(W, FLY,') < loop.indexOf("if (W.terrainKey === 'water') W.updateWater"), '水面更新必须读本帧灯位');
assert.ok(loop.indexOf('syncWorldLighting(W, FLY,') < loop.indexOf('_tickPostFx(rawDt);'), 'HUD必须读本帧灯位');
console.log(JSON.stringify({ passed: 7, failed: 0, shadowChecks, projectedGroundChecks, transitions,
  shaderDirections: ['grass', 'water', 'hud', 'sky'], restored: true }));
