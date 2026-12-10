// 直接执行生产键位卡；轻量 DOM 仅提供渲染与输入事件接口。
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

function harness({ touch = false, privateStorage = false, seen = false } = {}) {
  const events = {}, values = new Map(seen ? [['ah64_keycard', '1']] : []);
  let document;
  class Element {
    constructor(tag = 'div', text = '') {
      this.tagName = tag; this.children = []; this.parentNode = null;
      this.className = ''; this.id = ''; this.style = {}; this.attributes = {}; this._text = text;
      this.classList = {
        add: cls => { this.className = [...new Set(this.className.split(' ').filter(Boolean).concat(cls))].join(' '); },
        remove: cls => { this.className = this.className.split(' ').filter(x => x !== cls).join(' '); },
        contains: cls => this.className.split(' ').includes(cls),
      };
    }
    appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
    setAttribute(key, value) { this.attributes[key] = value; }
    get textContent() { return this._text + this.children.map(x => x.textContent).join(''); }
    set textContent(value) { this._text = String(value); this.children = []; }
    get firstChild() { return this.children[0]; }
    get lastChild() { return this.children[this.children.length - 1]; }
    set innerHTML(html) {
      this.children = []; this._text = '';
      const stack = [this];
      for (const token of html.match(/<[^>]+>|[^<]+/g) || []) {
        if (token.startsWith('</')) { stack.pop(); continue; }
        if (token.startsWith('<')) {
          const tag = token.match(/^<([a-z]+)/i)[1], child = new Element(tag);
          const cls = token.match(/class="([^"]*)"/);
          if (cls) child.className = cls[1];
          stack[stack.length - 1].appendChild(child); stack.push(child);
        } else stack[stack.length - 1].appendChild(new Element('#text', token));
      }
    }
    querySelector(selector) {
      const parts = selector.split(' ');
      const match = (node, part) => part.startsWith('.') ? node.classList.contains(part.slice(1))
        : part.startsWith('#') ? node.id === part.slice(1) : node.tagName === part;
      const descend = (root, index) => {
        for (const child of root.children) {
          if (match(child, parts[index])) {
            const found = index === parts.length - 1 ? child : descend(child, index + 1);
            if (found) return found;
          }
          const nested = descend(child, index); if (nested) return nested;
        }
        return null;
      };
      return descend(this, 0);
    }
    closest(selector) {
      return selector.startsWith('.') && this.classList.contains(selector.slice(1)) ? this : this.parentNode?.closest(selector) || null;
    }
    focus() { document.activeElement = this; }
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(x => x !== this); }
  }
  const root = new Element(), body = root.appendChild(new Element('body')), head = root.appendChild(new Element('head'));
  const help = body.appendChild(new Element()); help.id = 'hint';
  document = {
    body, head, activeElement: body,
    createElement: tag => new Element(tag), createTextNode: text => new Element('#text', text),
    getElementById: id => root.querySelector('#' + id),
  };
  const storage = {
    getItem(key) { if (privateStorage) throw new Error('blocked'); return values.get(key) || null; },
    setItem(key, value) { if (privateStorage) throw new Error('blocked'); values.set(key, value); },
  };
  const HOST = { levels: { byId(id) { return { id, name: '测试出动', variant: id === '1-1' ? 'train_flight' : 'base_assault', layout: { goal: '完成目标并安全归队' } }; } } };
  const context = vm.createContext({
    HOST, document, localStorage: storage, navigator: { webdriver: false }, location: { search: '' },
    matchMedia: () => ({ matches: touch }), setTimeout(fn) { fn(); }, requestAnimationFrame(fn) { fn(); },
    addEventListener(type, listener) { events[type] = listener; },
  });
  vm.runInContext(fs.readFileSync('src/app/96-keybindings.js', 'utf8'), context);
  HOST.keyBindings = HOST.makeKeyBindings({ storage: { getItem() { return null; }, setItem() {} } });
  vm.runInContext(fs.readFileSync('src/app/73-keycard.js', 'utf8'), context);
  const fire = (type, fields = {}) => {
    const e = { preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; }, stopPropagation() {}, ...fields };
    events[type](e); return e;
  };
  return { HOST, document, help, values, fire };
}

const desktop = harness();
assert.equal(desktop.HOST.showKeycard('2-1'), true);
let card = desktop.document.getElementById('keycard');
assert.deepEqual(card.querySelector('.kc-flow').children.map(x => x.children[0].textContent), ['起旋 · ', '起飞 · ', '瞄准与开火 · ', '返航 · ', '结算 · ']);
assert.match(card.querySelector('.kc-sub').textContent, /可跳过/);
assert.equal(card.querySelector('.kc-dismiss').textContent, '开始行动');
const skip = desktop.fire('keydown', { key: 'Escape', code: 'Escape' });
assert.ok(skip.prevented && skip.stopped);
assert.equal(desktop.HOST.keycardOpen(), false);
assert.equal(desktop.values.get('ah64_keycard'), '1');
assert.equal(desktop.HOST.showKeycard('2-1'), false, '下一次任务不重复弹出');
const reopen = desktop.help.querySelector('.kc-reopen');
reopen.onclick({ preventDefault() {}, stopPropagation() {} });
assert.equal(desktop.HOST.keycardOpen(), true, '帮助入口可重看');
desktop.fire('click', { target: desktop.document.getElementById('keycard').querySelector('.kc-dismiss') });
assert.equal(desktop.HOST.keycardOpen(), false, '触点只关闭说明');
assert.equal(desktop.help.children.filter(x => x.classList.contains('kc-reopen')).length, 1);

const mobile = harness({ touch: true });
assert.equal(mobile.HOST.showKeycard('2-1'), true, '触屏首次进入也显示');
card = mobile.document.getElementById('keycard');
const mobileCopy = card.querySelector('.kc-flow').textContent;
for (const word of ['启旋', '起降', '左摇杆', '右摇杆', '机炮', '火箭', '地狱火']) assert.ok(mobileCopy.includes(word), word);
assert.equal(card.querySelector('.kc-kb').hidden, true, '触屏不显示键盘图');
mobile.fire('click', { target: card.querySelector('.kc-dismiss') });
assert.equal(mobile.HOST.keycardOpen(), false);
assert.equal(mobile.HOST.showKeycard('2-1'), false);

const rebound = harness();
for (const [action, code] of [['rotor', 'Digit1'], ['takeoff', 'BracketLeft'], ['gun', 'KeyM'], ['rocket', 'KeyG'], ['forward', 'ArrowUp']]) assert.ok(rebound.HOST.keyBindings.bind(action, code).ok);
rebound.HOST.showKeycard('2-1');
const reboundCopy = rebound.document.getElementById('keycard').querySelector('.kc-flow').textContent;
for (const action of ['rotor', 'takeoff', 'gun', 'rocket']) assert.ok(reboundCopy.includes(rebound.HOST.keyBindings.display(action)), action);
assert.ok(reboundCopy.includes('未改绑的方向键移动'));

const privacy = harness({ privateStorage: true });
assert.equal(privacy.HOST.showKeycard('2-1'), true, '存储失败不丢失首次说明');
privacy.fire('keydown', { key: 'Escape', code: 'Escape' });
assert.equal(privacy.HOST.showKeycard('2-1'), false, '隐私模式本页也不重复');
assert.equal(privacy.HOST.showKeycard('2-1', true), true, '隐私模式可主动重看');

const seen = harness({ seen: true });
assert.equal(seen.HOST.showKeycard('2-1'), false, '旧首访标记继续兼容');
assert.ok(seen.help.querySelector('.kc-reopen'), '已看过也可重看');
console.log(JSON.stringify({ result: 'PASS', branches: ['first-skip', 'touch', 'rebound', 'repeat', 'privacy', 'help-reopen'] }));
