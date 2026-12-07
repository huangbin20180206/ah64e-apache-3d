// 会话界面：暂停、设置、消息回读。只读取玩法状态，经既有入口发出操作。
const sessionUI = (() => {
  let paused = false, initialized = false;
  const roots = new Map();
  const shown = el => !!(el && !el.hidden && getComputedStyle(el).display !== 'none'
    && getComputedStyle(el).visibility !== 'hidden');
  const mission = () => HOST.S && HOST.S._mission;
  const register = (id, onClose, initialFocus) => {
    const el = UI(id);
    if (!el || roots.has(id)) return;
    roots.set(id, { el, onClose, initialFocus });
  };
  function sync() {
    if (!initialized) return;
    const body = document.body, m = mission();
    let reading = false;
    for (const [id, entry] of roots) {
      const active = id === 'levelmap' ? entry.el.classList.contains('show')
        : id === 'hint' || id === 'arcade' ? entry.el.classList.contains('show') : shown(entry.el);
      if (active) {
        reading = true;
        HOST.dialogs.open(entry.el, { onClose: entry.onClose,
          initialFocus: entry.initialFocus && UI(entry.initialFocus) });
      } else HOST.dialogs.close(entry.el);
    }
    const capturing = !!(HOST.keyBindings && HOST.keyBindings.isCapturing());
    const next = reading || capturing;
    if (paused !== next) {
      paused = next;
      body.classList.toggle('session-paused', paused);
      if (HOST.releaseGameplayInput) HOST.releaseGameplayInput();
      if (paused && document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    }
    const status = UI('session-state');
    const text = m && !m.frozen ? '行动已暂停 · 飞行、交战与任务计时停止' : '已暂停 · 调整设置后继续';
    if (status && status.textContent !== text) status.textContent = text;
    const pause = UI('btn-pause');
    if (pause) pause.setAttribute('aria-expanded', String(shown(UI('pause-dialog'))));
    if (shown(UI('pause-dialog'))) syncSettings();
  }
  function renderMessages() {
    const list = UI('session-messages');
    if (!list || !shown(UI('pause-dialog'))) return;
    list.replaceChildren();
    const entries = HOST.notifications.list().reverse();
    if (!entries.length) {
      const p = document.createElement('li'); p.className = 'session-empty';
      p.textContent = '本次会话尚无行动消息。'; list.appendChild(p); return;
    }
    for (const entry of entries) {
      const item = document.createElement('li');
      const index = document.createElement('span'); index.className = 'session-message-id';
      index.textContent = String(entry.id).padStart(2, '0');
      const text = document.createElement('span'); text.textContent = entry.text;
      item.append(index, text);
      if (entry.count > 1) {
        const count = document.createElement('b'); count.textContent = '×' + entry.count; item.appendChild(count);
      }
      list.appendChild(item);
    }
  }
  function syncSettings() {
    const quality = UI('session-quality'), audio = UI('session-audio'), motion = UI('session-motion');
    const selected = document.querySelector('#qual-row .chip.on');
    if (quality && selected) quality.value = selected.dataset.q;
    if (audio) audio.checked = !!document.querySelector('#sfx-row [data-sfx="on"].on');
    if (motion) motion.checked = !!(HOST.S && HOST.S._reducedMotion);
  }
  function open() {
    const dialog = UI('pause-dialog');
    if (!dialog || !HOST.S || HOST.S.app === 'menu') return;
    dialog.hidden = false; sync(); renderMessages();
  }
  function resume() {
    const dialog = UI('pause-dialog');
    if (dialog) dialog.hidden = true;
    sync();
  }
  function init() {
    if (initialized) return;
    initialized = true;
    register('pause-dialog', resume, 'session-resume');
    register('levelmap', () => { if (HOST.appMode && HOST.appMode.showLevelMap) UI('levelmap').querySelector('.lm-close')?.click(); });
    register('save-modal', () => UI('sm-close')?.click(), 'sm-text');
    register('hint', () => UI('hint-close')?.click(), 'hint-close');
    register('arcade', () => UI('arcade-close')?.click(), 'arcade-close');
    const observer = new MutationObserver(sync);
    for (const { el } of roots.values()) observer.observe(el, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    const bind = (id, action) => { const el = UI(id); if (el) el.addEventListener('click', action); };
    bind('btn-pause', open); bind('session-resume', resume); bind('session-close', resume);
    bind('session-help', () => UI('btn-help')?.click());
    bind('session-map', () => {
      resume();
      if (HOST.appMode) { HOST.appMode.set('play'); HOST.appMode.showLevelMap(); }
    });
    bind('session-home', () => { resume(); if (HOST.appMode) HOST.appMode.set('menu'); });
    const quality = UI('session-quality');
    if (quality) quality.addEventListener('change', () => {
      const pick = Array.from(document.querySelectorAll('#qual-row .chip')).find(el => el.dataset.q === quality.value);
      if (pick) pick.click(); syncSettings();
    });
    const sound = UI('session-audio');
    if (sound) sound.addEventListener('change', () => {
      const pick = document.querySelector('#sfx-row [data-sfx="' + (sound.checked ? 'on' : 'off') + '"]');
      if (pick) pick.click();
    });
    const motion = UI('session-motion');
    if (motion) motion.addEventListener('change', () => {
      const on = motion.checked;
      if (HOST.S) {
        HOST.S._reducedMotion = on;
        if (on) { HOST.S._shake = 0; HOST.S._flash = 0; HOST.S._slowmo = 0; }
      }
      document.body.classList.toggle('reduced-motion', on);
      const vib = UI('chk-vib'); if (vib) { vib.checked = !on; vib.dispatchEvent(new Event('change')); }
      if (on) {
        const auto = UI('chk-auto'); if (auto) { auto.checked = false; auto.dispatchEvent(new Event('change')); }
      }
      toast(on ? '已降低动态效果' : '已恢复标准动态效果');
    });
    HOST.notifications.subscribe(renderMessages);
    // Escape在驾驶态打开暂停；已有模态、指针锁定和镜头序列先走各自退出路径。
    addEventListener('keydown', e => {
      if (e.key !== 'Escape' || e.repeat || e.defaultPrevented) return;
      if (HOST.dialogs.top() || (HOST.keyBindings && HOST.keyBindings.isCapturing())) return;
      if (!HOST.S || HOST.S.app === 'menu' || HOST.S._train || document.pointerLockElement || HOST.camSeq.active
        || (HOST.keycardOpen && HOST.keycardOpen())) return;
      e.preventDefault(); e.stopImmediatePropagation(); open();
    }, true);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && mission() && !mission().frozen) open();
    });
    sync();
  }
  return { init, sync, open, resume, get paused() { return paused; } };
})();
HOST.uiSession = sessionUI;
queueMicrotask(() => sessionUI.init());
