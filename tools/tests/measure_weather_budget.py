"""Small, independent production weather benchmark. Never builds or changes perf.json.

Run only with exclusive GPU access; serve the intended dist on APACHE_TEST_PORT.
uv run --with playwright==1.62.0 python tools/tests/measure_weather_budget.py --label baseline
CPU results are batched amortized operation costs, not GPU upload timings.
"""
import argparse
import hashlib
import json
import os
import platform
from pathlib import Path
import subprocess
import sys
from datetime import datetime, timezone
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[2]


def manifest():
    files = sorted((ROOT / 'src').rglob('*')) + sorted((ROOT / 'dist').rglob('*'))
    files += [ROOT / 'build.mjs']
    hashes = {p.relative_to(ROOT).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
              for p in files if p.is_file()}
    tree = lambda prefix: hashlib.sha256(json.dumps(
        {k: v for k, v in hashes.items() if k.startswith(prefix)}, sort_keys=True).encode()).hexdigest()
    html_text = (ROOT / 'dist/index.html').read_text(encoding='utf-8')
    weather_src = (ROOT / 'src/app/79-weather.js').read_text(encoding='utf-8')
    weather_embedded = (weather_src in html_text) or ('class WeatherFX' in html_text and 'this._dustN' in html_text)
    return {'files': hashes, 'sourceTreeSHA256': tree('src/'), 'distTreeSHA256': tree('dist/'),
            'weatherSourceEmbeddedInDist': weather_embedded}


FRAME_JS = r"""async ms => {
  const intervals = []; let previous = null, first = null, heap = 0;
  await new Promise(resolve => {function tick(now) {
    if (first === null) first = now;
    if (previous !== null) intervals.push(now - previous);
    previous = now;
    if (performance.memory) heap = Math.max(heap, performance.memory.usedJSHeapSize);
    if (now - first < ms) requestAnimationFrame(tick); else resolve();
  } requestAnimationFrame(tick); });
  const s = intervals.slice().sort((a,b) => a-b);
  const q = p => s[Math.min(s.length-1, Math.floor(p*s.length))];
  return {intervalsMs: intervals, count: s.length, fps: 1000*s.length/intervals.reduce((a,b)=>a+b,0),
    p50Ms:q(.5), p95Ms:q(.95), p99Ms:q(.99), maxMs:s[s.length-1], heapPeakBytes:heap};
}"""

RENDER_JS = r"""async ms => {
  const d=__dbg, r=d.renderer, c=d.composer, original=c.render; const frames=[];
  const oldReset=r.info.autoReset;
  c.render=function(...args) {
    r.info.autoReset=false; r.info.reset();
    const result=original.apply(this,args);
    frames.push({calls:r.info.render.calls, triangles:r.info.render.triangles,
      geometries:r.info.memory.geometries, textures:r.info.memory.textures,
      programs:r.info.programs ? r.info.programs.length : null});
    return result;
  };
  try { await new Promise(resolve => setTimeout(resolve, ms)); }
  finally { c.render=original; r.info.autoReset=oldReset; r.info.reset(); }
  if (!frames.length) throw Error('No production renders observed');
  return {frames, scope:'all renderer calls inside composer.render; separate from uninstrumented rAF window'};
}"""

CPU_JS = r"""() => {
  const w=__dbg.weather, count=32, batches=48, rows=[], controls=[];
  const noOp=function(a,b) {};
  // Warm direct calls/JIT outside the timed region. No wrapping of the live weather method.
  for(let i=0;i<128;i++) w._updateDust(1/60, 20+i/60);
  for(let b=0;b<batches;b++) {
    let t=performance.now();
    for(let i=0;i<count;i++) noOp.call(w,1/60,30+(b*count+i)/60);
    controls.push((performance.now()-t)/count);
    t=performance.now();
    for(let i=0;i<count;i++) w._updateDust(1/60,30+(b*count+i)/60);
    rows.push((performance.now()-t)/count);
  }
  return {batchMeanPerCallMs:rows, controlBatchMeanPerCallMs:controls, batches,callsPerBatch:count,
    timedCalls:count*batches, dt:1/60, active:w.dust.count, allocated:w.dust.instanceMatrix.count,
    matrixArrayFloats:w.dust.instanceMatrix.array.length, state:w.state(),
    caveat:'Two performance.now calls per batch; loop/call/control overhead retained, no subtraction. '+
      'Cost includes particle updates, respawn, CPU matrix copy and needsUpdate; excludes deferred GL upload/GPU. '+
      'Samples are amortized per-call costs, not a distribution of individual invocation latency. '+
      'Runs last because direct calls advance particles and global PRNG; does not restore them.'};
}"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--label', required=True)
    parser.add_argument('--repeats', type=int, default=3)
    parser.add_argument('--window-ms', type=int, default=3000)
    args = parser.parse_args()
    if args.repeats < 1 or args.window_ms < 1000:
        parser.error('repeats >= 1 and window-ms >= 1000 required')
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    label = ''.join(c if c.isalnum() or c in '-_' else '_' for c in args.label)
    out = Path(os.environ.get('APACHE_TEST_OUT') or ROOT / 'docs/evidence' / ('weather-' + stamp + '-' + label))
    out.mkdir(parents=True, exist_ok=False)
    result = Path(os.environ.get('APACHE_PW_RESULT') or out / 'harness-result.json')
    if result.exists():
        raise FileExistsError(result)
    result.parent.mkdir(parents=True, exist_ok=True)
    os.environ['APACHE_TEST_OUT'] = str(out)
    os.environ['APACHE_PW_RESULT'] = str(result)
    os.environ.setdefault('APACHE_TEST_PORT', '8792')
    import pw_harness as H
    before = manifest()
    url = H.BASE + '/?nocine=1&nocut=1&nolaunch=1'
    with urlopen(url, timeout=10) as response:
        served_hash = hashlib.sha256(response.read()).hexdigest()
    if served_hash != before['files']['dist/index.html']:
        raise RuntimeError('Server does not serve current dist/index.html')
    report = {'label':args.label, 'startedUTC':stamp, 'platform':platform.platform(),
              'host':platform.node(), 'gitHead':subprocess.check_output(
                  ['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),
              'manifest':before, 'servedIndexSHA256':served_hash, 'url':url,
              'configuration':{'viewport':[1280,800], 'headless':H.HEADLESS,
                'browserArgs':H.browser_args(), 'quality':.75, 'terrain':'desert',
                'env':'day', 'weather':'sand', 'app':'all', 'mode':'show',
                'camera':{'target':[0,1.25,.2], 'theta':.78, 'phi':1.19, 'dist':12.6, 'fov':34},
                'seed':20260827, 'warmupMs':5000, 'repeats':args.repeats, 'windowMs':args.window_ms},
              'limitations':['Exclusive GPU window is an operator prerequisite, not programmatically proven.',
                'rAF measures presentation intervals, not GPU execution; compositor/vsync/OS noise remains.',
                'Same seed and camera do not guarantee same PRNG stream across code changes.',
                'Three short runs do not establish population tail latency or FPS improvement.',
                'Renderer/resource telemetry uses a separate instrumented window; no GPU timer query.'],
              'rows':[]}
    def save():
        (out/'samples.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    save()

    def run(pg):
        try:
            pg.wait_for_function('() => !!(window.__dbg && __dbg.apache && __dbg.weather)',timeout=60000)
            pg.evaluate(r"""() => {
              const d=__dbg; document.querySelector('#hint-close')?.click();
              d.HOST.appMode.set('all'); d.setMode('show');
              document.querySelector('#terrain-row [data-terrain="desert"]').click();
              document.querySelector('#env-row [data-env="day"]').click();
              const q=document.querySelector('#sel-quality'); q.value='0.75';
              q.dispatchEvent(new Event('change',{bubbles:true}));
              document.querySelector('#weather-row [data-weather="sand"]').click();
              d.S.running=false; d.S.spin=0; d.S._qCool=10000;
              const o=d.orbit; o.auto=false; o.fly=null;
              o.target.set(0,1.25,.2); o.tTarget.copy(o.target);
              o.theta=o.tTheta=.78; o.phi=o.tPhi=1.19; o.dist=o.tDist=12.6;
              d.W.camera.fov=34; d.W.camera.updateProjectionMatrix(); o.update(0);
              d.audio.enabled=false;
            }""")
            pg.wait_for_function('() => __dbg.weather.state().sand >= .995',timeout=15000)
            pg.wait_for_timeout(5000)
            report['browserVersion']=H.browser.version
            def state():
                return pg.evaluate(r"""() => {const d=__dbg,g=d.renderer.getContext();
                  const ext=g.getExtension('WEBGL_debug_renderer_info');
                  return {quality:d.S.quality, terrain:d.W.terrainKey, env:d.S.env,app:d.S.app,mode:d.S.mode,
                    time:d.S.time, weather:d.weather.state(), dustCount:d.weather.dust.count,
                    allocated:d.weather.dust.instanceMatrix.count, camera:d.W.camera.position.toArray(),
                    target:d.orbit.target.toArray(),fov:d.W.camera.fov,
                    dpr:d.renderer.getPixelRatio(),devicePixelRatio, visibility:document.visibilityState,
                    webgl:ext?g.getParameter(ext.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER),
                    userAgent:navigator.userAgent, hardwareConcurrency:navigator.hardwareConcurrency};}""")
            report['initialState']=state()
            for i in range(args.repeats):
                start=state()
                assert start['quality']==.75 and start['weather']['mode']=='sand' and start['visibility']=='visible',start
                row={'repeat':i+1,'startState':start,'frame':pg.evaluate(FRAME_JS,args.window_ms)}
                row['render']=pg.evaluate(RENDER_JS,500)
                row['endState']=state()
                assert row['endState']['camera']==start['camera'],'camera moved during sample'
                report['rows'].append(row);save()
            pg.screenshot(path=str(out/'fixed-scene.png'))
            report['dustCPU']=pg.evaluate(CPU_JS)
            after=manifest(); report['unchangedSourceDistDuringRun']=before==after
            assert before==after,'source/dist changed during benchmark'
            report['status']='SAMPLED'
        except Exception as exc:
            report['status']='FAILED';report['failure']=repr(exc);raise
        finally:
            save()
    H.guarded_main(run,base_url=url,hard_timeout=180)


if __name__ == '__main__':
    main()
