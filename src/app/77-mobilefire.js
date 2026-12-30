// ============================================================
// 77-mobilefire.js — Q1 触屏浮动操作键（手机/平板边飞边打）
// ============================================================
// 缺口：76-mobile 的摇杆只管飞行；启旋/起降/开火全在控制面板里，
// 而面板一打开摇杆就让位隐藏——手机上没法「一边飞一边开火」。
// 做法：右摇杆上方一组 3×3 浮动键（仅触屏 pointer:coarse 显示，
// 面板打开时让位，第一人称下保留），直接调用既有动作，零合成键盘事件：
//   启旋 = #btn-start 点击 · 起降 = #btn-fly 点击（含先退第一人称）
//   机炮/火箭 = 按住期间 rig.gunOn / rig.rocketOn（松手/取消/切后台即释放）
//   地狱火 = rig.launchHf · 绞车 = actHoist() · 热焰弹 = actChaff() · 箔条 = actRadarChaff()
//   照明弹 = launchFlare() · 热成像 = setFlir 开关
// actHoist / actChaff / actRadarChaff 定义在 72-uibind（键盘 K / J / ; 同一份逻辑）。
// 按钮文字与 73-coach 触屏提示里的按钮名逐字一致。
// ============================================================

class MobileFire {
  constructor() {
    this.el = UI('mfire');
    this._held = new Map();     // 按钮 id → 释放函数；每个按钮只认领一个指针。
    this._taps = [];
    const blocked = () => !!((HOST.uiSession && HOST.uiSession.paused) || HOST.isGameplayInputBlocked());
    const tap = (id, fn) => {
      const b = UI(id);
      this._taps.push(b);
      b.addEventListener('pointerdown', e => {
        if (blocked()) { e.preventDefault(); return; }
        b.classList.add('on');
      });
      // 动作只由原生 click 执行一次，保留键盘与辅助技术的按钮激活。
      b.addEventListener('click', e => { if (blocked()) { e.preventDefault(); return; } fn(); });
      for (const type of ['keydown', 'keyup']) b.addEventListener(type, e => {
        if (e.key !== ' ' && e.key !== 'Enter') return;
        e.stopPropagation();
        // 保留首次原生激活，长按产生的重复事件不得重复启停或发射。
        if (type === 'keydown' && e.repeat) e.preventDefault();
      });
      const off = () => b.classList.remove('on');
      for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture', 'blur']) b.addEventListener(type, off);
    };
    const hold = (id, on, offFn) => {
      const b = UI(id);
      let pointer = null, pointerOn = false, keyboardOn = false;
      const heldKeys = new Set();
      const sync = () => {
        const p = pointer !== null, k = heldKeys.size > 0;
        if (p !== pointerOn) { pointerOn = p; (p ? on : offFn)('touch'); }
        if (k !== keyboardOn) { keyboardOn = k; (k ? on : offFn)('touch-keyboard'); }
        b.classList.toggle('on', p || k); b.setAttribute('aria-pressed', String(p || k));
        if (p || k) this._held.set(id, reset); else this._held.delete(id);
      };
      const releasePointer = () => {
        const old = pointer; pointer = null;
        try { if (old !== null && b.hasPointerCapture(old)) b.releasePointerCapture(old); } catch (_) {}
      };
      const reset = () => { releasePointer(); heldKeys.clear(); sync(); };
      const rel = e => { if (e.pointerId !== pointer) return; releasePointer(); sync(); };
      b.addEventListener('pointerdown', e => {
        e.preventDefault();
        if (blocked() || pointer !== null || (e.button !== undefined && e.button !== 0)) return;
        pointer = e.pointerId;
        try { b.setPointerCapture(e.pointerId); } catch (_) {}
        sync();
      });
      b.addEventListener('pointerup', rel); b.addEventListener('pointercancel', rel); b.addEventListener('lostpointercapture', rel);
      b.addEventListener('keydown', e => {
        if (e.key !== ' ' && e.key !== 'Enter') return;
        e.preventDefault(); e.stopPropagation();
        if (blocked()) return;
        if (e.repeat && !heldKeys.has(e.key)) return;
        heldKeys.add(e.key); sync();
      });
      b.addEventListener('keyup', e => {
        if (e.key !== ' ' && e.key !== 'Enter') return;
        e.preventDefault(); e.stopPropagation(); heldKeys.delete(e.key); sync();
      });
      b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); });
      b.addEventListener('blur', reset);
      b.setAttribute('aria-pressed', 'false');
    };
    tap('mf-start', () => UI('btn-start').click());
    tap('mf-fly', () => { if (fp && fp.active) fp.exit(); UI('btn-fly').click(); });
    hold('mf-gun', source => { if (rig) rig.setTrigger(source, 'gun', true); }, source => { if (rig) rig.setTrigger(source, 'gun', false); });
    hold('mf-rk', source => { if (rig) rig.setTrigger(source, 'rocket', true); }, source => { if (rig) rig.setTrigger(source, 'rocket', false); });
    tap('mf-hf', () => {
      if (!rig || rig.launchHf()) return;
      if (rig.isFireBlocked && rig.isFireBlocked()) return;
      const mission = HOST.S && HOST.S._mission;
      if (mission && (mission.phase === 'briefing' || mission.frozen)) return;
      const r = rig.weaponReadiness ? rig.weaponReadiness('hf') : null;
      toast(r && r.state === 'offline' ? (r.reason + '，' + r.action) : '地狱火已打完或未挂载');
    });
    tap('mf-hoist', actHoist);
    tap('mf-chaff', actChaff);
    tap('mf-radar-chaff', actRadarChaff);
    tap('mf-flare', () => launchFlare());
    tap('mf-flir', () => { cycleNightVision(); UI('mf-flir').classList.toggle('lit', NIGHT.flir); });
    // 长按「机炮」「火箭」时不得弹出系统上下文菜单/长按菜单（会送 pointercancel 打断连射）
    if (this.el) this.el.addEventListener('contextmenu', e => e.preventDefault());
    // 切后台/失焦：触屏不会送达配对 pointerup，主动全部释放
    const all = () => this.reset();
    addEventListener('blur', all);
    document.addEventListener('visibilitychange', () => { if (document.hidden) all(); });
  }
  reset() {
    for (const f of this._held.values()) f();
    this._held.clear();
    for (const b of this._taps) b.classList.remove('on');
    if (HOST.serviceActions) HOST.serviceActions.close();
  }
  state() { return { held: this._held.size, gun: !!(rig && rig.gunOn), rocket: !!(rig && rig.rocketOn) }; }
}

const mobileFire = new MobileFire();
HOST.mobileFire = mobileFire;
