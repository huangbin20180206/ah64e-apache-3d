# -*- coding: utf-8 -*-
"""运行共享阅读器真实源码，核对owner读数、事件与关闭清理。"""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_reading_hint_scroll_fractional_edges_and_cleanup():
    script = r"""
const fs = require('fs');
const source = fs.readFileSync('src/app/70-sessionui.js', 'utf8');
const factory = source.match(/function createReadingHint\([\s\S]*?\n\}/)[0];
class Node {
  constructor() { this.events = {}; this.children = []; this.scrollTop = 0; }
  addEventListener(type, fn, options) { this.events[type] = { fn, options }; }
  removeEventListener(type, fn) { if (this.events[type]?.fn === fn) delete this.events[type]; }
  fire(type) { this.events[type]?.fn({ target: this }); }
  scrollBy(options) { this.lastScroll = options; this.scrollTop = Math.min(this.scrollHeight - this.clientHeight, this.scrollTop + options.top); }
}
const observers = [];
class ResizeObserver {
  constructor(callback) { this.callback = callback; this.nodes = new Set(); observers.push(this); }
  observe(node) { this.nodes.add(node); }
  unobserve(node) { this.nodes.delete(node); }
  disconnect() { this.nodes.clear(); this.disconnected = true; }
}
let frameId = 0; const frames = new Map();
const requestAnimationFrame = fn => { frames.set(++frameId, fn); return frameId; };
const cancelAnimationFrame = id => frames.delete(id);
const flushFrames = () => { const pending = [...frames.values()]; frames.clear(); pending.forEach(fn => fn()); };
const owner = new Node(), content = new Node(); owner.children = [content];
let height = 900, reads = 0;
Object.defineProperty(owner, 'scrollHeight', { get() { reads++; return height; } }); owner.clientHeight = 300;
const text = { textContent: '' }, button = new Node(), hint = { hidden: true, querySelector: key => key === 'span' ? text : button };
const create = new Function('ResizeObserver', 'requestAnimationFrame', 'cancelAnimationFrame',
  factory + ';return createReadingHint;')(ResizeObserver, requestAnimationFrame, cancelAnimationFrame);
const view = create(owner, hint, '下方还有正文');
const out = { initial: { hidden: hint.hidden, text: text.textContent, disabled: button.disabled },
  passive: owner.events.scroll.options.passive, observedContent: observers[0].nodes.has(content),
  keyboardIntercepted: !!owner.events.keydown };
button.fire('click'); out.click = { top: owner.scrollTop, behavior: owner.lastScroll.behavior };
owner.scrollTop = 599.25; owner.fire('scroll'); out.end = { text: text.textContent, disabled: button.disabled };
owner.scrollTop = 0; owner.fire('scroll'); out.up = { text: text.textContent, disabled: button.disabled };
height = 300.75; const beforeObserver = reads;
observers[0].callback(); observers[0].callback();
out.deferred = { immediateReads: reads - beforeObserver, queued: frames.size, unchanged: !hint.hidden };
flushFrames(); out.fit = hint.hidden; out.flushed = frames.size === 0 && reads > beforeObserver;
height = 901; observers[0].callback(); flushFrames(); out.growth = !hint.hidden && !button.disabled;
const next = new Node(); owner.children = [next]; owner.fire('toggle');
out.rebuilt = observers[0].nodes.has(next) && !observers[0].nodes.has(content);
observers[0].callback(); out.pendingBeforeDestroy = frames.size;
view.destroy(); view.destroy(); const before = reads; observers[0].callback(); flushFrames(); view.refresh();
out.cleanup = { ownerEvents: Object.keys(owner.events), buttonEvents: Object.keys(button.events),
  disconnected: observers[0].disconnected, hidden: hint.hidden, lateReads: reads - before, pendingFrames: frames.size };
for (let i = 0; i < 3; i++) { const reopened = create(owner, hint, '下方还有正文'); reopened.destroy(); }
out.reopenedClean = Object.keys(owner.events).length === 0 && Object.keys(button.events).length === 0
  && observers.every(observer => observer.disconnected && observer.nodes.size === 0);
console.log(JSON.stringify(out));
"""
    result = subprocess.run(['node', '-e', script], cwd=ROOT, capture_output=True,
                            text=True, encoding='utf-8', timeout=30)
    assert result.returncode == 0, result.stderr
    out = json.loads(result.stdout)
    assert out['initial'] == {'hidden': False, 'text': '下方还有正文', 'disabled': False}
    assert out['passive'] and out['observedContent']
    assert not out['keyboardIntercepted']
    assert out['click'] == {'top': 284, 'behavior': 'auto'}
    assert out['end'] == {'text': '已到内容末尾', 'disabled': True}
    assert out['up'] == {'text': '下方还有正文', 'disabled': False}
    assert out['fit'] and out['growth'] and out['rebuilt']
    assert out['deferred'] == {'immediateReads': 0, 'queued': 1, 'unchanged': True}
    assert out['flushed'] and out['pendingBeforeDestroy'] == 1
    assert out['cleanup'] == {'ownerEvents': [], 'buttonEvents': [], 'disconnected': True,
                              'hidden': True, 'lateReads': 0, 'pendingFrames': 0}
    assert out['reopenedClean']


def test_show_mission_briefing_cleans_result_reader_before_rendering():
    mission = (ROOT / 'src/app/70-mission.js').read_text(encoding='utf-8')
    session = (ROOT / 'src/app/70-sessionui.js').read_text(encoding='utf-8')
    briefing = mission.split('function showMissionBriefing() {', 1)[1].split(chr(10) + '}', 1)[0]
    stop = session.split('function stop(kind) {', 1)[1].split(chr(10) + '  }', 1)[0]
    assert "HOST.readingHint) HOST.readingHint.stop('result')" in briefing
    assert briefing.index("HOST.readingHint.stop('result')") < briefing.index("classList.remove('result')")
    assert "classList.remove('result')" in briefing
    assert "removeAttribute('tabindex')" in stop
    assert "removeAttribute('aria-describedby')" in stop
    assert "hint.hidden = true" in session
    assert briefing.index("classList.add('briefing')") < briefing.index('renderBriefing()') < briefing.index("classList.add('show')")
