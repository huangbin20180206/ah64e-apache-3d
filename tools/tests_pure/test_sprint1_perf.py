# -*- coding: utf-8 -*-
"""Sprint 1 性能地基与门禁提速纯逻辑回归测试。"""
import importlib.util
import os
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _run_node(script: str, is_esm: bool = False):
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


def test_targetprops_instancing_and_three_tier_lod():
    _run_node(r"""
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const THREE = await import('data:text/javascript;base64,' + fs.readFileSync('src/three.module.min.js').toString('base64'));
const utils = fs.readFileSync('src/app/00-utils.js', 'utf8');
const models = fs.readFileSync('src/app/16-targetmodels.js', 'utf8');
const props = fs.readFileSync('src/app/16-targetprops.js', 'utf8');
const mergeHelper = models.slice(models.indexOf('function mergeTargetStatics('), models.indexOf('// ---------- P5-G1 真实残骸'));
const sharedMat = new THREE.MeshStandardMaterial({ color: 0x887766, transparent: true, opacity: 0.9 });
const fakeSrc = new THREE.Group();
fakeSrc.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), sharedMat));
const ctx = vm.createContext({
  THREE, PI: Math.PI, TAU: Math.PI * 2, U2M_INV: 1 / 2.27, Promise, Set, Map, Array, Math, console,
  performance: { now: () => 1000 },
  scorchTexture: () => null,
});
ctx.THREE = { ...THREE, GLTFLoader: class { load(_u, ok) { ok({ scene: fakeSrc }); } } };
vm.runInContext(utils + '\n' + mergeHelper + '\n' + props, ctx);
const parent = new THREE.Group();
ctx.placeProps(parent, [
  ['palm', 0, 0, 0], ['palm', 6, 0, 1], ['palm', 12, 0, 2],
  ['ammo', 0, 0, 0], ['ammo', 4, 0, 0],
]);
await new Promise(r => setTimeout(r, 25));
const batch = parent.getObjectByName('props-static-batch');
assert.ok(batch);
const insts = [];
batch.traverse(o => { if (o.isInstancedMesh) insts.push(o); });
assert.equal(insts.length, 2, '重复椰枣树和弹药箱应各自生成 GPU InstancedMesh');
const palmInst = insts.find(i => !i.userData.isClutter);
const ammoInst = insts.find(i => i.userData.isClutter);
assert.equal(palmInst.count, 3);
assert.equal(ammoInst.count, 2);

parent.userData.updatePropsLOD({ x: 6, z: 0 });
assert.equal(palmInst.visible, true);
assert.equal(palmInst.castShadow, true);
assert.equal(ammoInst.visible, true);

parent.userData.updatePropsLOD({ x: 95, z: 0 });
assert.equal(palmInst.visible, true);
assert.equal(palmInst.castShadow, false, '中距 LOD1 关闭大道具阴影');
assert.equal(ammoInst.visible, false, '中距 LOD1 隐藏细碎杂物');

parent.userData.updatePropsLOD({ x: 180, z: 0 });
assert.equal(palmInst.visible, false, '远距 LOD2 隐藏道具细节');
""", is_esm=True)


def test_town_buildings_three_tier_lod_preserves_collapsed():
    _run_node(r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const src = fs.readFileSync('src/app/16-town.js', 'utf8');
const body = src.slice(src.indexOf('class TownDistrict'), src.lastIndexOf('}') + 1);
const makeMesh = () => ({ isMesh: true, visible: true, castShadow: true, traverse(fn) { fn(this); } });
const bAlive = {
  alive: true, collapsing: 0, x: 0, z: 0, tint: 0xc4b496, _dmgLook: false, _lod: 0,
  skin: makeMesh(), body: { visible: false, castShadow: true }, roof: { visible: false, castShadow: true },
  mat: { color: { hex: 0, setHex(h) { this.hex = h; }, multiplyScalar() {} } },
};
const bDead = {
  alive: false, collapsing: 0, x: 0, z: 0, tint: 0xc4b496, _dmgLook: false, _lod: 0,
  skin: makeMesh(), body: { visible: false, castShadow: true }, roof: { visible: false, castShadow: true },
  mat: { color: { setHex() {}, multiplyScalar() {} } },
};
const ctx = vm.createContext({ Math, Object, Array, THREE: { Vector3: class { constructor(x=0,y=0,z=0){ this.x=x; this.y=y; this.z=z; } } }, TOWN_CENTER: { x: 0, z: 0 } });
vm.runInContext(body + ';this.TownDistrict = TownDistrict;', ctx);
const td = new ctx.TownDistrict({}, {});
td._built = true;
td.buildings = [bAlive, bDead];

td.updateLOD({ x: 0, z: 85 });
assert.equal(bAlive.skin.visible, true);
assert.equal(bAlive.skin.castShadow, false, 'LOD1 隐藏高模楼阴影');

td.updateLOD({ x: 0, z: 150 });
assert.equal(bAlive.skin.visible, false, 'LOD2 隐藏高模楼并切换程序化简模');
assert.equal(bAlive.body.visible, true);
assert.equal(bAlive.roof.visible, true);
assert.equal(bDead.body.visible, false, '已塌建筑不得因 LOD 复活显形');

td.updateLOD({ x: 0, z: 15 });
assert.equal(bAlive.skin.visible, true);
assert.equal(bAlive.skin.castShadow, true);
assert.equal(bAlive.body.visible, false);
""")


def test_narrative_patrol_lod_and_osa_batch():
    _run_node(r"""
const fs = require('node:fs'), assert = require('node:assert/strict');
const nar = fs.readFileSync('src/app/81-narrative.js', 'utf8');
assert.ok(nar.includes("HOST.mergeStatics") && nar.includes("m.name = 'narrative-sam-osa'"), 'SA-8 需合批');
assert.ok(nar.includes("p._glbWrap.visible = nextLod === 0") && nar.includes("d > 58"), '巡逻无人机需具备 58u 距离 LOD');
""")


def test_shader_warmup_restores_hidden_and_keeps_compile_contract():
    _run_node(r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const startJs = fs.readFileSync('src/app/70-start.js', 'utf8');
assert.ok(!startJs.includes('renderer.compileAsync(W.scene, W.camera)'), '不得触发 three r160 缺陷 compileAsync');
const fnStart = startJs.indexOf('async function _warmupHiddenShaders(');
const fnEnd = startJs.indexOf('function queueStartupPaint(');
const seg = startJs.slice(fnStart, fnEnd);
const hDune = { visible: false }, hWater = { visible: false }, vShown = { visible: true }, hPuff = { visible: false }, hDust = { visible: false };
let compiledScenes = 0, seenVisibleInsideCompile = false;
const ctx = vm.createContext({
  performance: { now: () => 42 },
  W: { duneFar: hDune, water: hWater, far: vShown },
  scenery: {},
  rig: { puffs: [{ m: hPuff }], shocks: [], hellfires: [], rockets: [], tracers: [] },
  weather: { dust: hDust },
  HOST: {},
  console,
});
vm.runInContext(seg, ctx);
const mockRenderer = {
  compile(sc) {
    compiledScenes++;
    if (hDune.visible && hWater.visible && hPuff.visible && hDust.visible) seenVisibleInsideCompile = true;
    return { size: 12 };
  }
};
const mockComp = { bright: { scene: {}, cam: {} }, final: { scene: {}, cam: {} } };
void (async () => {
const info = await ctx._warmupHiddenShaders(mockRenderer, {}, {}, mockComp);
assert.equal(seenVisibleInsideCompile, true, '预编译时临时打开隐藏节点以覆盖变体');
assert.equal(hDune.visible, false, '预编译结束后还原隐藏节点');
assert.equal(hWater.visible, false);
assert.equal(hPuff.visible, false);
assert.equal(hDust.visible, false);
assert.equal(vShown.visible, true);
assert.equal(compiledScenes, 3);
assert.equal(info.ran, true);
assert.equal(info.postPasses, 2);
})().catch(error => { console.error(error); process.exitCode = 1; });
""")


def test_drs_scales_resolution_and_preserves_auto_quality():
    _run_node(r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const hudJs = fs.readFileSync('src/app/70-hud.js', 'utf8');
const seg = hudJs.slice(hudJs.indexOf('const _DRS ='), hudJs.indexOf('function _syncThreatHud('));
let resizes = 0;
const S = { app: 'play', quality: 1, _drsScale: 1, _qCool: 0, _qManual: false, _qAutoOff: false };
const HOST = { resize() { resizes++; } };
const ctx = vm.createContext({
  S, HOST, navigator: { webdriver: false },
  UI: () => ({}),
  applyQuality: () => {},
  toast: () => {},
  Float32Array, Math, Number,
});
vm.runInContext(seg, ctx);
// 喂入 25ms 高帧时间（约 40 FPS >= 38 FPS，不触发画质切档但高于 22ms DRS 阈值）
for (let w = 0; w < 4; w++) {
  for (let i = 0; i < 24; i++) ctx._tickRenderFps(0.025);
}
assert.ok(HOST.drs.state().scale < 1.0, 'P95 > 22ms 应触发 DRS 降标量');
assert.ok(HOST.drs.state().scale >= 0.65);
assert.ok(resizes >= 1);
// 喂入大量 10ms 流畅帧 → 恢复 1.0
for (let w = 0; w < 12; w++) {
  for (let i = 0; i < 55; i++) ctx._tickRenderFps(0.010);
}
assert.equal(HOST.drs.state().scale, 1, 'P95 < 17.5ms 稳定后 DRS 应恢复至 1.0');
""")


def test_apply_model_to_target_dedups_cloned_materials_for_batching():
    _run_node(r"""
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const THREE = await import('data:text/javascript;base64,' + fs.readFileSync('src/three.module.min.js').toString('base64'));
const utils = fs.readFileSync('src/app/00-utils.js', 'utf8');
const models = fs.readFileSync('src/app/16-targetmodels.js', 'utf8');
const sharedMat = new THREE.MeshStandardMaterial({ color: 0x556644 });
const fakeModel = new THREE.Group();
for (let i = 0; i < 6; i++) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), sharedMat);
  m.position.x = i * 2;
  fakeModel.add(m);
}
const ctx = vm.createContext({
  THREE, PI: Math.PI, TAU: Math.PI * 2, U2M_INV: 1 / 2.27, DEG: Math.PI / 180,
  rnd: () => 0.5, Set, Map, Array, Math, console, Object, Number,
});
vm.runInContext(utils + '\n' + models, ctx);
const t = { type: 'truck', mdl: null, group: new THREE.Group(), alive: true };
ctx.applyModelToTarget(t, fakeModel);
let meshes = 0, usedMat = null;
t.group.traverse(o => { if (o.isMesh) { meshes++; usedMat = o.material; } });
assert.equal(meshes, 1, '6 个同源材质子网格按材质去重克隆后应合批为 1 个 Draw Call');
assert.notEqual(usedMat, sharedMat, '目标实例材质仍须独立于模型源缓存以防受击串色');
""", is_esm=True)


def test_shard_gate_ports_lpt_and_pinned_playwright():
    spec = importlib.util.spec_from_file_location("shard_gate", ROOT / "tools" / "shard_gate.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert mod.PLAYWRIGHT_PKG == "playwright==1.62.0"
    ports = mod.allocate_ports(8649, 4)
    assert 8651 not in ports, "不得占用 test_gate_harness 保留端口 8651"
    assert len(ports) == 4 and len(set(ports)) == 4
    shards = mod.pack_shards([("a", False), ("b", False), ("c", False), ("d", False)], 2, {"a": 30, "b": 20, "c": 10, "d": 5})
    assert len(shards) == 2 and sum(len(s) for s in shards) == 4
    loads = [sum({"a": 30, "b": 20, "c": 10, "d": 5}[n] for n, _ in s) for s in shards]
    assert max(loads) - min(loads) <= 5
    # 每次普通运行都必须使用唯一目录；续跑需回到该目录，默认续最近一轮。
    import tempfile
    with tempfile.TemporaryDirectory() as tmp:
        p1, r1 = mod.resolve_output_dir(tmp)
        p2, r2 = mod.resolve_output_dir(tmp)
        assert p1 != p2 and r1 != r2
        Path(p1).mkdir(); Path(p2).mkdir()
        Path(p1, 'gate_result.json').write_text('{}', encoding='utf-8')
        Path(p2, 'gate_result.json').write_text('{}', encoding='utf-8')
        # 不依赖文件系统的目录 mtime 精度或 pytest 执行间隔，明确设置顺序。
        # FAT/网络盘等低精度时间戳可能让连续 mkdir/write 得到相同 mtime。
        first_ns = 1_700_000_000_000_000_000
        os.utime(p1, ns=(first_ns, first_ns))
        os.utime(p2, ns=(first_ns + 10_000_000_000, first_ns + 10_000_000_000))
        assert mod.resolve_output_dir(tmp, resume=True) == (p2, r2)
        assert mod.resolve_output_dir(tmp, resume=True, requested_run=r1) == (p1, r1)
