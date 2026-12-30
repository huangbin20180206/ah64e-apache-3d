# -*- coding: utf-8 -*-
"""本轮产品五尺寸画面与命中探针，由主代理构建后独立执行。

每个视口保存菜单、地图、简报、实际飞行、暂停、失败结果截图与几何 JSON。
不构建、不提交；外部 frozen wrapper 可指定 OUT，已有同名证据拒绝覆盖。
"""
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from time import monotonic

import pw_harness as H
from test_product_upgrade import READY


ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'artifacts' / 'product-upgrade' / 'visual-r10'
VIEWPORTS = [(320, 568), (667, 375), (1280, 800), (390, 844), (844, 390)]
MOBILE_ACTIONS = ['#mf-start', '#mf-fly', '#mf-flir', '#mf-gun', '#mf-rk',
                  '#mf-hf', '#mf-hoist', '#mf-chaff', '#mf-radar-chaff', '#mf-flare']


def root_geometry(pg):
    geometry = pg.evaluate("""() => ({
        width:innerWidth,height:innerHeight,
        documentWidth:document.documentElement.scrollWidth,
        bodyWidth:document.body.scrollWidth,scrollX,scrollY,
        mapWidth:document.querySelector('#levelmap')?.clientWidth,
        mapScrollWidth:document.querySelector('#levelmap')?.scrollWidth,
        dpr:devicePixelRatio,userAgent:navigator.userAgent
    })""")
    assert geometry['documentWidth'] <= geometry['width'] + 1, '根页面横向溢出: ' + str(geometry)
    assert geometry['bodyWidth'] <= geometry['width'] + 1, 'body 横向溢出: ' + str(geometry)
    assert abs(geometry['scrollX']) <= 1, '页面被横向滚动: ' + str(geometry)
    assert geometry['mapScrollWidth'] <= geometry['mapWidth'] + 1, '地图内部横向溢出: ' + str(geometry)
    return geometry


def measure_hit(pg, selector):
    target = pg.locator(selector)
    count = target.count()
    if count != 1:
        return {'count': count}
    return target.evaluate("""node => {
        const r=node.getBoundingClientRect(), x=r.left+r.width/2,y=r.top+r.height/2;
        const top=document.elementFromPoint(x,y);
        const owns=(px,py)=>{const el=document.elementFromPoint(px,py);return !!el&&(el===node||node.contains(el));};
        const edgeHits={left:owns(r.left+2,y),right:owns(r.right-2,y),
            top:owns(x,r.top+2),bottom:owns(x,r.bottom-2)};
        // 中心仍可点不代表整枚按钮可见；分别检查每层overflow的实际内边界。
        const clipAncestors=[], clippedBy=[];
        for(let parent=node.parentElement;parent;parent=parent.parentElement) {
            const style=getComputedStyle(parent), p=parent.getBoundingClientRect();
            const clipsX=/^(hidden|clip|auto|scroll)$/.test(style.overflowX);
            const clipsY=/^(hidden|clip|auto|scroll)$/.test(style.overflowY);
            if(!clipsX&&!clipsY) continue;
            const sx=parent.offsetWidth?p.width/parent.offsetWidth:1;
            const sy=parent.offsetHeight?p.height/parent.offsetHeight:1;
            const clip={ancestor:parent.id||parent.className||parent.tagName,
                overflowX:style.overflowX,overflowY:style.overflowY,
                left:p.left+parent.clientLeft*sx,top:p.top+parent.clientTop*sy};
            clip.right=clip.left+parent.clientWidth*sx;
            clip.bottom=clip.top+parent.clientHeight*sy;
            clipAncestors.push(clip);
            if((clipsX&&(r.left<clip.left-1||r.right>clip.right+1))
                ||(clipsY&&(r.top<clip.top-1||r.bottom>clip.bottom+1))) clippedBy.push(clip);
        }
        return {count:1,tagName:node.tagName,type:node.getAttribute('type'),
            visible:!!node.getClientRects().length&&getComputedStyle(node).visibility!=='hidden',
            enabled:!node.matches(':disabled'),className:node.className,
            ariaDisabled:node.getAttribute('aria-disabled'),text:node.innerText,
            scrollTop:document.querySelector('#levelmap')?.scrollTop,
            left:r.left,top:r.top,width:r.width,height:r.height,
            right:r.right,bottom:r.bottom,viewportWidth:innerWidth,viewportHeight:innerHeight,
            hit:!!(top && (node===top||node.contains(top))),
            coveredBy:top ? top.id||top.className||top.tagName : null,edgeHits,clipAncestors,clippedBy};
    }""")


def validate_hit(selector, hit):
    assert hit['count'] == 1 and hit['visible'], '目标不可见或不唯一: ' + selector + str(hit)
    assert hit['enabled'], '目标不可操作: ' + selector + str(hit)
    assert hit['width'] > 0 and hit['height'] > 0, selector + ' 无有效面积'
    assert hit['left'] >= -1 and hit['top'] >= -1, selector + ' 左侧或顶部被裁剪: ' + str(hit)
    assert hit['right'] <= hit['viewportWidth'] + 1 and hit['bottom'] <= hit['viewportHeight'] + 1, selector + ' 超出视口: ' + str(hit)
    assert not hit['clippedBy'], selector + ' 被overflow祖先内部裁剪: ' + str(hit)
    assert hit['hit'], selector + ' 中心被其他元素遮挡: ' + str(hit)
    return hit


def assert_hit(pg, selector, *, scroll=False):
    if scroll:
        pg.locator(selector).scroll_into_view_if_needed()
    return validate_hit(selector, measure_hit(pg, selector))


def capture(pg, size, scene, selectors, report):
    # 初始画面不通过scrollIntoView修补；主操作在当前视口必须可以直接命中。
    pg.evaluate('() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    entry = {'viewport': list(size), 'scene': scene, 'targets': {}}
    report['scenes'].append(entry)
    if scene == 'map' and size != (1280, 800):
        task = measure_hit(pg, '#levelmap .lm-lv[data-level="1-1"]')
        entry['firstTaskInitial'] = {key: task.get(key) for key in ('className','ariaDisabled','text','scrollTop')}
        entry['firstTaskInitial']['rect'] = task
        entry['firstTaskInitial']['card'] = measure_hit(pg, '#levelmap .lm-entry[data-level="1-1"]')
        entry['firstTaskInitial']['preview'] = measure_hit(pg, '#levelmap .lm-preview-btn[data-preview="1-1"]')
    if scene == 'map':
        entry['mapSectionsInitial'] = measure_map_sections(pg)
        entry['saveControlsInitial'] = measure_save_controls(pg)
    entry['targets'] = {selector: measure_hit(pg, selector) for selector in selectors}
    path = OUT / ('%dx%d-%s.png' % (*size, scene))
    pg.screenshot(path=str(path), full_page=False)
    entry['screenshot'] = path.relative_to(ROOT).as_posix()
    persist_report(report)
    # 先留首屏截图及原始几何，再判定；此前不得触发任何自动滚动。
    if 'firstTaskInitial' in entry:
        task = entry['firstTaskInitial']['rect']
        assert task.get('scrollTop') == 0, '首屏地图必须处于初始滚动位置: ' + str(task)
        validate_hit('首屏1-1', task)
        for name in ('card', 'preview'):
            rect = entry['firstTaskInitial'][name]
            validate_hit('首屏1-1/' + name, rect)
            assert rect['bottom'] <= size[1] - 8, '首卡或预览未留足底部8px: ' + str(rect)
            assert all(rect['edgeHits'].values()), '首卡或预览四边未命中: ' + str(rect)
        assert task['bottom'] <= size[1] - 8, '首屏任务未留足底部8px: ' + str(task)
        assert not {'locked', 'wip'}.intersection(task['className'].split()) and task['ariaDisabled'] != 'true', '1-1必须可出击: ' + str(task)
        assert all(task['edgeHits'].values()), '首屏1-1边缘被遮挡: ' + str(task)
        validate_save_controls(entry['saveControlsInitial'], expanded=False)
        status = entry['saveControlsInitial']['status']
        assert status['top'] >= -1 and status['bottom'] <= status['viewportHeight']+1 and not status['clippedBy'], '首屏存档状态被裁剪: ' + str(status)
    if scene == 'map' and size == (1280, 800):
        storage = entry['saveControlsInitial']
        entry['desktopColumns'] = pg.evaluate("""() => {const l=document.querySelector('#levelmap .lm-cols').getBoundingClientRect(),
            p=document.querySelector('#levelmap .lm-preview').getBoundingClientRect();return {listRight:l.right,previewLeft:p.left,
            listTop:l.top,listBottom:l.bottom,previewTop:p.top,previewBottom:p.bottom};}""")
        columns = entry['desktopColumns']
        assert columns['listRight'] <= columns['previewLeft'] + 1 and min(columns['listBottom'], columns['previewBottom']) > max(columns['listTop'], columns['previewTop']), '桌面未保留双列: ' + str(columns)
        assert storage['manage']['count'] == 1 and not storage['manage']['visible'], '桌面不应显示存档管理折叠入口: ' + str(storage)
        assert storage['actions']['count'] == 1 and storage['actions']['visible'], '桌面存档动作必须常显: ' + str(storage)
        for name, rect in storage['actionTargets'].items():
            validate_hit('桌面存档' + name, rect)
    entry['root'] = root_geometry(pg)
    for selector, hit in entry['targets'].items():
        validate_hit(selector, hit)
    if scene == 'flight':
        assert_pause_target(pg, size, entry)
    if size != (1280, 800) and scene in ('briefing', 'flight'):
        entry['hud'] = assert_hud_separation(pg)
    return entry


def assert_pause_target(pg, size, entry):
    pause = entry['targets']['#btn-pause']
    entry['pauseTarget'] = {'rect': pause, 'coarsePointer': pg.evaluate("matchMedia('(pointer:coarse)').matches"),
        'neighbors': pg.locator('#top-right button:not(#btn-pause)').evaluate_all("""nodes => nodes.filter(node=>{
            const s=getComputedStyle(node),r=node.getBoundingClientRect();
            return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden'&&Number(s.opacity)>0;
        }).map(node=>{const r=node.getBoundingClientRect();
            return {id:node.id,left:r.left,top:r.top,right:r.right,bottom:r.bottom};})""")}
    touch = size != (1280, 800)
    assert entry['pauseTarget']['coarsePointer'] == touch, '暂停目标必须按实际pointer媒介验收'
    if touch:
        assert pause['width'] >= 44 and pause['height'] >= 44, '触屏暂停目标小于44×44 CSS px: ' + str(pause)
    else:
        assert abs(pause['width']-30) < .1 and abs(pause['height']-30) < .1, '桌面暂停目标必须保持30×30: ' + str(pause)
    assert all(pause['edgeHits'].values()), '暂停按钮边缘未命中: ' + str(pause)
    for neighbor in entry['pauseTarget']['neighbors']:
        assert min(pause['right'],neighbor['right']) <= max(pause['left'],neighbor['left']) or min(pause['bottom'],neighbor['bottom']) <= max(pause['top'],neighbor['top']), ('暂停按钮与顶栏按钮相交',pause,neighbor)


def assert_hud_separation(pg):
    # 检查显示面板本身和全部操作区；不以文字透明或强制点击掩盖遮挡。
    boxes = pg.evaluate("""() => {
        const out={};
        for (const id of ['mission','guide','tac-radar','mode-chip','sortie-feedback','mfire','mstick-l','mstick-r','btn-pause']) {
            const el=document.getElementById(id), s=el&&getComputedStyle(el);
            if (!el||s.display==='none'||s.visibility==='hidden'||Number(s.opacity)===0) continue;
            const r=el.getBoundingClientRect();
            if (r.width>0&&r.height>0) out[id]={left:r.left,top:r.top,right:r.right,bottom:r.bottom};
        }
        return out;
    }""")
    for name, box in boxes.items():
        assert box['left'] >= -1 and box['top'] >= -1, (name, box)
        assert box['right'] <= pg.viewport_size['width']+1 and box['bottom'] <= pg.viewport_size['height']+1, (name, box)
    # 模式状态若显示，必须和雷达（包含header）及其他HUD/操作区互相避让。
    informational = ['mission','guide','tac-radar','mode-chip','sortie-feedback']
    controls = ['mfire','mstick-l','mstick-r','btn-pause']
    pairs = [(a,b) for a in informational for b in controls]
    pairs += [(a,b) for index,a in enumerate(informational) for b in informational[index+1:]]
    for a,b in pairs:
        if a not in boxes or b not in boxes:
            continue
        x,y=boxes[a],boxes[b]
        assert min(x['right'],y['right'])-max(x['left'],y['left']) <= 1 or min(x['bottom'],y['bottom'])-max(x['top'],y['top']) <= 1, ('HUD区域重叠',a,b,x,y)
    return boxes


def activate(pg, selector, touch):
    if touch:
        pg.locator(selector).tap()
    else:
        pg.locator(selector).click()


def map_position(pg):
    return pg.evaluate("""() => ({scrollTop:document.querySelector('#levelmap').scrollTop,
        listScrollTop:document.querySelector('#levelmap .lm-cols').scrollTop,
        previewScrollTop:document.querySelector('#levelmap .lm-preview').scrollTop,
        chaptersScrollLeft:document.querySelector('#levelmap .lm-chapters').scrollLeft,
        focusedId:document.activeElement.id})""")


def measure_map_sections(pg):
    return pg.evaluate("""() => {
        const map=document.querySelector('#levelmap'),sections={};
        const selectors={head:'.lm-head',savebar:'.lm-savebar',tools:'.lm-tools',chapters:'.lm-chapters',
            operationLead:'.lm-operation-lead',firstChapterHeading:'.lm-ch[data-chapter="1"] .lm-chh',
            firstTask:'.lm-lv[data-level="1-1"]'};
        for(const [name,selector] of Object.entries(selectors)) {
            const nodes=map.querySelectorAll(selector),node=nodes[0];
            if(!node){sections[name]={selector,count:0};continue;}
            const r=node.getBoundingClientRect(),s=getComputedStyle(node);
            sections[name]={selector,count:nodes.length,rect:{left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height},
                computed:{margin:{top:s.marginTop,right:s.marginRight,bottom:s.marginBottom,left:s.marginLeft},
                    padding:{top:s.paddingTop,right:s.paddingRight,bottom:s.paddingBottom,left:s.paddingLeft}}};
        }
        return {scrollTop:map.scrollTop,scrollX,scrollY,sections};
    }""")


def check_desktop_context_resize(pg, entry, mark_stage):
    evidence = entry['contextResize'] = {'initialPosition': map_position(pg),
        'initialViewport': pg.viewport_size, 'initialCoarsePointer': pg.evaluate("matchMedia('(pointer:coarse)').matches")}
    assert not evidence['initialCoarsePointer'], '桌面尺寸切换必须保留fine pointer上下文'
    mark_stage('context-resize/focus-export')
    pg.locator('#levelmap .lm-sb-export').focus()
    evidence['exportFocused'] = pg.locator('#levelmap .lm-sb-export').evaluate('node=>document.activeElement===node')
    assert evidence['exportFocused'], '尺寸切换前导出入口未真正聚焦'
    mark_stage('context-resize/to-short')
    pg.set_viewport_size({'width': 844, 'height': 390})
    pg.evaluate('() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    short = evidence['short'] = {'viewport': pg.viewport_size,
        'coarsePointer': pg.evaluate("matchMedia('(pointer:coarse)').matches"),
        'saveControls': measure_save_controls(pg), 'positionBeforeTab': map_position(pg)}
    assert not short['coarsePointer'], '同页缩放不能切换成触屏上下文'
    validate_save_controls(short['saveControls'], expanded=False)
    mark_stage('context-resize/tab-from-hidden-action')
    pg.keyboard.press('Tab')
    focused = '#levelmap:focus, #levelmap :focus'
    short['afterTab'] = {'position': map_position(pg), 'target': measure_hit(pg, focused),
        'activeElement': pg.evaluate("() => {const node=document.activeElement;return {id:node.id,className:node.className,tagName:node.tagName};}")}
    validate_hit('同页缩放后Tab焦点目标', short['afterTab']['target'])
    short['afterTab']['operable'] = pg.locator(focused).evaluate("node=>node.matches('button,input,select,textarea,a[href],[role=button]')&&!node.matches(':disabled')&&node.getAttribute('aria-disabled')!=='true'")
    assert short['afterTab']['operable'], '同页缩放后Tab必须落在地图内可操作目标: ' + str(short)
    short['afterTab']['hiddenSaveAction'] = pg.locator(focused).evaluate("node=>!!node.closest('#lm-save-actions')")
    assert not short['afterTab']['hiddenSaveAction'], '真实Tab落入收起存档动作: ' + str(short)
    short['root'] = root_geometry(pg)
    mark_stage('context-resize/to-desktop')
    pg.set_viewport_size(evidence['initialViewport'])
    pg.evaluate('() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    restored = evidence['desktopRestored'] = measure_save_controls(pg)
    assert restored['manage']['count'] == 1 and not restored['manage']['visible'], '恢复桌面后存档管理入口未隐藏: ' + str(restored)
    assert restored['actions']['count'] == 1 and restored['actions']['visible'] and all(rect['visible'] for rect in restored['actionTargets'].values()), '恢复桌面后存档动作未显示: ' + str(restored)
    evidence['progressUnchanged'] = short['saveControls']['progress'] == restored['progress'] == entry['saveControlsInitial']['progress']
    assert evidence['progressUnchanged'], '同页尺寸切换改变了战役存档: ' + str(evidence)
    pg.evaluate("""initial => { const box=document.querySelector('#levelmap');
        document.getElementById(initial.focusedId)?.focus({preventScroll:true});
        box.querySelector('.lm-cols').scrollTop=initial.listScrollTop;
        box.querySelector('.lm-preview').scrollTop=initial.previewScrollTop;
        box.querySelector('.lm-chapters').scrollLeft=initial.chaptersScrollLeft;
        box.scrollTop=initial.scrollTop; }""", evidence['initialPosition'])
    evidence['restoredPosition'] = map_position(pg)
    assert evidence['restoredPosition'] == evidence['initialPosition'], '同页尺寸切换后未恢复初始地图焦点/滚动: ' + str(evidence)


def preview_diagnostic(pg):
    # 单次只读快照；即使页面意外关闭，诊断失败也不能覆盖原等待异常。
    try:
        return pg.evaluate("""() => {
            const heading=document.querySelector('#levelmap .lm-preview-title'),
                r=heading?.getBoundingClientRect(), active=document.activeElement,
                map=document.querySelector('#levelmap');
            return {url:location.href,performanceNow:performance.now(),
                viewport:{width:innerWidth,height:innerHeight},
                heading:r?{left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height,
                    text:heading.innerText,className:heading.className,
                    scrollMarginTop:getComputedStyle(heading).scrollMarginTop}:null,
                focusedHeading:!!heading&&active===heading,
                activeElement:active?{id:active.id,className:active.className,tagName:active.tagName}:null,
                scrollSnapshot:{scrollTop:map?.scrollTop,scrollHeight:map?.scrollHeight,clientHeight:map?.clientHeight,
                    listScrollTop:map?.querySelector('.lm-cols')?.scrollTop,
                    previewScrollTop:map?.querySelector('.lm-preview')?.scrollTop,
                    chaptersScrollLeft:map?.querySelector('.lm-chapters')?.scrollLeft,scrollX,scrollY}};
        }""")
    except Exception as error:
        return {'diagnosticError': str(error), 'capturedAt': datetime.now(timezone.utc).isoformat()}


def track_page_stages(pg, report, size, preparation):
    activity = {'viewport': list(size), 'currentStage': 'page-created', 'url': pg.url,
                'navigationIndex': 0, 'documentNavigationCount': 0,
                'performanceNow': None, 'performanceSampleAt': None}
    sampled_clock = monotonic()

    def mark_stage(name, *, sample=True):
        nonlocal sampled_clock
        activity['currentStage'] = name
        activity['stageChangedAt'] = datetime.now(timezone.utc).isoformat()
        if sample:
            sampled_clock = monotonic()
            activity.update(pg.evaluate('() => ({url:location.href,performanceNow:performance.now(),missionPhase:window.__dbg?.S?._mission?.phase ?? null})'))
            activity['performanceSampleAt'] = datetime.now(timezone.utc).isoformat()
        report['stageTimeline'].append(dict(activity))

    def navigated(frame):
        nonlocal sampled_clock
        if frame != pg.main_frame:
            return
        activity.update(url=frame.url, navigationIndex=activity['navigationIndex']+1,
                        performanceNow=None, performanceSampleAt=None)
        preparation['frameNavigationCount'] = activity['navigationIndex']
        sampled_clock = monotonic()
        report['stageTimeline'].append({**activity, 'event': 'navigation',
                                       'observedAt': datetime.now(timezone.utc).isoformat()})

    def navigation_requested(request):
        # replaceState也会产生framenavigated；只将主框架文档请求算作真正重载。
        if request.is_navigation_request() and request.resource_type == 'document' and request.frame == pg.main_frame:
            preparation['documentNavigationCount'] += 1
            preparation['documentNavigationUrls'].append(request.url)
            activity['documentNavigationCount'] = preparation['documentNavigationCount']
            if preparation['documentNavigationCount'] > 1:
                preparation['singleFreshNavigation'] = False

    def record_error(kind, message, location=None):
        # 回调只用事件数据与阶段缓存，不在导航/关页期间发起异步DOM读取。
        report['errors'].append(message)
        report['errorEvents'].append({**activity, 'kind': kind, 'message': message,
            'location': location, 'receivedAt': datetime.now(timezone.utc).isoformat(),
            'millisecondsAfterPerformanceSample': (monotonic()-sampled_clock)*1000
                if activity['performanceNow'] is not None else None})

    pg.on('framenavigated', navigated)
    pg.on('request', navigation_requested)
    pg.on('pageerror', lambda error: record_error('pageerror', str(error)))
    pg.on('console', lambda message: record_error('console', message.text, message.location)
          if message.type == 'error' else None)
    pg.on('requestfailed', lambda request: record_error('requestfailed', str(request.failure),
        {'url': request.url, 'method': request.method, 'resourceType': request.resource_type}))
    pg.on('response', lambda response: record_error('http', 'HTTP ' + str(response.status) + ' ' + response.url,
        {'url': response.url, 'status': response.status, 'resourceType': response.request.resource_type})
        if response.status >= 400 else None)
    return mark_stage


def prepare_single_fresh_navigation(pg, context, preparation):
    # 每尺寸均由全新context提供空存储，无需清档后再次中断资源加载。
    preparation['storageBeforeNavigation'] = context.storage_state()
    assert preparation['storageBeforeNavigation']['origins'] == [], '视觉专项导航前必须为空存储context: ' + str(preparation)
    preparation['url'] = H.BASE + '/?launch=1&nocine=1&nocut=1'
    pg.goto(preparation['url'], wait_until='domcontentloaded')
    pg.wait_for_function(READY, timeout=90000)
    pg.wait_for_function("() => __dbg.S.app === 'menu' && !document.querySelector('#ln-continue').disabled")
    preparation['singleFreshNavigation'] = preparation['documentNavigationCount'] == 1
    assert preparation['singleFreshNavigation'], '视觉专项准备必须只导航一次: ' + str(preparation)


def measure_save_controls(pg):
    manage = pg.locator('#levelmap .lm-sb-manage')
    return {'manage': measure_hit(pg, '#levelmap .lm-sb-manage'),
        'expanded': manage.get_attribute('aria-expanded') if manage.count() == 1 else None,
        'controls': manage.get_attribute('aria-controls') if manage.count() == 1 else None,
        'status': measure_hit(pg, '#levelmap .lm-sb-status'),
        'actions': measure_hit(pg, '#lm-save-actions'),
        'tip': measure_hit(pg, '#levelmap .lm-sb-tip'),
        'actionTargets': {name: measure_hit(pg, '#levelmap .lm-sb-' + name)
                          for name in ('export','import','unlock','reset')},
        'progress': pg.evaluate("""() => ({json:__dbg.progress.exportJson(),
            localStorage:localStorage.getItem('ah64_progress')})""")}


def validate_save_controls(storage, *, expanded):
    manage = validate_hit('存档管理', storage['manage'])
    assert manage['tagName'] == 'BUTTON' and manage['type'] == 'button', '存档管理必须是真实按钮: ' + str(storage)
    assert manage['width'] >= 44 and manage['height'] >= 44, '存档管理目标小于44×44: ' + str(storage)
    assert storage['expanded'] == str(expanded).lower() and storage['controls'] == 'lm-save-actions', '存档管理ARIA未同步: ' + str(storage)
    assert storage['status']['count'] == 1 and storage['status']['visible'] and storage['status']['text'].strip(), '存档状态未保留: ' + str(storage)
    assert storage['actions']['count'] == 1 and storage['actions']['visible'] == expanded, '存档动作展开状态错误: ' + str(storage)
    assert all(rect['count'] == 1 and rect['visible'] == expanded for rect in storage['actionTargets'].values()), '存档动作入口显示状态错误: ' + str(storage)
    assert storage['tip']['count'] == 1 and storage['tip']['visible'] == expanded, '存档说明未随管理展开: ' + str(storage)
    assert storage['tip']['text'] == '换浏览器/清除缓存可导出备份；支持一键开启演练特权自由选关', '存档说明不完整: ' + str(storage)


def wait_save_expanded(pg, expanded):
    pg.wait_for_function("""expanded => {const button=document.querySelector('#levelmap .lm-sb-manage'),
        actions=document.querySelector('#lm-save-actions');
        return button.getAttribute('aria-expanded')===String(expanded)
            &&!!actions.getClientRects().length===expanded;}""", arg=expanded)


def check_short_screen_access(pg, entry, touch, mark_stage):
    evidence = entry['shortScreenAccessibility'] = {'initial': map_position(pg), 'entries': {}}

    def reach(name, selector):
        mark_stage('map-access/' + name)
        pg.locator(selector).scroll_into_view_if_needed()
        value = evidence['entries'][name] = {'selector': selector, 'rect': measure_hit(pg, selector),
                                             'position': map_position(pg)}
        validate_hit(selector, value['rect'])
        value['root'] = root_geometry(pg)
        return value

    value = reach('manageExpand', '#levelmap .lm-sb-manage')
    activate(pg, value['selector'], touch)
    wait_save_expanded(pg, True)
    value['after'] = measure_save_controls(pg)
    validate_save_controls(value['after'], expanded=True)
    value['progressUnchanged'] = value['after']['progress'] == entry['saveControlsInitial']['progress']
    assert value['progressUnchanged'], '展开存档管理改变了存档: ' + str(value)
    # 难度真实点击会重建地图，展开状态及被点击控件焦点都应保留。
    for difficulty in ('rookie', 'standard'):
        value = reach('expandedDifficulty-' + difficulty, '#levelmap .lm-dchip[data-diff="' + difficulty + '"]')
        activate(pg, value['selector'], touch)
        pg.wait_for_function("difficulty => document.querySelector('#levelmap .lm-dchip[data-diff='+difficulty+']').getAttribute('aria-checked')==='true'", arg=difficulty)
        value['saveStateAfterRebuild'] = measure_save_controls(pg)
        value['focusRetained'] = pg.locator(value['selector']).evaluate('node=>document.activeElement===node')
        validate_save_controls(value['saveStateAfterRebuild'], expanded=True)
        assert value['focusRetained'], '展开后切换难度未保留真实按钮焦点: ' + str(value)
        value['progressUnchanged'] = value['saveStateAfterRebuild']['progress'] == entry['saveControlsInitial']['progress']
        assert value['progressUnchanged'], '切换难度改变了战役存档: ' + str(value)

    for mode in ('export', 'import'):
        selector = '#levelmap .lm-sb-' + mode
        value = reach(mode, selector)
        activate(pg, selector, touch)
        pg.wait_for_function("() => getComputedStyle(document.querySelector('#save-modal')).display!=='none'")
        value['opened'] = pg.locator('#sm-text').evaluate("node=>({title:document.querySelector('#sm-title').innerText,readOnly:node.readOnly,hasCode:!!node.value,code:node.value})")
        assert ('导出' if mode == 'export' else '导入') in value['opened']['title'], value
        assert value['opened']['readOnly'] == (mode == 'export'), value
        if mode == 'export':
            assert value['opened']['hasCode'], '导出入口未生成存档代码'
        value['progressWhileOpen'] = pg.evaluate("() => ({json:__dbg.progress.exportJson(),localStorage:localStorage.getItem('ah64_progress')})")
        assert value['progressWhileOpen'] == entry['saveControlsInitial']['progress'], '存档模态改变了存档: ' + str(value)
        value['closeTarget'] = measure_hit(pg, '#sm-close')
        validate_hit('#sm-close', value['closeTarget'])
        activate(pg, '#sm-close', touch)
        pg.wait_for_function("() => getComputedStyle(document.querySelector('#save-modal')).display==='none'")

    # 会改变存档的入口只验实际滚动、完整裁剪边界与elementFromPoint命中。
    reach('saveExplanation', '#levelmap .lm-sb-tip')
    reach('practice', '#levelmap .lm-sb-unlock')
    reach('reset', '#levelmap .lm-sb-reset')

    value = reach('search', '#lm-search')
    activate(pg, '#lm-search', touch)
    pg.locator('#lm-search').fill('1-1')
    value['filteredLevels'] = pg.locator('#levelmap .lm-entry:not([hidden])').evaluate_all('nodes=>nodes.map(node=>node.dataset.level)')
    assert value['filteredLevels'] == ['1-1'], '真实搜索未筛出1-1: ' + str(value)
    reach('clearSearch', '#levelmap .lm-clear')
    activate(pg, '#levelmap .lm-clear', touch)
    value = reach('status', '#lm-status')
    pg.locator('#lm-status').select_option('available')
    value['availableClasses'] = pg.locator('#levelmap .lm-entry:not([hidden]) .lm-lv').evaluate_all('nodes=>nodes.map(node=>node.className)')
    assert value['availableClasses'] and all('locked' not in cls.split() and 'wip' not in cls.split() for cls in value['availableClasses']), value
    pg.locator('#lm-status').select_option('all')
    value = reach('lastChapter', '#levelmap .lm-chapter[data-chapter="5"]')
    activate(pg, value['selector'], touch)
    value['pressedAfter'] = pg.locator(value['selector']).get_attribute('aria-pressed')
    value['filteredLevels'] = pg.locator('#levelmap .lm-entry:not([hidden])').evaluate_all('nodes=>nodes.map(node=>node.dataset.level)')
    assert value['pressedAfter'] == 'true' and value['filteredLevels'] and all(level.startswith('5-') for level in value['filteredLevels']), value
    reach('allChapters', '#levelmap .lm-chapter[data-chapter=""]')
    activate(pg, '#levelmap .lm-chapter[data-chapter=""]', touch)

    value = reach('activePreview', '#levelmap .lm-preview-btn[data-preview="1-1"]')
    value['before'] = map_position(pg)
    activate(pg, value['selector'], touch)
    value['afterTapDiagnostic'] = preview_diagnostic(pg)
    value['previewWaitPassed'] = False
    mark_stage('map-access/activePreview-wait')
    try:
        pg.wait_for_function("""() => { const node=document.querySelector('#levelmap .lm-preview-title'),r=node.getBoundingClientRect();
            return document.activeElement===node&&r.top>=0&&r.bottom<=innerHeight; }""")
        value['previewWaitPassed'] = True
    finally:
        value['finalDiagnostic'] = preview_diagnostic(pg)
        mark_stage('map-access/activePreview-wait-finished', sample=False)
    value['heading'] = measure_hit(pg, '#levelmap .lm-preview-title')
    value['after'] = map_position(pg)
    value['focusedHeading'] = pg.locator('#levelmap .lm-preview-title').evaluate('node=>document.activeElement===node')
    validate_hit('主动预览标题', value['heading'])
    assert value['focusedHeading'] and value['after']['scrollTop'] > value['before']['scrollTop'], '主动预览未滚动并聚焦标题: ' + str(value)
    assert pg.locator(value['selector']).get_attribute('aria-pressed') == 'true', value
    reach('previewStart', '#levelmap .lm-preview-start')
    # 返回路径必须实际点击，不能用末尾现场恢复替代。
    back = evidence['previewReturn'] = {'sourceSelector': value['selector'],
        'source': pg.locator(value['selector']).evaluate('node=>({tag:node.tagName,preview:node.dataset.preview,text:node.innerText})'),
        'originPosition': value['before'], 'beforeClick': map_position(pg)}
    reach('previewBack', '#levelmap .lm-preview-back')
    activate(pg, '#levelmap .lm-preview-back', touch)
    pg.wait_for_function('selector => document.activeElement===document.querySelector(selector)', arg=back['sourceSelector'])
    back['afterClick'] = map_position(pg)
    back['sourceRestored'] = pg.locator(back['sourceSelector']).evaluate('node=>node===document.activeElement')
    back['sourceHit'] = measure_hit(pg, back['sourceSelector'])
    validate_hit('返回预览来源', back['sourceHit'])
    assert back['sourceRestored'], '返回任务列表没有恢复来源焦点: ' + str(back)
    for key in ('scrollTop', 'listScrollTop'):
        assert abs(back['afterClick'][key] - back['originPosition'][key]) <= 1, '返回列表滚动未恢复: ' + str(back)
    value = reach('manageCollapse', '#levelmap .lm-sb-manage')
    activate(pg, value['selector'], touch)
    wait_save_expanded(pg, False)
    value['after'] = measure_save_controls(pg)
    validate_save_controls(value['after'], expanded=False)
    value['progressUnchanged'] = value['after']['progress'] == entry['saveControlsInitial']['progress']
    assert value['progressUnchanged'], '存档工具辅助路径改变了原始存档: ' + str(value)
    # 辅助入口验收后恢复首屏焦点与内部滚动，再从任务卡真实出击。
    pg.evaluate("""initial => { const box=document.querySelector('#levelmap');
        document.getElementById(initial.focusedId)?.focus({preventScroll:true});
        box.querySelector('.lm-cols').scrollTop=initial.listScrollTop;
        box.querySelector('.lm-preview').scrollTop=initial.previewScrollTop;
        box.querySelector('.lm-chapters').scrollLeft=initial.chaptersScrollLeft;
        box.scrollTop=initial.scrollTop; }""", evidence['initial'])
    evidence['restoredInitial'] = map_position(pg)
    assert evidence['restoredInitial'] == evidence['initial'], '辅助入口检查后未恢复初始焦点/滚动: ' + str(evidence)


def persist_report(report):
    (OUT / 'geometry.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')


def supplemental(pg, size, name, report):
    path = OUT / ('%dx%d-%s.png' % (*size, name))
    assert not path.exists(), '补充证据拒绝覆盖: ' + str(path)
    pg.screenshot(path=str(path), full_page=False)
    report.setdefault('supplementalScreenshots', []).append(path.relative_to(ROOT).as_posix())
    persist_report(report)


def reading_snapshot(pg, kind):
    owner = '#session-content' if kind == 'pause' else '#mission-body'
    hint = '#session-reading' if kind == 'pause' else '#mission-reading'
    # 等待实际布局与原生scroll事件完成；不写scrollTop、不刷新产品控制器。
    pg.evaluate('() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    value = pg.locator(owner).evaluate("""node => ({id:node.id,scrollHeight:node.scrollHeight,
        clientHeight:node.clientHeight,scrollTop:node.scrollTop,
        remaining:node.scrollHeight-node.clientHeight-node.scrollTop,
        focused:node===document.activeElement,tabindex:node.getAttribute('tabindex'),
        role:node.getAttribute('role'),label:node.getAttribute('aria-label'),
        overflowY:getComputedStyle(node).overflowY})""")
    value['hint'] = pg.locator(hint).evaluate("""node=>({hidden:node.hidden,text:node.querySelector('span').textContent,
        disabled:node.querySelector('button').disabled,controls:node.querySelector('button').getAttribute('aria-controls')})""")
    value['button'] = measure_hit(pg, hint + ' button')
    return value


def assert_reading_hint(value):
    hint = value['hint']
    assert value['clientHeight'] > 0 and value['overflowY'] in ('auto', 'scroll'), '实际阅读owner未有界滚动: ' + str(value)
    assert value['tabindex'] == '0' and value['role'] == 'region' and value['label'], '阅读owner键盘/名称缺失: ' + str(value)
    assert hint['controls'] == value['id'], '下翻未关联实际owner: ' + str(value)
    overflow = value['scrollHeight'] > value['clientHeight'] + 1
    if not overflow:
        assert hint['hidden'], '无溢出仍显示提示: ' + str(value)
    else:
        assert not hint['hidden'] and hint['text'], '真实溢出没有提示: ' + str(value)
        if value['remaining'] > 1:
            button = validate_hit('真实下翻按钮', value['button'])
            assert button['width'] >= 44 and button['height'] >= 44 and all(button['edgeHits'].values()), '下翻未达44px或四边被遮挡: ' + str(value)
            assert not hint['disabled'] and '下方还有' in hint['text'], '余文提示状态错误: ' + str(value)
        else:
            assert hint['disabled'] and '已到内容末尾' in hint['text'], '到底状态不明确: ' + str(value)


def reading_invariant(pg, kind):
    return pg.evaluate("""kind => {const m=__dbg.S._mission;return {
        paused:__dbg.HOST.uiSession.paused,phase:m.phase,frozen:!!m.frozen,
        time:kind==='pause'?__dbg.S.time:null,t0:m.t0,
        save:localStorage.getItem('ah64_progress'),json:__dbg.progress.exportJson()};}""", kind)


def native_reading_keys(pg, kind, evidence):
    owner = '#session-content' if kind == 'pause' else '#mission-body'
    pg.locator(owner).focus()
    pg.keyboard.press('Home')
    pg.wait_for_function('selector=>document.querySelector(selector).scrollTop<=1', arg=owner)
    evidence['homeBefore'] = reading_snapshot(pg, kind)
    assert evidence['homeBefore']['focused'], '实际阅读区未聚焦'
    pg.keyboard.press('PageDown')
    if evidence['homeBefore']['remaining'] > 1:
        pg.wait_for_function('selector=>document.querySelector(selector).scrollTop>0', arg=owner)
    evidence['pageDown'] = reading_snapshot(pg, kind)
    pg.keyboard.press('End')
    pg.wait_for_function('selector=>{const n=document.querySelector(selector);return n.scrollHeight-n.clientHeight-n.scrollTop<=1}', arg=owner)
    evidence['end'] = reading_snapshot(pg, kind)
    assert_reading_hint(evidence['end'])
    pg.keyboard.press('Home')
    pg.wait_for_function('selector=>document.querySelector(selector).scrollTop<=1', arg=owner)
    evidence['homeAfter'] = reading_snapshot(pg, kind)
    assert_reading_hint(evidence['homeAfter'])


def click_reader_to_end(pg, kind, evidence, touch, report):
    import math
    hint = '#session-reading' if kind == 'pause' else '#mission-reading'
    owner = '#session-content' if kind == 'pause' else '#mission-body'
    start = evidence['beforeClicks'] = reading_snapshot(pg, kind)
    assert_reading_hint(start)
    # 内容高度决定有限点击次数；硬上限拒绝不合理高度，不等待性能数值达标。
    bound = math.ceil(start['scrollHeight'] / max(1, start['clientHeight'] - 16)) + 2
    evidence['clickBound'] = bound
    evidence['clicks'] = []
    assert bound <= 64, '阅读内容超出本专项有界点击范围: ' + str(start)
    for _ in range(bound):
        before = reading_snapshot(pg, kind)
        if before['remaining'] <= 1:
            break
        activate(pg, hint + ' button', touch)
        pg.wait_for_function('arg=>document.querySelector(arg.selector).scrollTop>arg.before',
                             arg={'selector': owner, 'before': before['scrollTop']})
        after = reading_snapshot(pg, kind)
        evidence['clicks'].append(after)
        persist_report(report)
        assert_reading_hint(after)
    evidence['atEnd'] = reading_snapshot(pg, kind)
    persist_report(report)
    assert evidence['atEnd']['remaining'] <= 1, '有界真实下翻未到末尾: ' + str(evidence)
    assert_reading_hint(evidence['atEnd'])


def check_pause_reading(pg, size, entry, report, touch, mark_stage):
    mark_stage('pause-reading/initial')
    evidence = entry['reading'] = {'initial': reading_snapshot(pg, 'pause'),
        'beforeState': reading_invariant(pg, 'pause')}
    persist_report(report)
    assert_reading_hint(evidence['initial'])
    # resume紧邻owner，真实Tab进入并用Shift+Tab退回，再次Tab进入。
    pg.locator('#session-resume').focus()
    pg.keyboard.press('Tab')
    evidence['tabEntered'] = pg.locator('#session-content').evaluate('node=>document.activeElement===node')
    pg.keyboard.press('Shift+Tab')
    evidence['shiftTabReturned'] = pg.locator('#session-resume').evaluate('node=>document.activeElement===node')
    pg.keyboard.press('Tab')
    evidence['tabReentered'] = pg.locator('#session-content').evaluate('node=>document.activeElement===node')
    assert evidence['tabEntered'] and evidence['shiftTabReturned'] and evidence['tabReentered'], 'Tab/Shift+Tab无法进入阅读区: ' + str(evidence)
    mark_stage('pause-reading/native-keys')
    native_reading_keys(pg, 'pause', evidence.setdefault('nativeKeys', {}))
    mark_stage('pause-reading/down-button')
    click_reader_to_end(pg, 'pause', evidence, touch, report)
    supplemental(pg, size, 'pause-reading-end', report)
    pg.locator('#session-content').focus()
    pg.keyboard.press('Home')
    pg.wait_for_function("() => document.querySelector('#session-content').scrollTop<=1")
    evidence['afterUp'] = reading_snapshot(pg, 'pause')
    assert_reading_hint(evidence['afterUp'])
    # 只用原生方向键改变一次select，再反向恢复原值。
    pg.locator('#session-quality').scroll_into_view_if_needed()
    pg.locator('#session-quality').focus()
    select = evidence['selectKeys'] = pg.locator('#session-quality').evaluate('node=>({before:node.value,index:node.selectedIndex,count:node.options.length})')
    down = select['index'] < select['count'] - 1
    pg.keyboard.press('ArrowDown' if down else 'ArrowUp')
    select['changed'] = pg.locator('#session-quality').input_value()
    assert select['changed'] != select['before'], 'select方向键未保留原生选项切换: ' + str(select)
    pg.keyboard.press('ArrowUp' if down else 'ArrowDown')
    select['restored'] = pg.locator('#session-quality').input_value()
    assert select['restored'] == select['before'], '原生select未恢复原值: ' + str(select)
    evidence['afterState'] = reading_invariant(pg, 'pause')
    persist_report(report)
    assert evidence['afterState'] == evidence['beforeState'] and evidence['afterState']['paused'], '暂停阅读改变任务时间/存档/状态: ' + str(evidence)


def result_actions(pg):
    return pg.locator('#mission-body').evaluate("""body=>{const actions=body.querySelector('.mact'),summary=body.querySelector('.mission-summary'),
        a=actions.getBoundingClientRect(),s=summary.getBoundingClientRect(),primary=actions.querySelector('.mission-primary');
        return {first:body.firstElementChild===actions,visualBefore:a.top<=s.top,sticky:getComputedStyle(actions).position,
            stickyTop:getComputedStyle(actions).top,primary:primary?.id,primaryClass:primary?.className,
            primaryBackground:primary?getComputedStyle(primary).backgroundColor:null,
            mapPrimary:!!actions.querySelector('#res-map.mission-primary')};}""")


def check_result_reading(pg, size, entry, report, touch, mark_stage):
    mark_stage('result-reading/initial')
    evidence = entry['reading'] = {'initial': reading_snapshot(pg, 'result'),
        'actions': result_actions(pg), 'beforeState': reading_invariant(pg, 'result')}
    persist_report(report)
    actions = evidence['actions']
    assert actions['first'] and actions['visualBefore'] and actions['sticky'] == 'sticky' and actions['stickyTop'] == '0px', '结果操作条不在DOM/视觉首位或未sticky: ' + str(actions)
    assert actions['primary'] == 'res-retry' and 'on' in actions['primaryClass'].split() and not actions['mapPrimary'], '失败主行动样式或次序错误: ' + str(actions)
    evidence['initialPrimaryHit'] = measure_hit(pg, '#res-retry')
    target = evidence['initialPrimaryHit']
    persist_report(report)
    validate_hit('失败初始主行动', target)
    assert target['width'] >= 44 and target['height'] >= 44 and all(target['edgeHits'].values()), '失败初始主行动未达44px或四边被遮挡: ' + str(target)
    assert_reading_hint(evidence['initial'])
    click_reader_to_end(pg, 'result', evidence.setdefault('collapsed', {}), touch, report)
    mark_stage('result-reading/expand-report')
    pg.locator('#mission-body .mission-report > summary').scroll_into_view_if_needed()
    activate(pg, '#mission-body .mission-report > summary', touch)
    pg.wait_for_function("() => document.querySelector('#mission-body .mission-report').open")
    evidence['expanded'] = {'initial': reading_snapshot(pg, 'result')}
    persist_report(report)
    assert_reading_hint(evidence['expanded']['initial'])
    pg.locator('#mission-body').focus()
    pg.keyboard.press('Home')
    pg.wait_for_function("() => document.querySelector('#mission-body').scrollTop<=1")
    click_reader_to_end(pg, 'result', evidence['expanded'], touch, report)
    evidence['lastContentSelector'] = pg.locator('#mission-body .mission-report').evaluate("""node=>{let selector='#mission-body .mission-report';
        while(node.lastElementChild){node=node.lastElementChild;selector+=' > :last-child';}return selector;}""")
    evidence['lastContent'] = measure_hit(pg, evidence['lastContentSelector'])
    evidence['stickyRetry'] = measure_hit(pg, '#res-retry')
    evidence['stickyMap'] = measure_hit(pg, '#res-map')
    evidence['hintRect'] = measure_hit(pg, '#mission-reading')
    supplemental(pg, size, 'result-report-end', report)
    validate_hit('完整战报末条', evidence['lastContent'])
    for label in ('stickyRetry', 'stickyMap'):
        target = validate_hit(label, evidence[label])
        assert target['width'] >= 44 and target['height'] >= 44 and all(target['edgeHits'].values()), '结果动作未44px或四边被遮挡: ' + str(target)
    hint = evidence['hintRect']
    if hint['visible']:
        assert evidence['stickyRetry']['bottom'] <= hint['top'] + 1, '提示覆盖sticky主行动: ' + str(evidence)
    evidence['afterState'] = reading_invariant(pg, 'result')
    persist_report(report)
    assert evidence['afterState'] == evidence['beforeState'] and evidence['afterState']['frozen'], '结果滚读改变冻结/阶段/存档: ' + str(evidence)


def check_desktop_reading_supplements(pg, size, report, mark_stage):
    mark_stage('desktop-reading/long-messages')
    evidence = report['desktopReadingSupplement'] = {'beforeState': reading_invariant(pg, 'result'),
        'lifecycleCountCoverage': 'UNAVAILABLE: readingHint has sync/stop/refresh only; no listener/observer counts',
        'successActionBrowserCoverage': 'NOT_RUN: completeMission is not a public __dbg API; source tests and independent review cover next/final actions'}
    pg.evaluate("""() => {for(let n=0;n<32;n++) __dbg.HOST.notifications.record('r11-message-'+String(n).padStart(2,'0')+' 受控长消息：记录行动状态，检查暂停全文滚动与末条可达。');}""")
    evidence['messages'] = pg.evaluate('__dbg.HOST.notifications.list()')
    assert len(evidence['messages']) == 32 and len({m['text'] for m in evidence['messages']}) == 32
    evidence['cycles'] = []
    for index in range(3):
        pg.locator('#btn-pause').focus()
        activate(pg, '#btn-pause', False)
        wait_session_state(pg, True)
        cycle = {'opened': session_state(pg), 'messageTexts': pg.locator('#session-messages li').all_text_contents()}
        evidence['cycles'].append(cycle)
        assert len(cycle['messageTexts']) == 32 and len(set(cycle['messageTexts'])) == 32, '重复开关出现重复消息DOM: ' + str(cycle)
        if index == 0:
            pg.locator('#session-content').focus()
            pg.keyboard.press('Home')
            pg.wait_for_function("() => document.querySelector('#session-content').scrollTop<=1")
            long = evidence['longReading'] = {'initial': reading_snapshot(pg, 'pause'), 'state': reading_invariant(pg, 'pause')}
            assert long['initial']['remaining'] > 1, '32条长消息未形成溢出'
            click_reader_to_end(pg, 'pause', long, False, report)
            long['lastMessage'] = measure_hit(pg, '#session-messages li:last-child')
            supplemental(pg, size, 'pause-long-messages-end', report)
            validate_hit('长消息末条', long['lastMessage'])
            assert reading_invariant(pg, 'pause') == long['state'], '长消息阅读改变暂停时间/存档'
        pg.keyboard.press('Escape')
        cycle['closed'] = wait_session_state(pg, False)
        cycle['focusRestored'] = pg.locator('#btn-pause').evaluate('node=>node===document.activeElement')
        assert cycle['focusRestored'], '三次开闭未恢复暂停入口焦点: ' + str(cycle)
    # 不删除内容；按实际内容高度放大同文档视口，形成无溢出状态。
    mark_stage('desktop-reading/fit-height')
    activate(pg, '#btn-pause', False)
    wait_session_state(pg, True)
    original = reading_snapshot(pg, 'pause')
    evidence['fitOriginal'] = original
    viewport = pg.viewport_size
    height = original['scrollHeight'] + 1600
    assert height <= 12000, '无溢出临时视口高度超出专项边界'
    try:
        pg.set_viewport_size({'width': viewport['width'], 'height': height})
        evidence['fit'] = reading_snapshot(pg, 'pause')
        supplemental(pg, size, 'pause-fit-height', report)
        assert evidence['fit']['scrollHeight'] <= evidence['fit']['clientHeight'] + 1, '临时高视口仍溢出'
        assert_reading_hint(evidence['fit'])
    finally:
        pg.set_viewport_size(viewport)
        pg.evaluate('() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
        pg.locator('#session-content').evaluate(
            "(node,end)=>{node.scrollTop = end ? node.scrollHeight - node.clientHeight : 0; node.dispatchEvent(new Event('scroll',{bubbles:true}));}",
            original['remaining'] <= 1)
        pg.wait_for_function("arg=>{const n=document.querySelector('#session-content');return arg.end?n.scrollHeight-n.clientHeight-n.scrollTop<=1:n.scrollTop<=1}", arg={'end': original['remaining'] <= 1})
        evidence['fitRestored'] = reading_snapshot(pg, 'pause')
        evidence['viewportRestored'] = pg.viewport_size
        assert abs(evidence['fitRestored']['scrollTop'] - original['scrollTop']) <= 1, '高视口场景未恢复原正文滚动'
        pg.keyboard.press('Escape')
        wait_session_state(pg, False)
    evidence['afterState'] = reading_invariant(pg, 'result')
    persist_report(report)
    assert evidence['afterState'] == evidence['beforeState'], '桌面补充场景改变任务或存档'


def session_state(pg):
    return pg.evaluate("""() => ({paused:__dbg.HOST.uiSession.paused,
        expanded:document.querySelector('#btn-pause').getAttribute('aria-expanded'),
        dialogHidden:document.querySelector('#pause-dialog').hidden})""")


def wait_session_state(pg, paused):
    pg.wait_for_function("""paused => __dbg.HOST.uiSession.paused===paused
        &&document.querySelector('#btn-pause').getAttribute('aria-expanded')===String(paused)
        &&document.querySelector('#pause-dialog').hidden===!paused""", arg=paused)
    return session_state(pg)


def run(_pg):
    OUT.mkdir(parents=True, exist_ok=True)
    evidence_names = ['geometry.json'] + ['%dx%d-%s.png' % (*size, scene)
        for size in VIEWPORTS for scene in ('menu','map','briefing','flight','pause','result','failure')]
    assert not any((OUT / name).exists() for name in evidence_names), '输出目录已有证据，请由frozen wrapper指定新目录: ' + str(OUT)
    dist = ROOT / 'dist' / 'index.html'
    report = {'createdAt': datetime.now(timezone.utc).isoformat(),
              'distSha256': hashlib.sha256(dist.read_bytes()).hexdigest(),
              'deviceScope': 'Chromium 桌面及触屏模拟；不代替实体手机验收',
              'scenes': [], 'errors': [], 'errorEvents': [], 'stageTimeline': [],
              'preparations': [], 'status': 'RUNNING'}
    try:
        for size in VIEWPORTS:
            touch = size != (1280, 800)
            context = H.browser.new_context(viewport={'width': size[0], 'height': size[1]},
                                            has_touch=touch, is_mobile=touch, device_scale_factor=1)
            pg = context.new_page()
            preparation = {'viewport': list(size), 'singleFreshNavigation': False,
                           'documentNavigationCount': 0, 'documentNavigationUrls': [], 'frameNavigationCount': 0}
            report['preparations'].append(preparation)
            mark_stage = track_page_stages(pg, report, size, preparation)
            try:
                mark_stage('single-fresh-navigation')
                prepare_single_fresh_navigation(pg, context, preparation)
                # 模型装配可早于启动遮罩淡出；等待产品实际就绪，不移除或隐藏遮罩。
                mark_stage('loading-ready')
                pg.wait_for_function("() => { const loading=document.querySelector('#loading'); return loading.classList.contains('done') && Number(getComputedStyle(loading).opacity) < 0.01; }", timeout=90000)
                mark_stage('menu-capture')
                capture(pg, size, 'menu', ['#ln-continue', '#ln-play'], report)
                mark_stage('open-map')
                activate(pg, '#ln-play', touch)
                pg.wait_for_function("() => __dbg.HOST.uiSession.paused && document.querySelector('#levelmap').classList.contains('show')")
                assert pg.locator('#levelmap .lm-lv').count() == 18
                mark_stage('map-initial-capture')
                map_entry = capture(pg, size, 'map', [
                    '#lm-search', '#lm-status', '#levelmap .lm-clear', '#levelmap .lm-close',
                    '#levelmap .lm-dchip[data-diff="rookie"]',
                    '#levelmap .lm-dchip[data-diff="standard"]',
                    '#levelmap .lm-dchip[data-diff="veteran"]'], report)
                if touch:
                    check_short_screen_access(pg, map_entry, touch, mark_stage)
                if size == (1280, 800):
                    check_desktop_context_resize(pg, map_entry, mark_stage)
                # 地图允许内部滚动；仍检查关卡按钮的真实命中并从此入口出击。
                mark_stage('start-first-task')
                map_target = assert_hit(pg, '#levelmap .lm-lv[data-level="1-1"]', scroll=not touch)
                map_entry['taskTarget'] = map_target
                activate(pg, '#levelmap .lm-lv[data-level="1-1"]', touch)
                pg.wait_for_function("() => !__dbg.HOST.uiSession.paused && __dbg.S._mission.phase === 'briefing'")
                # 横屏保留控制面板入口；先通过真实按钮收起面板，再验浮动操纵区。
                if touch and not pg.locator('#panel').evaluate("node => node.classList.contains('hide')"):
                    activate(pg, '#btn-panel', touch)
                    pg.wait_for_function("() => document.querySelector('#panel').classList.contains('hide')")
                mark_stage('briefing-capture')
                capture(pg, size, 'briefing', MOBILE_ACTIONS if touch else ['#btn-pause'], report)
                mark_stage('flight-start')
                pg.locator('#btn-pause').focus()
                pg.keyboard.press('t')
                H.step_until(pg, "() => __dbg.FLY.state === 'hover' && __dbg.S._mission.phase === 'active'", 45, chunk=1)
                mark_stage('flight-capture')
                flight_entry = capture(pg, size, 'flight', ['#btn-pause'] + (MOBILE_ACTIONS if touch else []), report)
                interaction = flight_entry['pauseInteraction'] = {'before': session_state(pg)}
                assert interaction['before'] == {'paused': False, 'expanded': 'false', 'dialogHidden': True}, interaction
                mark_stage('pause-center-tap')
                activate(pg, '#btn-pause', touch)
                interaction['paused'] = wait_session_state(pg, True)
                mark_stage('pause-capture')
                pause_entry = capture(pg, size, 'pause', ['#session-resume', '#session-close'], report)
                check_pause_reading(pg, size, pause_entry, report, touch, mark_stage)
                mark_stage('pause-resume')
                activate(pg, '#session-resume', touch)
                interaction['resumed'] = wait_session_state(pg, False)
                mark_stage('pause-close-and-escape')
                activate(pg, '#btn-pause', touch)
                wait_session_state(pg, True)
                activate(pg, '#session-close', touch)
                interaction['closed'] = wait_session_state(pg, False)
                pg.locator('#btn-pause').focus()
                activate(pg, '#btn-pause', touch)
                wait_session_state(pg, True)
                pg.keyboard.press('Escape')
                interaction['escapeClosed'] = wait_session_state(pg, False)
                interaction['escapeFocusRestored'] = pg.locator('#btn-pause').evaluate('node=>node===document.activeElement')
                assert interaction['escapeFocusRestored'], 'Esc未恢复暂停入口焦点'
                if touch:
                    mark_stage('pause-expanded-area-tap')
                    rect = measure_hit(pg, '#btn-pause')
                    x, y = rect['left'] + 2, rect['top'] + rect['height']/2
                    edge = interaction['expandedAreaTap'] = {'rect': rect, 'x': x, 'y': y,
                        'outsideCentered30': x < rect['left'] + (rect['width']-30)/2}
                    validate_hit('扩大热区暂停按钮', rect)
                    assert edge['outsideCentered30'] and rect['edgeHits']['left'], '新增热区测点无效: ' + str(edge)
                    pg.touchscreen.tap(x, y)
                    edge['paused'] = wait_session_state(pg, True)
                    assert_hit(pg, '#session-resume')
                    activate(pg, '#session-resume', touch)
                    edge['resumed'] = wait_session_state(pg, False)
                mark_stage('result-trigger')
                pg.evaluate("__dbg.failMission('timeout')")
                pg.wait_for_function("() => __dbg.S._mission.phase === 'failed' && !!document.querySelector('#res-retry')")
                mark_stage('result-capture')
                result_entry = capture(pg, size, 'result', ['#res-retry', '#res-map'], report)
                check_result_reading(pg, size, result_entry, report, touch, mark_stage)
                # 结果主操作在拍摄状态直接点击，进一步证明没有透明遮罩或滚动遮挡。
                running_before_retry = pg.evaluate('__dbg.S.running')
                mark_stage('result-retry')
                activate(pg, '#res-retry', touch)
                pg.wait_for_function("() => __dbg.S._mission.phase === 'briefing' && __dbg.S._mission.levelId === '1-1'")
                assert pg.evaluate('__dbg.S.running') == running_before_retry, '结果点击额外切换了旋翼状态'
                if not touch:
                    check_desktop_reading_supplements(pg, size, report, mark_stage)
                assert preparation['documentNavigationCount'] == 1, '视觉专项期间发生额外文档导航: ' + str(preparation)
                print('VISUAL %dx%d 六场景截图、HUD避让与真实命中通过' % size, flush=True)
            except Exception:
                mark_stage('failure-screenshot', sample=False)
                pg.screenshot(path=str(OUT / ('%dx%d-failure.png' % size)), full_page=False)
                raise
            finally:
                mark_stage('context-close', sample=False)
                context.close()
        assert len(report['scenes']) == 30
        assert not report['errors'], report['errors']
        report['status'] = 'PASS'
    except Exception as error:
        report['status'] = 'FAIL'
        report['failure'] = str(error)
        raise
    finally:
        persist_report(report)


if __name__ == '__main__':
    H.guarded_main(run, hard_timeout=900)
