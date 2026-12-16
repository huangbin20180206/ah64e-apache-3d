// ============================================================
// 73-wheel.js — Sprint 4 输入扩展：战术快捷径向轮盘 / 陀螺仪微调 / 拇指热区
// ============================================================
// 本文件只负责"接线与 DOM"：纯数学（扇区命中 / 吸附上限）在 49-assist.js。
// 1) 战术快捷径向轮盘：
//    - 桌面：按住 `（Backquote）呼出，鼠标移动/方向键选扇区，松开执行，Esc 取消。
//    - 移动端：长按右下角"轮盘"按钮（#radial-btn）350ms 呼出，拖动选择，松手执行。
//    - 轻微慢动作：呼出期间由 70-loop 置 S._slowmo；S._reducedMotion 下 loop 不缩放时间。
//    - 动态挂载 DOM（#radial-wheel），不修改 template.html 的 id 契约。
//    - 可切换：主武器（机炮/火箭/地狱火）、夜视四档、上一/下一机位。
// 2) 陀螺仪微调瞄准：必须用户显式勾选（iOS 需 DeviceOrientationEvent.requestPermission）；
//    失败/拒绝静默降级为关闭并回弹复选框；增量经 HOST.gyroState.take() 给 46-fpview。
// 3) 移动端拇指热区：注入扩大命中区的样式（不改变元素布局矩形，不遮挡 HUD）。
// ============================================================
(function initSprint4Inputs() {
  'use strict';
  // —— 动态样式：拇指热区 + 轮盘/按钮外观 ——
  if (typeof document !== 'undefined' && document.head && !document.getElementById('s4-input-css')) {
    const st = document.createElement('style');
    st.id = 's4-input-css';
    st.textContent =
      '#radial-wheel{position:fixed;left:0;top:0;z-index:55;display:none;pointer-events:none;width:0;height:0}' +
      '#radial-wheel.on{display:block}' +
      '#radial-wheel .rw-ring{position:absolute;left:0;top:0;width:236px;height:236px;margin:-118px 0 0 -118px;' +
        'border-radius:50%;border:1px solid rgba(95,208,168,.55);background:rgba(6,14,11,.72);' +
        'backdrop-filter:blur(6px);box-shadow:0 0 32px rgba(0,0,0,.45)}' +
      '#radial-wheel .rw-item{position:absolute;left:0;top:0;width:84px;margin:-16px 0 0 -42px;text-align:center;' +
        'font:600 11px/1.2 var(--sans,sans-serif);color:#cfe9dc;padding:5px 0;border-radius:7px;border:1px solid transparent}' +
      '#radial-wheel .rw-item.hot{color:#fff;border-color:var(--accent,#5fd0a8);background:rgba(95,208,168,.22)}' +
      '#radial-wheel .rw-hub{position:absolute;left:0;top:0;transform:translate(-50%,-50%);font:600 10px/1 var(--sans,sans-serif);' +
        'color:#8fb8a6;white-space:nowrap}' +
      '#radial-btn{display:none;position:fixed;left:50%;bottom:6px;transform:translateX(-50%);z-index:22;' +
        'width:44px;height:44px;border-radius:50%;border:1px solid rgba(95,208,168,.55);' +
        'background:rgba(8,14,11,.55);color:#cfe9dc;font:600 10px/1 var(--sans,sans-serif);touch-action:none;' +
        '-webkit-user-select:none;user-select:none;backdrop-filter:blur(3px)}' +
      '@media (pointer:coarse){#radial-btn{display:block}' +
        // 拇指热区：伪元素向外扩 16px 命中区，不改变布局矩形（与 HUD 防重叠判定解耦）
        '#mstick-l::after,#mstick-r::after{content:"";position:absolute;inset:-16px;border-radius:50%}' +
        '#fp-touch button::after,#fp-touch-rq button::after{content:"";position:absolute;inset:-6px}' +
        '#fp-touch button,#fp-touch-rq button{position:relative}' +
      '}' +
      '#panel:not(.hide) ~ #radial-btn{display:none!important}' +
      'body.fp-mode #radial-btn{display:none!important}';
    document.head.appendChild(st);
  }

  if (typeof document === 'undefined' || typeof HOST === 'undefined') return;

  // —— 轮盘 DOM（一次性动态挂载） ——
  let wheelEl = null, ringEl = null, hubEl = null;
  const itemEls = [];
  const ensureDom = () => {
    if (wheelEl) return wheelEl;
    wheelEl = document.createElement('div');
    wheelEl.id = 'radial-wheel';
    wheelEl.setAttribute('role', 'menu');
    wheelEl.setAttribute('aria-label', '战术快捷轮盘');
    wheelEl.style.display = 'none';
    ringEl = document.createElement('div');
    ringEl.className = 'rw-ring';
    wheelEl.appendChild(ringEl);
    const n = (typeof RADIAL_ITEMS !== 'undefined' && RADIAL_ITEMS.length) || 9;
    for (let i = 0; i < n; i++) {
      const it = RADIAL_ITEMS[i];
      const d = document.createElement('div');
      d.className = 'rw-item';
      d.dataset.id = it.id;
      d.textContent = it.label;
      d.setAttribute('role', 'menuitem');
      // 扇区 i 正对方向：正上起顺时针每 40°
      const ang = (i * 360 / n) * Math.PI / 180;
      const rad = 96;
      d.style.left = (Math.sin(ang) * rad).toFixed(1) + 'px';
      d.style.top = (-Math.cos(ang) * rad).toFixed(1) + 'px';
      wheelEl.appendChild(d);
      itemEls.push(d);
    }
    hubEl = document.createElement('div');
    hubEl.className = 'rw-hub';
    hubEl.textContent = '松开执行 · Esc 取消';
    wheelEl.appendChild(hubEl);
    document.body.appendChild(wheelEl);
    // 鼠标/指针移动拾取（桌面：按住键后用鼠标选）
    addEventListener('pointermove', e => {
      if (!RW.on) return;
      RW.pick(e.clientX - RW.cx, e.clientY - RW.cy);
    });
    return wheelEl;
  };

  // —— 执行一个扇区动作 ——
  function execItem(idx) {
    if (typeof RADIAL_ITEMS === 'undefined' || idx < 0 || idx >= RADIAL_ITEMS.length) return false;
    const it = RADIAL_ITEMS[idx];
    const S = HOST.S;
    if (it.group === 'weapon') {
      if (S) S.weaponSel = it.key;
      if (HOST.toast) HOST.toast('主武器：' + it.label + '（FPV 左键使用；右键恒为火箭）');
      return true;
    }
    if (it.group === 'nv') {
      if (typeof HOST.setNightVisionMode === 'function') HOST.setNightVisionMode(it.mode);
      return true;
    }
    if (it.group === 'view') {
      const VS = HOST.VIEWS || (typeof VIEWS !== 'undefined' ? VIEWS : null);
      if (VS && typeof setView === 'function') {
        const cur = (S && typeof S.view === 'number') ? S.view : 0;
        const nxt = (cur + it.dir + VS.length) % VS.length;
        setView(nxt);
        if (HOST.toast) HOST.toast('机位：' + VS[nxt].name);
        return true;
      }
    }
    return false;
  }

  // —— 轮盘状态机（唯一出口 HOST.radialWheel） ——
  const RW = {
    on: false, cx: 0, cy: 0, index: -1, source: '',
    open(cx, cy, source) {
      ensureDom();
      const vw = innerWidth || 900, vh = innerHeight || 600;
      this.cx = Math.max(120, Math.min(vw - 120, cx));
      this.cy = Math.max(120, Math.min(vh - 120, cy));
      this.on = true; this.index = -1; this.source = source || 'api';
      wheelEl.classList.add('on');
      wheelEl.style.display = 'block';
      wheelEl.style.left = this.cx + 'px';
      wheelEl.style.top = this.cy + 'px';
      wheelEl.style.transform = 'translate(0,0)';
      // 轻微慢动作：由 70-loop 按 S._radialOpen 缩放 dt（降低动态偏好下不缩放）
      if (HOST.S) HOST.S._radialOpen = true;
      for (const el of itemEls) el.classList.remove('hot');
      return true;
    },
    pick(dx, dy) {
      if (!this.on) return -1;
      const n = itemEls.length;
      const dead = 18;
      if (Math.hypot(dx, dy) < dead) { this.index = -1; } else {
        this.index = radialPick(dx, dy, n).index;
      }
      for (let i = 0; i < n; i++) itemEls[i].classList.toggle('hot', i === this.index);
      return this.index;
    },
    commit() {
      if (!this.on) return false;
      const idx = this.index;
      this.close();
      return execItem(idx);
    },
    cancel() {
      if (!this.on) return false;
      this.close();
      return true;
    },
    close() {
      this.on = false; this.index = -1; this.source = '';
      if (wheelEl) { wheelEl.classList.remove('on'); wheelEl.style.display = 'none'; }
      for (const el of itemEls) el.classList.remove('hot');
      if (HOST.S) HOST.S._radialOpen = false;
    },
    state() {
      return { open: this.on, index: this.index, cx: this.cx, cy: this.cy, source: this.source,
        item: this.index >= 0 && RADIAL_ITEMS[this.index] ? RADIAL_ITEMS[this.index].id : null };
    },
  };
  HOST.radialWheel = RW;

  // —— 桌面键盘：Backquote 呼出（按住选、松开执行）；方向键在轮盘内选扇区 ——
  const keyHeld = { code: '' };
  addEventListener('keydown', e => {
    if (e.code !== 'Backquote') return;
    if (HOST.isKeyboardInputBlocked && HOST.isKeyboardInputBlocked(e)) return;
    if (HOST.keyBindings && (HOST.keyBindings.isCapturing() || HOST.keyBindings.isConsumedCode(e.code)
      || HOST.keyBindings.actionForCode(e.code))) return;
    e.preventDefault();
    if (e.repeat || RW.on) return;
    keyHeld.code = e.code;
    const cx = (innerWidth || 900) / 2, cy = (innerHeight || 600) / 2;
    RW.open(cx, cy, 'key');
  });
  addEventListener('keyup', e => {
    if (e.code !== 'Backquote') return;
    if (keyHeld.code !== e.code) return;
    keyHeld.code = '';
    if (RW.on) RW.commit();
  });
  addEventListener('keydown', e => {
    if (!RW.on) return;
    const n = itemEls.length;
    if (e.code === 'Escape') { e.preventDefault(); RW.cancel(); return; }
    let step = 0;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') step = 1;
    else if (e.code === 'ArrowLeft' || e.code === 'KeyA') step = -1;
    if (step) {
      e.preventDefault();
      RW.index = (RW.index < 0 ? (step > 0 ? 0 : n - 1) : (RW.index + step + n) % n);
      for (let i = 0; i < n; i++) itemEls[i].classList.toggle('hot', i === RW.index);
    }
    if (e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault();
      if (keyHeld.code) { keyHeld.code = ''; RW.commit(); } else RW.commit();
    }
  });

  // —— 移动端：长按 #radial-btn 呼出，拖动选择，松手执行 ——
  let btn = null, holdTimer = 0, dragId = -1;
  function ensureBtn() {
    if (btn || !document.body) return;
    btn = document.createElement('button');
    btn.id = 'radial-btn';
    btn.type = 'button';
    btn.textContent = '轮盘';
    btn.setAttribute('aria-label', '长按呼出战术快捷轮盘');
    const blocked = () => !!((HOST.uiSession && HOST.uiSession.paused) || (HOST.isGameplayInputBlocked && HOST.isGameplayInputBlocked()));
    btn.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (blocked() || dragId !== -1) return;
      dragId = e.pointerId;
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
      const bx = e.clientX, by = e.clientY;
      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => {
        if (dragId !== e.pointerId) return;
        RW.open(bx, by, 'touch');
      }, 350);
    });
    btn.addEventListener('pointermove', e => {
      if (e.pointerId !== dragId || !RW.on) return;
      e.preventDefault();
      RW.pick(e.clientX - RW.cx, e.clientY - RW.cy);
    });
    const end = e => {
      if (e.pointerId !== dragId) return;
      dragId = -1;
      clearTimeout(holdTimer);
      try { if (btn.hasPointerCapture(e.pointerId)) btn.releasePointerCapture(e.pointerId); } catch (_) {}
      if (RW.on) RW.commit();
    };
    btn.addEventListener('pointerup', end);
    btn.addEventListener('pointercancel', end);
    btn.addEventListener('lostpointercapture', e => { if (RW.on && e.pointerId === dragId) { dragId = -1; clearTimeout(holdTimer); RW.cancel(); } });
    btn.addEventListener('contextmenu', e => e.preventDefault());
    document.body.appendChild(btn);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensureBtn);
  else ensureBtn();
  // 失焦/隐藏：取消打开的轮盘，清除长按计时
  addEventListener('blur', () => { clearTimeout(holdTimer); dragId = -1; if (RW.on) RW.cancel(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(holdTimer); dragId = -1; if (RW.on) RW.cancel(); } });

  // —— 陀螺仪微调瞄准：显式授权 + 失败静默降级 ——
  let gyroBound = false, gyroLast = null;
  const gyro = { yaw: 0, pitch: 0 };
  HOST.gyroState = {
    take() {
      if (!gyro.yaw && !gyro.pitch) return null;
      const r = { yaw: gyro.yaw, pitch: gyro.pitch };
      gyro.yaw = 0; gyro.pitch = 0;
      return r;
    },
  };
  function gyroOn(e) {
    if (e.alpha == null && e.beta == null && e.gamma == null) return;
    const cur = { a: e.alpha || 0, b: e.beta || 0 };
    if (!gyroLast) { gyroLast = cur; return; }
    let da = ((cur.a - gyroLast.a + 540) % 360) - 180;
    const db = cur.b - gyroLast.b;
    gyroLast = cur;
    // 每帧增量限幅累计（由 46-fpview 再钳到单帧 ±0.06 rad）
    gyro.yaw = Math.max(-0.5, Math.min(0.5, gyro.yaw + da * 0.0009));
    gyro.pitch = Math.max(-0.5, Math.min(0.5, gyro.pitch + db * 0.0007));
  }
  function gyroAttach() {
    if (gyroBound || typeof addEventListener !== 'function') return;
    addEventListener('deviceorientation', gyroOn);
    gyroBound = true; gyroLast = null;
  }
  function gyroDetach() {
    if (!gyroBound) return;
    removeEventListener('deviceorientation', gyroOn);
    gyroBound = false; gyroLast = null; gyro.yaw = 0; gyro.pitch = 0;
  }
  HOST.requestGyroAim = function requestGyroAim(on, cb) {
    const done = ok => { try { if (typeof cb === 'function') cb(ok); } catch (_) {} };
    if (!on) {
      gyroDetach();
      if (HOST.S) HOST.S.gyroAim = false;
      done(false);
      return;
    }
    const fail = () => {
      gyroDetach();
      if (HOST.S) HOST.S.gyroAim = false;
      if (HOST.toast) HOST.toast('陀螺仪不可用或未授权，已保持关闭');
      done(false);
    };
    const enable = () => {
      gyroAttach();
      if (HOST.S) HOST.S.gyroAim = true;
      if (HOST.toast) HOST.toast('陀螺仪微调瞄准已开启（仅在 FPV 座舱内微调视角）');
      done(true);
    };
    try {
      const DOE = typeof DeviceOrientationEvent !== 'undefined' ? DeviceOrientationEvent : null;
      if (!DOE && typeof window !== 'undefined' && !('DeviceOrientationEvent' in window)) { fail(); return; }
      if (DOE && typeof DOE.requestPermission === 'function') {
        const p = DOE.requestPermission();
        if (p && typeof p.then === 'function') p.then(r => { if (r === 'granted') enable(); else fail(); }, fail);
        else if (p === 'granted') enable(); else fail();
      } else {
        enable();
      }
    } catch (_) { fail(); }
  };
})();
