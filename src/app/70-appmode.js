// ============================================================
// 70-appmode.js — 产品层模式：主菜单 / 展示 / 游戏（P1，2026-10-13）
// ============================================================
// 设计见 docs/design/2026-10-13-showcase-game-split.md §2–§4。
//   menu  主菜单：两张入口卡，背景机位缓慢环绕；面板/HUD 全部隐藏
//   show  展示：面板分 飞行/机体/环境/武器/知识 五页；开火与练习靶场保留，
//         不计分、不出任务 HUD（任务玩法模式强制 show）
//   play  游戏：面板只留 模式/动力/武备；任务简报、战役、难度、评级在 #mission
//   all   legacy 全功能平铺（旧行为）。自动化测试（navigator.webdriver）与
//         ?nolaunch=1 默认进入 all，既有浏览器测试零改动；?launch=1 强制主菜单
// 状态只写 body 类（app-*）+ S.app；玩法模式（S.mode）经 HOST.setPlayMode
//（72-uibind 的 setMode）切换，不复制第二套任务清理逻辑。
// URL：#show / #play 直达；hashchange 双向同步。
// 同前缀 70-* 互引不算反向引用；boot() 尾部（70-start）调用 appModeInit()。
// ============================================================

const APP_MODES = ['menu', 'show', 'play', 'all'];
const SHOW_TABS = ['fly', 'body', 'env', 'arm', 'know'];
const appState = { mode: 'all', tab: 'fly', know: -1, inited: false };

// 初始模式决策（纯函数：便于测试推导）
function appModeFromUrl(search, hash, webdriver) {
  const h = (hash || '').replace(/^#/, '').split('/')[0];
  if (h === 'show' || h === 'play') return h;
  if (/[?&]launch=1/.test(search || '')) return 'menu';
  if (/[?&]nolaunch=1/.test(search || '') || webdriver) return 'all';
  return 'menu';
}

function syncShowTabPanel() {
  const panel = UI('show-tabpanel');
  if (!panel) return;
  if (appState.mode === 'show') {
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', 'ptab-' + appState.tab);
  } else {
    panel.removeAttribute('role');
    panel.removeAttribute('aria-labelledby');
  }
}

function setShowTab(tab) {
  if (SHOW_TABS.indexOf(tab) < 0) tab = 'fly';
  appState.tab = tab;
  for (const t of document.querySelectorAll('#ptabs .ptab')) {
    const on = t.dataset.tab === tab;
    t.classList.toggle('on', on);
    t.setAttribute('aria-selected', on ? 'true' : 'false');
    t.tabIndex = on ? 0 : -1;
  }
  for (const sec of document.querySelectorAll('#panel .sec')) {
    const tabs = (sec.dataset.tab || '').split(/\s+/);
    sec.classList.toggle('tab-on', tabs.indexOf(tab) >= 0);
  }
  syncShowTabPanel();
  const p = UI('panel');
  if (p) p.scrollTop = 0;
}

// 知识页（P4a）：10 张系统知识卡（33-knowcards KNOW_CARDS）+ 14 个部件速查（70-labels LABELS）
function _kItem(cls, key, num, title, fn) {
  const el = document.createElement('div');
  el.className = cls;
  el.tabIndex = 0;
  el.setAttribute('role', 'button');
  el.dataset.k = key;
  el.innerHTML = '<i></i><span></span>';
  el.firstChild.textContent = num;
  el.lastChild.textContent = title;
  el.onclick = fn;
  el.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault(); e.stopPropagation(); fn();
  });
  return el;
}
// 键盘左右方向键无缝翻页浏览知识卡
if (!window._knowKeyBound) {
  window._knowKeyBound = true;
  addEventListener('keydown', e => {
    if (appState.mode !== 'show' || appState.tab !== 'know' || appState.know < 0) return;
    if ((HOST.uiSession && HOST.uiSession.paused) || (HOST.dialogs && HOST.dialogs.top())) return;
    if (e.target && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/i.test(e.target.tagName))) return;
    if (e.key === 'ArrowLeft' || e.key === '[') {
      e.preventDefault();
      focusKnow((appState.know - 1 + KNOW_CARDS.length) % KNOW_CARDS.length);
    } else if (e.key === 'ArrowRight' || e.key === ']') {
      e.preventDefault();
      focusKnow((appState.know + 1) % KNOW_CARDS.length);
    }
  });
}

function buildKnowList() {
  if (!document.getElementById('p5-kcnav-css')) {
    const st = document.createElement('style'); st.id = 'p5-kcnav-css';
    st.textContent = '.kc-nav{display:flex;gap:6px;margin-top:10px;padding-top:8px;border-top:1px solid rgba(159,212,184,.2)}' +
      '.kc-nb{flex:1;padding:5px 8px;font-size:11px;background:rgba(255,255,255,.05);border:1px solid rgba(159,212,184,.3);color:#d0e6dc;border-radius:3px;cursor:pointer;transition:all .18s ease}' +
      '.kc-nb:hover{background:rgba(159,212,184,.15);border-color:#9fd4b8;color:#fff}' +
      '.kc-nb.on{background:#00e6a8;color:#000;font-weight:700;border-color:#00e6a8}';
    document.head.appendChild(st);
  }
  const box = UI('know-list');
  if (box && !box.childElementCount) {
    KNOW_CARDS.forEach((c, i) => box.appendChild(_kItem('kcard', String(i), String(i + 1).padStart(2, '0'), c.title, () => focusKnow(i))));
  }
  const pb = UI('know-parts');
  if (pb && !pb.childElementCount) {
    LABELS.forEach(([, title], i) => pb.appendChild(_kItem('kpart', String(i), 'P' + (i + 1), title, () => focusPart(i))));
  }
}

function _knowFly(node) {
  const o = apache && apache.get(node);
  if (!o || (fp && fp.active)) return;
  const b = new THREE.Box3().setFromObject(o);
  if (b.isEmpty()) return;
  const c = b.getCenter(new THREE.Vector3());
  const r = b.getSize(new THREE.Vector3()).length();
  const d = Math.min(14, Math.max(5.5, r * 1.6 + 3.5));
  orbit.flyTo({ target: [c.x, c.y, c.z], theta: orbit.theta, phi: Math.min(orbit.phi, 1.32), dist: d, fov: 32 }, 1.1);
  const ck = UI('chk-auto'); if (ck) ck.checked = false;
  // 战术聚焦高光脉冲：选定部件瞬时高亮微光淡出反馈
  o.traverse(m => {
    if (m.isMesh && m.material && m.material.emissive) {
      // 本地修补：原色只在材质上缓存一次。连点两张知识卡时上一轮的 pulse
      // 尚未收敛，第二次 clone() 会把"正在发绿光"的中间态当原色存下来，
      // 部件脉冲结束后永久残留绿光。__kcOrig 首次缓存真原色，后续复用。
      const orig = m.material.__kcOrig || (m.material.__kcOrig = m.material.emissive.clone());
      m.material.emissive.setHex(0x00e6a8);
      let step = 0;
      const pulse = () => {
        step += 0.06;
        if (step < 1) { m.material.emissive.lerp(orig, 0.14); requestAnimationFrame(pulse); }
        else { m.material.emissive.copy(orig); }
      };
      pulse();
    }
  });
}
function _knowExplode(v) {
  const e = UI('explode');
  if (!e || !apache) return;
  e.value = String(v);
  e.dispatchEvent(new Event('input'));
}
function _knowMark(sel, i) {
  for (const c of document.querySelectorAll('#know-list .kcard, #know-parts .kpart')) c.classList.remove('on');
  const el = document.querySelector(sel + '[data-k="' + i + '"]');
  if (el) el.classList.add('on');
}

// 知识卡：镜头飞向部件 + MFD 风格卡片（定位 / 参数 / 原理 / 出处），带分解的卡自动分解
function focusKnow(i) {
  const C = KNOW_CARDS[i];
  if (!C || !apache) return false;
  appState.know = i;
  _knowMark('#know-list .kcard', i);
  _knowFly(C.node);
  _knowExplode(C.explode || 0);
  labelInfo.className = 'kc';
  labelInfo.innerHTML = '<div class="kc-h"><i></i><b></b></div><em></em><dl></dl><p></p><small></small>';
  labelInfo.querySelector('i').textContent = 'KB ' + String(i + 1).padStart(2, '0') + '/' + KNOW_CARDS.length;
  labelInfo.querySelector('b').textContent = C.title;
  labelInfo.querySelector('em').textContent = C.role;
  const dl = labelInfo.querySelector('dl');
  for (const [k, v] of C.params) {
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = v;
    dl.appendChild(dt); dl.appendChild(dd);
  }
  labelInfo.querySelector('p').textContent = C.body;
  labelInfo.querySelector('small').textContent = '资料：' + C.src;
  // 交互增强：上一张/下一张切换 + 360° 围绕当前部件环视
  let navBox = labelInfo.querySelector('.kc-nav');
  if (!navBox) {
    navBox = document.createElement('div');
    navBox.className = 'kc-nav';
    labelInfo.appendChild(navBox);
  }
  navBox.innerHTML = '<button class="kc-nb kc-prev">⟵ 上一项</button>' +
    '<button class="kc-nb kc-spin">360° 环视</button>' +
    '<button class="kc-nb kc-next">下一项 ⟶</button>';
  navBox.querySelector('.kc-prev').onclick = (e) => { e.stopPropagation(); focusKnow((i - 1 + KNOW_CARDS.length) % KNOW_CARDS.length); };
  navBox.querySelector('.kc-next').onclick = (e) => { e.stopPropagation(); focusKnow((i + 1) % KNOW_CARDS.length); };
  const spinBtn = navBox.querySelector('.kc-spin');
  // 本地修补：navBox 每次 focusKnow 都整体重建，按钮文案固定"360° 环视"——
  // 若上一张卡已开启环视（orbit.auto=true），新按钮显示与实际状态相反，
  // 点一下变成"关闭"却显示"停止环视"。重建后按 orbit.auto 同步初始态。
  spinBtn.textContent = orbit.auto ? '停止环视' : '360° 环视';
  spinBtn.classList.toggle('on', !!orbit.auto);
  spinBtn.onclick = (e) => {
    e.stopPropagation();
    orbit.auto = !orbit.auto;
    spinBtn.textContent = orbit.auto ? '停止环视' : '360° 环视';
    spinBtn.classList.toggle('on', orbit.auto);
  };
  labelInfo.style.display = 'block';
  labelInfo.dataset.cur = C.title;
  return true;
}

// 部件速查：与点部件标签同一份文案
function focusPart(i) {
  const L = LABELS[i];
  if (!L || !apache) return false;
  appState.know = -1;
  _knowMark('#know-parts .kpart', i);
  _knowFly(L[0]);
  labelInfo.className = '';
  labelInfo.innerHTML = '<b></b><p></p>';
  labelInfo.firstChild.textContent = L[1];
  labelInfo.lastChild.textContent = L[2];
  labelInfo.style.display = 'block';
  labelInfo.dataset.cur = L[1];
  return true;
}

function updateLauncherProgress() {
  const el = UI('ln-play-desc');
  // 关卡持续扩展，入口总数须与战役表使用同一数据源。
  const levels = HOST.levels;
  const campaign = levels ? levels.chapters.length + ' 章 ' + levels.ready().length + ' 关' : '战役关卡';
  let txt = campaign + ' · 难度选择 · 星级与解锁';
  try {
    if (progress) {
      const t = progress.totals();
      txt = campaign + ' · 已通关 ' + t.cleared + ' / ' + t.ready + ' · ★ ' + t.stars + ' / ' + t.maxStars;
    }
  } catch (e) {}
  if (el) el.textContent = txt;
  const recommended = recommendedLevel(levels, progress);
  const total = progress && progress.totals();
  const complete = total && total.cleared === total.ready;
  const fields = {
    'ln-recommend-kicker': complete ? '重返战区 · 提升战果' : total && total.cleared ? '继续晨星走廊' : '从这里开始',
    'ln-recommend-title': recommended ? recommended.id + ' · ' + recommended.name : '战役准备中',
    'ln-recommend-place': recommended && recommended.story ? recommended.story.location + ' · ' + recommended.story.time : '',
    'ln-recommend-desc': recommended ? recommended.intro || recommended.mech : '请从任务地图查看行动。',
  };
  for (const [id, text] of Object.entries(fields)) { const field = UI(id); if (field) field.textContent = text; }
  const button = UI('ln-continue');
  if (button) {
    button.disabled = !recommended;
    button.dataset.level = recommended ? recommended.id : '';
    button.textContent = complete ? total.stars < total.maxStars ? '准备三星挑战 →' : '重返战区 →'
      : total && total.cleared ? '继续战役 →' : '准备首次飞行 →';
  }
}

function shouldAutoHideControlPanel(width, touchPlay) {
  return width <= 600 || (touchPlay && width <= 820);
}

function setAppMode(m, opts) {
  if (APP_MODES.indexOf(m) < 0) return false;
  const o = opts || {};
  const prev = appState.mode;
  if (m === 'menu' && prev !== 'menu') {
    appState.menuView = { dist: orbit.tDist, theta: orbit.tTheta, phi: orbit.tPhi };
  } else if (prev === 'menu' && m !== 'menu' && appState.menuView) {
    orbit.tDist = appState.menuView.dist; orbit.tTheta = appState.menuView.theta; orbit.tPhi = appState.menuView.phi;
  }
  appState.mode = m;
  syncShowTabPanel();
  S.app = m;
  const b = document.body;
  for (const k of APP_MODES) b.classList.toggle('app-' + k, k === m);
  const setPlay = HOST.setPlayMode;
  const panel = UI('panel');
  if (m !== 'play') hideLevelMap();
  if (m === 'menu') {
    if (HOST.weaponFeedback) HOST.weaponFeedback.clear();
    if (HOST.releaseGameplayInput) HOST.releaseGameplayInput();
    // 先交还各序列持有的飞行/相机，再设置菜单机位，避免退出恢复覆盖菜单构图。
    if (HOST.routeStop) HOST.routeStop(true);
    if (HOST.tourState && HOST.tourState.stop) HOST.tourState.stop();
    if (HOST.cinemaState && HOST.cinemaState.cancel) HOST.cinemaState.cancel();
    if (HOST.cutsceneState && HOST.cutsceneState.cancel) HOST.cutsceneState.cancel();
    if (fp && fp.active) fp.exit();
    if (setPlay && S.mode !== 'show') setPlay('show');
    if (labelInfo) labelInfo.style.display = 'none';
    // 菜单接管镜头前取消原聚焦动画，避免后续帧覆写菜单机位。
    orbit.fly = null;
    orbit.auto = !S._reducedMotion;
    orbit.tDist = 40; orbit.tTheta = 0.78; orbit.tPhi = 1.15;
    updateLauncherProgress();
    setTimeout(() => {
      const primary = UI('ln-continue');
      const c = primary && !primary.disabled ? primary : UI('ln-play');
      if (c && appState.mode === 'menu') c.focus();
    }, 0);
  } else if (m === 'show') {
    if (setPlay && S.mode !== 'show') setPlay('show');
    if (prev === 'menu') orbit.auto = !!(UI('chk-auto') && UI('chk-auto').checked);
    setShowTab(appState.tab);
    buildKnowList();
  } else if (m === 'play') {
    if (labelInfo) labelInfo.style.display = 'none';
    if (prev === 'menu') orbit.auto = false;
    if (setPlay && S.mode !== 'mission' && S.mode !== 'train') setPlay('mission');
    // P2：进入游戏 → 战役地图（#play/2-1 直达该关；已有任务则保持原状）
    const want = o.level || '';
    if (want && startLevel(want)) { /* 直达 */ }
    else if (!S._mission) showLevelMap();
  }
  if (m === 'show' || m === 'play') {
    // Q1：触屏进游戏不自动展开面板——面板会盖住摇杆和 77-mobilefire 浮动操作键
    const touchPlay = m === 'play' && typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;
    if (panel && panel.classList.contains('hide') && window.innerWidth > 820 && !touchPlay) {
      panel.classList.remove('hide');
      const bp = UI('btn-panel');
      if (bp) {
        bp.classList.add('on');
        bp.setAttribute('aria-expanded', 'true');
        bp.setAttribute('aria-label', '隐藏控制面板');
        bp.setAttribute('title', '隐藏控制面板');
      }
    }
    // polish3c：竖屏手机（宽 ≤600）或触屏进入玩法模式时收起控制面板，避免遮住任务卡与摇杆
    else if (panel && !panel.classList.contains('hide') && shouldAutoHideControlPanel(window.innerWidth, touchPlay) && !o.fromPanel) {
      panel.classList.add('hide');
      const bp = UI('btn-panel');
      if (bp) {
        bp.classList.remove('on');
        bp.setAttribute('aria-expanded', 'false');
        bp.setAttribute('aria-label', '显示控制面板');
        bp.setAttribute('title', '显示控制面板');
      }
    }
  }
  // URL 同步（replaceState 不触发 hashchange，不污染历史栈）
  if (!o.fromHash && m !== 'all' && !(m === 'play' && S._mission && S._mission.levelId)) {
    const want = m === 'menu' ? '' : '#' + m;
    if (location.hash !== want) {
      try { history.replaceState(null, '', location.pathname + location.search + want); } catch (e) {}
    }
  }
  return true;
}

function appModeInit() {
  if (appState.inited) return;
  appState.inited = true;
  for (const t of document.querySelectorAll('#ptabs .ptab')) {
    t.onclick = () => setShowTab(t.dataset.tab);
    t.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); setShowTab(t.dataset.tab); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault(); e.stopPropagation();
        const i = SHOW_TABS.indexOf(appState.tab) + (e.key === 'ArrowRight' ? 1 : -1);
        const nt = SHOW_TABS[(i + SHOW_TABS.length) % SHOW_TABS.length];
        setShowTab(nt);
        const el = document.querySelector('#ptabs .ptab[data-tab="' + nt + '"]');
        if (el) el.focus();
      }
    });
  }
  // 第 3 张卡「图鉴」不是模式切换，是盖在当前画面上的全屏界面（71-armory，经 HOST.armory）
  for (const c of document.querySelectorAll('#launcher .ln-card')) {
    c.onclick = () => (c.dataset.go === 'armory' ? HOST.armory && HOST.armory.open() : setAppMode(c.dataset.go));
  }
  const continueButton = UI('ln-continue');
  if (continueButton) continueButton.onclick = () => {
    const level = recommendedLevel(HOST.levels, progress);
    if (level) setAppMode('play', { level: level.id });
  };
  const ab = UI('btn-armory');
  if (ab) ab.onclick = () => HOST.armory && HOST.armory.open();
  const home = UI('btn-home');
  // v9（Kyle 2026-12-28 定）：任务进行中点 HUD ⌂ 与暂停菜单一样需 4 秒内再按一次确认
  if (home) home.onclick = () => {
    if (HOST.uiSession && HOST.uiSession.confirmLeave && !HOST.uiSession.confirmLeave('btn-home', '返回主菜单', true)) return;
    setAppMode('menu');
  };
  // 主菜单快捷键：1 展示 / 2 游戏 / 3 图鉴（capture 阶段拦截，避免 1/2/3 同时切机位）
  addEventListener('keydown', e => {
    if (e.target && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))) return;
    if (HOST.keyBindings && HOST.keyBindings.isCapturing()) return;
    if (appState.mode !== 'menu') return;
    if (e.key === '1' || e.key === '2') {
      e.preventDefault(); e.stopImmediatePropagation();
      setAppMode(e.key === '1' ? 'show' : 'play');
    } else if (e.key === '3') {
      e.preventDefault(); e.stopImmediatePropagation();
      if (HOST.armory) HOST.armory.open();
    } else if (e.key === ' ' || /^[a-z]$/i.test(e.key)) {
      // 菜单期间吞掉驾驶/开火键，防止背景机体被误操作
      e.stopImmediatePropagation();
    }
  }, true);
  addEventListener('hashchange', () => {
    const parts = location.hash.replace(/^#/, '').split('/');
    const h = parts[0];
    if (h === 'armory') { if (HOST.armory) HOST.armory.open(); return; }
    if (h === 'play' && parts[1] && appState.mode === 'play') { if (!(S._mission && S._mission.levelId === parts[1])) startLevel(parts[1]); }
    else if (h === 'show' || h === 'play') setAppMode(h, { fromHash: true, level: parts[1] });
    else if (appState.mode !== 'all') setAppMode('menu', { fromHash: true });
  });
  let wd = false;
  try { wd = !!navigator.webdriver; } catch (e) {}
  bindPlayUI();
  setAppMode(appModeFromUrl(location.search, location.hash, wd), { fromHash: true, level: location.hash.split('/')[1] || '' });
  // 只在布局实际变动时更新浮层基准，不在渲染循环逐帧读取DOM。
  const top = UI('top');
  if (top && window.ResizeObserver) {
    const ids = ['top', 'sortie-nav', 'mission', 'guide', 'tac-radar'];
    const root = document.documentElement;
    let pending = false;
    const schedule = () => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        const feedback = UI('sortie-feedback');
        if (feedback) for (const id of ['radio-sub', 'farp-hud']) {
          const el = document.getElementById(id);
          if (el && el.parentNode !== feedback) feedback.appendChild(el);
        }
        // 先批量读取，再更新变量；有位置依赖时在下一帧收敛，避免观察回调内同步重排。
        const values = [];
        for (const id of ids) {
          const el = UI(id); if (!el) continue;
          const rect = el.getBoundingClientRect();
          const key = id === 'sortie-nav' ? 'nav' : id === 'tac-radar' ? 'radar' : id;
          values.push(['--hud-' + key + (id === 'top' ? '' : '-bottom'), Math.ceil(rect.bottom) + 'px']);
          if (id === 'top') values.push(['--top-height', Math.ceil(rect.bottom) + 'px']);
          if (id === 'tac-radar') {
            values.push(['--hud-radar-right', Math.ceil(rect.right) + 'px']);
            values.push(['--hud-radar-top', Math.floor(rect.top) + 'px']);
          }
        }
        let changed = false;
        for (const [key, value] of values) if (root.style.getPropertyValue(key) !== value) {
          root.style.setProperty(key, value); changed = true;
        }
        if (changed) schedule();
      });
    };
    const observer = new window.ResizeObserver(schedule);
    for (const id of ids) { const el = UI(id); if (el) observer.observe(el); }
    new MutationObserver(schedule).observe(document.body, { attributes: true, attributeFilter: ['class'], childList: true });
    window.addEventListener('resize', schedule);
    schedule();
  }
  if (/^#armory/.test(location.hash) && HOST.armory) HOST.armory.open();
}

// 调试/测试出口（只读状态 + 同 UI 入口）
HOST.appMode = {
  get mode() { return appState.mode; },
  get tab() { return appState.tab; },
  get know() { return appState.know; },
  set: (m) => setAppMode(m),
  setTab: (t) => setShowTab(t),
  focusKnow: (i) => focusKnow(i),
  focusPart: (i) => focusPart(i),
  cards: () => KNOW_CARDS.length,
  startLevel: (id) => startLevel(id),
  showLevelMap: () => showLevelMap(),
  get progress() { return progress; },
  get mapOpen() { return playState.mapOpen; },
  fromUrl: appModeFromUrl,
};
