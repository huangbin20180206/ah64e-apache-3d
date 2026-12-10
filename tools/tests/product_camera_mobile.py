"""四视口移动机位专项；独立取证，不加入全量清单。"""
import json
import os
import subprocess
import sys
import traceback
from pathlib import Path
from urllib.request import urlopen

import pw_harness as H
import operation_hud as HUD

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
import package_web as P

OUT = H.OUTPUT_DIR
BASELINE = '--baseline' in sys.argv
SHORT_PROBE = '--short-probe' in sys.argv
HUD_PROBE = '--hud-probe' in sys.argv
CONTENT_PROBE = '--content-probe' in sys.argv
RESULTS = []
ERRORS = []
GEOMETRY = r"""() => {
 const ids=['btn-views','views','btn-pause','mstick-l','mstick-r','sortie-nav','sortie-cruise','sortie-return','mission','guide','sortie-feedback','tac-radar',
 ...Array.from(document.querySelectorAll('#mfire button')).map(x=>x.id)];
 const rect=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
 return {x:r.x,y:r.y,w:r.width,h:r.height,visible:r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden'&&Number(s.opacity)>.05,
 hit:!!(h&&(h===e||e.contains(h))),hitId:h?.id||h?.className||'',inside:r.x>=0&&r.y>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1};};
 return {viewport:[innerWidth,innerHeight],coarse:matchMedia('(pointer: coarse)').matches,
 expanded:document.querySelector('#btn-views').getAttribute('aria-expanded'),paused:__dbg.HOST.uiSession.paused,
 focus:document.activeElement.id||document.activeElement.getAttribute('aria-label'),view:__dbg.S.view,
 boxes:Object.fromEntries(ids.map(id=>[id,rect(document.getElementById(id))])),
 radios:[...document.querySelectorAll('#views [role=radio]')].map((e,i)=>({i,text:e.textContent,checked:e.getAttribute('aria-checked'),tabIndex:e.tabIndex,...rect(e)})),
 scroll:{left:document.querySelector('#views').scrollLeft,width:document.querySelector('#views').scrollWidth,client:document.querySelector('#views').clientWidth},
 events:window.__cameraEvents||[]};}"""


def save(name, value):
    (OUT / name).write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding='utf-8')


def identity(stage):
    index = (ROOT / 'dist/index.html').read_bytes()
    bundle = (ROOT / 'dist/app-check.mjs').read_bytes()
    js = r"import fs from 'node:fs'; import {stripAppComments} from './tools/strip_comments.mjs'; process.stdout.write(stripAppComments(fs.readFileSync('src/app/70-camera.js','utf8').replace(/\r\n/g,'\n')).code);"
    camera = subprocess.check_output(['node', '--input-type=module', '-e', js], cwd=ROOT)
    value = {'source':P.source_fingerprint(), 'dist':P.dist_fingerprint(),
             'build':P.build_identity(index,bundle), 'camera_source_sha256':P.sha((ROOT/'src/app/70-camera.js').read_bytes()),
             'camera_stripped_sha256':P.sha(camera), 'camera_in_bundle':camera in bundle}
    value['runner_dependencies']={name:P.sha((ROOT/name).read_bytes()) for name in [
        'tools/tests/product_camera_mobile.py','tools/tests/operation_hud.py',
        'tools/tests/pw_harness.py','tools/package_web.py']}
    value['git_head']=P.git('rev-parse','HEAD')
    # 全部工作树含不断产生的artifacts，故只登记产品输入和runner范围，保留原始dirty行。
    value['git_dirty']=P.git('status','--porcelain','--untracked-files=all','--',
        'src/','build.mjs','tools/','dist/','assets/','CREDITS.md')
    with urlopen(H.BASE+'/',timeout=10) as response:
        served=response.read()
    value['served_index_sha256']=P.sha(served)
    value['local_index_sha256']=P.sha(index)
    save('identity-'+stage+'.json',value)
    assert value['camera_in_bundle'], '当前70-camera剥注释源码不在dist，停止取证'
    assert served==index, '服务index与本地dist不一致'
    return value


def snapshot(pg, name):
    value=pg.evaluate(GEOMETRY)
    save(name+'.json',value)
    pg.screenshot(path=str(OUT/(name+'.png')))
    return value


def check(pg, name, fn):
    try:
        detail=fn()
        RESULTS.append({'name':name,'status':'PASS','detail':detail})
        print('PASS '+name,flush=True)
    except Exception as error:
        entry={'name':name,'status':'FAIL','error':str(error),'traceback':traceback.format_exc()}
        # 第一时间保存当前失败状态，再继续独立case。
        try: entry['snapshot']=snapshot(pg,name+'-FAIL')
        except Exception as capture_error: entry['capture_error']=str(capture_error)
        RESULTS.append(entry)
        print('FAIL '+name+' '+str(error)[:450],flush=True)
    save('camera-results.json',{'results':RESULTS,'errors':ERRORS})


def demand(ok, detail):
    assert ok, detail


def collapsed(pg):
    if pg.evaluate("__dbg.HOST.uiSession.paused"):
        pg.locator('#session-resume').tap(timeout=3000)
    if pg.locator('#btn-views').get_attribute('aria-expanded')=='true':
        pg.locator('#btn-views').tap(timeout=3000)
    demand(pg.locator('#btn-views').get_attribute('aria-expanded')=='false','收起状态未建立')


def expanded(pg):
    if pg.evaluate("__dbg.HOST.uiSession.paused"):
        pg.locator('#session-resume').tap(timeout=3000)
    if pg.locator('#btn-views').get_attribute('aria-expanded')!='true':
        pg.locator('#btn-views').tap(timeout=3000)
    demand(pg.locator('#btn-views').get_attribute('aria-expanded')=='true','展开入口未生效')


def tap_center(pg, selector):
    loc=pg.locator(selector)
    box=loc.bounding_box()
    demand(bool(box),'目标无几何 '+selector)
    before=pg.evaluate('window.__cameraEvents.length')
    pg.touchscreen.tap(box['x']+box['width']/2,box['y']+box['height']/2)
    events=pg.evaluate('window.__cameraEvents.slice('+str(before)+')')
    hit=[e for e in events if e['type']=='pointerdown' and e['trusted'] and e['pointerType']=='touch' and e['target']==selector]
    demand(bool(hit),{'selector':selector,'events':events,'box':box})
    return events


def controls(pg, name, open_bar):
    expanded(pg) if open_bar else collapsed(pg)
    value=snapshot(pg,name)
    ids=['btn-views','mstick-l','mstick-r','btn-pause']+pg.locator('#mfire button').evaluate_all('nodes=>nodes.map(n=>n.id)')
    problems=[]
    for id in ids:
        b=value['boxes'][id]
        if not(b['visible'] and b['inside'] and b['w']>=44 and b['h']>=44 and b['hit']): problems.append([id,b])
    # 九动作键和双杆仅检查几何及elementFromPoint，避免激活玩法污染后续机位断言。
    save(name+'-control-hits.json',{'scope':'geometry-and-elementFromPoint-only','controls':{id:value['boxes'][id] for id in ids}})
    demand(not problems,problems)
    return {'controls':ids,'scope':'geometry-and-elementFromPoint-only'}


def camera_items(pg,prefix):
    expanded(pg)
    radios=pg.locator('#views [role=radio]')
    demand(radios.count()==12,'应保留全部12机位')
    errors=[]
    items=[]
    for i in range(12):
        radio=radios.nth(i)
        try:
            radio.scroll_into_view_if_needed(timeout=3000)
            # 原生tap由浏览器执行；DOM仅用于滚动、读取、状态准备。
            start=pg.evaluate('window.__cameraEvents.length')
            radio.tap(timeout=3000)
            v=pg.evaluate(GEOMETRY); r=v['radios'][i]
            events=v['events'][start:]
            selected=[a['i'] for a in v['radios'] if a['checked']=='true']
            tabstops=[a['i'] for a in v['radios'] if a['tabIndex']==0]
            items.append({'i':i,'radio':r,'view':v['view'],'scroll':v['scroll'],'events':events,'selected':selected,'tabstops':tabstops})
            demand(r['w']>=44 and r['h']>=44,('radio尺寸不足44',r))
            demand(v['view']==i and selected==[i] and tabstops==[i],('选中或tabstop不唯一',i,selected,tabstops))
            demand(any(e['type']=='pointerdown' and e['trusted'] and e['pointerType']=='touch' and e['radio']==i for e in events),'未记录可信触屏')
        except Exception as error:
            snapshot(pg,prefix+'-radio-'+str(i)+'-FAIL')
            errors.append({'i':i,'error':str(error)})
    save(prefix+'-all-radios.json',items)
    snapshot(pg,prefix+'-last-radio')
    demand(not errors,errors)
    return items


def keyboard(pg):
    expanded(pg)
    pg.locator('#views [role=radio]').first.focus()
    for key, expected in [('End',11),('Home',0),('ArrowLeft',11),('ArrowRight',0)]:
        pg.keyboard.press(key)
        demand(pg.evaluate('__dbg.S.view')==expected,(key,expected))
    pg.keyboard.press('Escape')
    v=pg.evaluate(GEOMETRY)
    demand(v['expanded']=='false' and v['focus']=='btn-views' and not v['paused'],v)
    return v


def pause_roundtrip(pg):
    expanded(pg)
    tap_center(pg,'#btn-pause')
    pg.wait_for_function('() => __dbg.HOST.uiSession.paused',timeout=3000)
    paused=pg.evaluate(GEOMETRY)
    pg.locator('#session-resume').tap(timeout=3000)
    after=pg.evaluate(GEOMETRY)
    demand(paused['expanded']=='false' and after['expanded']=='false' and not after['paused'],{'paused':paused,'after':after})
    return after


def camera_toggle_touch(pg):
    collapsed(pg)
    events=tap_center(pg,'#btn-views')
    demand(pg.locator('#btn-views').get_attribute('aria-expanded')=='true','真实tap未展开')
    events+=tap_center(pg,'#btn-views')
    demand(pg.locator('#btn-views').get_attribute('aria-expanded')=='false','真实tap未收起')
    return events


def menu_resize(pg,w,h):
    # 先在原页面证明展开→菜单清理，不能用新文档替代这段状态转换。
    expanded(pg)
    pg.locator('#btn-home').tap(timeout=3000)
    pg.wait_for_function("() => __dbg.HOST.appMode.mode==='menu'",timeout=3000)
    menu=pg.evaluate(GEOMETRY)
    demand(not menu['boxes']['btn-views']['visible'] and menu['expanded']=='false','离开出动后入口应隐藏并清理展开')
    pg.wait_for_load_state('networkidle',timeout=90000)
    pg.goto('about:blank')
    HUD.prepare(pg)
    demand(pg.locator('#btn-views').get_attribute('aria-expanded')=='false','菜单往返重新出动后应收起')
    expanded(pg)
    pg.set_viewport_size({'width':h,'height':w})
    pg.wait_for_timeout(150)
    mid=pg.evaluate(GEOMETRY)
    pg.set_viewport_size({'width':w,'height':h})
    pg.wait_for_timeout(150)
    after=pg.evaluate(GEOMETRY)
    for state in [mid,after]:
        demand(state['expanded']=='true','同coarse出动旋转允许维持展开')
        for id in ['btn-views','btn-pause','mstick-l','mstick-r']+[k for k in state['boxes'] if k.startswith('mf-')]:
            b=state['boxes'][id]
            demand(b['visible'] and b['inside'] and b['hit'] and b['w']>=44 and b['h']>=44,('旋转后控件不可达',id,b))
    snapshot(pg,f'touch-{w}-{h}-resize-restored')
    return {'menu':menu,'rotated':mid,'restored':after}


def hud_text(pg):
    H.step(pg,.5)
    value=pg.evaluate("""() => {const read=selector=>[...document.querySelectorAll(selector)].map(el=>({selector:el.id||el.className,
      text:el.textContent,font:parseFloat(getComputedStyle(el).fontSize)}));
      return {phase:__dbg.S._mission.phase,level:__dbg.S._mission.levelId,guide:document.querySelector('#guide').textContent,
      typography:read('#mission,#mission-body .mrow,#mission-body .mrow b,#sortie-status')};}""")
    demand(value['level']=='3-3' and value['guide'].strip(),'正式任务提示缺失')
    demand('出发' in value['guide'] and '集结点' in value['guide'],('出发阶段应指向集结点',value))
    demand(not any(word in value['guide'] for word in ['切场地','换场地','切换场地','环境','灯光']),value)
    demand(value['typography'] and all(item['font']>=12 for item in value['typography']),value)
    return value


def motion_state(pg):
    return pg.evaluate("""() => {const e=document.querySelector('#fp-gpws'),s=getComputedStyle(e);
      return {system:matchMedia('(prefers-reduced-motion: reduce)').matches,state:!!__dbg.S._reducedMotion,
        body:document.body.classList.contains('reduced-motion'),checked:document.querySelector('#session-motion').checked,
        warning:{text:e.textContent,warn:e.classList.contains('warn'),animation:s.animationName,color:s.color,border:s.borderColor,display:s.display}};}""")


def reduced_motion(pg):
    HUD.prepare(pg)
    initial=motion_state(pg)
    demand(initial['system'] and initial['state'] and initial['body'],initial)
    # 复用峡谷专项真实危险告警生产入口；只准备位置，未伪造class或文本。
    pg.evaluate("""() => {const B=__dbg;B.startLevel('4-1');B.S.running=true;B.S.spin=1;
      B.FLY.state='hover';B.FLY.alt=4.5;B.FLY.userAlt=4.5;B.beginMission();}""")
    H.step(pg,.3)
    pg.wait_for_function('() => __dbg.targets.canyon.active',timeout=5000)
    pg.evaluate("""() => {const B=__dbg,C=B.targets.canyon,F=B.FLY,p=C.pointAt(.10),nx=p.dirz,nz=-p.dirx;
      F.x=p.x+nx*3;F.z=p.z+nz*3;F.yaw=Math.atan2(nx,nz);F.alt=4.5;F.userAlt=4.5;
      B.fp.enter();B.fp._gpws();}""")
    # 暂停冻结危险位置，避免自然帧把机体推出岩壁后警告消退。
    tap_center(pg,'#btn-pause')
    pg.wait_for_function('() => __dbg.HOST.uiSession.paused',timeout=3000)
    pg.evaluate("""() => {const C=__dbg.targets.canyon,F=__dbg.FLY,p=C.pointAt(.10),nx=p.dirz,nz=-p.dirx;
      F.x=p.x+nx*3;F.z=p.z+nz*3;F.yaw=Math.atan2(nx,nz);F.alt=4.5;__dbg.fp._gpws();}""")
    reduced=motion_state(pg)
    demand(reduced['state'] and reduced['body'] and reduced['checked'] and reduced['warning']['warn']
        and '拉起' in reduced['warning']['text'] and reduced['warning']['animation']=='none',reduced)
    checkbox=pg.locator('#session-motion')
    checkbox.uncheck(timeout=3000)
    standard=motion_state(pg)
    demand(not standard['state'] and not standard['body'] and not standard['checked']
        and standard['warning']['animation']!='none' and '拉起' in standard['warning']['text'],standard)
    checkbox.check(timeout=3000)
    restored=motion_state(pg)
    demand(restored['state'] and restored['body'] and restored['checked'] and restored['warning']['animation']=='none'
        and restored['warning']['text']==reduced['warning']['text'] and restored['warning']['color']==standard['warning']['color']
        and restored['warning']['border']==standard['warning']['border'],restored)
    pg.screenshot(path=str(OUT/'reduced-motion-warning.png'))
    return {'initial':initial,'reduced':reduced,'standard':standard,'restored':restored}


def hud_clear(pg):
    expanded(pg)
    v=pg.evaluate(GEOMETRY); bar=v['boxes']['views']; problems=[]
    for id in ['sortie-nav','mission','guide','sortie-feedback','tac-radar','mstick-l','mstick-r']+[k for k in v['boxes'] if k.startswith('mf-')]:
        b=v['boxes'][id]
        if b['visible'] and HUD.overlap(bar,b):problems.append(id)
    demand(not problems,{'overlap':problems,'geometry':v})
    return v


def observe(page,prefix):
    page.set_default_timeout(5000)
    page.on('pageerror',lambda e:ERRORS.append({'viewport':prefix,'type':'pageerror','error':str(e)}))
    page.on('console',lambda m:ERRORS.append({'viewport':prefix,'type':'console','error':m.text}) if m.type=='error' else None)
    page.on('requestfailed',lambda r:ERRORS.append({'viewport':prefix,'type':'resource','url':r.url,'error':r.failure}))
    page.on('response',lambda r:ERRORS.append({'viewport':prefix,'type':'http','url':r.url,'status':r.status}) if r.status>=400 else None)
    page.context.add_init_script("""window.__cameraEvents=[]; for(const type of ['pointerdown','pointerup','click']) document.addEventListener(type,e=>{const el=e.target.closest('#mfire button,#mstick-l,#mstick-r,#btn-views,#btn-pause,#sortie-cruise,#sortie-return,#views [role=radio]'); if(el)window.__cameraEvents.push({type,trusted:e.isTrusted,pointerType:e.pointerType||'',target:el.id?'#'+el.id:'radio',radio:el.getAttribute('role')==='radio'?[...el.parentNode.children].indexOf(el):null});},true);""")


def short_evidence(pg,name):
    value=snapshot(pg,name)
    detail=pg.evaluate("""() => {const ids=['mf-flir','sortie-cruise','sortie-return','sortie-nav','mission','guide','tac-radar','sortie-feedback','mfire','mstick-l','mstick-r','btn-views','views',
      ...[...document.querySelectorAll('#mfire button')].map(e=>e.id)];const boxes={};
      for(const id of new Set(ids)){const e=document.getElementById(id),r=e.getBoundingClientRect(),
        hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);boxes[id]={x:r.x,y:r.y,w:r.width,h:r.height,
        hit:!!(hit&&(hit===e||e.contains(hit))),hitId:hit?.id||hit?.className||'',disabled:!!e.disabled,
        visible:r.width>0&&r.height>0&&getComputedStyle(e).display!=='none'&&getComputedStyle(e).visibility!=='hidden',
        inside:r.x>=0&&r.y>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1};}
      const pairs=[];for(const a of Object.keys(boxes))for(const b of Object.keys(boxes)){
        if(a>=b)continue;const x=boxes[a],y=boxes[b],w=Math.max(0,Math.min(x.x+x.w,y.x+y.w)-Math.max(x.x,y.x)),
        h=Math.max(0,Math.min(x.y+x.h,y.y+y.h)-Math.max(x.y,y.y));if(w*h>0)pairs.push({a,b,width:w,height:h,area:w*h});}
      return {viewport:[innerWidth,innerHeight],boxes,overlaps:pairs,resourceCount:performance.getEntriesByType('resource').length};}""")
    save(name+'-overlaps.json',detail)
    return {'geometry':value,'detail':detail}


def assert_short_layout(capture):
    state=capture['geometry'];boxes=state['boxes'];problems=[]
    core=['mission','guide','sortie-nav','tac-radar','sortie-feedback']
    controls=['btn-views','btn-pause','mstick-l','mstick-r']+[id for id in boxes if id.startswith('mf-')]
    for id in core:
        b=boxes[id]
        if not (b['visible'] and b['inside']):problems.append(['核心HUD不可完整见',id,b])
    for i,id in enumerate(core):
        for other in core[i+1:]+controls+['views']:
            if boxes[id]['visible'] and boxes[other]['visible'] and HUD.overlap(boxes[id],boxes[other]):
                problems.append(['HUD与控件或其他HUD相交',id,other,boxes[id],boxes[other]])
    for id in controls:
        b=boxes[id]
        if not (b['visible'] and b['inside'] and b['w']>=44 and b['h']>=44 and b['hit']):
            problems.append(['触控不可达',id,b])
    for id in controls:
        if boxes['views']['visible'] and HUD.overlap(boxes['views'],boxes[id]):
            problems.append(['展开条覆盖控件',id,boxes['views'],boxes[id]])
    # 导航按钮单独测几何/中心命中；禁用状态不冒充动作激活认证。
    for id in ['sortie-cruise','sortie-return']:
        b=boxes[id]
        if not (b['visible'] and b['inside'] and b['w']>=44 and b['h']>=44 and b['hit']):
            problems.append(['导航按钮几何不可达',id,b])
    for radio in state['radios']:
        if radio['w']<44 or radio['h']<44:problems.append(['radio尺寸不足44',radio])
    demand(not problems,problems)
    return state


def short_content(pg,name,verify_tail=False):
    evidence=[]
    for selector in ['#mission','#guide','#sortie-nav .sortie-readout','#sortie-feedback','#tac-radar']:
        loc=pg.locator(selector)
        first=loc.evaluate("""e=>{e.scrollTop=0;const s=getComputedStyle(e);return {client:e.clientHeight,scroll:e.scrollHeight,
          top:e.scrollTop,overflow:s.overflowY,text:e.textContent};}""")
        pg.screenshot(path=str(OUT/(name+'-'+selector.replace('#','').replace(' ','-')+'-start.png')))
        end=loc.evaluate('e=>{e.scrollTop=e.scrollHeight;return {top:e.scrollTop,client:e.clientHeight,scroll:e.scrollHeight};}')
        pg.screenshot(path=str(OUT/(name+'-'+selector.replace('#','').replace(' ','-')+'-end.png')))
        tail=tail_range(pg,selector)
        pg.screenshot(path=str(OUT/(name+'-'+selector.replace('#','').replace(' ','-')+'-tail-range.png')))
        item={'selector':selector,'start':first,'end':end,'needs_scroll':first['scroll']>first['client']+1}
        evidence.append(item)
        save(name+'-content.json',evidence)
        demand(first['client']>0 and first['text'].strip(),item)
        demand(end['top']+end['client']>=end['scroll']-1,item)
        if item['needs_scroll']:demand(first['overflow'] in ['auto','scroll'],item)
        if verify_tail and selector in ['#mission','#guide','#sortie-feedback']:
            demand(tail['visible'] and tail['intersects'] and tail['hitMatches'] and tail['clipHit'],('正文尾字符未真实可读',selector,tail))
        item['tail_range']=tail
        save(name+'-content.json',evidence)
        loc.evaluate('e=>e.scrollTop=0')
    radar=[]
    for selector in ['#tac-radar .tr-head','#tac-radar-cv','#tac-radar-info']:
        child=pg.locator(selector)
        child.evaluate("""e=>{const p=document.querySelector('#tac-radar');p.scrollTop=0;
          p.scrollTop=Math.max(0,e.getBoundingClientRect().bottom-p.getBoundingClientRect().bottom+3);}""")
        value=child.evaluate("""e=>{const p=document.querySelector('#tac-radar'),r=e.getBoundingClientRect(),b=p.getBoundingClientRect(),s=getComputedStyle(e);
          return {selector:e.id||e.className,text:e.textContent,x:r.x,y:r.y,w:r.width,h:r.height,
          parent:{x:b.x,y:b.y,w:b.width,h:b.height},scrollTop:p.scrollTop,display:s.display,
          inside:r.x>=b.x&&r.right<=b.right+1&&r.y>=b.y-1&&r.bottom<=b.bottom+1};}""")
        radar.append(value);save(name+'-radar-content.json',radar)
        pg.screenshot(path=str(OUT/(name+'-radar-'+str(len(radar))+'.png')))
        demand(value['inside'] and value['w']>0 and value['h']>0 and value['display']!='none',value)
        if selector!='#tac-radar-cv':demand(value['text'].strip(),value)
    pg.locator('#tac-radar').evaluate('e=>e.scrollTop=0')
    info=pg.locator('#tac-radar-info')
    info.evaluate("e=>{const p=document.querySelector('#tac-radar');p.scrollTop=p.scrollHeight;}")
    info_tail=tail_range(pg,'#tac-radar-info')
    pg.screenshot(path=str(OUT/(name+'-radar-info-tail-range.png')))
    if verify_tail:demand(info_tail['visible'] and info_tail['intersects'] and info_tail['hitMatches'] and info_tail['clipHit'],('雷达说明尾字符不可读',info_tail))
    save(name+'-radar-info-tail.json',info_tail)
    return {'scroll_regions':evidence,'radar':radar,'radar_info_tail':info_tail}


def tail_range(pg,selector):
    return pg.locator(selector).evaluate(r"""root=>{
      const candidates=[],walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let node;
      while((node=walk.nextNode())){
        let end=node.data.length-1;while(end>=0&&/\s/.test(node.data[end]))end--;if(end<0)continue;
        let visible=true;for(let e=node.parentElement;e&&e!==root.parentElement;e=e.parentElement){
          const s=getComputedStyle(e);if(s.display==='none'||s.visibility==='hidden'||Number(s.opacity)<=.05){visible=false;break;}}
        if(!visible)continue;const range=document.createRange();range.setStart(node,end);range.setEnd(node,end+1);
        const q=range.getBoundingClientRect();if(q.width||q.height)candidates.push({node,text:node.data[end],index:end,rect:{x:q.x,y:q.y,w:q.width,h:q.height}});
      }
      const c=candidates[candidates.length-1]||null,target=c&&c.node.parentElement,rr=root.getBoundingClientRect();
      const clip={x:Math.max(0,rr.x+root.clientLeft),y:Math.max(0,rr.y+root.clientTop),
        right:Math.min(innerWidth,rr.x+root.clientLeft+root.clientWidth),bottom:Math.min(innerHeight,rr.y+root.clientTop+root.clientHeight)};
      if(c&&target){for(let e=target.parentElement;e&&e!==root.parentElement;e=e.parentElement){
        const s=getComputedStyle(e),r=e.getBoundingClientRect();
        if(s.overflowX!=='visible'){clip.x=Math.max(clip.x,r.x+e.clientLeft);clip.right=Math.min(clip.right,r.x+e.clientLeft+e.clientWidth);}
        if(s.overflowY!=='visible'){clip.y=Math.max(clip.y,r.y+e.clientTop);clip.bottom=Math.min(clip.bottom,r.y+e.clientTop+e.clientHeight);}}}
      const i=c?{x:Math.max(c.rect.x,clip.x),y:Math.max(c.rect.y,clip.y),
        right:Math.min(c.rect.x+c.rect.w,clip.right),bottom:Math.min(c.rect.y+c.rect.h,clip.bottom)}:null;
      const intersects=!!(i&&i.right>i.x&&i.bottom>i.y),px=intersects?(i.x+i.right)/2:NaN,py=intersects?(i.y+i.bottom)/2:NaN;
      const hit=intersects?document.elementFromPoint(px,py):null;
      return {selector:root.id||root.className,text:c&&c.text,rect:c&&c.rect,clip,scrollTop:root.scrollTop,
        scrollHeight:root.scrollHeight,clientHeight:root.clientHeight,overflow:getComputedStyle(root).overflowY,
        visible:!!c,intersects,point:intersects?[px,py]:null,hitId:hit&&(hit.id||hit.className||hit.tagName),
        hitMatches:!!(hit&&target&&(hit===target||target.contains(hit))),clipHit:!!intersects,
        target:target&&(target.id||target.className||target.tagName),textIndex:c&&c.index,candidateCount:candidates.length};
    }""")


def run_short_probe():
    # 每个case独立context，且切换/关闭前等待资源完成，保留所有requestfailed原件。
    for rotated in [True,False]:
        name='rotated-320-568-to-568-320' if rotated else 'direct-568-320'
        context=H.browser.new_context(viewport={'width':320 if rotated else 568,'height':568 if rotated else 320},has_touch=True)
        pg=context.new_page();observe(pg,name)
        try:
            HUD.prepare(pg)
            pg.wait_for_load_state('networkidle',timeout=90000)
            expanded(pg)
            if rotated:pg.set_viewport_size({'width':568,'height':320})
            captures=[]
            for label in ['settled','stable']:
                # 两次独立墙钟观察，确认不是resize同帧测量中间态。
                pg.wait_for_timeout(1000)
                H.step(pg,.6)
                captures.append(short_evidence(pg,name+'-'+label))
            save(name+'-all.json',captures)
            def assert_hits():
                for capture in captures:
                    assert_short_layout(capture)
                    boxes=capture['detail']['boxes']
                    for id in ['mf-flir','mstick-l','mstick-r','btn-views']+pg.locator('#mfire button').evaluate_all('nodes=>nodes.map(n=>n.id)'):
                        demand(boxes[id]['hit'],(name,id,boxes[id]))
                return {'captures':captures,'content':short_content(pg,name)}
            check(pg,name,assert_hits)
            pg.wait_for_load_state('networkidle',timeout=90000)
        finally:
            context.close()


def run_content_probe():
    for w,h in [(568,320),(320,568)]:
        name=f'content-{w}-{h}'
        context=H.browser.new_context(viewport={'width':w,'height':h},has_touch=True)
        pg=context.new_page();observe(pg,name)
        try:
            HUD.prepare(pg)
            pg.wait_for_load_state('networkidle',timeout=90000)
            hud_results=[]
            HUD.capture(pg,name,hud_results)
            H.step(pg,.2)
            nav=pg.evaluate("""() => ['sortie-cruise','sortie-return'].map(id=>{const e=document.getElementById(id),r=e.getBoundingClientRect(),
              h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {id,x:r.x,y:r.y,w:r.width,h:r.height,
              visible:r.width>0&&r.height>0&&getComputedStyle(e).display!=='none'&&getComputedStyle(e).visibility!=='hidden',
              inside:r.x>=0&&r.y>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,
              hit:!!(h&&(h===e||e.contains(h))),hitId:h&&(h.id||h.className),disabled:e.disabled};})""")
            save(name+'-navigation.json',nav)
            for button in nav:demand(button['visible'] and button['inside'] and button['w']>=44 and button['h']>=44 and button['hit'],button)
            value=short_content(pg,name,verify_tail=True)
            save(name+'-result.json',{'hud':hud_results,'content':value})
            RESULTS.append({'name':name,'status':'PASS','detail':value})
            save('camera-results.json',{'results':RESULTS,'errors':ERRORS})
        except Exception as error:
            RESULTS.append({'name':name,'status':'FAIL','error':str(error),'traceback':traceback.format_exc()})
            try:short_evidence(pg,name+'-FAIL')
            except Exception:pass
            save('camera-results.json',{'results':RESULTS,'errors':ERRORS})
            print('FAIL '+name+' '+str(error)[:450],flush=True)
        else:print('PASS '+name,flush=True)
        finally:
            try:pg.wait_for_load_state('networkidle',timeout=90000)
            finally:context.close()


def run_hud_probe():
    # 原run_hud复用页面重复prepare：同URL重进会保留已播字幕状态。
    # 每轮新context/page，完整复用原prepare+capture，导航与关闭前等资源结束。
    results=[]
    for w,h,touch in [(1280,800,False),(844,390,True),(667,375,True),(390,844,True),(320,568,True)]:
        name=('touch' if touch else 'desktop')+f'-{w}-{h}'
        context=H.browser.new_context(viewport={'width':w,'height':h},has_touch=touch)
        pg=context.new_page();observe(pg,name)
        try:
            def capture():
                HUD.prepare(pg)
                pg.wait_for_load_state('networkidle',timeout=90000)
                HUD.capture(pg,name,results)
                return results[-1]
            check(pg,'original-hud-'+name,capture)
            pg.wait_for_load_state('networkidle',timeout=90000)
        finally:
            context.close()


def run(pg):
    pg.close()
    before=identity('before')
    if SHORT_PROBE or HUD_PROBE or CONTENT_PROBE:
        if SHORT_PROBE:run_short_probe()
        elif HUD_PROBE:run_hud_probe()
        else:run_content_probe()
        after=identity('after')
        save('camera-results.json',{'results':RESULTS,'errors':ERRORS,'identity_unchanged':before==after})
        demand(before==after,'补证期间身份变化')
        demand(not ERRORS,ERRORS)
        demand(all(r['status']=='PASS' for r in RESULTS),[r['name'] for r in RESULTS if r['status']=='FAIL'])
        return
    for w,h in [(320,568),(390,844),(667,375),(844,390)]:
        prefix=f'touch-{w}-{h}'
        context=H.browser.new_context(viewport={'width':w,'height':h},has_touch=True)
        page=context.new_page()
        observe(page,prefix)
        try:
            HUD.prepare(page)
            check(page,prefix+'-default',lambda: demand(page.locator('#btn-views').is_visible() and page.locator('#btn-views').get_attribute('aria-expanded')=='false' and not page.locator('#views').is_visible(),'默认入口或收起状态错误'))
            check(page,prefix+'-collapsed-controls',lambda:controls(page,prefix+'-collapsed',False))
            check(page,prefix+'-expanded-controls',lambda:controls(page,prefix+'-expanded',True))
            if BASELINE:
                check(page,prefix+'-radio-dimensions',lambda:demand(all(r['w']>=44 and r['h']>=44 for r in page.evaluate(GEOMETRY)['radios']),'radio有效尺寸不足44'))
                continue
            check(page,prefix+'-mission-text',lambda:hud_text(page))
            check(page,prefix+'-camera-touch-toggle',lambda:camera_toggle_touch(page))
            check(page,prefix+'-radios',lambda:camera_items(page,prefix))
            check(page,prefix+'-hud-clear',lambda:hud_clear(page))
            check(page,prefix+'-keyboard-escape',lambda:keyboard(page))
            check(page,prefix+'-pause',lambda:pause_roundtrip(page))
            check(page,prefix+'-menu-resize',lambda:menu_resize(page,w,h))
        except Exception as error:
            check(page,prefix+'-prepare',lambda:(_ for _ in ()).throw(error))
        finally:
            try:
                page.wait_for_load_state('networkidle',timeout=90000)
                save(prefix+'-events.json',page.evaluate('window.__cameraEvents'))
            finally: context.close()
    if not BASELINE:
        context=H.browser.new_context(viewport={'width':390,'height':844},has_touch=True,reduced_motion='reduce')
        page=context.new_page()
        observe(page,'reduced-motion')
        try:
            check(page,'system-and-manual-reduced-motion',lambda:reduced_motion(page))
        finally:
            try: page.wait_for_load_state('networkidle',timeout=90000)
            finally: context.close()
    after=identity('after')
    save('camera-results.json',{'results':RESULTS,'errors':ERRORS,'identity_unchanged':before==after})
    demand(before==after,'取证期间源码或dist身份变化')
    demand(not ERRORS,ERRORS)
    failed=[r['name'] for r in RESULTS if r['status']=='FAIL']
    demand(not failed,failed)


if __name__=='__main__':
    H.guarded_main(run,base_url=H.BASE+'/?launch=1&nocine=1&nocut=1',hard_timeout=600)
