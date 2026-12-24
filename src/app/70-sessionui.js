// 暂停与结果共用真实正文阅读器；只有可见态连接布局观察和事件。
function createReadingHint(owner, hint, moreText) {
  let alive = true, state = '';
  const text = hint.querySelector('span'), button = hint.querySelector('button');
  const watched = new Set();
  let resizeFrame = null;
  // 观察回调内不写布局：提示行会改变正文高度，合并到下一帧再刷新。
  const observer = new ResizeObserver(() => {
    if (!alive || resizeFrame != null) return;
    resizeFrame = requestAnimationFrame(() => { resizeFrame = null; refresh(); });
  });
  function refresh() {
    if (!alive) return;
    const children = [owner, ...owner.children];
    for (const node of watched) if (!children.includes(node)) { observer.unobserve(node); watched.delete(node); }
    for (const node of children) if (!watched.has(node)) { observer.observe(node); watched.add(node); }
    const overflow = owner.scrollHeight > owner.clientHeight + 1;
    const remaining = owner.scrollHeight - owner.clientHeight - owner.scrollTop;
    const next = !overflow ? 'fit' : remaining > 1 ? 'more' : 'end';
    if (next === state) return;
    state = next;
    hint.hidden = next === 'fit';
    text.textContent = next === 'more' ? moreText : next === 'end' ? '已到内容末尾' : '';
    button.disabled = next !== 'more';
    // 提示占独立网格行；显示后正文高度可能变化，只做事件内的一次校正。
    if (next !== 'fit') refresh();
  }
  const advance = () => {
    if (!alive || button.disabled) return;
    owner.scrollBy({ top: Math.max(1, owner.clientHeight - 16), behavior: 'auto' });
    refresh();
  };
  owner.addEventListener('scroll', refresh, { passive: true });
  owner.addEventListener('toggle', refresh, true);
  button.addEventListener('click', advance);
  refresh();
  return { refresh, destroy() {
    if (!alive) return;
    alive = false;
    if (resizeFrame != null) { cancelAnimationFrame(resizeFrame); resizeFrame = null; }
    owner.removeEventListener('scroll', refresh);
    owner.removeEventListener('toggle', refresh, true);
    button.removeEventListener('click', advance);
    observer.disconnect(); watched.clear(); hint.hidden = true;
  } };
}
HOST.readingHint = (() => {
  const active = new Map();
  function stop(kind) {
    const view = active.get(kind);
    if (view) view.destroy();
    active.delete(kind);
    // 简报与飞行继续使用原面板语义。
    if (kind === 'result') {
      const body = UI('mission-body');
      if (body) { body.removeAttribute('tabindex'); body.removeAttribute('role');
        body.removeAttribute('aria-label'); body.removeAttribute('aria-describedby'); }
    }
  }
  function sync() {
    const pause = UI('pause-dialog'), panel = UI('mission'), map = UI('levelmap');
    const pauseShown = !!(pause && !pause.hidden && HOST.S && HOST.S.app !== 'menu');
    const resultShown = !!(panel && panel.classList.contains('result') && !pauseShown
      && document.body.classList.contains('app-play') && (!map || !map.classList.contains('show'))
      && getComputedStyle(panel).display !== 'none');
    for (const [kind, visible, ownerId, hintId, label] of [
      ['pause', pauseShown, 'session-content', 'session-reading', '下方还有设置与行动消息'],
      ['result', resultShown, 'mission-body', 'mission-reading', '下方还有行动详情与完整战报']
    ]) {
      if (!visible) { stop(kind); continue; }
      const owner = UI(ownerId), hint = UI(hintId);
      if (!owner || !hint) continue;
      if (!active.has(kind)) {
        if (kind === 'result') {
          owner.setAttribute('tabindex', '0'); owner.setAttribute('role', 'region');
          owner.setAttribute('aria-label', '行动结果与完整战报');
          owner.setAttribute('aria-describedby', 'mission-reading-text');
        }
        active.set(kind, createReadingHint(owner, hint, label));
      } else active.get(kind).refresh();
    }
  }
  return { sync, stop, refresh(kind) { active.get(kind)?.refresh(); } };
})();

// 会话界面：暂停、设置、消息回读。只读取玩法状态，经既有入口发出操作。
const sessionUI = (() => {
  let paused = false, initialized = false;
  const roots = new Map();
  // v6-g3（F11）：一次样式查询读两个属性（旧实现每元素调两次 getComputedStyle）
  function shown(node) {
    if (!node || node.hidden) return false;
    const cs = getComputedStyle(node);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  }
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
      if (paused && HOST.threatFeedback) HOST.threatFeedback.reset();
      if (HOST.releaseGameplayInput) HOST.releaseGameplayInput();
      if (paused && document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    }
    const status = UI('session-state');
    const text = m && !m.frozen ? '行动已暂停 · 飞行、交战与任务计时停止' : '已暂停 · 调整设置后继续';
    if (status && status.textContent !== text) status.textContent = text;
    const pause = UI('btn-pause');
    const pauseShown = shown(UI('pause-dialog'));
    if (pause) pause.setAttribute('aria-expanded', String(pauseShown));
    if (pauseShown) syncSettings();
    HOST.readingHint.sync();
  }
  function renderMessages() {
    const list = UI('session-messages');
    if (!list || !shown(UI('pause-dialog'))) return;
    list.replaceChildren();
    const entries = HOST.notifications.list().reverse();
    if (!entries.length) {
      const p = document.createElement('li'); p.className = 'session-empty';
      p.textContent = '本次会话尚无行动消息。'; list.appendChild(p); HOST.readingHint.refresh('pause'); return;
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
    HOST.readingHint.refresh('pause');
  }
  function syncSettings() {
    const quality = UI('session-quality'), audio = UI('session-audio'), motion = UI('session-motion');
    const selected = document.querySelector('#qual-row .chip.on');
    if (quality && selected) quality.value = selected.dataset.q;
    if (audio) audio.checked = !!document.querySelector('#sfx-row [data-sfx="on"].on');
    const mix = HOST.audio && HOST.audio.mix || { effects: 0.8, ambient: 0.75, music: 0.58, voice: 0.9 };
    for (const key of ['effects', 'ambient', 'music', 'voice']) {
      const input = UI('session-mix-' + key), output = UI('session-mix-' + key + '-value');
      const value = Math.round((Number(mix[key]) || 0) * 100);
      if (input && Number(input.value) !== value) input.value = String(value);
      if (output && output.value !== value + '%') output.value = value + '%';
    }
    if (motion) motion.checked = !!(HOST.S && HOST.S._reducedMotion);
    const fullscreen = UI('session-fullscreen');
    if (fullscreen) {
      const active = !!document.fullscreenElement;
      fullscreen.textContent = active ? '退出全屏' : '进入全屏';
      fullscreen.setAttribute('aria-pressed', String(active));
    }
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
    for (const entry of roots.values()) observer.observe(entry.el, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    const panel = UI('mission');
    if (panel) observer.observe(panel, { attributes: true, attributeFilter: ['class', 'style'] });
    const bind = (id, action) => { const el = UI(id); if (el) el.addEventListener('click', action); };
    bind('btn-pause', open); bind('session-resume', resume); bind('session-close', resume);
    bind('session-help', () => UI('btn-help')?.click());
    bind('session-map', () => {
      resume();
      if (HOST.appMode) {
        HOST.appMode.set('play');
        if (!HOST.appMode.mapOpen) HOST.appMode.showLevelMap();
      }
    });
    bind('session-home', () => { resume(); if (HOST.appMode) HOST.appMode.set('menu'); });
    bind('session-fullscreen', async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else {
          const root = document.documentElement;
          if (!root || typeof root.requestFullscreen !== 'function') throw new Error('fullscreen unavailable');
          await root.requestFullscreen({ navigationUI: 'hide' });
        }
      } catch (_) {
        toast('当前浏览器或系统未允许全屏；可用 F11 切换浏览器全屏');
      }
      syncSettings();
    });
    document.addEventListener('fullscreenchange', syncSettings);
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
    for (const key of ['effects', 'ambient', 'music', 'voice']) {
      const input = UI('session-mix-' + key), output = UI('session-mix-' + key + '-value');
      if (input) input.addEventListener('input', () => {
        const value = Number(input.value);
        if (HOST.audio) HOST.audio.setMix(key, value / 100);
        if (output) output.value = value + '%';
      });
    }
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
