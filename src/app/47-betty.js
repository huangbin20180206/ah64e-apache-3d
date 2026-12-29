// ============================================================
// 47-betty.js — Bitching Betty 语音警告（P1-3，阿帕奇标志性女声警告系统）
// 触发词（英文，与真实机载一致）：ALTITUDE 低空下降 / AMMO 弹药告罄。
// 集中式监测：update(dt) 每帧自查 FLY/rig 状态，事件带冷却防重入。
// 合成：Web Speech API（零资产零依赖），en 女声优先，缺省回落默认声。
// ============================================================
class Betty {
  constructor() {
    this.ok = 'speechSynthesis' in window;
    this.voice = null;
    this._cool = {};                 // 每词冷却表（performance.now/1000 秒）
    this._prevAlt = null;
    if (this.ok) {
      const pick = () => {
        const vs = speechSynthesis.getVoices();
        this.voice = vs.find(v => /en[-_]/i.test(v.lang) && /female|zira|susan|samantha|aria/i.test(v.name)) ||
                     vs.find(v => /^en/i.test(v.lang)) || null;
      };
      pick();
      speechSynthesis.addEventListener?.('voiceschanged', pick);
    }
  }

  _mutedOrPaused() {
    return !!(
      (HOST.audio && HOST.audio.enabled === false)
      || (HOST.uiSession && HOST.uiSession.paused)
      || (typeof document !== 'undefined' && document.hidden)
    );
  }

  speak(word) {
    if (!this.ok) return;
    if (this._mutedOrPaused()) {
      try { speechSynthesis.cancel(); } catch (_) {}
      return;
    }
    const u = new SpeechSynthesisUtterance(word);
    u.lang = 'en-US'; u.rate = 1.15; u.pitch = 1.12;
    u.volume = 0.9 * ((HOST.audio && HOST.audio.mix && Number.isFinite(HOST.audio.mix.voice)) ? HOST.audio.mix.voice : 1);
    if (this.voice) u.voice = this.voice;
    speechSynthesis.speak(u);
  }

  // 任务已结算（done/failed 冻结）：v5-g2——结算面板 / 精彩回放期间不再播告警
  _settled() {
    const m = HOST.S && HOST.S._mission;
    return !!(m && m.frozen);
  }

  // 结算瞬间清空语音队列：此前排队未播完的 MISSILE LAUNCH / LOW FUEL 等告警
  // 不得在结算面板上继续念出来（随后的 GOOD EFFECT / MISSION FAILED 正常播报）
  settle() {
    if (!this.ok) return;
    try { speechSynthesis.cancel(); } catch (_) {}
  }

  // 带冷却的警告触发
  warn(word, cooldown) {
    if (this._mutedOrPaused()) {
      this._silence();
      return;
    }
    if (this._settled()) return;
    const now = performance.now() / 1000;
    if (now - (this._cool[word] || -99) < cooldown) return;
    this._cool[word] = now;
    this.speak(word);
  }

  // v6-g2：静音/暂停期间只在确有语音排队或在播时才 cancel（旧实现每帧调用一次语音 API）
  _silence() {
    try {
      if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
    } catch (_) {}
  }

  // v6-g2：离地高度（与 IHADSS 雷达高度同源）；无采样器时退回世界高度
  _agl() {
    const alt = FLY.alt;
    const g = HOST.groundHeightAt ? HOST.groundHeightAt(FLY.x || 0, FLY.z || 0) : 0;
    return alt - (Number.isFinite(g) ? g : 0);
  }

  // v6-g2：本任务弹药基数。准备快照的键是 {gun, rocket, hellfire}（69-operations /
  // 70-mission missionPreparationAmmo），旧实现读 cap.hf → undefined → NaN，
  // 准备型关卡 AMMO 告警永远不响。按 (任务, 准备快照, 变体) 引用缓存，
  // 避免 ammo() 内部的对象展开每帧分配。
  _ammoMax() {
    const m = HOST.S && HOST.S._mission;
    const mp = HOST.missionPreparation;
    if (!m) return 1246;
    const c = this._capCache || (this._capCache = { m: null, prep: null, variant: null, g0: null, total: 1246 });
    if (c.m !== m || c.prep !== m.preparation || c.variant !== m.variant || c.g0 !== m.gun0) {
      const cap = mp && mp.ammo ? mp.ammo(m) : null;
      const n = v => (Number.isFinite(v) ? v : 0);
      // v8-g2：非准备型关卡退回本局出动弹药基数（70-mission 在任务激活时写 gun0/rk0/hf0）。
      // 旧实现固定 1246：受限弹药变体实装约 627，弹药还剩 40% 就开始报 AMMO
      const base = Number.isFinite(m.gun0) ? n(m.gun0) + n(m.rk0) + n(m.hf0) : 0;
      c.total = cap ? n(cap.gun) + n(cap.rocket) + n(cap.hellfire != null ? cap.hellfire : cap.hf)
        : (base > 0 ? base : 1246);
      c.m = m; c.prep = m.preparation; c.variant = m.variant; c.g0 = m.gun0;
    }
    return c.total;
  }

  update(dt) {
    if (!this.ok) return;
    if (this._mutedOrPaused()) {
      this._silence();
      // 静音期间同步高度基准：解除静音首帧不得用陈旧高度算出巨大下降率误报 ALTITUDE
      this._prevAlt = FLY.alt;
      return;
    }
    // 结算后不再自查 ALTITUDE / PULL UP / AMMO：旧实现弹药 <20% 收官时
    // 结算面板上每 14s 念一次 AMMO；高度基准同步，避免回到 active 时误报
    if (this._settled()) { this._prevAlt = FLY.alt; return; }
    // ALTITUDE：离地低空（AGL<4u）下降中（下降率 >1.0u/s）——坠地风险警告。
    // v6-g2：旧判据用世界高度，远征/山地关卡地面抬高后永远不报
    const alt = FLY.alt;
    // v8-g2：单帧高度跳变 >3u 视为复位/落位瞬移（与 70-hud 过载差分同口径），不计下降率
    if (typeof this._prevAlt === 'number' && !isNaN(alt) && Math.abs(alt - this._prevAlt) <= 3) {
      const vy = (alt - this._prevAlt) / Math.max(dt, 1e-4);
      if (vy < -1.0 && HOST.S.running && FLY.state !== 'ground' && this._agl() < 4) this.warn('ALTITUDE', 8);
    }
    this._prevAlt = alt;
    // VRS / 坠落特情：涡环失速告警（PULL UP，间隔 3 秒）
    if (FLY.vrs && HOST.S && HOST.S.running) {
      this.warn('PULL UP', 3.0);
    }

    // AMMO：按当前任务实际可用弹药基数计算低弹药阈值（兼容减半装填任务）
    if (HOST.rig && HOST.rig.gunAmmo !== undefined) {
      const totalMax = this._ammoMax();
      const totalCur = (HOST.rig.gunAmmo || 0) + (HOST.rig.rocketAmmo || 0) + (HOST.rig.hfAmmo || 0);
      if (totalMax > 0 && totalCur < totalMax * 0.2) this.warn('AMMO', 14);
    }
  }
}

const betty = new Betty();
