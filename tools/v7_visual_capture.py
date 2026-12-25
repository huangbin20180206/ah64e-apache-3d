# -*- coding: utf-8 -*-
"""v7 画质人工验收（TEST-manual V1–V6）一键取证截图。

用法（仓库根目录；先 node build.mjs 生成 dist）：
    python tools/v7_visual_capture.py --out v7-shots
    python tools/v7_visual_capture.py --out v7-shots --only V2,V5 --width 1920 --height 1080
    python tools/v7_visual_capture.py --url http://localhost:8642 --out v7-shots   # 复用已启动的服务

脚本自己起 tools/serve_dist.py（记录 PID，结束时按 PID 关闭；不做任何按名杀进程），
按预设把场地/环境/天气/机位摆好，逐张截图到 --out，并写 shots.json（每张图的环境、天气、
机位、机体高度、离地高度、渲染器字符串与当时的关键状态），供 Kyle 对照 TEST-manual 逐项判定。

注意：
  * 只摆场景、不判定画质——V1–V6 的“好不好看”仍由人眼判；本脚本把“去哪里、什么时间、什么角度”
    固定下来，保证 GPU 机与旧截图可逐张对比。
  * Windows 下浏览器参数沿用 tools/tests/pw_harness.browser_args()（无头 + D3D11 硬件）；
    Linux 沙箱会回落 SwiftShader 软件渲染——此时只验证脚本能跑通、构图正确，帧率与抗锯齿不作结论。
  * 帧动画类问题（远处闪烁、雨丝随视角消失、阴影跳层）截图只能看静帧，必要时加 --burst 3 每个预设连拍。
"""
import argparse
import json
import math
import os
import socket
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools' / 'tests'))
import pw_harness as H  # noqa: E402

READY = "() => !!(window.__dbg && __dbg.apache && __dbg.HOST && __dbg.step && __dbg.orbit && __dbg.weather && __dbg.enemyAir)"
GROUPS = ('V1', 'V2', 'V3', 'V4', 'V5', 'V6')


# ---------------------------------------------------------------- 基础动作
CLEAN_CSS = '#panel,#views,#guide,#toast,#btn-views,#mission,#sortie-nav{visibility:hidden!important}'


def pin_quality(pg, q):
    """固定画质档并关闭自动降档（软件渲染/低帧率下自动画质会掉到“低”，阴影与细节随之变化，不利于对比）。"""
    if not q or q == 'auto':
        return
    pg.evaluate("""(q) => { const s = document.getElementById('sel-quality'), a = document.getElementById('chk-qauto');
      if (a && a.checked) { a.checked = false; a.dispatchEvent(new Event('change', { bubbles: true })); }
      if (s) { s.value = q; s.dispatchEvent(new Event('change', { bubbles: true })); }
      __dbg.S._qManual = true; }""", q)


def wait_ready(pg, clean=True):
    pg.wait_for_function(READY, timeout=120000)
    if clean:   # 只隐藏遮挡画面的侧栏/机位条/提示条，顶栏与雷达保留以便核对环境与读数
        pg.add_style_tag(content=CLEAN_CSS)
    pg.evaluate("""() => { const b = document.querySelector('#hint-close'); if (b) b.click();
      if (__dbg.audio) __dbg.audio.enabled = false; __dbg.S._guide = 0; __dbg.S._train = 0;
      if (document.activeElement) document.activeElement.blur(); }""")


def raf(pg, n=2):
    pg.evaluate("(n) => new Promise(r => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); })", n)


def click_row(pg, row, attr, value):
    ok = pg.evaluate("""(a) => { const e = document.querySelector('#' + a.row + ' [data-' + a.attr + '="' + a.value + '"]');
      if (!e) return false; e.click(); return true; }""", {'row': row, 'attr': attr, 'value': value})
    if not ok:
        print('WARN 找不到 #%s [data-%s=%s]' % (row, attr, value), flush=True)
    return ok


def hover(pg, x, z, agl, yaw=0.0):
    """直接把机体摆到 (x,z) 离地 agl 的悬停态（软件渲染下真实起旋/起飞太慢）。"""
    pg.evaluate("""(a) => { const F = __dbg.FLY, S = __dbg.S;
      const g = __dbg.HOST.groundHeightAt ? __dbg.HOST.groundHeightAt(a.x, a.z) : 0;
      S.running = true; S.spin = 1; F.state = 'hover'; F.x = a.x; F.z = a.z; F.yaw = a.yaw;
      F.alt = g + a.agl; F.userAlt = F.alt; F.pitch = 0; F.roll = 0; F.comp = 0; S._alt = F.alt; }""",
                {'x': x, 'z': z, 'agl': agl, 'yaw': yaw})


def camera(pg, target, theta, phi, dist):
    """直接设定环绕相机（放宽极角上限以便仰视），不走缓动。"""
    pg.evaluate("""(a) => { const o = __dbg.orbit; o.fly = null; o.auto = false;
      o.minPhi = Math.min(o.minPhi, 0.05); o.maxPhi = Math.max(o.maxPhi, 2.6);
      o.tTarget.set(a.t[0], a.t[1], a.t[2]); o.target.copy(o.tTarget);
      o.tTheta = o.theta = a.theta; o.tPhi = o.phi = a.phi; o.tDist = o.dist = a.dist; }""",
                {'t': list(target), 'theta': theta, 'phi': phi, 'dist': dist})


def heli_target(pg, dy=0.0):
    p = pg.evaluate("() => { const p = __dbg.apache.root.position; return [p.x, p.y, p.z]; }")
    return (p[0], p[1] + dy, p[2])


def shadow_target(pg):
    """机体与其地面阴影连线的中点（按主光方向投影到当地地面），让高空构图同时框住机体和阴影。"""
    return tuple(pg.evaluate("""() => { const W = __dbg.W, p = __dbg.apache.root.position;
      const d = W.sun.position.clone().sub(W.sun.target.position).normalize();
      const g = __dbg.HOST.groundHeightAt(p.x, p.z), k = d.y > 0.05 ? (p.y - g) / d.y : 0;
      const sx = p.x - d.x * k, sz = p.z - d.z * k;
      return [(p.x + sx) / 2, (p.y + __dbg.HOST.groundHeightAt(sx, sz)) / 2, (p.z + sz) / 2]; }"""))


def settle(pg, sec=0.6):
    """同步推进游戏时间让天气/阴影/水面等缓变量到位，再让真实 rAF 渲染两帧。"""
    if sec > 0:
        H.step(pg, sec)
    raf(pg, 2)


STATE = """() => { const B = __dbg, F = B.FLY, o = B.orbit, c = B.W.camera;
  const gl = B.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
  const ws = B.weather && B.weather.state ? B.weather.state() : null;
  const g = B.HOST.groundHeightAt ? B.HOST.groundHeightAt(F.x, F.z) : 0;
  return { env: B.S.env, terrain: B.W.terrainKey, weather: ws && (ws.kind || ws.mode || ws.type || null), weatherState: ws,
    quality: B.S.quality, level: B.mission && B.mission.levelId || null,
    fly: { x: +F.x.toFixed(2), z: +F.z.toFixed(2), alt: +F.alt.toFixed(2), agl: +(F.alt - g).toFixed(2), yaw: +F.yaw.toFixed(3) },
    orbit: { target: o.target.toArray().map(v => +v.toFixed(2)), theta: +o.theta.toFixed(3), phi: +o.phi.toFixed(3), dist: +o.dist.toFixed(2) },
    cameraPos: c.position.toArray().map(v => +v.toFixed(2)), fov: c.fov,
    renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    viewport: [innerWidth, innerHeight] }; }"""


class Shooter:
    def __init__(self, out, burst, quality_jpeg):
        self.out = Path(out)
        self.out.mkdir(parents=True, exist_ok=True)
        self.burst = max(1, burst)
        self.q = quality_jpeg
        self.records = []

    def shot(self, pg, item, name, note, extra=None):
        files = []
        for k in range(self.burst):
            fn = '%s_%s%s.jpg' % (item, name, '' if self.burst == 1 else '_%d' % (k + 1))
            if k:
                raf(pg, 3)
            pg.screenshot(path=str(self.out / fn), type='jpeg', quality=self.q)
            files.append(fn)
        rec = {'item': item, 'name': name, 'files': files, 'check': note, 'state': pg.evaluate(STATE),
               'time': datetime.now(timezone.utc).isoformat(timespec='seconds')}
        if extra:
            rec['extra'] = extra
        self.records.append(rec)
        print('SHOT', item, name, files[0], rec['state']['env'], rec['state']['terrain'], flush=True)


# ---------------------------------------------------------------- 预设
def v1_lake(pg, S):
    click_row(pg, 'terrain-row', 'terrain', 'water')
    for env, tag in (('day', 'noon'), ('dusk', 'dusk')):
        click_row(pg, 'env-row', 'env', env)
        hover(pg, 0, 0, 4)
        settle(pg, 1.0)
        camera(pg, heli_target(pg, -2), 0.85, 1.42, 22)
        settle(pg, 0.3)
        S.shot(pg, 'V1', 'lake_%s_near' % tag, '低空悬停：波浪明暗随浪起伏；浮台周围无规整同心亮环')
        camera(pg, heli_target(pg, -2), 2.2, 1.36, 70)
        settle(pg, 0.3)
        S.shot(pg, 'V1', 'lake_%s_far' % tag, '远处水面不闪烁（建议 --burst 3 对比连拍）')


def v2_dune(pg, S):
    click_row(pg, 'terrain-row', 'terrain', 'desert')
    click_row(pg, 'env-row', 'env', 'day')
    hover(pg, 0, -18, 6)
    settle(pg, 1.0)
    # 外缘剖面：沿 −Z、−X 两个方位（基地扇区 +Z 为平地），切向侧视 + 由外向内两种构图
    presets = [
        ('negz_tangent', (0, 2, -44), math.pi / 2, 1.50, 34),
        ('negz_outside', (0, 2, -46), math.pi, 1.47, 36),
        ('negx_tangent', (-44, 2, 0), 0.0, 1.50, 34),
        ('negx_outside', (-46, 2, 0), -math.pi / 2, 1.47, 36),
    ]
    for name, target, theta, phi, dist in presets:
        camera(pg, target, theta, phi, dist)
        settle(pg, 0.3)
        S.shot(pg, 'V2', 'dune_%s' % name, '沙丘外缘（r≈42–48）连续缓降，无切面墙或断崖')
    # 附：该方位径向剖面的真实地面高度（与截图同源的地面采样器）
    prof = pg.evaluate("""() => { const out = {}; for (const [k, sx, sz] of [['negz', 0, -1], ['negx', -1, 0]]) {
        out[k] = []; for (let r = 36; r <= 52; r += 1) out[k].push([r, +__dbg.HOST.groundHeightAt(sx * r, sz * r).toFixed(3)]); }
        return out; }""")
    S.records[-1]['extra'] = {'groundProfile': prof}


def _enter_level(pg, lid):
    pg.evaluate("""() => { for (const L of __dbg.HOST.levels.ready()) __dbg.progress.record(L.id, 'B', 0, {}, 'standard'); }""")
    ok = pg.evaluate("(id) => __dbg.startLevel(id)", lid)
    if not ok:
        raise RuntimeError('startLevel(%s) 失败' % lid)
    H.step(pg, 0.3)
    return pg.evaluate("() => { const d = __dbg.mission.deployment; return { home: d.home, center: d.center, rally: d.rally, profile: d.profile }; }")


def v3_shadow(pg, S):
    d = _enter_level(pg, '2-1')
    hx, hz = d['home']['x'], d['home']['z']
    for agl, tag, phi, dist in ((3.0, 'low_agl3', 1.05, 14), (6.0, 'low_agl6', 1.0, 16), (24.0, 'high_agl24', 0.85, 42)):
        hover(pg, hx + 6, hz + 6, agl)
        settle(pg, 0.8)
        camera(pg, shadow_target(pg), 0.6, phi, dist)
        settle(pg, 0.3)
        S.shot(pg, 'V3', 'shadow_%s' % tag, '机体阴影边缘稳定；高空阴影不截断、不跳层', {'deployment': d})


def v4_theater(pg, S):
    d = _enter_level(pg, '2-1')
    cx, cz = d['center']['x'], d['center']['z']
    for env in ('day', 'dusk', 'night'):
        click_row(pg, 'env-row', 'env', env)
        hover(pg, cx - 30, cz - 40, 5)
        settle(pg, 0.8)
        # 机位对准机体侧前方的当地地面（低俯角），看近地细节与平铺；机体留在画面上沿作尺度参照
        gt = pg.evaluate("() => { const F = __dbg.FLY, x = F.x + 6, z = F.z + 10; return [x, __dbg.HOST.groundHeightAt(x, z) + 0.5, z]; }")
        camera(pg, tuple(gt), 0.5, 1.22, 15)
        settle(pg, 0.3)
        S.shot(pg, 'V4', 'theater_%s_low' % env, '战区低空 3–10u：地面有细节、无明显平铺；色调随环境变化', {'deployment': d})


def v5_rain(pg, S):
    click_row(pg, 'terrain-row', 'terrain', 'grass')
    click_row(pg, 'env-row', 'env', 'day')
    # 雨丝只在 weather='rain'（暴雨）下生成；'storm' 是夜雷暴（闪电+雾），没有雨丝
    click_row(pg, 'weather-row', 'weather', 'rain')
    hover(pg, 0, 0, 14)
    for _ in range(3):
        settle(pg, 3.0)
        hover(pg, 0, 0, 14)
    for name, phi, dist, note in (('level', 1.52, 16, '平视：斜落细长雨丝'),
                                  ('down', 0.40, 22, '俯视：雨丝不消失'),
                                  ('up', 2.30, 11, '仰视：雨丝不消失')):
        camera(pg, heli_target(pg), 0.9, phi, dist)
        settle(pg, 0.2)
        S.shot(pg, 'V5', 'rain_%s' % name, note)
    click_row(pg, 'weather-row', 'weather', 'none')


def v6_enemy(pg, S):
    click_row(pg, 'terrain-row', 'terrain', 'grass')
    click_row(pg, 'env-row', 'env', 'day')
    hover(pg, 0, -10, 10)
    settle(pg, 0.5)
    poses = [
        ('east_climb', {'x': -16, 'y': 18, 'z': 34}, (1, 0.35, 0)),
        ('west_dive', {'x': 16, 'y': 26, 'z': 46}, (-1, -0.4, 0)),
    ]
    # 截图期间冻结敌机 AI（只在本页内临时替换 update，不改源码），否则巡逻逻辑会在下一帧改写航向
    pg.evaluate("""(p) => { const E = __dbg.enemyAir; E.spawn({ x: 0, z: 40 });
      E.__v7update = E.update; E.update = function () {};
      p.forEach((q, i) => { const u = E.units[i]; if (!u) return; const [hx, hy, hz] = q[2], n = Math.hypot(hx, hy, hz);
        Object.assign(u, q[1], { hx: hx / n, hy: hy / n, hz: hz / n, phase: 'patrol', on: true }); }); }""", poses)
    camera(pg, (0, 22, 40), 0.0, 1.50, 62)
    raf(pg, 2)
    units = pg.evaluate("""() => (__dbg.enemyVis && __dbg.enemyVis.units || []).map((v, i) => { const u = __dbg.enemyAir.units[i];
      return { hx: u && +u.hx.toFixed(3), hy: u && +u.hy.toFixed(3), rotX: v.g && +v.g.rotation.x.toFixed(3), rotY: v.g && +v.g.rotation.y.toFixed(3),
               order: v.g && v.g.rotation.order, visible: !!(v.g && v.g.visible) }; })""")
    S.shot(pg, 'V6', 'enemy_heli_pitch', '东西向飞行的敌直升机：爬升机头上仰、俯冲机头下压，航向一致', {'units': units})
    pg.evaluate("() => { const E = __dbg.enemyAir; if (E.__v7update) { E.update = E.__v7update; delete E.__v7update; } E.reset(); }")


PRESETS = {'V1': v1_lake, 'V2': v2_dune, 'V3': v3_shadow, 'V4': v4_theater, 'V5': v5_rain, 'V6': v6_enemy}
# 每组用干净页面：V3/V4 进入 #play 战役，其余在展示页
URL_FOR = {'V3': '/?launch=1&nocine=1&nocut=1#play', 'V4': '/?launch=1&nocine=1&nocut=1#play'}


def free_port():
    s = socket.socket()
    s.bind(('127.0.0.1', 0))
    p = s.getsockname()[1]
    s.close()
    return p


def main():
    ap = argparse.ArgumentParser(description='v7 画质人工验收截图（V1–V6）')
    ap.add_argument('--out', default=str(ROOT / 'v7-shots'))
    ap.add_argument('--url', default=None, help='已运行的服务根地址；缺省自动起 tools/serve_dist.py')
    ap.add_argument('--dist', default=str(ROOT / 'dist'))
    ap.add_argument('--port', type=int, default=0)
    ap.add_argument('--only', default=','.join(GROUPS))
    ap.add_argument('--width', type=int, default=1280)
    ap.add_argument('--height', type=int, default=720)
    ap.add_argument('--burst', type=int, default=1, help='每个预设连拍张数（看闪烁/跳层）')
    ap.add_argument('--jpeg', type=int, default=90)
    ap.add_argument('--timeout', type=int, default=900, help='整轮硬超时（秒）')
    ap.add_argument('--keep-ui', action='store_true', help='保留右侧面板/机位条（默认隐藏以免遮挡画面）')
    ap.add_argument('--quality', default='1.5', choices=['0.75', '1', '1.5', '2', 'auto'],
                    help='固定画质档（默认 1.5=高，并关闭自动降档）；auto 保持页面自动画质')
    a = ap.parse_args()
    only = [g.strip().upper() for g in a.only.split(',') if g.strip()]
    for g in only:
        if g not in PRESETS:
            ap.error('未知预设 %s（可选 %s）' % (g, ','.join(GROUPS)))
    srv = None
    base = a.url
    if not base:
        if not (Path(a.dist) / 'index.html').exists():
            ap.error('找不到 %s/index.html，请先 node build.mjs' % a.dist)
        port = a.port or free_port()
        srv = subprocess.Popen([sys.executable, str(ROOT / 'tools' / 'serve_dist.py'), '--port', str(port), '--root', a.dist],
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        print('serve_dist PID', srv.pid, 'port', port, flush=True)
        base = 'http://localhost:%d' % port
        for _ in range(50):
            try:
                socket.create_connection(('127.0.0.1', port), 0.2).close()
                break
            except OSError:
                time.sleep(0.2)
    S = Shooter(a.out, a.burst, a.jpeg)
    summary = {'base': base, 'groups': {}, 'started': datetime.now(timezone.utc).isoformat(timespec='seconds')}
    deadline = time.time() + a.timeout
    from playwright.sync_api import sync_playwright
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=H.HEADLESS, args=H.browser_args())
            try:
                for g in only:
                    if time.time() > deadline:
                        summary['groups'][g] = 'SKIP: 整轮超时'
                        continue
                    pg = b.new_page(viewport={'width': a.width, 'height': a.height})
                    errs = []
                    pg.on('pageerror', lambda e, errs=errs: errs.append(str(e)))
                    t0 = time.time()
                    try:
                        pg.goto(base + URL_FOR.get(g, '/?nocine=1&nocut=1'), wait_until='domcontentloaded')
                        wait_ready(pg, clean=not a.keep_ui)
                        pin_quality(pg, a.quality)
                        PRESETS[g](pg, S)
                        summary['groups'][g] = 'OK %.0fs' % (time.time() - t0)
                    except Exception as e:  # 单组失败不影响其它组
                        summary['groups'][g] = 'FAIL %s: %s' % (type(e).__name__, e)
                        try:
                            pg.screenshot(path=str(Path(a.out) / ('%s_FAIL.jpg' % g)), type='jpeg', quality=80)
                        except Exception:
                            pass
                    if errs:
                        summary.setdefault('pageErrors', {})[g] = errs[:5]
                    print('GROUP', g, summary['groups'][g], flush=True)
                    try:
                        pg.close()
                    except Exception:
                        pass
            finally:
                b.close()
    finally:
        if srv is not None:
            srv.kill()
            srv.wait()
        summary['finished'] = datetime.now(timezone.utc).isoformat(timespec='seconds')
        # --only 重拍时合并旧记录：保留本轮未重拍组的条目，本轮各组整体替换
        jp = Path(a.out) / 'shots.json'
        prev_shots, prev_groups = [], {}
        if jp.exists():
            try:
                prev = json.loads(jp.read_text(encoding='utf-8'))
                prev_shots = [r for r in prev.get('shots', []) if r.get('item') not in only]
                prev_groups = {k: v for k, v in prev.get('groups', {}).items() if k not in only}
            except Exception:
                pass
        summary['shots'] = prev_shots + S.records
        summary['groups'] = dict(prev_groups, **summary['groups'])
        summary['shots'].sort(key=lambda r: (r.get('item', ''), r.get('name', '')))
        jp.write_text(json.dumps(summary, ensure_ascii=False, indent=1), encoding='utf-8')
    bad = [g for g in only if not str(summary['groups'].get(g, '')).startswith('OK')]
    print('DONE shots=%d groups=%s' % (len(S.records), summary['groups']), flush=True)
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
