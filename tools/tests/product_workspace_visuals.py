# -*- coding: utf-8 -*-
"""本轮产品五尺寸画面与命中探针，由主代理构建后独立执行。

每个视口保存菜单、地图、简报、实际飞行、暂停、失败结果截图与几何 JSON。
不构建、不提交；截图进入 artifacts/product-upgrade/visual，不属于测试源码。
"""
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

import pw_harness as H
from test_product_upgrade import load_fresh


ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'artifacts' / 'product-upgrade' / 'visual'
VIEWPORTS = [(1280, 800), (390, 844), (844, 390), (667, 375), (320, 568)]
MOBILE_ACTIONS = ['#mf-start', '#mf-fly', '#mf-flir', '#mf-gun', '#mf-rk',
                  '#mf-hf', '#mf-hoist', '#mf-chaff', '#mf-flare']


def root_geometry(pg):
    geometry = pg.evaluate("""() => ({
        width:innerWidth,height:innerHeight,
        documentWidth:document.documentElement.scrollWidth,
        bodyWidth:document.body.scrollWidth,scrollX,scrollY,
        dpr:devicePixelRatio,userAgent:navigator.userAgent
    })""")
    assert geometry['documentWidth'] <= geometry['width'] + 1, '根页面横向溢出: ' + str(geometry)
    assert geometry['bodyWidth'] <= geometry['width'] + 1, 'body 横向溢出: ' + str(geometry)
    assert abs(geometry['scrollX']) <= 1, '页面被横向滚动: ' + str(geometry)
    return geometry


def assert_hit(pg, selector, *, scroll=False):
    target = pg.locator(selector)
    assert target.count() == 1 and target.is_visible(), '目标不可见或不唯一: ' + selector
    assert target.is_enabled(), '目标不可操作: ' + selector
    if scroll:
        target.scroll_into_view_if_needed()
    hit = target.evaluate("""node => {
        const r=node.getBoundingClientRect(), x=r.left+r.width/2,y=r.top+r.height/2;
        const top=document.elementFromPoint(x,y);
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
        return {left:r.left,top:r.top,width:r.width,height:r.height,
            right:r.right,bottom:r.bottom,viewportWidth:innerWidth,viewportHeight:innerHeight,
            hit:!!(top && (node===top||node.contains(top))),
            coveredBy:top ? top.id||top.className||top.tagName : null,clipAncestors,clippedBy};
    }""")
    assert hit['width'] > 0 and hit['height'] > 0, selector + ' 无有效面积'
    assert hit['left'] >= -1 and hit['top'] >= -1, selector + ' 左侧或顶部被裁剪: ' + str(hit)
    assert hit['right'] <= hit['viewportWidth'] + 1 and hit['bottom'] <= hit['viewportHeight'] + 1, selector + ' 超出视口: ' + str(hit)
    assert not hit['clippedBy'], selector + ' 被overflow祖先内部裁剪: ' + str(hit)
    assert hit['hit'], selector + ' 中心被其他元素遮挡: ' + str(hit)
    return hit


def capture(pg, size, scene, selectors):
    # 初始画面不通过scrollIntoView修补；主操作在当前视口必须可以直接命中。
    pg.evaluate('() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    entry = {'viewport': list(size), 'scene': scene, 'root': root_geometry(pg),
             'targets': {selector: assert_hit(pg, selector) for selector in selectors}}
    if size != (1280, 800) and scene in ('briefing', 'flight'):
        entry['hud'] = assert_hud_separation(pg)
    path = OUT / ('%dx%d-%s.png' % (*size, scene))
    pg.screenshot(path=str(path), full_page=False)
    entry['screenshot'] = path.relative_to(ROOT).as_posix()
    return entry


def assert_hud_separation(pg):
    # 检查显示面板本身和全部操作区；不以文字透明或强制点击掩盖遮挡。
    boxes = pg.evaluate("""() => {
        const out={};
        for (const id of ['mission','guide','tac-radar','mode-chip','sortie-feedback','mfire','mstick-l','mstick-r']) {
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
    controls = ['mfire','mstick-l','mstick-r']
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


def run(_pg):
    OUT.mkdir(parents=True, exist_ok=True)
    dist = ROOT / 'dist' / 'index.html'
    report = {'createdAt': datetime.now(timezone.utc).isoformat(),
              'distSha256': hashlib.sha256(dist.read_bytes()).hexdigest(),
              'deviceScope': 'Chromium 桌面及触屏模拟；不代替实体手机验收',
              'scenes': [], 'errors': [], 'status': 'RUNNING'}
    try:
        for size in VIEWPORTS:
            touch = size != (1280, 800)
            context = H.browser.new_context(viewport={'width': size[0], 'height': size[1]},
                                            has_touch=touch, is_mobile=touch, device_scale_factor=1)
            pg = context.new_page()
            pg.on('pageerror', lambda error: report['errors'].append(str(error)))
            pg.on('console', lambda message: report['errors'].append(message.text) if message.type == 'error' else None)
            try:
                load_fresh(pg)
                # 模型装配可早于启动遮罩淡出；等待产品实际就绪，不移除或隐藏遮罩。
                pg.wait_for_function("() => { const loading=document.querySelector('#loading'); return loading.classList.contains('done') && Number(getComputedStyle(loading).opacity) < 0.01; }", timeout=90000)
                report['scenes'].append(capture(pg, size, 'menu', ['#ln-continue', '#ln-play']))
                activate(pg, '#ln-play', touch)
                pg.wait_for_function("() => __dbg.HOST.uiSession.paused && document.querySelector('#levelmap').classList.contains('show')")
                assert pg.locator('#levelmap .lm-lv').count() == 18
                report['scenes'].append(capture(pg, size, 'map', [
                    '#lm-search', '#lm-status', '#levelmap .lm-clear', '#levelmap .lm-close',
                    '#levelmap .lm-dchip[data-diff="rookie"]',
                    '#levelmap .lm-dchip[data-diff="standard"]',
                    '#levelmap .lm-dchip[data-diff="veteran"]']))
                # 地图允许内部滚动；仍检查关卡按钮的真实命中并从此入口出击。
                map_target = assert_hit(pg, '#levelmap .lm-lv[data-level="1-1"]', scroll=True)
                report['scenes'][-1]['taskTarget'] = map_target
                activate(pg, '#levelmap .lm-lv[data-level="1-1"]', touch)
                pg.wait_for_function("() => !__dbg.HOST.uiSession.paused && __dbg.S._mission.phase === 'briefing'")
                # 横屏保留控制面板入口；先通过真实按钮收起面板，再验浮动操纵区。
                if touch and not pg.locator('#panel').evaluate("node => node.classList.contains('hide')"):
                    activate(pg, '#btn-panel', touch)
                    pg.wait_for_function("() => document.querySelector('#panel').classList.contains('hide')")
                report['scenes'].append(capture(pg, size, 'briefing', MOBILE_ACTIONS if touch else ['#btn-pause']))
                pg.locator('#btn-pause').focus()
                pg.keyboard.press('t')
                H.step_until(pg, "() => __dbg.FLY.state === 'hover' && __dbg.S._mission.phase === 'active'", 45, chunk=1)
                report['scenes'].append(capture(pg, size, 'flight', ['#btn-pause'] + (MOBILE_ACTIONS if touch else [])))
                activate(pg, '#btn-pause', touch)
                pg.wait_for_function('() => __dbg.HOST.uiSession.paused')
                report['scenes'].append(capture(pg, size, 'pause', ['#session-resume', '#session-close']))
                activate(pg, '#session-resume', touch)
                pg.wait_for_function('() => !__dbg.HOST.uiSession.paused')
                pg.evaluate("__dbg.failMission('timeout')")
                pg.wait_for_function("() => __dbg.S._mission.phase === 'failed' && !!document.querySelector('#res-retry')")
                report['scenes'].append(capture(pg, size, 'result', ['#res-retry', '#res-map']))
                # 结果主操作在拍摄状态直接点击，进一步证明没有透明遮罩或滚动遮挡。
                running_before_retry = pg.evaluate('__dbg.S.running')
                activate(pg, '#res-retry', touch)
                pg.wait_for_function("() => __dbg.S._mission.phase === 'briefing' && __dbg.S._mission.levelId === '1-1'")
                assert pg.evaluate('__dbg.S.running') == running_before_retry, '结果点击额外切换了旋翼状态'
                print('VISUAL %dx%d 六场景截图、HUD避让与真实命中通过' % size, flush=True)
            except Exception:
                pg.screenshot(path=str(OUT / ('%dx%d-failure.png' % size)), full_page=False)
                raise
            finally:
                context.close()
        assert len(report['scenes']) == 30
        assert not report['errors'], report['errors']
        report['status'] = 'PASS'
    except Exception as error:
        report['status'] = 'FAIL'
        report['failure'] = str(error)
        raise
    finally:
        (OUT / 'geometry.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')


if __name__ == '__main__':
    H.guarded_main(run, hard_timeout=900)
