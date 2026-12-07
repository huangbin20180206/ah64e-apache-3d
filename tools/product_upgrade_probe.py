# -*- coding: utf-8 -*-
"""产品升级的有限性能采样；前后版本必须使用同一参数。

uv run --with playwright python tools/product_upgrade_probe.py URL OUTPUT
指标来自真实 rAF / composer.render，诊断 step 不参与测量。
"""
import argparse
import hashlib
import json
import platform
import subprocess
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
INIT = """(() => {
  const p = window.__productPerf = { longtasks: [], observer: null };
  try { p.observer = new PerformanceObserver(list => {
    for (const e of list.getEntries()) p.longtasks.push({start: e.startTime, duration: e.duration});
  }); p.observer.observe({type: 'longtask', buffered: true}); } catch (_) {}
})()"""
SAMPLE = """async ms => {
  const d = __dbg, r = d.renderer, savedAuto = r.info.autoReset;
  const counts = {}, undo = [], rafTimes = [], renderTimes = [], renderInfo = [];
  let raf = 0, timer = 0, stopped = false, lastCockpit = d.audio && d.audio.cockpit;
  const count = key => counts[key] = (counts[key] || 0) + 1;
  const wrap = (obj, key, label, after) => {
    if (!obj || typeof obj[key] !== 'function') return;
    const own = Object.prototype.hasOwnProperty.call(obj, key), original = obj[key];
    obj[key] = function(...args) { count(label); const value = original.apply(this, args);
      if (after) after(value, args); return value; };
    undo.push(() => { if (own) obj[key] = original; else delete obj[key]; });
  };
  try {
    // THREE 位于模块闭包；只包装可达原型的 clone，不伪称统计闭包内全部 new。
    for (const [obj, key] of [[d.apache.root.position, 'Vector3'], [d.apache.root.quaternion, 'Quaternion'], [d.W.sun.color, 'Color']])
      wrap(Object.getPrototypeOf(obj), 'clone', 'alloc.' + key + '.clone');
    let objectProto = Object.getPrototypeOf(d.apache.root);
    while (!Object.prototype.hasOwnProperty.call(objectProto, 'traverse')) objectProto = Object.getPrototypeOf(objectProto);
    wrap(objectProto, 'traverse', 'Object3D.traverse');
    wrap(d.apache.root, 'updateMatrixWorld', 'apache.updateMatrixWorld');
    wrap(d.nightVision, 'state', 'nightVision.state', value => {
      counts['snapshot.entries'] = (counts['snapshot.entries'] || 0) + value.hot.length; });
    for (const method of ['update', 'updateFast']) wrap(d.nightVision, method, 'nightVision.' + method);
    wrap(d.nightVision, 'visibility', 'nightVision.visibility');
    wrap(d.fp, 'updateLockHud', 'fp.updateLockHud');
    wrap(d.audio, 'update', 'audio.update', () => {
      if (d.audio.cockpit !== lastCockpit) { count('audio.cockpit.replaced'); lastCockpit = d.audio.cockpit; }
    });
    wrap(d.composer, 'render', 'composer.render', () => {
      renderTimes.push(performance.now());
      renderInfo.push({calls: r.info.render.calls, triangles: r.info.render.triangles,
        composerCalls: d.composer.drawCalls || 0}); });
    r.info.autoReset = false; r.info.reset();
    const start = performance.now();
    await new Promise(resolve => {
      const tick = t => { if (stopped) return; rafTimes.push(t); raf = requestAnimationFrame(tick); };
      raf = requestAnimationFrame(tick);
      timer = setTimeout(resolve, ms);
    });
    const elapsed = performance.now() - start;
    const end = { calls: r.info.render.calls, triangles: r.info.render.triangles };
    return { elapsedMs: elapsed, rafTimes, renderTimes, counts, rendererCumulative: end,
      renderInfo, longtasks: window.__productPerf.longtasks.filter(e => e.start >= start),
      foreground: {hidden: document.hidden, visibility: document.visibilityState, focused: document.hasFocus()},
      scene: {app: d.S.app, mode: d.S.mode, quality: d.S.quality, terrain: d.W.terrainKey,
        mission: d.S._mission && d.S._mission.levelId, phase: d.S._mission && d.S._mission.phase,
        flight: d.FLY.state, fpv: !!d.fp.active, sensor: d.nightVision.getMode(),
        heatTargets: d.nightVision._hot.length, town: !!d.targets.town.active,
        paused: !!(d.HOST.uiSession && d.HOST.uiSession.paused)} };
  } finally {
    stopped = true; cancelAnimationFrame(raf); clearTimeout(timer);
    for (const restore of undo.reverse()) restore();
    r.info.autoReset = savedAuto; r.info.reset();
    window.__productSampleCleanup = {stopped, rafCancelled: true, wrappersRestored: true,
      autoResetRestored: r.info.autoReset === savedAuto,
      snapshot: () => ({rafCallbacks: rafTimes.length, counts: {...counts}})};
  }
}"""


def summarize(sample):
    def stats(times):
        diffs = [b - a for a, b in zip(times, times[1:])]
        ordered = sorted(diffs)
        pick = lambda p: ordered[min(len(ordered) - 1, int((len(ordered) - 1) * p))] if ordered else None
        return {'count': len(times), 'fps': (1000 * len(diffs) / sum(diffs)) if diffs else None,
                'p50Ms': pick(.5), 'p95Ms': pick(.95), 'p99Ms': pick(.99)}
    sample['raf'] = stats(sample['rafTimes'])
    sample['render'] = stats(sample['renderTimes'])
    n = max(1, len(sample['renderTimes']))
    sample['rendererPerRender'] = {key: value / n for key, value in sample['rendererCumulative'].items()}
    return sample


def run(url, output, sample_ms=1800, settle_ms=1600, headed=False):
    result = {'schema': 1, 'capturedAt': datetime.now(timezone.utc).isoformat(),
              'platform': platform.platform(), 'url': url, 'viewport': {'width': 1280, 'height': 800},
              'quality': 1, 'sampleMs': sample_ms, 'settleMs': settle_ms, 'scenes': {},
              'measurement': '真实 rAF 与 composer.render；clone 分配及公开方法计数仅覆盖可包装 JS 热路径，不代表全部堆分配'}
    result['probeSha256'] = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
    result['sourceHead'] = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    result['localDistSha256'] = hashlib.sha256((ROOT / 'dist/index.html').read_bytes()).hexdigest()
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=not headed, args=['--use-angle=d3d11',
            '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling',
            '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'])
        context = browser.new_context(viewport=result['viewport'], device_scale_factor=1)
        context.add_init_script(INIT)
        page = context.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        try:
            response = page.goto(url.rstrip('/') + '/?nocine=1&nocut=1#menu', wait_until='domcontentloaded')
            result['httpSha256'] = hashlib.sha256(response.body()).hexdigest()
            page.wait_for_function('() => !!(window.__dbg && __dbg.apache && __dbg.samwar && __dbg.nightVision)', timeout=90000)
            page.bring_to_front()
            page.evaluate("() => { localStorage.setItem('ah64_seen', '1'); document.querySelector('#hint-close')?.click(); const q=document.querySelector('#sel-quality'); q.value='1'; q.dispatchEvent(new Event('change')); __dbg.S._qManual=true; __dbg.S._guide=0; }")
            result['build'] = page.evaluate('() => window.__BUILD_ID || null')
            result['browser'] = browser.version
            result['gpu'] = page.evaluate("() => { const gl=__dbg.renderer.getContext(), x=gl.getExtension('WEBGL_debug_renderer_info'); return {vendor:x && gl.getParameter(x.UNMASKED_VENDOR_WEBGL), renderer:x && gl.getParameter(x.UNMASKED_RENDERER_WEBGL)}; }")
            for name in ['menu', 'hover', 'whitehot', 'city']:
                page.evaluate("""name => { const d=__dbg;
                  if (name === 'menu') d.HOST.appMode.set('menu');
                  else {
                    d.HOST.appMode.set('play');
                    d.progress.importData(JSON.stringify({schema_version:2, levels:{}, extraUnlocked:['1-2','3-3']}));
                    if (name === 'city') {
                      d.startLevel('3-3');
                    } else d.startLevel('1-2');
                    if (d.HOST.appMode.mapOpen) d.HOST.appMode.showLevelMap();
                    if (d.HOST.uiSession && d.HOST.uiSession.paused) d.HOST.uiSession.resume();
                    if (d.S._mission && d.S._mission.phase === 'briefing') d.beginMission();
                    const f=d.FLY; f.state='hover'; f.alt=14; f.userAlt=14; f.yaw=0; f.pitch=0; f.roll=0; f.fp=true;
                    d.S.running=true; d.S.spin=1; d.S._autoTO=false;
                    d.orbit.tTheta=.9; d.orbit.tPhi=1.25; d.orbit.tDist=64; d.orbit.auto=false;
                    if (name === 'whitehot') d.fp.enter();
                  }
                  d.nightVision.setMode(name === 'whitehot' ? 'whitehot' : 'off');
                }""", name)
                page.wait_for_timeout(settle_ms)
                sample = summarize(page.evaluate(SAMPLE, sample_ms))
                sample['cleanup'] = page.evaluate('window.__productSampleCleanup')
                result['scenes'][name] = sample
            # 再采一轮后确认观察计数不会在采样结束继续增加。
            result['cleanupRepeat'] = summarize(page.evaluate(SAMPLE, 350))
            before = page.evaluate('window.__productSampleCleanup.snapshot()')
            page.wait_for_timeout(150)
            after = page.evaluate('window.__productSampleCleanup.snapshot()')
            result['cleanupRepeat']['cleanup'] = {'first': before, 'afterWait': after, 'unchanged': before == after}
        finally:
            result['observerCleanup'] = page.evaluate("() => { const p=window.__productPerf; if (p?.observer) { p.observer.disconnect(); p.observer=null; } return {disconnected: !p?.observer}; }")
            result['pageerrors'] = errors
            context.close()
            browser.close()
    target = Path(output)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({'output': str(target), 'scenes': {k: {'raf': v['raf'], 'render': v['render'], 'foreground': v['foreground'], 'scene': v['scene']} for k, v in result['scenes'].items()}}, ensure_ascii=False))
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url')
    parser.add_argument('output')
    parser.add_argument('--sample-ms', type=int, default=1800)
    parser.add_argument('--settle-ms', type=int, default=1600)
    parser.add_argument('--headed', action='store_true')
    args = parser.parse_args()
    run(args.url, args.output, args.sample_ms, args.settle_ms, args.headed)
