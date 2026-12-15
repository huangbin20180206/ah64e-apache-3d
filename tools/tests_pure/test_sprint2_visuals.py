# -*- coding: utf-8 -*-
"""Sprint 2 画质深度重构纯逻辑与真实 Three.js 回归测试。"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _run_node(script: str, is_esm: bool = True):
    cmd = ["node", "--input-type=module", "-"] if is_esm else ["node", "-e", script]
    res = subprocess.run(
        cmd,
        input=script if is_esm else None,
        cwd=ROOT,
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=30,
    )
    assert res.returncode == 0, res.stdout + res.stderr


def test_sprint2_ground_slope_rock_and_valley_fog():
    _run_node(r"""
import fs from 'node:fs';
import assert from 'node:assert/strict';

const world = fs.readFileSync('src/app/30-world.js', 'utf8');
const env = fs.readFileSync('src/app/32-envpreset.js', 'utf8');
const theater = fs.readFileSync('src/app/31-theater.js', 'utf8');

assert.ok(world.includes('uNearMacroAmt') && world.includes('uRockCol') && world.includes('uSlopeStrength'),
  '近/远景地形应声明坡度露岩与近景防平铺参数');
assert.ok(world.includes('uValleyFogCol') && world.includes('uValleyFogDensity') && world.includes('uValleyFogHeight'),
  '地形增强应包含按高度聚谷雾参数');
assert.ok(world.includes('gStrata') && world.includes('gValley'),
  'GLSL 注入应包含沉积岩层与谷雾混合公式');
assert.ok(world.includes('_attachGroundEnhancement(padMat, { isNear: true })'),
  '近景盘材质应启用地形增强');
assert.ok(theater.includes('attachGroundEnhancement(terrainMat, { theater: true })'),
  '战区地形应接入坡度露岩与谷雾');
assert.ok(env.includes('uValleyFogDensity') && env.includes('uSlopeStrength') && env.includes('uValleyFogCol'),
  '环境预设切换与 scene_fog 应同步谷雾与岩壁强度');
""")


def test_sprint2_two_split_csm_and_sync_lighting():
    _run_node(r"""
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const THREE = await import('data:text/javascript;base64,' + fs.readFileSync('src/three.module.min.js').toString('base64'));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const cfgSrc = fs.readFileSync('src/app/05-config.js', 'utf8');
const cfgCtx = vm.createContext({ Math, TAU: Math.PI * 2 });
vm.runInContext(cfgSrc + '\nthis.QUALITY_PRESETS = QUALITY_PRESETS;', cfgCtx);
assert.equal(cfgCtx.QUALITY_PRESETS['0.75'].csm, false, '0.75 档关闭 2-Split CSM');
assert.equal(cfgCtx.QUALITY_PRESETS['1'].csm, true, '1.0 档开启 2-Split CSM');
assert.equal(cfgCtx.QUALITY_PRESETS['1.5'].shadowFar, 2048, '1.5 档远景级联分辨率应为 2048');

const worldSrc = fs.readFileSync('src/app/30-world.js', 'utf8');
const envSrc = fs.readFileSync('src/app/32-envpreset.js', 'utf8');
const sceneSrc = fs.readFileSync('src/app/20-scene.js', 'utf8');
const fakeMap = () => { const t = new THREE.Texture(); t.repeat = new THREE.Vector2(1, 1); t.offset = new THREE.Vector2(); return t; };
const fakeTex = { map: fakeMap(), normalMap: fakeMap(), roughnessMap: fakeMap() };
const dummyRenderer = {
  capabilities: { getMaxAnisotropy: () => 8 },
  getContext: () => null,
};
const ctx = vm.createContext({
  THREE, PI: Math.PI, TAU: Math.PI * 2, clamp, smoothstep,
  DEG: Math.PI / 180, GROUND_Y: 0, WATER_Y: -0.5, WIND: { dir: 2.3 },
  HOST: { S: { time: 0 }, groundHeightAt: () => 12 },
  TERRAINS: { pad: { farTint: 0xffffff, fog: null, water: false }, desert: { farTint: 0xcbb287, fog: [0xd8c4a0, 0.0034], make: () => ({ map: fakeMap(), normalMap: fakeMap() }) } },
  DUNE_BASE: 0xcbb287, desertEnvDim: () => 1, duneH: () => 0, duneFarH: () => 0,
  terrainFog: (_t, p) => p.fog, addBox() {},
  makeHelipad: () => fakeTex, makeFarGround: () => fakeMap(), makeContactShadow: () => fakeMap(),
  Console: console, console, Math, Map, Set, Array, Number, Float32Array,
});
ctx.THREE = {
  ...THREE,
  ShaderChunk: { ...THREE.ShaderChunk },
  PMREMGenerator: class { compileEquirectangularShader() {} fromScene() { return { texture: new THREE.Texture(), dispose() {} }; } },
};
vm.runInContext(sceneSrc + '\n' + worldSrc + '\n' + envSrc, ctx);
const W = ctx.buildWorld(dummyRenderer);
assert.ok(ctx.THREE.ShaderChunk.lights_fragment_begin.includes('csmBlend'), 'ShaderChunk 应安装 2-Split CSM 混合逻辑');
const dirLights = W.scene.children.filter(o => o.isDirectionalLight);
assert.equal(dirLights[0], W.sun, '定向光槽位 0 应为主阴影光 sun');
assert.equal(dirLights[1], W.sunFar, '定向光槽位 1 应为广域级联副光 sunFar');
assert.equal(W.sunFar.intensity, 0, 'sunFar 不得重复叠加漫反射光照');
assert.equal(W.csm.enabled, true, '初始应启用 2-Split CSM');

let farShadowDisposed = false;
W.sunFar.shadow.map = { dispose() { farShadowDisposed = true; } };
W.releaseContextTargets();
assert.equal(farShadowDisposed, true, 'WebGL 上下文丢失时必须释放 sunFar.shadow.map');

ctx.applyPreset(W, dummyRenderer, 'dusk');
ctx.syncWorldLighting(W, { x: 120, z: 340, alt: 46, yaw: 0.4 }, {});
assert.ok(W.sunFar.shadow.camera.right >= 96, '部署高空飞行时远景级联视锥应覆盖广域范围');
ctx.syncWorldLighting(W, { alt: 0 }, null);
assert.equal(W.sunFar.shadow.camera.right, 95, '退出部署时远景级联视锥应恢复基准 95u');
assert.equal(W.sun.shadow.camera.right, 8, '退出部署时近景阴影视锥保持 8u');

W.setShadowQuality(1024, 1.0, false, 0);
assert.equal(W.csm.enabled, false, '低画质传 csm=false 时应关闭 sunFar');
""")


def test_sprint2_town_and_theater_pbr_ao():
    _run_node(r"""
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const THREE = await import('data:text/javascript;base64,' + fs.readFileSync('src/three.module.min.js').toString('base64'));
const utils = fs.readFileSync('src/app/00-utils.js', 'utf8');
const models = fs.readFileSync('src/app/16-targetmodels.js', 'utf8');
const townSrc = fs.readFileSync('src/app/16-town.js', 'utf8');

const makeCtx2d = (w, h) => ({
  fillStyle: '', strokeStyle: '', lineWidth: 1,
  fillRect() {}, strokeRect() {}, beginPath() {}, arc() {}, fill() {}, moveTo() {}, lineTo() {}, stroke() {},
  createLinearGradient: () => ({ addColorStop() {} }),
  createRadialGradient: () => ({ addColorStop() {} }),
  createImageData: (iw, ih) => ({ data: new Uint8ClampedArray(iw * ih * 4) }),
  getImageData: (_x, _y, iw, ih) => ({ data: new Uint8ClampedArray(iw * ih * 4) }),
  putImageData() {},
});
const fakeDoc = {
  createElement: () => {
    const cv = { width: 64, height: 64, getContext: () => makeCtx2d(cv.width, cv.height) };
    return cv;
  },
};
const ctx = vm.createContext({
  THREE: { ...THREE, GLTFLoader: class { load(_u, _ok, _p, err) { queueMicrotask(() => err && err()); } } },
  PI: Math.PI, TAU: Math.PI * 2, BASE_C: { x: 0, z: 75 }, HOST: {}, document: fakeDoc,
  placeTownProps() {}, skinTownBuilding() {},
  Math, Map, Set, Array, Number, Promise, Float32Array, window: {},
});
vm.runInContext(utils + '\n' + models + '\n' + townSrc + '\nthis.TownDistrict = TownDistrict;', ctx);
const maps = ctx.townSurfaceMaps();
assert.ok(maps.wallNorm && maps.wallRough && maps.yardNorm && maps.roadNorm && maps.aoTex,
  '城镇贴图套装应包含墙面/广场/道路法线粗糙度及底部 AO');
assert.equal(ctx.townWallTex(), maps.wallMap, 'townWallTex 保持原接口兼容');

const scene = new THREE.Scene();
const range = { targets: [], enabled: true, _dmgSmoke: { material: { map: new THREE.Texture() } }, splash() {} };
const town = new ctx.TownDistrict(scene, range);
town._build();
const aoMesh = town.group.getObjectByName('town-contact-ao');
assert.ok(aoMesh && aoMesh.isInstancedMesh && aoMesh.count === 10, '10 栋建筑应生成单 Draw Call 的 town-contact-ao InstancedMesh');

const b0 = town.buildings[0];
town.damage(b0, b0.hp0 + 1);
const mHidden = new THREE.Matrix4();
aoMesh.getMatrixAt(0, mHidden);
assert.equal(mHidden.elements[0], 0, '建筑塌方后应同步隐藏对应底部接触 AO');
town.reset();
aoMesh.getMatrixAt(0, mHidden);
assert.ok(mHidden.elements[0] > 1, '城镇 reset 后应恢复建筑底部接触 AO');

const propsSrc = fs.readFileSync('src/app/16-targetprops.js', 'utf8');
assert.ok(propsSrc.includes('town_contact_ao_v1') && propsSrc.includes('vBldWorldY'),
  '换壳建筑材质应按源材质去重克隆并注入底部接触 AO');
const theaterSrc = fs.readFileSync('src/app/31-theater.js', 'utf8');
assert.ok(theaterSrc.includes('vThWorld') && theaterSrc.includes('theater-material-roles-v1'),
  '战区合批材质应保留标识并追加世界骨料与底部接触 AO');
""")


def test_sprint2_pbr_craters_slope_align_and_embers():
    _run_node(r"""
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const THREE = await import('data:text/javascript;base64,' + fs.readFileSync('src/three.module.min.js').toString('base64'));
const weaponsSrc = fs.readFileSync('src/app/65-weapons.js', 'utf8');
const fakeDoc = {
  createElement: () => ({
    width: 128, height: 128,
    getContext: () => ({
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData() {},
      createRadialGradient: () => ({ addColorStop() {} }),
      fillStyle: '', fillRect() {},
    }),
  }),
};
const tex = () => { const t = new THREE.Texture(); t.image = { width: 256, height: 256 }; return t; };
let k = 0;
const ctx = vm.createContext({
  THREE, PI: Math.PI, TAU: Math.PI * 2,
  document: fakeDoc,
  HOST: {},
  scorchTexture: tex,
  rnd: (n = 1) => { k = (k + 0.37) % 1; return n === undefined ? k : k * n; },
  Math, Array, Float32Array, Set, Map, Number,
});
vm.runInContext(weaponsSrc + '\nthis.WeaponRig = WeaponRig;', ctx);
const scene = new THREE.Scene();
// 构造一个 45 度 X 向斜坡：h(x, z) = 10 + x
const slopeRig = Object.assign(Object.create(ctx.WeaponRig.prototype), {
  scene, terrainKey: 'desert', retainImpacts: false,
  _groundH: (x) => 10 + x,
});
slopeRig._initImpactFx();
slopeRig._craterTerr = 'desert';
assert.equal(slopeRig._craters.length, 64, '弹坑池应扩充至 64 槽');
assert.equal(slopeRig._craterEmbers.length, 8, '新鲜弹坑应配置 8 槽余烬池');
assert.ok(slopeRig._craters[0].material.isMeshStandardMaterial && slopeRig._craters[0].material.normalMap,
  '弹坑应使用带凹凸法线图的 PBR MeshStandardMaterial');

slopeRig._crater(5, 2, 3.6, 3);
const crater = slopeRig._craters[0];
assert.equal(crater.visible, true, '命中后弹坑应可见');
const upAfter = new THREE.Vector3(0, 1, 0).applyQuaternion(crater.quaternion);
assert.ok(upAfter.x < -0.65 && upAfter.y > 0.65, '斜坡上的弹坑法线应沿 (-1, 1, 0)/sqrt(2) 贴合坡面');
assert.equal(slopeRig._craterEmbers[0].m.visible, true, '火箭/地狱火弹坑应点亮余烬');

for (let i = 0; i < 12; i++) slopeRig._updateImpactFx(1.0);
assert.equal(slopeRig._craterEmbers[0].m.visible, false, '余烬应在寿命结束后平滑熄灭');

slopeRig.retainImpacts = true;
slopeRig.clearImpacts();
assert.equal(crater.visible, true, '无尽波次 retainImpacts=true 时应保留焦黑弹坑');
slopeRig.retainImpacts = false;
slopeRig.clearImpacts();
assert.equal(crater.visible, false, '重置或新任务 clearImpacts 应清零弹坑');
""")
