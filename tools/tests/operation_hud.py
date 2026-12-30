"""出动 HUD 定向布局验收：提示、教练与触控操作必须同时可读。"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import pw_harness as H

URL = H.BASE + '/?launch=1&nocine=1&nocut=1#play'
RECTS = """() => {
  const ids=['top','sortie-nav','mission','guide','toast','sortie-feedback','radio-sub','farp-hud','tac-radar','mstick-l','mstick-r',
    ...Array.from(document.querySelectorAll('#mfire button')).map(b=>b.id)];
  const boxes={};let guideState=null;for(const id of ids){const el=document.getElementById(id);if(!el)continue;
    const r=el.getBoundingClientRect(),s=getComputedStyle(el);
    const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
    boxes[id]={x:r.x,y:r.y,w:r.width,h:r.height,hit:!!(hit&&(hit===el||el.contains(hit))),visible:r.width>0&&r.height>0&&s.display!=='none'
      &&s.visibility!=='hidden'&&Number(s.opacity)>.05,scroll:el.scrollHeight>el.clientHeight+1};}
  const guide=document.getElementById('guide');if(guide){const s=getComputedStyle(guide);
    guideState={opacity:s.opacity,display:s.display,visibility:s.visibility,inlineOpacity:guide.style.opacity,
      tip:guide.dataset.tip||'',text:guide.textContent};}
  const toast=document.getElementById('toast');let toastState=null;if(toast){const s=getComputedStyle(toast);
    toastState={className:toast.className,show:toast.classList.contains('show'),text:toast.textContent,
      opacity:s.opacity,display:s.display,visibility:s.visibility};}
  const root=getComputedStyle(document.documentElement),mission=document.getElementById('mission');
  const layoutState={top:parseFloat(root.getPropertyValue('--hud-top')),
    topHeight:parseFloat(root.getPropertyValue('--top-height')),navBottom:parseFloat(root.getPropertyValue('--hud-nav-bottom')),
    missionBottom:parseFloat(root.getPropertyValue('--hud-mission-bottom')),
    guideBottom:parseFloat(root.getPropertyValue('--hud-guide-bottom')),radarBottom:parseFloat(root.getPropertyValue('--hud-radar-bottom')),
    missionTop:mission?parseFloat(getComputedStyle(mission).top):null,
    portrait:matchMedia('(pointer:coarse) and (orientation:portrait) and (max-width:600px)').matches};
  return {viewport:[innerWidth,innerHeight],boxes,guideState,toastState,layoutState,bodyClass:document.body.className,
    overflow:document.documentElement.scrollWidth>innerWidth};}"""


def _settled_layout(pg):
    # 先等真实提示及测量依赖同步；几何/遮挡等原断言仍在capture负责判定。
    predicate = """() => {const value=(%s)(),g=value.guideState,l=value.layoutState,b=value.boxes,t=value.toastState;
      const measured=(a,v)=>Number.isFinite(a)&&Math.abs(a-Math.ceil(v))<.01;
      const synced=b.top&&b['sortie-nav']&&b['sortie-nav'].h>0&&l.top>0
        &&measured(l.top,b.top.y+b.top.h)&&measured(l.topHeight,b.top.y+b.top.h)
        &&measured(l.navBottom,b['sortie-nav'].y+b['sortie-nav'].h)
        &&b.mission&&measured(l.missionBottom,b.mission.y+b.mission.h)
        &&b.guide&&measured(l.guideBottom,b.guide.y+b.guide.h)
        &&b['tac-radar']&&measured(l.radarBottom,b['tac-radar'].y+b['tac-radar'].h)
        &&(!l.portrait||Math.abs(l.missionTop-l.navBottom-8)<.01);
      return g&&g.tip.trim()&&g.text.trim()&&g.tip===g.text&&value.boxes.guide.visible
        &&Number(g.opacity)>=.99&&synced
        &&t&&t.show&&t.text==='作战目标完成——返回友军起降区后记录战果'
        &&t.display!=='none'&&t.visibility!=='hidden'&&Number(t.opacity)>=.99 ? value : false;}""" % RECTS
    try:
        handle = pg.wait_for_function(predicate, timeout=15000)
    except Exception:
        try:
            print('OPS HUD等待超时快照:', json.dumps(pg.evaluate(RECTS), ensure_ascii=False), flush=True)
        except Exception as diagnostic_error:
            print('OPS HUD超时诊断失败:', str(diagnostic_error), flush=True)
        raise
    try:
        return handle.json_value()
    finally:
        handle.dispose()


def overlap(a, b):
    return min(a['x']+a['w'],b['x']+b['w'])-max(a['x'],b['x']) > 1 and min(
        a['y']+a['h'],b['y']+b['h'])-max(a['y'],b['y']) > 1


def prepare(pg):
    pg.goto(URL, wait_until='domcontentloaded')
    pg.wait_for_function('() => !!(window.__dbg && __dbg.apache && __dbg.HOST.sortie)', timeout=90000)
    pg.wait_for_function("() => Number(getComputedStyle(document.getElementById('loading')).opacity)<.01", timeout=20000)
    pg.evaluate("""() => { const B=__dbg;B.audio.enabled=false;B.S._qManual=true;
      document.querySelector('#hint-close')?.click();
      if(!B.progress.isAllUnlocked())B.progress.toggleAllUnlocked();B.startLevel('3-3');
      document.getElementById('keycard')?.classList.remove('show');document.body.classList.remove('kc-on');
      B.S.running=true;B.S.spin=1;B.S._guide=0;B.FLY.state='hover';B.FLY.alt=26;B.beginMission();
      if(!B.HOST.radio.el?.classList.contains('on'))throw Error('HUD验收必须由任务入口产生真实字幕');
      // 布局截图固定真实字幕的展示窗口，避免GPU截图耗时消耗短台词寿命。
      // 无线电自然淡出由独立test_radio检查；保留字幕内容、几何和命中断言。
      B.HOST.radio.hideT=120;}""")
    # 已显式关闭帮助与键位卡；驾驶态Esc会新开暂停，不能作为通用清理键。
    pg.wait_for_function('() => !__dbg.HOST.uiSession.paused', timeout=5000)
    assert pg.evaluate('!__dbg.HOST.uiSession.paused'), 'HUD验收必须处于模拟运行态'
    if not pg.locator('#panel').evaluate("el => el.classList.contains('hide')"):
        pg.locator('#btn-panel').click()
    H.step(pg,.7)


def capture(pg, name, results):
    pg.evaluate("""() => {const B=__dbg;B.HOST.sortie.toggle();
      B.HOST.sortie.stop('作战目标完成——返回友军起降区后记录战果');
      // 布局验收覆盖等待/截图/滚读窗口；仍走真实toast入口，默认自然退场另测。
      B.toast('作战目标完成——返回友军起降区后记录战果',120000);}""")
    H.step(pg,.2)
    value=_settled_layout(pg)
    pg.screenshot(path=H.output_path(name+'.jpg'),quality=90)
    results.append({'name':name,**value})
    Path(H.output_path('sortie-hud-layout.json')).write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8')
    assert not value['overflow'], value
    boxes=value['boxes']; touch=pg.evaluate("matchMedia('(pointer:coarse)').matches")
    core=['sortie-nav','mission','guide','tac-radar']+(['sortie-feedback'] if touch else ['toast','radio-sub','farp-hud'])
    for key in core:
        assert boxes[key]['visible'], (name,'状态必须显示',key,boxes[key])
        assert boxes[key]['y'] >= boxes['top']['h']+4, (name,'避开顶部栏',key,boxes[key])
    for i,key in enumerate(core):
        for other in core[i+1:]:
            assert not overlap(boxes[key],boxes[other]), (name,'HUD重叠',key,other,boxes[key],boxes[other])
    controls=[k for k,v in boxes.items() if v['visible'] and (k.startswith('mf-') or k.startswith('mstick-'))]
    for key in controls:
        assert boxes[key]['w']>=44 and boxes[key]['h']>=44, (name,'触控尺寸',key)
        assert boxes[key]['hit'], (name,'触控中心被遮挡',key,boxes[key])
        for other in core:
            assert not overlap(boxes[key],boxes[other]), (name,'操作键被遮挡',key,other,boxes[key],boxes[other])
    if touch:
        assert len([key for key in controls if key.startswith('mf-')]) == 10
        for id in ['toast','radio-sub','farp-hud']:
            # 长字幕必须能分别读到开头及结尾，不能只与裁剪区相交几个像素。
            edges=pg.locator('#'+id).evaluate("""el=>{const p=el.parentElement,pr=p.getBoundingClientRect();
              p.scrollTop+=el.getBoundingClientRect().top-pr.top-24;
              const first=el.getBoundingClientRect();
              p.scrollTop+=el.getBoundingClientRect().bottom-pr.bottom;
              const last=el.getBoundingClientRect();
              return {start:first.top>=pr.top+19&&first.top<pr.bottom-15,
                end:last.bottom<=pr.bottom+1&&last.bottom>pr.top+24,
                visible:getComputedStyle(el).display!=='none',scrollTop:p.scrollTop,
                className:el.className,parent:[pr.top,pr.bottom],first:[first.top,first.bottom],last:[last.top,last.bottom]};}""")
            assert edges['start'] and edges['end'] and edges['visible'], (name,'消息不可完整滚读',id,edges)
        pg.screenshot(path=H.output_path(name+'-feedback.jpg'),quality=90)
        after=pg.evaluate(RECTS)['boxes']
        assert all(after[key]['hit'] for key in controls), (name,'阅读消息后操作键仍须可点',after)


def run_hud(pg):
    pg.set_viewport_size({'width':1280,'height':800})
    results=[]
    prepare(pg);capture(pg,'desktop-1280-800',results)
    context=H.browser.new_context(viewport={'width':844,'height':390},has_touch=True)
    try:
        touch=context.new_page()
        for w,h in [(844,390),(667,375),(390,844),(320,568)]:
            # 每个尺寸从真实开场重新触发无线电，避免上一尺寸的字幕自然结束。
            touch.set_viewport_size({'width':w,'height':h});prepare(touch)
            capture(touch,f'touch-{w}-{h}',results)
    finally:
        context.close()


if __name__ == '__main__':
    H.guarded_main(run_hud,base_url=URL,hard_timeout=210)
