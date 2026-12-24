// WeaponRig 火控门控真实运行期回归：不创建渲染器，直接执行 01-host.js 与 65-weapons.js 的原型方法。
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '../..');

function makeVec(x = 0, y = 0, z = 0) {
  return {
    x, y, z,
    set(nx, ny, nz) { this.x = nx; this.y = ny; this.z = nz; return this; },
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; },
    clone() { return makeVec(this.x, this.y, this.z); },
    sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; },
    add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; },
    multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; },
    normalize() {
      const l = Math.hypot(this.x, this.y, this.z) || 1;
      this.x /= l; this.y /= l; this.z /= l;
      return this;
    },
    length() { return Math.hypot(this.x, this.y, this.z); },
    dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; },
    lerp(v, a) {
      this.x += (v.x - this.x) * a;
      this.y += (v.y - this.y) * a;
      this.z += (v.z - this.z) * a;
      return this;
    },
    applyQuaternion() { return this; },
  };
}

function makeRig(ctx, withHost) {
  const rig = Object.create(ctx.WeaponRig.prototype);
  rig._triggers = withHost ? ctx.HOST.makeHeldInputs(['gun', 'rocket']) : {
    state: { gun: false, rocket: false },
    set(s, k, v) { this.state[k] = !!v; },
    clearKey(k) { this.state[k] = false; },
  };
  rig._fireBlocked = false;
  rig.gunAmmo = 20;
  rig.rocketAmmo = 8;
  rig.hfAmmo = 2;
  rig._gt = 0;
  rig._rkT = 0;
  rig._rkSide = 0;
  rig._hfIdx = 0;
  rig._jam = false;
  rig._hfOff = false;
  rig._kick = 0;
  rig.launched = new Set();
  rig.hfList = [
    { visible: true, updateWorldMatrix() {} },
    { visible: true, updateWorldMatrix() {} },
  ];
  rig.barrel = { visible: true, position: { z: 0 } };
  rig.pod = { visible: true };
  rig.muzzle = makeVec(0, 0, 1);
  rig.rkMuzzles = [makeVec(-1, 0, 0), makeVec(1, 0, 0)];
  rig.rockets = [{ g: { visible: false, position: makeVec(), rotation: { z: 0 }, quaternion: { setFromUnitVectors() {} } }, dir: makeVec(), vel: 0, life: 0, spin: 0, smoke: 0 }];
  rig.flying = [];
  rig.tracers = [];
  rig.flashes = [];
  rig.puffs = [];
  rig.frags = [];
  rig.shocks = [];
  rig.ricochetTracers = [];
  rig.toasts = [];
  rig.shots = [];
  rig.apache = {
    root: {
      position: makeVec(0, 14, 0),
      quaternion: {},
      updateMatrixWorld() {},
      localToWorld(v) { return v; },
    },
  };
  rig.scene = { add() {}, remove() {} };
  rig.onToast = msg => rig.toasts.push(msg);
  rig.onShot = kind => rig.shots.push(kind);
  rig.onSfx = () => {};
  rig.onAmmo = () => {};
  rig._updateRicochetTracers = () => {};
  rig._updateImpactFx = () => {};
  rig._aimForward = out => out.set(0, 0, 1);
  rig._arcadeAimAssist = () => {};
  rig._groundH = () => 0;
  rig._clearTerrainSight = () => true;
  rig._terrainAdvanceBlocked = () => false;
  rig._carrierBoost = () => 0;
  rig._tracer = () => {};
  rig._flash = () => {};
  rig._ejectShell = () => {};
  rig._puff = () => {};
  return rig;
}

function makeCtx(withHost = true) {
  const ctx = vm.createContext({
    document: {},
    addEventListener() {},
    setTimeout,
    clearTimeout,
    Math,
    PI: Math.PI,
    TAU: Math.PI * 2,
    G_U: 4.32,
    GUN: { AMMO: 1200, RPM: 625 },
    ROCKET: { AMMO: 38, V0: 20, VMAX: 160, ACC: 127, RIPPLE_SEC: 0.14 },
    HF_FWD: makeVec(0, 0, 1),
    _W_MZL: makeVec(),
    _W_DIR: makeVec(),
    _W_AIM: makeVec(),
    _W_TO: makeVec(),
    rnd: (a, b) => (b === undefined ? (a === undefined ? 0.5 : a * 0.5) : (a + b) * 0.5),
    THREE: {
      Vector3: function (x = 0, y = 0, z = 0) { return makeVec(x, y, z); },
      Box3: function () {
        this.setFromObject = () => this;
        this.getCenter = out => out.set(0, 14, 1);
      },
      Group: function () { return { add() {}, position: makeVec(), rotation: {}, quaternion: { setFromUnitVectors() {} } }; },
      Mesh: function () { return { position: makeVec(), rotation: {}, scale: { set() {} } }; },
      CylinderGeometry: function () { return { rotateX() {} }; },
      ConeGeometry: function () { return { rotateX() {} }; },
      MeshStandardMaterial: function () { return {}; },
      MeshBasicMaterial: function () { return {}; },
      Quaternion: function () { return {}; },
    },
  });
  if (withHost) {
    vm.runInContext(fs.readFileSync(path.join(root, 'src/app/01-host.js'), 'utf8') + '\nthis.HOST = HOST;', ctx);
  }
  vm.runInContext(fs.readFileSync(path.join(root, 'src/app/65-weapons.js'), 'utf8') + '\nthis.WeaponRig = WeaponRig;', ctx);
  return ctx;
}

// 1. briefing 与 frozen：拦截直接发射和连发，不扣弹、不生成弹体、不弹缺弹提示，并保留 held-input
{
  const ctx = makeCtx(true);
  const rig = makeRig(ctx, true);
  // 仅保留与本测试相关的 update 前半段：把发射后粒子/弹道循环依赖隔离为最小 mock
  rig.update(0.016, { quaternion: {} }, 0, 1); // 预热

  for (const mission of [{ phase: 'briefing', frozen: false }, { phase: 'done', frozen: true }]) {
    ctx.HOST.S = { _mission: mission };
    rig.setTrigger('keyboard', 'gun', true);
    rig.setTrigger('touch', 'rocket', true);
    rig._fireBlocked = true;

    const g0 = rig.gunAmmo, r0 = rig.rocketAmmo, h0 = rig.hfAmmo, l0 = rig.launched.size;
    assert.equal(rig.isFireBlocked(), true);
    assert.equal(rig.shoot(), false);
    assert.equal(rig.launchRocket(), false);
    assert.equal(rig.launchHf(), false);
    rig.update(0.2, { quaternion: {} }, 1, 1);

    assert.equal(rig.gunAmmo, g0, '门控期间不得扣机炮弹药');
    assert.equal(rig.rocketAmmo, r0, '门控期间不得扣火箭弹药');
    assert.equal(rig.hfAmmo, h0, '门控期间不得扣地狱火');
    assert.equal(rig.launched.size, l0, '门控期间不得标记已发射地狱火');
    assert.equal(rig.toasts.length, 0, '门控期间不得弹缺弹 toast');
    assert.equal(rig.gunOn, true, '门控期间不得吞掉机炮 held-input');
    assert.equal(rig.rocketOn, true, '门控期间不得吞掉火箭 held-input');
  }

  // 2. 真实 beginMission 语义：切到 active 并清 _fireBlocked 后，按保留的 held-input 立即开火
  ctx.HOST.S = { _mission: { phase: 'active', frozen: false } };
  rig._fireBlocked = false;
  assert.equal(rig.isFireBlocked(), false);
  const g1 = rig.gunAmmo, r1 = rig.rocketAmmo, h1 = rig.hfAmmo;
  rig.update(0.02, { quaternion: {} }, 2, 1);
  assert.ok(rig.gunAmmo < g1, '解除门控后保留的机炮 held-input 应立即发射');
  assert.ok(rig.rocketAmmo < r1, '解除门控后保留的火箭 held-input 应立即发射');
  // launchHf 在无渲染器环境下会在构造弹体模型处停下；此处只验证通过门控并完成扣弹与挂架标记
  let hfErr = null;
  try { rig.launchHf(); } catch (e) { hfErr = e; }
  assert.equal(rig.hfAmmo, h1 - 1, '解除门控后地狱火应通过门控并扣弹' + (hfErr ? ' (' + hfErr.message + ')' : ''));
  assert.equal(rig.launched.size, 1, '解除门控后地狱火挂架应记录已发射');

  // 3. S._mission === null 但 _fireBlocked === true（未清残留闩锁）：四条路径（含 launchHf）均被拦截
  ctx.HOST.S = { _mission: null };
  rig._fireBlocked = true;
  const g2 = rig.gunAmmo, r2 = rig.rocketAmmo, h2 = rig.hfAmmo, l2 = rig.launched.size;
  assert.equal(rig.isFireBlocked(), true);
  assert.equal(rig.shoot(), false);
  assert.equal(rig.launchRocket(), false);
  assert.equal(rig.launchHf(), false);
  rig.update(0.05, { quaternion: {} }, 3, 1);
  assert.equal(rig.gunAmmo, g2);
  assert.equal(rig.rocketAmmo, r2);
  assert.equal(rig.hfAmmo, h2);
  assert.equal(rig.launched.size, l2);

  // 清除 _fireBlocked = false（对应 resetScenarioState / resetRange）后同帧恢复
  rig._fireBlocked = false;
  assert.equal(rig.isFireBlocked(), false);
  assert.notEqual(rig.shoot(), false);
  assert.ok(rig.gunAmmo < g2, '清零残留闩锁后机炮应立即恢复');
}

// 4. HOST 未定义时 isFireBlocked 与 launchHf 不抛 ReferenceError
{
  const ctx = makeCtx(false);
  const rig = makeRig(ctx, false);
  assert.equal(rig.isFireBlocked(), false);
  rig._fireBlocked = true;
  assert.equal(rig.isFireBlocked(), true);
  assert.equal(rig.launchHf(), false);
}

console.log('WeaponRig 火控门控运行期回归通过');
