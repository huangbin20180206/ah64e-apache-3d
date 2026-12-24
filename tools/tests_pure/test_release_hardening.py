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
let globalRndCalls = 0;
function makeMockCtx(ops) {
  const grad = () => ({ addColorStop(t, c) { ops.push(['stop', t, c]); } });
  return {
    fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, globalCompositeOperation: 'source-over',
    fillRect(...a) { ops.push(['fillRect', this.fillStyle, ...a]); },
    beginPath() {}, moveTo(x, y) { ops.push(['m', Math.round(x), Math.round(y)]); },
    lineTo(x, y) { ops.push(['l', Math.round(x), Math.round(y)]); },
    stroke() {}, fill() {}, arc(x, y, r) { ops.push(['a', Math.round(x), Math.round(y), Math.round(r)]); },
    createRadialGradient() { return grad(); },
    drawImage() {},
  };
}
function runOnce() {
  const ops = [];
  const ctx2d = makeMockCtx(ops);
  const canvas = { width: 0, height: 0, getContext: () => ctx2d };
  const sandbox = {
    Math, TAU: Math.PI * 2,
    rnd: () => { globalRndCalls++; return 0.5; },
    mulberry32: seed => {
      let s = seed >>> 0;
      return () => {
        s = (s + 0x6D2B79F5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    },
    canvas2d: (w, h = w) => { canvas.width = w; canvas.height = h; return { c: canvas, x: ctx2d }; },
    fbmInto: () => { ops.push(['fbm']); },
    noiseCanvas: () => canvas,
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('src/app/06-paint.js', 'utf8'), sandbox);
  const out = sandbox.makeArmySkin(256);
  assert.equal(out.width, 256);
  assert.equal(out.height, 256);
  return ops;
}
const a = runOnce();
const b = runOnce();
assert.equal(globalRndCalls, 0, 'makeArmySkin 不得消耗全局 rnd()');
assert.deepEqual(a, b, 'makeArmySkin 必须完全确定性');
console.log(JSON.stringify({ ops: a.length }));
"""
    r = subprocess.run(["node", "-e", script], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert r.returncode == 0, r.stdout + r.stderr
    assert json.loads(r.stdout)["ops"] > 50
