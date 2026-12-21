# -*- coding: utf-8 -*-
# Phase 13-A1 音频样本层定向测试（可闻性修复版——双总线架构）：
#   A) 用户手势 → AudioContext 启动 + 4 个 WAV 样本异步加载完成
#   G) 旋翼运行：engine 样本增益随转速、master 总线>0、wind 混合、brass/thunder
#      一次性通道——既有行为零回归（含运行态静音非空证：master>0.05→静音→归零→恢复）
#   B-F) 停机沙暴可听闭环（复核三轮红线）：
#      B 旋翼停转 spin=0（master 旋翼总线衰减归零——rotor-only 语义）
#      C 沙暴 windLevel>=1
#      D 停机+沙暴+未静音：windGain>0.20（支路强度）且 windOutputGain>0.5
#        （环境总线门开）且 windBus=='ambient'（接线事实）且 ambientRMS()>0.010
#        （探针实测信号真实流动——不是增益代数冒充）
#      E 静音：windOutputGain/master 归零 + ambientRMS≈0（信号级归零）+ windGain 归零
#      F 解除静音（仍停机仍沙暴）：信号恢复 ambientRMS>0.015 + windGain>0.20
#      收尾 setWind(0)：不残留沙暴强度（windGain 回微风底噪）
# 值级断言走 __dbg.audio.state()/ambientRMS() 只读遥测；全部 wait_for_function
# 状态等待（等待真实音频参数收敛），无固定 sleep 冒充。
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H

def run(pg):
    # ---- A) 手势 + 样本就绪 ----
    pg.wait_for_function("() => !!window.__dbg", timeout=60000)
    pg.mouse.click(640, 400)   # 手势：audioKick 挂在 window pointerdown
    pg.wait_for_function("() => __dbg.audio && __dbg.audio.state().started", timeout=10000)
    pg.wait_for_function("() => __dbg.audio.state().samples === 4", timeout=15000)
    st = pg.evaluate("__dbg.audio.state()")
    print('A1 样本加载:', st)
    assert st['samples'] == 4 and st['sampFailed'] == 0, ('A1: 样本未全部加载', st)
    # 独立顶栏按钮与面板音效选项必须操作同一全局声音状态并同步无障碍标记。
    sound = pg.locator('#btn-audio')
    assert sound.is_visible(), '顶栏应有独立声音按钮'
    assert sound.get_attribute('aria-pressed') == 'true', '初始声音状态应为开启'
    sound.click()
    pg.wait_for_function("() => !__dbg.audio.state().enabled")
    assert sound.get_attribute('aria-pressed') == 'false'
    assert pg.locator('#sfx-row [data-sfx="off"]').evaluate("e => e.classList.contains('on')")
    pg.locator('#sfx-row [data-sfx="on"]').click()
    pg.wait_for_function("() => __dbg.audio.state().enabled")
    assert sound.get_attribute('aria-pressed') == 'true'
    assert pg.locator('#sfx-row [data-sfx="on"]').evaluate("e => e.classList.contains('on')")
    # 空间声像：真实事件入口 playSfx → 相机投影 → 延迟/节点；近距离避免等待传播延迟。
    pan = pg.evaluate("""(() => {
      const A=__dbg.audio, old=A.ear, oldL=A.listener, l0=A.state().spatialCreated;
      A.ear=()=>({x:0,y:0,z:0});
      A.listener={position:{x:0,y:0,z:0},quaternion:{x:0,y:0,z:0,w:1}};
      try {
        A.playSfx('gun',1,{x:-0.05,y:0,z:0.05}); const left=A.state().spatial;
        A.playSfx('gun',1,{x:0.05,y:0,z:0.05}); const right=A.state().spatial;
        A.playSfx('gun',1,{x:0,y:0,z:-0.05}); const rear=A.state().spatial;
        return {left,right,rear,created:A.state().spatialCreated-l0};
      } finally { A.ear=old; A.listener=oldL; }
    })()""")
    assert pan['left']['pan'] < -0.2 and pan['right']['pan'] > 0.2, ('空间音效左右方向错误', pan)
    assert pan['left']['front'] > 0 and pan['rear']['front'] < 0, ('空间音效前后方向错误', pan)
    assert pan['left']['distance'] > 0 and pan['left']['nodeCount'] > 0 and pan['created'] == 3, ('空间音效未接入真实节点', pan)
    print('A2 空间声像 OK:', pan)
    # 接线事实：wind 必须在环境总线上（可闻性红线——增益代数不排除接线错误）
    assert st['windBus'] == 'ambient', ('A1: wind 未接环境总线', st)

    # ---- G-part1) 旋翼运行：engine 随转速（既有行为零回归）----
    pg.evaluate("__dbg.S.running = true")
    pg.wait_for_function("() => __dbg.audio.state().engineGain > 0.02", timeout=6000)
    eg = pg.evaluate("__dbg.audio.state().engineGain")
    assert eg > 0.02, ('A1: engine 样本增益未随旋翼上升', eg)
    # ---- 一次性通道：brass / thunder ----
    pg.evaluate("__dbg.audio.playSample('brass')")
    b1 = pg.evaluate("__dbg.audio.state().brass")
    assert b1 == 1, ('A1: brass 触发未计数', b1)
    pg.evaluate("__dbg.audio.playSfx('thunder', 1)")
    t1 = pg.evaluate("__dbg.audio.state().thunder")
    assert t1 == 1, ('A1: thunder 未计数', t1)
    print('G 引擎/brass/thunder OK: engineGain=%s brass=%s thunder=%s' % (round(eg, 3), b1, t1))
    # ---- G-part2) 运行态混合：master 总线>0 且 wind 沙暴混合不变 ----
    pg.evaluate("__dbg.audio.setWind(1)")
    pg.wait_for_function("() => __dbg.audio.state().windGain > 0.2", timeout=8000)
    pg.wait_for_function("() => __dbg.audio.state().masterGain > 0.05", timeout=15000)
    print('G 运行态混合 OK: windGain=', pg.evaluate("+__dbg.audio.state().windGain.toFixed(3)"),
          'master=', pg.evaluate("+__dbg.audio.state().masterGain.toFixed(3)"))
    # ---- 静音守卫：toggle 后 playSample 不再触发（既有行为零回归）----
    pg.evaluate("__dbg.audio.toggle()")
    pg.evaluate("__dbg.audio.playSample('brass')")
    b2 = pg.evaluate("__dbg.audio.state().brass")
    assert b2 == 1, ('A1: 静音后 brass 仍触发', b2)
    # ---- G-part3) 运行态静音非空证：master 从>0.05 归零（静音因果隔离）----
    pg.wait_for_function("() => __dbg.audio.state().masterGain < 0.005", timeout=8000)
    pg.evaluate("__dbg.audio.toggle()")   # 解除（旋翼运行态恢复）
    pg.wait_for_function("() => __dbg.audio.state().masterGain > 0.05", timeout=10000)
    pg.evaluate("__dbg.audio.setWind(0)")
    print('G 运行态静音非空证 OK: master>0.05 → 静音归零 → 解除恢复')

    # ---- B) 停机：旋翼停转/转速 0（master 旋翼总线自然衰减——rotor-only 语义）----
    pg.evaluate("__dbg.S.running = false; __dbg.S.spin = 0")
    pg.wait_for_function("() => __dbg.audio.state().masterGain < 0.05", timeout=8000)
    # ---- C) 切入沙暴：windLevel>=1 ----
    pg.evaluate("__dbg.audio.setWind(1)")
    pg.wait_for_function("() => __dbg.audio.state().windLevel >= 1", timeout=3000)
    # ---- D) 停机+沙暴+未静音：可听路径完整证明（红线断言，四重证据）----
    pg.wait_for_function("() => __dbg.audio.state().windGain > 0.20", timeout=10000)
    pg.wait_for_function("() => __dbg.audio.state().windOutputGain > 0.5", timeout=8000)
    # 探针实测：环境总线 post-gain 真实信号电平（沙暴风声真实流动，非增益代数）
    pg.wait_for_function("() => __dbg.audio.ambientRMS() > 0.010", timeout=10000)
    d = pg.evaluate("({wind: __dbg.audio.state().windGain, out: __dbg.audio.state().windOutputGain, bus: __dbg.audio.state().windBus, rms: __dbg.audio.ambientRMS(), master: __dbg.audio.state().masterGain})")
    print('D 停机沙暴可听 OK:', d)
    assert d['wind'] > 0.19 and d['out'] > 0.5 and d['rms'] > 0.010, ('D: 可听路径不完整', d)
    assert d['master'] < 0.05, ('D: 旋翼总线停机未归零（rotor-only 语义破坏）', d)
    # ---- E) 静音：所有最终可听输出（环境+旋翼总线）信号级归零 ----
    pg.evaluate("__dbg.audio.toggle()")
    pg.wait_for_function("() => __dbg.audio.state().windOutputGain < 0.005", timeout=8000)
    pg.wait_for_function("() => __dbg.audio.state().masterGain < 0.005", timeout=8000)
    pg.wait_for_function("() => __dbg.audio.ambientRMS() < 0.001", timeout=8000)
    pg.wait_for_function("() => __dbg.audio.state().windGain < 0.05", timeout=8000)
    # 原始增益/RMS参与严格阈值判断，日志不反向改变判定精度。
    e = pg.evaluate("({out: __dbg.audio.state().windOutputGain, master: __dbg.audio.state().masterGain, rms: __dbg.audio.ambientRMS(), wind: __dbg.audio.state().windGain})")
    print('E 静音归零 OK:', e)
    assert e['out'] < 0.005 and e['master'] < 0.005 and e['rms'] < 0.001, ('E: 静音未归零', e)
    # ---- F) 解除静音（仍停机、仍沙暴）：环境风声信号恢复 ----
    pg.evaluate("__dbg.audio.toggle()")
    pg.wait_for_function("() => __dbg.audio.state().windOutputGain > 0.5", timeout=8000)
    pg.wait_for_function("() => __dbg.audio.state().windGain > 0.20", timeout=10000)
    pg.wait_for_function("() => __dbg.audio.ambientRMS() > 0.010", timeout=10000)
    f = pg.evaluate("({out: __dbg.audio.state().windOutputGain, wind: __dbg.audio.state().windGain, rms: __dbg.audio.ambientRMS(), master: __dbg.audio.state().masterGain})")
    print('F 解除静音恢复 OK:', f)
    assert f['rms'] > 0.010 and f['wind'] > 0.19, ('F: 风声未恢复', f)
    assert f['master'] < 0.05, ('F: 旋翼总线被误放开（停机放出旋翼程序音）', f)
    # ---- 收尾：切回非沙暴不残留大风声（windGain 回微风底噪 0.02）----
    pg.evaluate("__dbg.audio.setWind(0)")
    pg.wait_for_function("() => __dbg.audio.state().windGain < 0.05", timeout=8000)
    pg.wait_for_function("() => __dbg.audio.ambientRMS() < 0.02", timeout=8000)
    print('B-F 停机沙暴可听闭环 PASS: 信号真实流动→静音归零→解除恢复→无残留')

    # ---- 分轨混音：滑杆即时生效，并跨页面重载持久化 ----
    mix_diag = pg.evaluate("""(() => { const a=__dbg.audio; try {
      return {ok:[a.setMix('effects',0.42),a.setMix('ambient',0.33),a.setMix('music',0.25),a.setMix('voice',0.55)], mix:a.mix};
    } catch(e) { return {error:String(e),stack:e.stack,mix:a.mix,method:typeof a.setMix}; } })()""")
    print('混音写入诊断:', mix_diag)
    assert 'error' not in mix_diag, mix_diag
    # 先验证刚写入的四轨配置；限值测试会故意把 music 改到 1，不能提前执行。
    mix = pg.evaluate("__dbg.audio.state().mix")
    assert mix == {'effects': 0.42, 'ambient': 0.33, 'music': 0.25, 'voice': 0.55}, mix
    bounds = pg.evaluate("__dbg.audio.setMix('unknown', 1) === false && __dbg.audio.setMix('music', 2) === true")
    print('混音限值:', bounds, pg.evaluate("__dbg.audio.mix"))
    assert bounds, ('非法轨道应拒绝、超范围音量应被夹取', pg.evaluate("__dbg.audio.mix"))
    assert pg.evaluate("__dbg.audio.mix.music === 1"), ('混音值必须夹在 0..1', pg.evaluate("__dbg.audio.mix"))
    pg.evaluate("__dbg.audio.setMix('music', 0.25)")
    pg.wait_for_timeout(800)
    buses = pg.evaluate("({effects:__dbg.audio.state().effectsOutputGain,ambient:__dbg.audio.state().windOutputGain,music:__dbg.audio.state().musicOutputGain})")
    assert all(abs(buses[k]-v) < .02 for k, v in {'effects': .42, 'ambient': .33, 'music': .25}.items()), ('分轨滑杆应控制真实 Web Audio 总线', buses)
    voice = pg.evaluate("""(() => {
      window.__voiceVolume=null;
      class FakeUtterance { constructor(text){this.text=text;} }
      window.SpeechSynthesisUtterance=FakeUtterance;
      Object.defineProperty(window,'speechSynthesis',{value:{speak:u=>{window.__voiceVolume=u.volume;},cancel(){}},configurable:true});
      __dbg.betty.speak('MIX TEST'); return window.__voiceVolume;
    })()""")
    assert abs(voice - 0.495) < 0.001, ('语音滑杆应作用于 Betty 播报音量', voice)
    print('分轨输出实测:', buses, 'Betty volume=', voice)
    print('重载前配置:', pg.evaluate("localStorage.getItem('ah64_audio_mix_v1')"))
    pg.reload(wait_until='domcontentloaded')
    pg.wait_for_function("() => !!window.__dbg && __dbg.audio.state().mix.effects === 0.42", timeout=60000)
    print('重载后配置:', pg.evaluate("({mix:__dbg.audio.state().mix,app:__dbg.S.app,pause:document.getElementById('pause-dialog').hidden})"))
    pg.evaluate("__dbg.HOST.appMode.set('play'); document.getElementById('btn-pause').click()")
    pg.wait_for_function("() => !document.getElementById('pause-dialog').hidden", timeout=5000)
    print('暂停滑杆:', pg.evaluate("({effects:document.getElementById('session-mix-effects').value,music:document.getElementById('session-mix-music-value').textContent,mix:__dbg.audio.mix})"))
    assert pg.locator('#session-mix-effects').input_value() == '42', ('音效滑杆应从持久配置初始化', pg.locator('#session-mix-effects').input_value())
    music_output = pg.locator('#session-mix-music-value')
    assert music_output.evaluate('e => e.value') == '25%', ('配乐读数应同步持久配置', music_output.evaluate('e => ({value:e.value,text:e.textContent})'))
    fullscreen = pg.locator('#session-fullscreen')
    assert fullscreen.is_visible() and fullscreen.get_attribute('aria-pressed') == 'false'
    fullscreen.click()
    pg.wait_for_function("() => !!document.fullscreenElement", timeout=5000)
    assert fullscreen.get_attribute('aria-pressed') == 'true' and fullscreen.text_content() == '退出全屏'
    fullscreen.click()
    pg.wait_for_function("() => !document.fullscreenElement", timeout=5000)
    assert fullscreen.get_attribute('aria-pressed') == 'false' and fullscreen.text_content() == '进入全屏'
    print('暂停设置全屏入口：实际进入/退出均完成')
    # 桌面常见视口：面板与四条混音控件保持在对话框内、互不重叠；留存真实运行截图。
    for width, height in [(1280, 720), (1366, 768), (1920, 1080)]:
        pg.set_viewport_size({'width': width, 'height': height})
        geometry = pg.evaluate("""() => {
          const box=e=>{const r=e.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height}};
          const dialog=box(document.getElementById('pause-dialog')),
            shell=box(document.querySelector('.session-shell')),
            settings=box(document.querySelector('.session-settings')),
            rows=[...document.querySelectorAll('.session-settings>label,.session-fullscreen-row')].map(box),
            controls=[...document.querySelectorAll('.session-mix input,.session-mix output')].map(box);
          return {viewport:[innerWidth,innerHeight],dialog,shell,settings,rows,controls,
            overflow:document.querySelector('.session-main').scrollWidth>document.querySelector('.session-main').clientWidth+1};
        }""")
        assert geometry['shell']['l'] >= 0 and geometry['shell']['r'] <= width + 1 \
            and geometry['shell']['t'] >= 0 and geometry['shell']['b'] <= height + 1, ('暂停面板超出桌面视口', geometry)
        assert not geometry['overflow'] and all(r['w'] > 0 and r['h'] > 0 for r in geometry['controls']), ('设置行或混音控件不可见/溢出', geometry)
        assert all(geometry['rows'][i]['b'] <= geometry['rows'][i+1]['t'] + 1 for i in range(len(geometry['rows'])-1)), ('暂停设置行发生遮挡', geometry)
        pg.screenshot(path=H.output_path(f'p3-pause-{width}x{height}.png'))
        print(f'暂停面板视口检查 {width}x{height}: no overflow/overlap')
    pg.locator('#session-mix-effects').evaluate("e=>{e.value='37';e.dispatchEvent(new Event('input',{bubbles:true}))}")
    pg.wait_for_function("() => __dbg.audio.state().mix.effects === 0.37")
    effects_output = pg.locator('#session-mix-effects-value')
    assert effects_output.evaluate('e => e.value') == '37%'
    pg.evaluate("document.getElementById('session-resume').click()")
    pg.reload(wait_until='domcontentloaded')
    pg.wait_for_function("() => !!window.__dbg && __dbg.audio.state().mix.effects === 0.37", timeout=60000)
    print('分轨混音通过：设置页即时生效、范围限制与重载持久化')

import pw_harness as H2
H2.guarded_main(run, hard_timeout=180)
print('PASS')
