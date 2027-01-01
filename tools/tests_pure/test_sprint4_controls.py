# -*- coding: utf-8 -*-
"""Sprint 4 操控全面升级纯逻辑回归（无浏览器）：
1) 街机快飞准星智能吸附（49-assist.js aimAssist）与拟真模式零影响；
2) 径向轮盘扇区数学 radialPick / RADIAL_ITEMS；
3) 手柄 Dual-Rumble 强弱频档位（95-gamepad.js）；
4) 源码契约：默认关闭持久化、reduced-motion 尊重、陀螺仪显式授权降级、震动总开关。
"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _run_node(script: str):
    res = subprocess.run(["node", "-e", script], cwd=ROOT, capture_output=True,
                         text=True, encoding="utf-8", timeout=30)
    assert res.returncode == 0, res.stdout + res.stderr


def test_aim_assist_bounded_and_disabled_noop():
    _run_node(r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const src = fs.readFileSync('src/app/49-assist.js', 'utf8');
const ctx = vm.createContext({ Math });
vm.runInContext(src + '\nthis.aimAssist=aimAssist;this.radialPick=radialPick;this.ASSIST_CFG=ASSIST_CFG;this.RADIAL_ITEMS=RADIAL_ITEMS;this.arcadeFlyDefaults=arcadeFlyDefaults;', ctx);
const from = { x: 0, y: 0, z: 0 };
const dir = { x: 0, y: 0, z: 1 };
const out = { x: 0, y: 0, z: 0 };
// 1) 拟真模式：原样输出，绝不吸附
let r = ctx.aimAssist(from, dir, { x: 0, y: 0.02, z: 10 }, false, out);
assert.equal(r.applied, false);
assert.equal(out.z, 1); assert.equal(out.y, 0);
// 2) 街机模式：小角度内有偏转，但永不超过 MAX_DEG 硬上限
r = ctx.aimAssist(from, dir, { x: 0.03, y: 0, z: 100 }, true, out);
assert.equal(r.applied, true);
assert.ok(r.turnDeg <= ctx.ASSIST_CFG.MAX_DEG + 1e-9, '单次偏转不得超过 MAX_DEG');
assert.ok(out.z > 0.999 && out.x > 0, '应向目标方向偏转');
// 3) 窗外目标不吸附
r = ctx.aimAssist(from, dir, { x: 50, y: 0, z: 10 }, true, out);
assert.equal(r.applied, false);
// 4) 超距目标不吸附
r = ctx.aimAssist(from, dir, { x: 0, y: 0, z: ctx.ASSIST_CFG.MAX_RANGE + 5 }, true, out);
assert.equal(r.applied, false);
// 5) 距离衰减：同样角度，远处强度更低
const near = ctx.aimAssist(from, dir, { x: 0.5, y: 0, z: 10 }, true, out);
const far = ctx.aimAssist(from, dir, { x: 5, y: 0, z: 120 }, true, out);
assert.ok(near.strength > far.strength, '同夹角近处吸附强度应更高');
// 6) 默认关闭
assert.equal(ctx.arcadeFlyDefaults().on, false);
""")


def test_radial_pick():
    _run_node(r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const src = fs.readFileSync('src/app/49-assist.js', 'utf8');
const ctx = vm.createContext({ Math });
vm.runInContext(src + '\nthis.radialPick=radialPick;this.RADIAL_ITEMS=RADIAL_ITEMS;', ctx);
const n = ctx.RADIAL_ITEMS.length;
assert.equal(n, 9);
// 正上 → 0（机炮），右上 → 2 附近，正下 → 4
assert.equal(ctx.radialPick(0, -80, n).index, 0);
assert.equal(ctx.radialPick(80, 0, n).index, 2);
assert.equal(ctx.radialPick(30, 80, n).index, 4);
// 左上 45° 应落在 8 号附近（315° 扇区）
assert.ok([8, 0].includes(ctx.radialPick(-60, -60, n).index));
// 中心死区由调用方处理，纯函数对 (0,0) 返回 -1
assert.equal(ctx.radialPick(0, 0, n).index, -1);
// 扇区 id 覆盖：武器 3 + 夜视 4 + 机位 2
const groups = ctx.RADIAL_ITEMS.reduce((m, it) => { m[it.group] = (m[it.group] || 0) + 1; return m; }, {});
assert.deepEqual(groups, { weapon: 3, nv: 4, view: 2 });
""")


def test_gamepad_dual_rumble_profiles():
    _run_node(r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const HOST = {};
const ctx = vm.createContext({ HOST, Math, Number, Object });
vm.runInContext(fs.readFileSync('src/app/94-gamepad-core.js', 'utf8') + '\n' + fs.readFileSync('src/app/95-gamepad.js', 'utf8'), ctx);
const calls = [];
const g = HOST.makeGamepad({ playEffect: (type, p) => { calls.push({ type, strong: p.strongMagnitude, weak: p.weakMagnitude, duration: p.duration }); return true; } });
// 机炮：弱高频主导（weak > strong）
assert.equal(g.rumble(0.5, 45, 'gun'), true);
let c = calls[calls.length - 1];
assert.ok(c.type === 'dual-rumble' && c.weak > c.strong, '机炮应为弱高频主导');
// 中弹/爆炸：强低频主导（strong > weak）
g.rumble(1.0, 220, 'hit');
const hit = calls[calls.length - 1];
assert.ok(hit.strong > hit.weak, '中弹应为强低频主导');
g.rumble(1.0, 180, 'explosion');
const ex = calls[calls.length - 1];
assert.ok(ex.strong >= hit.strong && ex.strong > ex.weak, '爆炸强低频应不低于中弹');
// 旧签名（无 profile）：强弱同值，向后兼容
g.rumble(0.7, 100);
const legacy = calls[calls.length - 1];
assert.equal(legacy.strong, legacy.weak);
// 非法输入不抛错
assert.equal(g.rumble(NaN, NaN, 'unknown'), true);
""")


def test_sprint4_source_contracts():
    app = ROOT / "src" / "app"
    read = lambda n: (app / n).read_text(encoding="utf-8")
    tpl = (ROOT / "src" / "template.html").read_text(encoding="utf-8")
    # 街机快飞：默认关闭 + localStorage 持久化 + 开关控件
    s = read("70-app.js")
    assert "arcadeFly: false" in s and "padRumble: true" in s and "gyroAim: false" in s
    u = read("72-uibind.js")
    assert "ah64_arcade_fly" in u and "ah64_pad_rumble" in u
    assert 'id="chk-arcade"' in tpl and 'id="chk-padrumble"' in tpl and 'id="chk-gyro"' in tpl
    # 街机快飞一键起飞分支
    assert "if (S.arcadeFly) {" in u and "S._autoTO = true;" in u
    # 吸附接入三条武器路径（机炮/火箭/地狱火），且带 typeof 守卫
    w = read("65-weapons.js")
    assert "typeof aimAssist !== 'function'" in w
    assert w.count("this._arcadeAimAssist(") >= 3
    # 径向轮盘：动态挂载 DOM（不写模板 id）+ Backquote 键 + 慢动作尊重 reduced-motion
    wh = read("73-wheel.js")
    assert "wheelEl.id = 'radial-wheel'" in wh
    assert "Backquote" in wh and "requestPermission" in wh
    assert "radial-wheel" not in tpl, '轮盘 DOM 应动态挂载，避免触碰模板 id 契约'
    lp = read("70-loop.js")
    assert "S._radialOpen && KC.allow && !S._reducedMotion" in lp
    # 陀螺仪：显式授权失败静默降级（不抛错、回弹关闭）
    assert "requestGyroAim" in wh and "S.gyroAim = false" in wh
    fp = read("46-fpview.js")
    assert "HOST.gyroState" in fp and "HOST.S.gyroAim" in fp
    # Dual-Rumble：统一经 gamepad.rumble 出口，设置可关
    st = read("70-start.js")
    assert "S.padRumble === false" in st or "S.padRumble !== false" in st
    assert "gamepad.rumble(" in st
    # 移动端拇指热区（伪元素扩命中区）——A6：样式迁入 product.css 静态表
    prod_css = (ROOT / "src" / "styles" / "product.css").read_text(encoding="utf-8")
    assert "::after" in wh or ("#mstick-l::after" in prod_css and "#fp-touch button::after" in prod_css)
