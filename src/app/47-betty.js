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

  // 审核 #11：面板静音（18-audio enabled=false）同样让 Betty 闭嘴——speechSynthesis 独立于 WebAudio，
  // 不受 master 增益控制。音频实例经 HOST.audio 槽取用（由 70-start 注册；未注册时不拦截，行为同旧版）
  _muted() {
    return !!(HOST.audio && HOST.audio.enabled === false);
  }

  speak(word) {
    if (!this.ok) return;
    if (this._muted()) return;
    const u = new SpeechSynthesisUtterance(word);
    u.lang = 'en-US'; u.rate = 1.15; u.pitch = 1.12; u.volume = 0.9;
    if (this.voice) u.voice = this.voice;
    speechSynthesis.speak(u);
  }

  // 带冷却的警告触发
  warn(word, cooldown) {
    const now = performance.now() / 1000;
    if (now - (this._cool[word] || -99) < cooldown) return;
    this._cool[word] = now;
    this.speak(word);
  }

  update(dt) {
    if (!this.ok) return;
    // 审核 #11：静音切换时正在播报/排队的语音立即停掉（每帧一次布尔判断，开销可忽略）
    if (this._muted() && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel();
    // ALTITUDE：低空（<4u）下降中（下降率 >1.0u/s）——坠地风险警告。
    // 注意游戏下降速率刻意温和（'down' 态 1.6u/s 上限），阈值不能照抄
    // 真实机的 2.5m/s，否则正常降落永远触发不了（实测教训）。
    const alt = FLY.alt;
    if (typeof this._prevAlt === 'number' && !isNaN(alt)) {
      const vy = (alt - this._prevAlt) / Math.max(dt, 1e-4);
      if (alt < 4 && vy < -1.0 && HOST.S.running && FLY.state !== 'ground') this.warn('ALTITUDE', 8);
    }
    this._prevAlt = alt;
    // AMMO：总弹药 < 初始 20%（gun 1200 + hf 8 ≈ 1208 → 阈值 ~242）
    // 审核 #11：只在对局运行中告警（与 ALTITUDE 一致）——暂停/展示/结算界面不再每 14 秒重复播报
    // 审核 #19：地狱火按可发射数计（未挂载时不把 8 枚算进总量）
    if (HOST.S && HOST.S.running && HOST.rig && HOST.rig.gunAmmo !== undefined) {
      const R = HOST.rig;
      const total = (R.gunAmmo || 0) + ((R.hfReady ? R.hfReady() : R.hfAmmo) || 0);
      if (total < 1208 * 0.2) this.warn('AMMO', 14);
    }
  }
}

const betty = new Betty();
