// ============================================================
// 70-camera.js — 机位条 / 机位切换 / 截图
// ============================================================
// 2026-10-12 自 70-app.js 拆出（纯搬移 + 帧逻辑提成具名函数，行为不变）。
// 同前缀 70-* 文件在拓扑检查里同级（互引不算反向引用），拼接顺序按文件名。

// ---------- 截图 ----------
// 渲染器未开 preserveDrawingBuffer，只能在 render 之后的同一帧内取像素。
// 优先走 toBlob，避免高分辨率截图先膨胀成 Base64 字符串；旧浏览器保留
// toDataURL 回退，保存格式和文件命名不变。
function _shotName() { return 'AH64E_' + S.scheme + '_' + S.env + '_' + Date.now() + '.png'; }
function _shotError(e) { loadTxt.textContent = '截图失败：' + (e && e.message ? e.message : e); }
function _downloadShotBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
function saveShot() {
  const name = _shotName();
  try {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob(blob => {
        try {
          if (!blob) throw new Error('浏览器未返回图像数据');
          _downloadShotBlob(blob, name);
        } catch (e) { _shotError(e); }
      }, 'image/png');
      return;
    }
    // 兼容旧浏览器：只有这里才生成 Base64，正常现代路径不会走到。
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
  } catch (e) { _shotError(e); }
}

// ---------- 机位条 ----------
// 机位条是一组互斥选项，语义上等于 radiogroup；aria-checked 由 setView 同步
// （enhanceA11y 只处理 aria-pressed 的开关型 chip，这里自己维护）。
const viewDisclosureMedia = typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)') : null;
let viewDisclosureActive = false;

function focusViewRadio(radio) {
  if (!radio) return;
  radio.focus({ preventScroll: true });
  radio.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
}

function restoreViewDisclosureFocus(preferToggle = false) {
  // 对话框在 class 观察回调前已入栈，焦点交由原来的对话框管理器处理。
  if (HOST.dialogs && HOST.dialogs.top()) return;
  const bar = UI('views'), toggle = UI('btn-views'), body = document.body;
  const menu = body.classList.contains('app-menu');
  const paused = body.classList.contains('session-paused') || !!(HOST.uiSession && HOST.uiSession.paused);
  const selected = bar.querySelector('[role="radio"][aria-checked="true"]');
  const pause = UI('pause-dialog');
  const target = menu ? UI('ln-continue') : paused
    ? (pause && !pause.hidden ? UI('session-resume') : UI('btn-pause'))
    : preferToggle && !toggle.hidden ? toggle : !bar.hidden ? selected : toggle;
  if (!target || target.hidden || target.disabled || target.closest('[hidden],[inert]')) return;
  if (typeof getComputedStyle === 'function') {
    const style = getComputedStyle(target);
    if (style.display === 'none' || style.visibility === 'hidden') return;
  }
  if (target === selected) focusViewRadio(target);
  else target.focus({ preventScroll: true });
}

function syncViewDisclosure() {
  const bar = UI('views'), toggle = UI('btn-views');
  if (!bar || !toggle) return;
  const classes = document.body.classList;
  const paused = classes.contains('session-paused') || !!(HOST.uiSession && HOST.uiSession.paused);
  const disclose = !!(viewDisclosureMedia && viewDisclosureMedia.matches)
    && classes.contains('app-play') && classes.contains('sortie-visible') && !paused;
  const expanded = disclose && viewDisclosureActive && toggle.getAttribute('aria-expanded') === 'true';
  viewDisclosureActive = disclose;
  const active = document.activeElement;
  if (toggle.hidden !== !disclose) toggle.hidden = !disclose;
  const hideBar = paused || (disclose && !expanded);
  if (bar.hidden !== hideBar) bar.hidden = hideBar;
  const label = expanded ? '收起机位选择' : '展开机位选择';
  for (const [name, value] of [['aria-expanded', String(expanded)], ['aria-label', label], ['title', label]]) {
    if (toggle.getAttribute(name) !== value) toggle.setAttribute(name, value);
  }
  const pause = UI('pause-dialog');
  if ((active === toggle && toggle.hidden)
    || (bar.contains(active) && (hideBar || classes.contains('app-menu')))
    || (!paused && pause && pause.hidden && pause.contains(active))) restoreViewDisclosureFocus();
}

// boot 会异步等待模型；提前注册才能先于会话层的 capture Escape 关闭机位。
if (typeof addEventListener === 'function') addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.defaultPrevented || (HOST.dialogs && HOST.dialogs.top())) return;
  syncViewDisclosure();
  const toggle = UI('btn-views');
  if (!toggle || toggle.hidden || toggle.getAttribute('aria-expanded') !== 'true') return;
  e.preventDefault(); e.stopPropagation();
  toggle.setAttribute('aria-expanded', 'false');
  syncViewDisclosure();
  restoreViewDisclosureFocus(true);
}, true);

function bindViewDisclosure() {
  const toggle = UI('btn-views'), bar = UI('views');
  if (!toggle || !bar || toggle.dataset.bound === '1') return;
  toggle.dataset.bound = '1';
  toggle.addEventListener('click', () => {
    syncViewDisclosure();
    if (toggle.hidden) return;
    const expanded = toggle.getAttribute('aria-expanded') === 'true';
    toggle.setAttribute('aria-expanded', expanded ? 'false' : 'true');
    syncViewDisclosure();
    if (!expanded) focusViewRadio(bar.querySelector('[role="radio"][aria-checked="true"]'));
  });
  if (typeof MutationObserver === 'function' && document.body) {
    new MutationObserver(syncViewDisclosure).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }
  if (typeof addEventListener === 'function') addEventListener('resize', syncViewDisclosure);
  if (viewDisclosureMedia) {
    if (typeof viewDisclosureMedia.addEventListener === 'function') viewDisclosureMedia.addEventListener('change', syncViewDisclosure);
    else if (typeof viewDisclosureMedia.addListener === 'function') viewDisclosureMedia.addListener(syncViewDisclosure);
  }
  syncViewDisclosure();
}

function syncViewSelection(index) {
  const bar = UI('views');
  if (!bar) return;
  [...bar.children].forEach((c, k) => {
    const selected = k === index;
    c.classList.toggle('on', selected);
    c.setAttribute('aria-checked', selected ? 'true' : 'false');
    c.tabIndex = selected ? 0 : -1;
  });
}

function moveViewFocus(index) {
  if (index < 0 || index >= VIEWS.length) return;
  setView(index);
  focusViewRadio(UI('views').children[index]);
}

function buildViewBar() {
  const bar = UI('views');
  bar.innerHTML = '';
  bar.setAttribute('role', 'radiogroup');
  bar.setAttribute('aria-label', '相机机位');
  VIEWS.forEach((v, i) => {
    const el = document.createElement('div');
    el.className = 'chip' + (i === 0 ? ' on' : '');
    el.textContent = v.key + ' ' + v.name;
    el.setAttribute('role', 'radio');
    el.setAttribute('aria-checked', i === 0 ? 'true' : 'false');
    el.setAttribute('aria-label', `机位 ${v.name}，快捷键 ${v.key}`);
    el.tabIndex = i === 0 ? 0 : -1;
    el.onclick = () => { setView(i); focusViewRadio(el); };
    el.addEventListener('keydown', e => {
      const key = e.key;
      if (key === 'Enter' || key === ' ') { e.preventDefault(); setView(i); focusViewRadio(el); return; }
      if (!['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'Home', 'End'].includes(key)) return;
      e.preventDefault();
      const count = VIEWS.length;
      const next = key === 'Home' ? 0 : key === 'End' ? count - 1
        : (i + (key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1) + count) % count;
      moveViewFocus(next);
    });
    bar.appendChild(el);
  });
  bindViewDisclosure();
  syncViewSelection(S.view >= 0 && S.view < VIEWS.length ? S.view : 0);
}
function setView(i) {
  if (i < 0 || i >= VIEWS.length) return;
  S.view = i;
  // VIEWS 以"停放在原点、机头朝 +Z"为基准。FPV 平移/转向后必须以直升机
  // 为参照物：目标点 = 机体局部偏移按当前航向旋转 + 机体位置；theta 同步
  // 加航向角——"正侧/尾后"才会跟着机头转。否则退出 FPV 后所有机位仍对着
  // 旧原点，取景全是空地（用户实测）。
  let v = VIEWS[i];
  // 2026-10-19 游戏线复查：游戏模式下"英雄视角"是 12.6u 长焦近景，机身占满画面看不到敌人。
  // 游戏模式改用作战视角：机尾后上方、略广角、目标点前移，前方战场进画面。展示模式不变。
  if (i === 0 && HOST.appMode && HOST.appMode.mode === 'play') {
    v = { ...v, name: '作战视角', target: [0, 1.6, 7], theta: PI * 0.9, phi: 1.24, dist: 21, fov: 46 };
  }
  const yaw = apache ? apache.root.rotation.y : 0;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const ox = v.target[0], oz = v.target[2];
  const tgt = [
    (FLY.x || 0) + ox * cos + oz * sin,
    v.target[1] + FLY.alt,
    (FLY.z || 0) - ox * sin + oz * cos,
  ];
  orbit.flyTo({ ...v, target: tgt, theta: v.theta + yaw });
  syncViewSelection(i);
}
