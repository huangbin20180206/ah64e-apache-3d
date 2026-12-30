// ============================================================
// 73-keycard.js — 第二轮 A（2026-10-23）：第一次出动说明 + 一句话目标
// ============================================================
// 问题：朋友第一次打开游戏，不看说明不知道下一步做什么——操作散落在简报、底部提示条、
// 帮助面板里。做法：第一次进入任何关卡时，屏幕中央弹出五步出动说明；桌面补充键盘图，
// 触屏直接使用画面下方的真实按钮名称。顶上一句话写本关目标（关卡表 layout.goal，
// 没有就用目标清单连起来）；按行动键或点击开始按钮关闭，之后不再自动弹。
// 键鼠与触屏共享首次出动说明；自动化（webdriver）默认不弹，?keycard=1 强制。
// 卡片打开期间吞掉按键/点击（捕获阶段，早于 82 过场与 72 全局键位），避免关卡片的那一下
// 同时启动旋翼或跳过过场。经 HOST.showKeycard 由 70-play.startLevel 调用（拓扑：低编号不直接引用）。
// ============================================================

const _KC_KEY = 'ah64_keycard';
const _KC_GROUPS = {
  up: { c: '#f0b45a', n: '起飞降落' },
  fly: { c: '#5fd0a8', n: '飞行' },
  wpn: { c: '#ff7a63', n: '武器' },
  cam: { c: '#7fb2ff', n: '视角 · 其他' },
};
// 键 → [组, 键帽下的字]
const _KC_MAP = {
  ' ': ['up', '启动旋翼'], t: ['up', '起飞/降落'],
  a: ['fly', '左转'], d: ['fly', '右转'],
  '↑': ['fly', '前进'], '↓': ['fly', '后退'], '←': ['fly', '左移'], '→': ['fly', '右移'],
  g: ['wpn', '机炮'], x: ['wpn', '火箭'], f: ['wpn', '地狱火'], j: ['wpn', '热焰弹'],
  c: ['cam', '第一人称'], b: ['cam', '重来'], h: ['cam', '帮助'],
};
const _KC_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const _KC_ACTIONS = {
  rotor: ['up', '启动旋翼', ' '], takeoff: ['up', '起飞/降落', 't'], fpv: ['cam', '第一人称', 'c'],
  forward: ['fly', '座舱前进', 'w'], backward: ['fly', '座舱后退', 's'],
  turnLeft: ['fly', '左转', 'a'], turnRight: ['fly', '右转', 'd'],
  strafeLeft: ['fly', '座舱左移', 'z'], strafeRight: ['fly', '座舱右移', 'e'],
  climb: ['fly', '座舱上升', 'r'], descend: ['fly', '座舱下降', 'q'],
  gun: ['wpn', '机炮', 'g'], rocket: ['wpn', '火箭', 'x'], hellfire: ['wpn', '地狱火', 'f'],
  reload: ['wpn', '装填', 'v'], chaff: ['wpn', '热焰弹', 'j'], radarChaff: ['wpn', '箔条', ';'],
  hoist: ['cam', '绞车', 'k'],
  nightVision: ['cam', '夜视', 'o'], flare: ['wpn', '照明弹', 'y'],
};
function _kcBindingLayout() {
  const map = Object.assign({}, _KC_MAP), extra = [];
  const kb = HOST.keyBindings;
  if (!kb) return { map, extra };
  // 保留方向键和未重绑的快捷功能，再按当前动作覆盖；不展示已经解绑的旧动作。
  for (const info of Object.values(_KC_ACTIONS)) delete map[info[2]];
  for (const item of kb.list()) {
    const info = _KC_ACTIONS[item.action];
    if (!info) continue;
    const code = item.code;
    const cap = /^Key[A-Z]$/.test(code) ? code.slice(3).toLowerCase()
      : code === 'Space' ? ' ' : ({ ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' })[code];
    if (cap) map[cap] = info.slice(0, 2);
    else extra.push(info[1] + '：' + item.display);
  }
  return { map, extra };
}

let _kcEl = null, _kcSeenInSession = false, _kcLevelId = null;
let _kcOpener = null;   // v6-g4：打开前的焦点元素（关闭后回焦）
// v7-final：用户主动「再看」（多从帮助抽屉内打开）时说明卡入 HOST.dialogs 栈。
// 旧实现不入栈：#hint 仍在栈顶，01-host 捕获 Esc 后去点 #hint-close，该点击又被本文件的
// 捕获 click 吞掉，Esc 两个都关不掉；01-host 的 Tab 圈定也把焦点拉回抽屉，.kc-box 无法 Tab 到。
// 任务开场自动弹出时不入栈，保持原行为（不回焦、不改栈）。
let _kcInStack = false;
function _kcCss() {
  if (document.getElementById('kc-css')) return;
  const s = document.createElement('style');
  s.id = 'kc-css';
  s.textContent = [
    '#keycard{position:fixed;inset:0;z-index:76;display:flex;align-items:center;justify-content:center;',
    '  background:rgba(4,6,8,.55);backdrop-filter:blur(2px);opacity:0;transition:opacity .25s}',
    '#keycard.show{opacity:1}',
    '#keycard .kc-box{background:rgba(12,16,21,.94);border:1px solid rgba(159,212,184,.25);border-radius:10px;',
    '  padding:20px 26px 16px;width:min(980px,94vw);max-width:94vw;max-height:calc(100dvh - 24px);box-sizing:border-box;',
    '  overflow:auto;overscroll-behavior:contain;touch-action:pan-y;box-shadow:0 18px 60px rgba(0,0,0,.55);color:var(--fg)}',
    '#keycard .kc-k{font:600 11px/1 var(--mono);letter-spacing:.2em;color:var(--mil-dim,#6f8a7d)}',
    '#keycard .kc-goal{font-size:20px;font-weight:700;margin:8px 0 4px;line-height:1.35}',
    '#keycard .kc-goal b{color:var(--accent2)}',
    '#keycard .kc-sub{font-size:13px;color:var(--dim);margin-bottom:14px}',
    '#keycard .kc-flow{margin:12px 0;padding-left:24px;font-size:13px;line-height:1.65}',
    '#keycard .kc-flow li{padding:3px 0;overflow-wrap:anywhere}',
    '#keycard .kc-flow strong{color:var(--accent2)}',
    '#hint .kc-reopen{display:block;min-height:44px;margin:12px 0;padding:8px 12px;color:var(--fg);background:#193e39;border:1px solid var(--accent);border-radius:4px;cursor:pointer}',
    '#keycard .kc-extra{font-size:12px;color:var(--fg);line-height:1.6;margin-top:10px;overflow-wrap:anywhere}',
    '#keycard .kc-kb{display:flex;gap:22px;align-items:flex-end;flex-wrap:wrap;min-width:0}',
    '#keycard .kc-rows{display:flex;flex-direction:column;gap:5px}',
    '#keycard .kc-row{display:flex;gap:5px;flex-wrap:wrap}',
    '#keycard .kc-cap{width:44px;height:50px;border-radius:5px;border:1px solid rgba(255,255,255,.08);',
    '  background:rgba(255,255,255,.03);display:flex;flex-direction:column;align-items:center;justify-content:flex-start;',
    '  padding-top:6px;box-sizing:border-box;color:rgba(232,237,242,.22);font:600 15px/1 var(--mono)}',
    '#keycard .kc-cap i{font-style:normal;font:500 10px/1.15 var(--sans);margin-top:5px;text-align:center;white-space:nowrap}',
    '#keycard .kc-cap i.kc-l{font-size:9px;letter-spacing:-.04em}',
    '#keycard .kc-cap.on{color:#0b0f13;border-color:transparent}',
    '#keycard .kc-cap.on i{color:#0b0f13;font-weight:700}',
    '#keycard .kc-space{width:236px}',
    '#keycard .kc-arrows{display:grid;grid-template-columns:repeat(3,44px);gap:5px}',
    '#keycard .kc-mouse{display:flex;flex-direction:column;gap:6px;font-size:12px;color:var(--fg);min-width:132px}',
    '#keycard .kc-mouse div{display:flex;align-items:center;gap:7px}',
    '#keycard .kc-mouse s{text-decoration:none;display:inline-block;width:10px;height:10px;border-radius:2px}',
    '#keycard .kc-mi{width:38px;height:54px;border:1.5px solid rgba(232,237,242,.5);border-radius:19px 19px 16px 16px;',
    '  position:relative;margin-bottom:4px}',
    '#keycard .kc-mi:before{content:"";position:absolute;left:0;top:0;width:50%;height:22px;border-radius:19px 0 0 0;background:#7fb2ff}',
    '#keycard .kc-mi:after{content:"";position:absolute;left:50%;top:6px;width:1.5px;height:16px;background:rgba(232,237,242,.5)}',
    '#keycard .kc-leg{display:flex;gap:16px;margin-top:14px;font-size:12px;color:var(--dim);flex-wrap:wrap}',
    '#keycard .kc-leg span{display:flex;align-items:center;gap:6px}',
    '#keycard .kc-leg s{text-decoration:none;width:10px;height:10px;border-radius:2px;display:inline-block}',
    '#keycard .kc-go{margin-top:14px;text-align:center;font-size:13px;color:var(--accent);letter-spacing:.06em;',
    '  animation:kcBlink 1.6s ease-in-out infinite}',
    '#keycard .kc-dismiss{display:block;min-height:44px;margin:10px auto 0;padding:10px 20px;font:inherit;color:var(--fg);background:#193e39;border:1px solid var(--accent);border-radius:6px;cursor:pointer}',
    '#keycard .kc-box:focus-visible,#keycard .kc-dismiss:focus-visible{outline:2px solid var(--accent);outline-offset:2px}',
    '@media(max-width:760px){#keycard .kc-box{padding:16px}#keycard .kc-kb{align-items:flex-start}#keycard .kc-rows{width:100%}#keycard .kc-row{padding-left:0!important}#keycard .kc-goal{font-size:18px}}',
    '@media(prefers-reduced-motion:reduce){#keycard{transition:none}#keycard .kc-go{animation:none}}',
    '@keyframes kcBlink{50%{opacity:.45}}',
  ].join('\n');
  document.head.appendChild(s);
}

function _kcCap(k, label, cls, map) {
  const m = (map || _KC_MAP)[k];
  const d = document.createElement('div');
  d.className = 'kc-cap' + (m ? ' on' : '') + (cls ? ' ' + cls : '');
  if (m) d.style.background = _KC_GROUPS[m[0]].c;
  d.textContent = label || k.toUpperCase();
  if (m) { const i = document.createElement('i'); i.textContent = m[1]; if (m[1].length >= 4) i.className = 'kc-l'; d.appendChild(i); }
  return d;
}

// 本关一句话目标：关卡表 layout.goal 优先，否则目标清单用"→"连起来
function keycardGoal(L) {
  if (!L) return '';
  if (L.layout && L.layout.goal) return L.layout.goal;
  return (L.objectives || []).map(o => o.label).join(' → ');
}

// 五步只解释现有操作；不推进任务、不代按按钮，也不写战役进度。
function _kcSortieSteps(touch, armed) {
  const kb = HOST.keyBindings;
  const key = (action, fallback) => kb && kb.display ? kb.display(action) || fallback : fallback;
  const arrowRebound = kb && kb.actionForCode && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some(code => kb.actionForCode(code));
  const movement = arrowRebound ? '未改绑的方向键移动' : '方向键移动';
  return [
    ['起旋', touch ? '点「启旋」启动旋翼。' : '按 ' + key('rotor', '空格') + ' 启动旋翼。'],
    ['起飞', touch ? '点「起降」起飞；左摇杆移动，右摇杆转向。' : '按 ' + key('takeoff', 'T') + ' 起飞；' + movement + '，' + key('turnLeft', 'A') + '/' + key('turnRight', 'D') + ' 转向。'],
    ['瞄准与开火', armed ? (touch ? '机头对准目标，按住「机炮」或「火箭」开火；有挂载时可点「地狱火」。' : '机头对准目标，按住 ' + key('gun', 'G') + ' 机炮或 ' + key('rocket', 'X') + ' 火箭开火；' + key('fpv', 'C') + ' 切第一人称。') : '本关不用开火，跟随航点或救援标记完成简报目标。'],
    ['返航', '看到「目标完成」后沿航线返回友军起降区，按提示低空稳定归队；训练按本关提示降落。'],
    ['结算', '满足归队或训练完成条件后自动显示结果，可查看评级、战报并选择下一次行动。'],
  ];
}

function _kcEnsureHelpEntry() {
  const help = document.getElementById('hint');
  if (!help || help.querySelector('.kc-reopen')) return;
  _kcCss();
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'kc-reopen';
  button.textContent = '再看 30 秒出动说明';
  button.onclick = e => { e.preventDefault(); e.stopPropagation(); showKeycard(_kcLevelId, true); };
  help.appendChild(button);
}

function _kcClose() {
  if (!_kcEl) return;
  const el = _kcEl;
  _kcEl = null;
  el.classList.remove('show');
  setTimeout(() => el.remove(), 260);
  _kcSeenInSession = true;
  try { localStorage.setItem(_KC_KEY, '1'); } catch (e) { /* 隐私模式：本次关掉即可 */ }
  // v6-g4：aria-modal 说明卡关闭后焦点回到打开前的元素（如帮助抽屉里的「再看」按钮），
  // 不随即将删除的节点掉回 body；打开者已隐藏/移除时不强行聚焦
  const o = _kcOpener;
  _kcOpener = null;
  // v7-final：从帮助抽屉「再看」打开时说明卡入了 HOST.dialogs 栈，关闭时出栈，
  // 栈顶回到 #hint（焦点由对话框管理器回到「再看」按钮，下一次 Esc 才关抽屉）
  if (_kcInStack) { _kcInStack = false; if (HOST.dialogs) HOST.dialogs.close(el); }
  if (o && o !== document.body && o.isConnected && typeof o.focus === 'function'
    && (!o.getClientRects || o.getClientRects().length)) {
    try { o.focus({ preventScroll: true }); } catch (e) { /* 忽略 */ }
  }
}

function showKeycard(levelId, force) {
  _kcLevelId = levelId;
  _kcEnsureHelpEntry();
  if (_kcEl) return true;
  if (!force) {
    if (_kcSeenInSession) return false;
    try { if (localStorage.getItem(_KC_KEY)) return false; } catch (e) { /* 隐私模式保留本页一次性说明 */ }
    if (navigator.webdriver && !/[?&]keycard=1/.test(location.search)) return false;
  }
  const L = HOST.levels && HOST.levels.byId(levelId);
  _kcCss();
  const el = document.createElement('div');
  el.id = 'keycard';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', '30 秒出动说明');
  el.setAttribute('aria-modal', 'true');
  const box = document.createElement('div');
  box.className = 'kc-box';
  box.tabIndex = 0;
  box.setAttribute('aria-label', '按键说明，可用方向键或翻页键滚动');
  box.innerHTML = '<div class="kc-k"></div><div class="kc-goal"></div><div class="kc-sub"></div><ol class="kc-flow"></ol><div class="kc-kb"></div><div class="kc-leg"></div><div class="kc-go"></div>';
  box.querySelector('.kc-k').textContent = (L ? L.id + ' ' + L.name + ' · ' : '') + '30 秒读懂一次出动';
  box.querySelector('.kc-goal').innerHTML = '目标：<b></b>';
  box.querySelector('.kc-goal b').textContent = keycardGoal(L) || '清掉全部目标';
  const armed = !(L && (L.variant === 'train_flight' || L.variant === 'train_rescue'));
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;
  const hint = text => HOST.keyBindings ? HOST.keyBindings.formatHint(text) : text;
  const layout = _kcBindingLayout();
  box.querySelector('.kc-sub').textContent = '可跳过：点「开始行动」或按 Esc 关闭；之后在「帮助」中可再次查看。';
  const flow = box.querySelector('.kc-flow');
  for (const [title, copy] of _kcSortieSteps(touch, armed)) {
    const li = document.createElement('li'), heading = document.createElement('strong');
    heading.textContent = title + ' · ';
    li.appendChild(heading);
    li.appendChild(document.createTextNode(copy));
    flow.appendChild(li);
  }
  const kb = box.querySelector('.kc-kb');
  const rows = document.createElement('div');
  rows.className = 'kc-rows';
  _KC_ROWS.forEach((r, i) => {
    const row = document.createElement('div');
    row.className = 'kc-row';
    row.style.paddingLeft = (i * 16) + 'px';
    for (const ch of r) row.appendChild(_kcCap(ch, null, null, layout.map));
    rows.appendChild(row);
  });
  const sp = document.createElement('div');
  sp.className = 'kc-row';
  sp.style.paddingLeft = '86px';
  sp.appendChild(_kcCap(' ', '空格', 'kc-space', layout.map));
  rows.appendChild(sp);
  kb.appendChild(rows);
  const ar = document.createElement('div');
  ar.className = 'kc-arrows';
  ['', '↑', '', '←', '↓', '→'].forEach(k => {
    if (!k) { ar.appendChild(document.createElement('div')); return; }
    ar.appendChild(_kcCap(k, k, null, layout.map));
  });
  kb.appendChild(ar);
  const ms = document.createElement('div');
  ms.className = 'kc-mouse';
  ms.innerHTML = '<div class="kc-mi"></div><div><s style="background:#7fb2ff"></s>按住拖动 转视角</div><div><s style="background:#7fb2ff"></s>滚轮 拉远拉近</div><div><s style="background:#ff7a63"></s>按 C 进第一人称后：</div><div style="padding-left:17px">左键机炮 · 右键火箭</div>';
  const fpvHint = ms.children[3];
  if (fpvHint) fpvHint.lastChild.textContent = hint('按 C 进第一人称后：');
  kb.appendChild(ms);
  if (touch) kb.hidden = true;
  if (layout.extra.length) {
    const extra = document.createElement('div'); extra.className = 'kc-extra';
    extra.textContent = '其他按键 · ' + layout.extra.join(' · '); box.appendChild(extra);
    if (touch) extra.hidden = true;
  }
  const leg = box.querySelector('.kc-leg');
  if (touch) leg.hidden = true;
  for (const g of Object.values(_KC_GROUPS)) {
    const s = document.createElement('span');
    s.innerHTML = '<s></s>';
    s.firstChild.style.background = g.c;
    s.appendChild(document.createTextNode(g.n));
    leg.appendChild(s);
  }
  box.querySelector('.kc-go').textContent = touch ? '触屏操作在画面下方；说明可以上下滚动' : HOST.keyBindings && HOST.keyBindings.actionForCode('KeyH')
    ? '上下滚动读完说明 · 设置面板可查看全部键位' : '上下滚动读完说明 · 之后按 H 看全部按键';
  const dismiss = document.createElement('button');
  dismiss.type = 'button'; dismiss.className = 'kc-dismiss'; dismiss.textContent = '开始行动';
  box.appendChild(dismiss);
  el.appendChild(box);
  // 只在用户主动「再看」时记录回焦目标：任务开场自动弹出时打开者多为已隐藏的启动按钮
  // 或会被空格误触发的面板按钮，保持原行为（不回焦）
  _kcOpener = force ? document.activeElement : null;
  document.body.appendChild(el);
  _kcEl = el;
  if (force && HOST.dialogs) {
    // 入栈须在 box.focus 之前：对话框管理器把此刻焦点（「再看」按钮）记为关闭后的回焦目标
    HOST.dialogs.open(el, { onClose: _kcClose, initialFocus: box });
    _kcInStack = true;
  }
  box.focus({ preventScroll: true });
  requestAnimationFrame(() => el.classList.add('show'));
  return true;
}

// 阅读与滚动保留原生行为，其余输入不透传到关卡。
addEventListener('keydown', e => {
  if (!_kcEl) return;
  e.stopImmediatePropagation();
  if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta') return;
  if (e.key === 'Tab') {
    // v7-final：入栈时 01-host 先处理 Tab（循环边界已 preventDefault 并挪好焦点），不再二次切换
    if (e.defaultPrevented) return;
    e.preventDefault();
    const box = _kcEl.querySelector('.kc-box'), button = _kcEl.querySelector('.kc-dismiss');
    (document.activeElement === button ? box : button).focus({ preventScroll: true });
    return;
  }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) return;
  e.preventDefault();
  // 沿用设键捕获的整次物理按压消费，直到公共keyup释放，防止G/X长按穿透。
  if (HOST.keyBindings) HOST.keyBindings.consumeCode(e.code);
  _kcClose();
}, true);
addEventListener('pointerdown', e => {
  if (!_kcEl) return;
  e.stopImmediatePropagation();
}, true);
addEventListener('click', e => {
  if (!_kcEl) return;
  e.stopImmediatePropagation();
  if (e.target === _kcEl || e.target.closest('.kc-dismiss')) {
    e.preventDefault();
    _kcClose();
  }
}, true);

HOST.showKeycard = showKeycard;
HOST.keycardOpen = () => !!_kcEl;
