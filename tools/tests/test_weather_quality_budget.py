# 天气预算浏览器专项：真实质量控件、GL 活跃上传、天气切换和菜单恢复。
import json
import pw_harness as H


def run(pg):
    pg.wait_for_function('() => !!(window.__dbg && __dbg.weather)', timeout=60000)
    print('等待启动装配完成', flush=True)
    H.wait_startup(pg, timeout=150000)
    print('启动装配完成', flush=True)
    pg.wait_for_function("() => document.getElementById('loading').classList.contains('done') && getComputedStyle(document.getElementById('loading')).opacity==='0'", timeout=60000)
    print('加载层淡出完成', flush=True)
    pg.evaluate("document.querySelector('#hint-close')?.click(); __dbg.HOST.appMode.set('all')")
    pg.evaluate("window.__weatherResources = [__dbg.weather.dust, __dbg.weather.dust.geometry, __dbg.weather.dust.material, __dbg.weather.dust.instanceMatrix, __dbg.weather.dust.instanceMatrix.array]; true")
    rows = []
    for key, expected in [('0.75',154),('1',280),('1.5',280),('0.75',154)]:
        print('质量档切换', key, flush=True)
        pg.locator('#qual-row [data-q="%s"]' % key).click()
        pg.wait_for_function('(n) => __dbg.weather.state().dustActive === n', arg=expected)
        pg.locator('#weather-row [data-weather="sand"]').click()
        pg.wait_for_function('() => __dbg.weather.state().uSand > 0.5', timeout=10000)
        row = pg.evaluate("""async () => {
          const w=__dbg.weather,a=w.dust.instanceMatrix,gl=__dbg.renderer.getContext();
          const original=gl.bufferSubData, uploads=[];
          gl.bufferSubData=function(...args){
            const src=args[2];
            if(src && src.buffer===a.array.buffer) uploads.push({offset:args[1],floats:args.length>=5?args[4]:src.length});
            return original.apply(this,args);
          };
          try {for(let i=0;i<5;i++) await new Promise(requestAnimationFrame)}
          finally {gl.bufferSubData=original}
          const refs=[w.dust,w.dust.geometry,w.dust.material,a,a.array];
          const before=a.version; w.setQuality(__dbg.S.quality); const idempotent=before===a.version;
          return {quality:__dbg.S.quality,state:w.state(),count:w.dust.count,uploads,idempotent,
            finite:Array.from(a.array.slice(0,w.dust.count*16)).every(Number.isFinite),
            sameResources:refs.every((v,i)=>v===window.__weatherResources[i])};
        }""")
        assert row['count'] == expected and row['state']['dustAllocated'] == 280, row
        assert row['finite'] and row['sameResources'] and row['idempotent'], row
        assert row['uploads'] and all(x == {'offset':0,'floats':expected*16} for x in row['uploads']), row
        rows.append(row)
    pg.evaluate("document.getElementById('panel').classList.add('hide')")
    pg.screenshot(path=H.output_path('shot_weather_budget_sand.png'))
    pg.evaluate("document.getElementById('panel').classList.remove('hide')")
    for mode in ['none','storm']:
        pg.locator('#weather-row [data-weather="%s"]' % mode).click()
        stable = pg.evaluate("""() => {const w=__dbg.weather,a=w.dust.instanceMatrix,v=a.version;
          for(let i=0;i<20;i++)w.update(1/60,i/60);
          return {state:w.state(),unchanged:v===a.version};}""")
        assert stable['unchanged'] and not stable['state']['dustVisible'], stable
        rows.append(stable)
    pg.evaluate("__dbg.HOST.appMode.set('menu')")
    pg.wait_for_function("() => __dbg.S.app==='menu'")
    pg.locator('#ln-show').click()
    pg.wait_for_function("() => __dbg.S.app==='show'")
    restored = pg.evaluate('({quality:__dbg.S.quality,state:__dbg.weather.state()})')
    assert restored['quality'] == 0.75 and restored['state']['dustActive'] == 154, restored
    rows.append(restored)
    pg.screenshot(path=H.output_path('shot_weather_budget_restored.png'))
    with open(H.output_path('weather_quality_budget.json'), 'w', encoding='utf-8') as f:
        json.dump(rows, f, ensure_ascii=False, indent=2)
    print('天气预算与 GL 活跃上传验证通过', flush=True)


H.guarded_main(run, base_url=H.BASE+'/?app=all&nocine=1&nocut=1', hard_timeout=180)
