# -*- coding: utf-8 -*-
"""代码复核修复与公开构建加固回归守护。"""
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "src" / "app"


def rd(path):
    return (ROOT / path).read_text(encoding="utf-8")


def test_reset_paths_clear_stale_fire_blocked():
    mission = rd("src/app/70-mission.js")
    rs = mission[mission.index("function resetScenarioState()"):mission.index("HOST.resetScenario = resetScenarioState")]
    assert "rig._fireBlocked = false;" in rs

    uibind = rd("src/app/72-uibind.js")
    rr = uibind[uibind.index("const resetRange = () => {"):uibind.index("UI('btn-reset-targets').onclick = resetRange;")]
    assert "if (rig) rig._fireBlocked = false;" in rr

    notify = uibind[uibind.index("const notifyHfUnavailable = () => {"):uibind.index("UI('btn-hf').onclick")]
    assert "rig.isFireBlocked && rig.isFireBlocked()" in notify


def test_flir_heats_kamikaze_drones():
    bf = rd("src/app/70-battlefield.js")
    nv = bf[bf.index("function _tickNightVision"):bf.index("function _gamepadIntent")]
    assert "nvSrc.enemyVis.kzUnits" in nv and "_flirHeat(u.g, 1.95, seen)" in nv

    no = rd("src/app/70-nightops.js")
    scan = no[no.index("function _flirScan()"):no.index("function _flareInit()")]
    assert "enemyVis.kzUnits" in scan and "_flirHeat(u.g, 1.95, seen)" in scan


def test_runtime_modules_decoupled_from_window_dbg():
    for rel in ("src/app/76-mobile.js", "src/app/77-mobilefire.js", "src/app/78-cinematic.js"):
        src = rd(rel)
        assert "window.__dbg" not in src, rel
        assert "_msIv" not in src and "_mfIv" not in src and "_cineIv" not in src, rel

    cine = rd("src/app/78-cinematic.js")
    assert "HOST.uiReady" in cine

    host = rd("src/app/01-host.js")
    assert "uiReady: false" in host

    uibind = rd("src/app/72-uibind.js")
    assert "HOST.uiReady = true;" in uibind
    assert "!(window.__BUILD_ID && window.__BUILD_ID.public_build)" in uibind
    assert "get mobile() { return HOST.mobileSticks; }" in uibind
    assert "get mobileFire() { return HOST.mobileFire; }" in uibind
    assert "get cinema() { return HOST.cinemaState; }" in uibind


def test_public_build_flag_in_build_mjs():
    bm = rd("build.mjs")
    assert "process.env.APACHE_PUBLIC_BUILD === '1'" in bm
    assert "publicBuild ? `__b.public_build = true; ` : ''" in bm


def test_uncleared_skin_army_removed_and_procedural_skin_deterministic():
    assert not (ROOT / "assets" / "skin_army.jpg").exists()

    def strip_comments(text):
        return "\n".join(line for line in text.splitlines() if not re.match(r"^\s*(//|\*|/\*|<!--)", line))

    for path in [ROOT / "build.mjs", ROOT / "src" / "template.html", *sorted(SRC.glob("*.js"))]:
        cleaned = strip_comments(path.read_text(encoding="utf-8"))
        assert "skin_army.jpg" not in cleaned, path.relative_to(ROOT).as_posix()

    script = r"""
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const utilsSrc = fs.readFileSync('src/app/00-utils.js', 'utf8');
const paintSrc = fs.readFileSync('src/app/06-paint.js', 'utf8');

function createHarness() {
  const ops = [];
  const noiseImages = [];
  const patTransforms = [];
  function makeCanvas() {
    const cv = { width: 0, height: 0, _ctx: null };
    cv._ctx = {
      fillStyle: '', strokeStyle: '', lineWidth: 1,
      globalAlpha: 1, globalCompositeOperation: 'source-over', imageSmoothingEnabled: true,
      save() { ops.push(['save']); },
      restore() { ops.push(['restore']); },
      fillRect(...a) {
        const fs = typeof this.fillStyle === 'string' ? this.fillStyle : (this.fillStyle && this.fillStyle.kind) || typeof this.fillStyle;
        ops.push(['fillRect', fs, ...a]);
      },
      createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; },
      putImageData(img, dx, dy) {
        assert.equal(dx, 0);
        assert.equal(dy, 0);
        noiseImages.push({ width: img.width, height: img.height, data: Array.from(img.data) });
      },
      createPattern(src, rep) {
        assert.equal(rep, 'repeat');
        return {
          kind: `pattern:${src.width}x${src.height}`,
          src,
          setTransform(m) { patTransforms.push([m.a, m.b, m.c, m.d, m.e, m.f]); },
        };
      },
      beginPath() {},
      moveTo(x, y) { ops.push(['m', Math.round(x), Math.round(y)]); },
      lineTo(x, y) { ops.push(['l', Math.round(x), Math.round(y)]); },
      stroke() {},
      fill() {},
      arc(x, y, r) { ops.push(['a', Math.round(x), Math.round(y), Math.round(r)]); },
      createRadialGradient() {
        return { addColorStop(t, c) { ops.push(['stop', t, c]); } };
      },
      drawImage() {},
    };
    cv.getContext = () => cv._ctx;
    return cv;
  }
  const sandbox = {
    Math,
    Uint8ClampedArray,
    Float32Array,
    Uint32Array,
    Array,
    Object,
    Set,
    Map,
    DOMMatrix: function DOMMatrix(arr) {
      this.a = arr[0]; this.b = arr[1]; this.c = arr[2];
      this.d = arr[3]; this.e = arr[4]; this.f = arr[5];
    },
    THREE: { RepeatWrapping: 1000, SRGBColorSpace: 'srgb', CanvasTexture: class {} },
    document: { createElement: tag => { assert.equal(tag, 'canvas'); return makeCanvas(); } },
  };
  vm.createContext(sandbox);
  vm.runInContext(utilsSrc, sandbox, { filename: 'src/app/00-utils.js' });
  vm.runInContext(paintSrc, sandbox, { filename: 'src/app/06-paint.js' });
  return { sandbox, ops, noiseImages, patTransforms };
}

function sampleRnd(sandbox, n = 16) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(vm.runInContext('rnd()', sandbox));
  return out;
}

// 1) 对照组 vs makeArmySkin：调用 makeArmySkin(256) 不得推进全局 _rnd
const ctrl = createHarness();
const afterCtrl = sampleRnd(ctrl.sandbox, 16);

const hA = createHarness();
const cvA = hA.sandbox.makeArmySkin(256);
assert.equal(cvA.width, 256);
assert.equal(cvA.height, 256);
const afterA = sampleRnd(hA.sandbox, 16);
assert.deepEqual(afterA, afterCtrl, 'makeArmySkin 不得推进共享 _rnd（含 fbmInto/noiseCanvas）');

// 2) 全局 _rnd 预推进 100 次后调用 makeArmySkin：输出像素与绘制指令必须完全一致
const hB = createHarness();
sampleRnd(hB.sandbox, 100);
const cvB = hB.sandbox.makeArmySkin(256);
assert.equal(cvB.width, 256);
assert.deepEqual(hB.noiseImages, hA.noiseImages, 'makeArmySkin 噪声像素不得受全局 _rnd 影响');
assert.deepEqual(hB.patTransforms, hA.patTransforms, 'makeArmySkin pattern 变换必须确定性');
assert.deepEqual(hB.ops, hA.ops, 'makeArmySkin 绘制指令必须完全确定性');

// 3) 确认真实 fbmInto -> noiseCanvas 链路被执行（4 个八度：4^2 + 8^2 + 16^2 + 32^2 = 1360 像素且非常量）
assert.equal(hA.noiseImages.length, 4);
let totalPixels = 0;
const uniqueVals = new Set();
for (const img of hA.noiseImages) {
  totalPixels += img.width * img.height;
  for (let i = 0; i < img.data.length; i += 4) uniqueVals.add(img.data[i]);
}
assert.equal(totalPixels, 1360, '期望真实生成 1360 个 fBm 噪声像素');
assert.ok(uniqueVals.size > 32, '真实噪声像素必须具有变化');

// 4) 兼容回归：fbmInto 省略 rand 时必须仍使用默认共享 _rnd
const hDefCtrl = createHarness();
const hDefTest = createHarness();
const targetCv = hDefTest.sandbox.canvas2d(64, 64);
hDefTest.sandbox.fbmInto(targetCv.x, 64, 64, { octaves: 2, base: 4, alpha: 0.2 });
const defAfter = sampleRnd(hDefTest.sandbox, 8);
const ctrlAfter = sampleRnd(hDefCtrl.sandbox, 8);
assert.notDeepEqual(defAfter, ctrlAfter, 'fbmInto 省略 rand 时应保持默认推进全局 _rnd');

console.log(JSON.stringify({ ops: hA.ops.length, octaves: hA.noiseImages.length, totalPixels, uniqueVals: uniqueVals.size }));
"""
    r = subprocess.run(["node", "-e", script], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert r.returncode == 0, r.stdout + r.stderr
    info = json.loads(r.stdout)
    assert info["ops"] > 50 and info["totalPixels"] == 1360


def test_flir_kamikaze_glb_swap_and_restore():
    script = r"""
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

class FakeColor {
  constructor(hex) { this.hex = hex >>> 0; }
  getHex() { return this.hex; }
  setHex(h) { this.hex = h >>> 0; return this; }
  setRGB(r, g, b) {
    const c = v => Math.max(0, Math.min(255, Math.round(v * 255)));
    this.hex = ((c(r) << 16) | (c(g) << 8) | c(b)) >>> 0;
    return this;
  }
}

function makeStdMat(hex, intensity, map = null) {
  return {
    emissive: new FakeColor(hex),
    emissiveIntensity: intensity,
    emissiveMap: map,
    needsUpdate: false,
    userData: {},
  };
}

function makeNode({ isMesh = false, material = null, children = [] } = {}) {
  return {
    isMesh,
    material,
    visible: true,
    children,
    traverse(fn) {
      fn(this);
      for (const ch of this.children) ch.traverse(fn);
    },
  };
}

const sandbox = {
  HOST: { nightVision: null },
  document: {
    getElementById: () => null,
    createElement: () => ({ id: '', textContent: '', width: 0, height: 0, getContext: () => null }),
    head: { appendChild() {} },
    body: { classList: { toggle() {} }, dataset: {} },
  },
  composer: { thermal: 0, thermalPolarity: 0 },
  toast() {},
  Set, Map, WeakMap, Math, Array,
  PI: Math.PI, TAU: Math.PI * 2,
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync('src/app/70-nightops.js', 'utf8'), sandbox, { filename: 'src/app/70-nightops.js' });

const procMat = makeStdMat(0x112233, 0.25, { id: 'proc-map' });
const lampMat = { color: new FakeColor(0xff3020), userData: {} }; // 无 emissive（告警灯 MeshBasicMaterial）
const bodyMesh = makeNode({ isMesh: true, material: procMat });
const lampMesh = makeNode({ isMesh: true, material: lampMat });
const kzGroup = makeNode({ children: [bodyMesh, lampMesh] });

// 阶段 1：程序化机体阶段加热
const seen1 = new Set();
sandbox._flirHeat(kzGroup, 1.95, seen1);
assert.equal(procMat.emissive.getHex(), 0xffffff);
assert.equal(procMat.emissiveIntensity, 1.95);
assert.equal(procMat.emissiveMap, null);
assert.equal(procMat.userData._bk, 0x112233);
assert.equal(lampMat.emissive, undefined, '无 emissive 告警灯材质不得被加热改写');

// 阶段 2：模拟异步 shahed.glb 换壳（隐藏程序化机体 + 追加 GLB 子树）
const glbMatA = makeStdMat(0x000000, 1.0, null);
const glbMatB = makeStdMat(0x445566, 0.4, { id: 'glb-emap' });
const glbRoot = makeNode({
  children: [
    makeNode({ isMesh: true, material: glbMatA }),
    makeNode({ isMesh: true, material: [glbMatA, glbMatB] }),
  ],
});
bodyMesh.visible = false;
kzGroup.children.push(glbRoot);

const seen2 = new Set();
sandbox._flirHeat(kzGroup, 1.95, seen2);
assert.equal(glbMatA.emissive.getHex(), 0xffffff, '换壳后 _flirMaterials 缓存应失效并加热 GLB 材质 A');
assert.equal(glbMatA.emissiveIntensity, 1.95);
assert.equal(glbMatB.emissive.getHex(), 0xffffff, '换壳后多材质槽中的 GLB 材质 B 应被加热');
assert.equal(glbMatB.emissiveIntensity, 1.95);
assert.equal(glbMatB.emissiveMap, null);

// 阶段 3：还原（无人机离开视野/被击落或关闭 FLIR）
sandbox._flirRestore();
assert.equal(procMat.emissive.getHex(), 0x112233);
assert.equal(procMat.emissiveIntensity, 0.25);
assert.deepEqual(procMat.emissiveMap, { id: 'proc-map' });
assert.equal(glbMatA.emissive.getHex(), 0x000000);
assert.equal(glbMatA.emissiveIntensity, 1.0);
assert.equal(glbMatB.emissive.getHex(), 0x445566);
assert.equal(glbMatB.emissiveIntensity, 0.4);
assert.deepEqual(glbMatB.emissiveMap, { id: 'glb-emap' });
assert.equal(vm.runInContext('NIGHT.mats.size', sandbox), 0, '还原后 NIGHT.mats 应完全清空');
console.log(JSON.stringify({ ok: true }));
"""
    r = subprocess.run(["node", "-e", script], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert r.returncode == 0, r.stdout + r.stderr
    assert json.loads(r.stdout)["ok"] is True
