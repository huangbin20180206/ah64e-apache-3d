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
      try { speechSynthesis.cancel(); } catch (_) {}
      return;
    }
    if (this._settled()) return;
    const now = performance.now() / 1000;
    if (now - (this._cool[word] || -99) < cooldown) return;
    this._cool[word] = now;
    this.speak(word);
  }

  update(dt) {
    if (!this.ok) return;
    if (this._mutedOrPaused()) {
      try { speechSynthesis.cancel(); } catch (_) {}
      return;
    }
    // 结算后不再自查 ALTITUDE / PULL UP / AMMO：旧实现弹药 <20% 收官时
    // 结算面板上每 14s 念一次 AMMO；高度基准同步，避免回到 active 时误报
    if (this._settled()) { this._prevAlt = FLY.alt; return; }
    // ALTITUDE：低空（<4u）下降中（下降率 >1.0u/s）——坠地风险警告。
    const alt = FLY.alt;
    if (typeof this._prevAlt === 'number' && !isNaN(alt)) {
      const vy = (alt - this._prevAlt) / Math.max(dt, 1e-4);
      if (alt < 4 && vy < -1.0 && HOST.S.running && FLY.state !== 'ground') this.warn('ALTITUDE', 8);
    }
    this._prevAlt = alt;
    // VRS / 坠落特情：涡环失速告警（PULL UP，间隔 3 秒）
    if (FLY.vrs && HOST.S && HOST.S.running) {
      this.warn('PULL UP', 3.0);
    }

    // AMMO：按当前任务实际可用弹药基数计算低弹药阈值（兼容减半装填任务）
    if (HOST.rig && HOST.rig.gunAmmo !== undefined) {
      const m = HOST.S && HOST.S._mission;
      const cap = (HOST.missionPreparation && HOST.missionPreparation.ammo && m)
        ? HOST.missionPreparation.ammo(m) : null;
      const totalMax = cap ? (cap.gun + cap.rocket + cap.hf) : 1246;
      const totalCur = (HOST.rig.gunAmmo || 0) + (HOST.rig.rocketAmmo || 0) + (HOST.rig.hfAmmo || 0);
      if (totalMax > 0 && totalCur < totalMax * 0.2) this.warn('AMMO', 14);
    }
  }
}

const betty = new Betty();
