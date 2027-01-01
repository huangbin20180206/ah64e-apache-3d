# -*- coding: utf-8 -*-
"""WP5-A 烟尘粒子池池化纯测（node vm + 真实 three，无浏览器）：
- 112 槽共用 4 个 InstancedMesh（glow/smoke × normal/additive），不再逐粒子建 Mesh/MeshBasicMaterial
- puffs[i].m.visible 契约保留、_puff() 颜色/hdr/tint 语义与旧实现等价
- _syncPuffInstances 把活跃槽折算到实例矩阵/aPuff → count 只数活跃数
- clearTransient 立即把池 count 归零
"""
import json
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
NODE = "node"

DRIVE = r"""
import fs from 'node:fs';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';
const root = process.cwd();
const THREE = await import(pathToFileURL(root + '/src/three.module.min.js').href);
const src = f => fs.readFileSync(root + '/src/app/' + f, 'utf8');
function makeEl() {
  return { style: {}, dataset: {}, hidden: false, textContent: '',
    classList: { toggle() {}, remove() {}, add() {}, contains() { return false; } },
    addEventListener() {}, getBoundingClientRect() { return { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }; } };
}
const elements = new Map();
const c = Object.assign({ THREE, console, Math, innerWidth: 1280, innerHeight: 720,
  window: { devicePixelRatio: 1 }, navigator: {}, setTimeout() { return 0; }, clearTimeout() {},
  addEventListener() {}, getComputedStyle: () => ({ visibility: 'visible' }),
  document: { pointerLockElement: {}, hidden: false, addEventListener() {},
    body: { classList: { contains: () => true } },
    getElementById: id => elements.get(id) || (elements.set(id, makeEl()), elements.get(id)),
    createElement: () => ({ getContext: () => null }) } });
c.performance = { now: () => 0 };
vm.createContext(c);
for (const f of ['00-utils.js', '01-host.js', '05-config.js', '64-weapontex.js', '65-weapons.js'])
  vm.runInContext(src(f), c, { filename: f });
const api = vm.runInContext('({ HOST, WeaponRig })', c);
api.HOST.S = { running: true, time: 0, env: 'day' };
const scene = new THREE.Scene();
const rig = Object.create(api.WeaponRig.prototype);
rig.scene = scene;
rig.glow = new THREE.Texture();
rig.smokeTex = new THREE.Texture();
rig._initPuffPool();

const out = {};
out.puffCount = rig.puffs.length;
out.allHidden = rig.puffs.every(p => p.m.visible === false);
out.pools = rig._puffPools.map(p => ({ isInst: !!p.im.isInstancedMesh, count: p.im.count, visible: p.im.visible }));
// 场景里只有 4 个 InstancedMesh（烟尘），没有逐粒子 Mesh
out.sceneKids = scene.children.length;
out.sceneInst = scene.children.filter(o => o.isInstancedMesh).length;
out.scenePlainMesh = scene.children.filter(o => o.isMesh && !o.isInstancedMesh).length;

// 发射 3 个：普通/lin(add? no)/additive
rig._puff(1, 2, 3, { color: 0x8b949c, s0: 0.2, s1: 0.9, life: 0.5, base: 0.5, rise: 0.4 });
rig._puff(4, 5, 6, { color: 0x221e1a, s0: 0.8, s1: 4.6, life: 3.0, base: 0.85, rise: 1.5, lin: true });
rig._puff(7, 8, 9, { color: 0xffb054, s0: 0.2, s1: 0.5, life: 0.4, base: 0.85, add: true, hdr: 1.8 });
out.visAfterPuff = rig.puffs.filter(p => p.m.visible).length;
out.poolIdx = rig.puffs.slice(0, 3).map(p => (p.lin ? 2 : 0) + (p.add ? 1 : 0));
out.colors = rig.puffs.slice(0, 3).map(p => [p.cr, p.cg, p.cb]);
// additive+hdr：色分量 = hex 线性值 × 1.8
const t = new THREE.Color(0xffb054); t.multiplyScalar(1.8);
out.addColorOk = Math.abs(rig.puffs[2].cr - t.r) < 1e-6 && Math.abs(rig.puffs[2].cg - t.g) < 1e-6 && Math.abs(rig.puffs[2].cb - t.b) < 1e-6;
// 非 additive：乘 SMOKE_TINT.day=[1,1,1]（day 即不乘）
const d = new THREE.Color(0x8b949c);
out.dayColorOk = Math.abs(rig.puffs[0].cr - d.r) < 1e-6 && Math.abs(rig.puffs[0].cg - d.g) < 1e-6 && Math.abs(rig.puffs[0].cb - d.b) < 1e-6;

// update 走一帧：_syncPuffInstances 应把 3 个粒子分配到 3 个池（普通1、smoke1、additive1）
const cam = { quaternion: new THREE.Quaternion(), position: new THREE.Vector3() };
rig.puffs[0].alpha = 0.5; rig.puffs[1].alpha = 0.6; rig.puffs[2].alpha = 0.7;
rig._syncPuffInstances(cam);
out.counts = rig._puffPools.map(p => p.im.count);
out.vis = rig._puffPools.map(p => p.im.visible);
out.alpha0 = rig._puffPools[0].aPuff.array[0];
out.alpha3 = rig._puffPools[3].aPuff.array[0];
out.hasColorAttr = !!rig._puffPools[0].im.instanceColor;

// clearTransient：立即清空
rig.tracers = []; rig.ricochetTracers = []; rig.flashes = []; rig.rockets = []; rig.frags = [];
rig.shocks = []; rig.flying = []; rig._craters = []; rig._craterEmbers = []; rig.persistent = null;
rig._terrainGunOutcomeTimes = null;
rig.clearTransient();
out.afterClear = rig._puffPools.map(p => p.im.count);
out.afterClearVis = rig.puffs.filter(p => p.m.visible).length;

console.log(JSON.stringify(out));
"""


def run_drive():
    r = subprocess.run([NODE, "--input-type=module", "-e", DRIVE], capture_output=True, text=True,
                       timeout=60, encoding="utf-8", errors="replace")
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_puff_pool_is_instanced_and_contract_kept():
    out = run_drive()
    assert out["puffCount"] == 112 and out["allHidden"], out
    assert out["sceneInst"] == 4 and out["scenePlainMesh"] == 0, out
    assert all(p["isInst"] and p["count"] == 0 and p["visible"] is False for p in out["pools"]), out["pools"]


def test_puff_spawn_pool_mapping_and_color_math():
    out = run_drive()
    assert out["visAfterPuff"] == 3, out
    assert out["poolIdx"] == [0, 2, 1], out["poolIdx"]
    assert out["addColorOk"] and out["dayColorOk"], out


def test_sync_assigns_counts_and_alphas():
    out = run_drive()
    assert sum(out["counts"]) >= 1 and out["counts"][0] == 1, out["counts"]
    assert out["hasColorAttr"] is True, out
    assert out["alpha0"] == 0.5, out


def test_clear_transient_zeroes_pools():
    out = run_drive()
    assert out["afterClear"] == [0, 0, 0, 0] and out["afterClearVis"] == 0, out


def test_no_per_particle_material_creation_in_source():
    src = (HERE / ".." / ".." / "src" / "app" / "65-weapons.js").read_text(encoding="utf-8")
    seg = src[src.index("_initPuffPool() {"): src.index("_puff(x, y, z, opt) {")]
    assert "InstancedMesh" in seg
    assert "for (let i = 0; i < 112; i++)" not in seg
    assert "new THREE.Mesh(pg, new THREE.MeshBasicMaterial" not in seg
