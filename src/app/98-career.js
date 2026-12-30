// ============================================================
// 98-career.js — 飞行员生涯、战区改装、战术协议与无尽波次模型（2026-12-13）
// ============================================================
// 纯逻辑模块（84/89/90/92/97 同款纪律）：零 THREE、零 DOM；storage 可注入，
// 缺失或受限（隐私模式/Node 桩）一律静默降级内存。
//
// 四大玩法支柱数据与状态唯一事实源：
//   1. 飞行员军衔（CAREER_RANKS）：由战役总星数与无尽最高波次共同推进（6 阶）
//   2. 战区改装件（CAREER_UPGRADES）：随战役星数解锁，最多同时装备 2 项；默认空
//   3. 战术挑战协议（CAREER_MUTATORS）：4 项可叠加可选词条，高风险换高分倍率；默认关
//   4. 无尽波次主题与战术空投（ENDLESS_THEMES / ENDLESS_DROPS）+ 三星差距指引
//
// 兼容铁律：
//   · 新存档 / 未主动装备与开启协议时，所有倍率均为 1（或加法偏置 0 / 布尔 false），
//     既有 544 项纯逻辑回归与全部浏览器回归逐位零漂移。
//   · 独立存储键 ah64_career_v1，不改写 ah64_progress (v3) 与 ah64_campaign (v1)。
// 拓扑：98 顶层符号不被低编号直接引用；低编号仅通过 HOST.makeCareer / HOST.career 访问。
// ============================================================

const CAREER_KEY = 'ah64_career_v1';
const CAREER_SCHEMA = 1;
// v8-g4：损坏 / 未来版本的生涯档在首次写入前原样备份（与 92-progress 同策略，首份不覆盖）
const CAREER_BACKUP_KEY = 'ah64_career_unreadable';
const CAREER_MAX_EQUIP = 2;
const CAREER_SCORE_CAP = 2.60;

const CAREER_RANKS = [
  { min: 0,  title: '见习飞行员', en: 'CADET',     badge: 'I' },
  { min: 6,  title: '作战飞行员', en: 'PILOT',     badge: 'II' },
  { min: 15, title: '中队骨干',   en: 'WINGMAN',   badge: 'III' },
  { min: 27, title: '王牌猎手',   en: 'ACE',       badge: 'IV' },
  { min: 40, title: '战区指挥官', en: 'COMMANDER', badge: 'V' },
  { min: 50, title: '守护者传奇', en: 'GUARDIAN',  badge: 'VI' },
];

const CAREER_UPGRADES = [
  { id: 'aux_fuel',      name: '外挂副油箱',   reqStars: 6,  desc: '燃油消耗 -20%',
    fx: { fuelRateMul: 0.80 } },
  { id: 'chaff_pack',    name: '热焰弹舱扩容', reqStars: 12, desc: '热焰弹 +4 发 · 冷却 -20%',
    fx: { flareBonus: 4, flareCoolMul: 0.80 } },
  { id: 'titanium_tub',  name: '钛合金座舱装甲', reqStars: 18, desc: '机体与子系统承伤 -15%',
    fx: { dmgTakenMul: 0.85 } },
  { id: 'fcs_ballistic', name: '长弓火控校准', reqStars: 24, desc: '武器散布惩罚 -25% · 卡壳风险 -35%',
    fx: { spreadMul: 0.75, jamRiskMul: 0.65 } },
  { id: 'farp_fast',     name: '野战快修套件', reqStars: 30, desc: 'FARP 补给耗时 1.8s · 额外修复结构 +3',
    fx: { rtbTimeMul: 0.60, farpHealBonus: 3 } },
  { id: 'salvo_rack',    name: '连击增幅火控', reqStars: 36, desc: '连击窗口 +3s · 连击封顶 ×2.05',
    fx: { comboWindowAdd: 3, comboCapAdd: 0.30 } },
];

const CAREER_MUTATORS = [
  { id: 'iron_hull',    name: '铁人协议', desc: '禁中途 FARP 补给 · 得分 ×1.25', scoreMul: 1.25,
    fx: { forbidRtb: true } },
  { id: 'night_ops',    name: '夜间突防', desc: '强制夜间作战 · 得分 ×1.20（训练关除外）', scoreMul: 1.20,
    fx: { forceNight: true } },
  { id: 'ace_aggro',    name: '高压防空', desc: '敌军开火频率 ×1.25 · 得分 ×1.30', scoreMul: 1.30,
    fx: { aaRateMul: 1.25 } },
  { id: 'glass_cannon', name: '高危突击', desc: '受击伤害 ×1.35 · 得分 ×1.35', scoreMul: 1.35,
    fx: { dmgTakenMul: 1.35 } },
];

const ENDLESS_THEMES = [
  { id: 'recon',       name: '前沿侦察', env: 'day',   weather: 'none',  bonusMul: 1.00, desc: '昼间常规推进 · 熟悉防线节奏' },
  { id: 'armor',       name: '装甲突击', env: 'day',   weather: 'none',  bonusMul: 1.15, desc: '重装目标压迫推进 · 击毁赏金 +15%' },
  { id: 'dusk_hunt',   name: '黄昏猎杀', env: 'dusk',  weather: 'none',  bonusMul: 1.25, desc: '低照度空地协同 · 击毁赏金 +25%' },
  { id: 'sandstorm',   name: '沙暴突袭', env: 'day',   weather: 'sand',  bonusMul: 1.35, desc: '沙暴低能见度 · 善用雷达与热成像' },
  { id: 'night_storm', name: '夜幕雷暴', env: 'night', weather: 'storm', bonusMul: 1.50, desc: '雷暴夜战全向威胁 · 击毁赏金 +50%' },
  { id: 'ace_siege',   name: '王牌围剿', env: 'dusk',  weather: 'none',  bonusMul: 1.65, desc: '精锐混编反扑 · 击毁赏金 +65%' },
];

const ENDLESS_DROPS = [
  { id: 'rearm_fuel',   name: '紧急弹油空投', desc: '三类弹药满载 + 燃油 100% + 热焰弹/箔条补满' },
  { id: 'field_repair', name: '野战抢修无人机', desc: '清除全部子系统故障/过热 + 结构耐久恢复 6 点' },
  { id: 'overdrive',    name: '战区火控超频', desc: '本波得分 +30% + 热焰弹/箔条补满 + 连击窗口延长 4s' },
];

const _CR_UPG_IDS = new Set(CAREER_UPGRADES.map(u => u.id));
const _CR_MUT_IDS = new Set(CAREER_MUTATORS.map(m => m.id));
const _CR_GRADE_ORDER = ['S', 'A', 'B', 'C'];

class CareerModule {
  constructor(opts = {}) {
    try {
      this.storage = opts.storage !== undefined ? opts.storage
        : (typeof globalThis !== 'undefined' ? globalThis.localStorage : undefined);
    } catch (e) {
      this.storage = null;
    }
    this._mem = this._fresh();
    this._storageState = { state: this.storage && typeof this.storage.setItem === 'function' ? 'saved' : 'session' };
    this._load();
  }

  // v8-g4：与 92-progress 对齐的存储状态出口（saved=本地自动保存 / session=仅本次会话 / error=读写失败）
  storageState() {
    const st = this.storage ? this._storageState.state : (this._storageState.state === 'error' ? 'error' : 'session');
    const msg = st === 'saved' ? '生涯数据：本地自动保存'
      : st === 'error' ? '生涯数据写入失败；本次会话内有效，刷新后可能丢失'
        : '浏览器存储不可用；生涯数据仅保留在本次会话';
    return { state: st, message: msg, backedUp: !!this._backedUp };
  }

  _backupUnreadable(raw) {
    try {
      if (!this.storage || typeof this.storage.setItem !== 'function' || !raw) return;
      if (this.storage.getItem(CAREER_BACKUP_KEY)) { this._backedUp = true; return; }
      this.storage.setItem(CAREER_BACKUP_KEY, String(raw));
      this._backedUp = true;
    } catch (e) { /* 配额满/隐私模式：不影响降级 */ }
  }

  _fresh() {
    return {
      schema_version: CAREER_SCHEMA,
      equipped: [],
      mutators: [],
      medals: [],
      stats: {
        sorties: 0,
        clears: 0,
        kills: 0,
        airKills: 0,
        radarKills: 0,
        bestCombo: 1,
        totalScore: 0,
        bestEndlessWave: 0,
        bestEndlessScore: 0,
        tacticalClears: { convoy_escort: 0, multi_rescue: 0, low_radar_run: 0 },
        tacticalBestStars: { convoy_escort: 0, multi_rescue: 0, low_radar_run: 0 },
      },
    };
  }

  _sanitize(raw) {
    const out = this._fresh();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    if (raw.schema_version !== CAREER_SCHEMA) return out;
    if (Array.isArray(raw.equipped)) {
      const seen = new Set();
      for (const id of raw.equipped) {
        if (typeof id === 'string' && _CR_UPG_IDS.has(id) && !seen.has(id)) {
          seen.add(id);
          out.equipped.push(id);
          if (out.equipped.length >= CAREER_MAX_EQUIP) break;
        }
      }
    }
    if (Array.isArray(raw.mutators)) {
      const seen = new Set();
      for (const id of raw.mutators) {
        if (typeof id === 'string' && _CR_MUT_IDS.has(id) && !seen.has(id)) {
          seen.add(id);
          out.mutators.push(id);
        }
      }
    }
    if (Array.isArray(raw.medals)) {
      const seen = new Set();
      for (const id of raw.medals) {
        if (typeof id === 'string' && id && !seen.has(id)) {
          seen.add(id);
          out.medals.push(id);
        }
      }
    }
    if (raw.stats && typeof raw.stats === 'object' && !Array.isArray(raw.stats)) {
      const s = raw.stats;
      const nonNegInt = (v, min = 0) => {
        const n = parseInt(v, 10);
        return Number.isFinite(n) && n >= min ? n : min;
      };
      out.stats.sorties = nonNegInt(s.sorties);
      out.stats.clears = nonNegInt(s.clears);
      out.stats.kills = nonNegInt(s.kills);
      out.stats.airKills = nonNegInt(s.airKills);
      out.stats.radarKills = nonNegInt(s.radarKills);
      out.stats.bestCombo = Math.max(1, nonNegInt(s.bestCombo, 1));
      out.stats.totalScore = nonNegInt(s.totalScore);
      out.stats.bestEndlessWave = nonNegInt(s.bestEndlessWave);
      out.stats.bestEndlessScore = nonNegInt(s.bestEndlessScore);
      // Sprint 6：三大新玩法累计（缺省 0，旧档兼容）
      const tc = s.tacticalClears && typeof s.tacticalClears === 'object' ? s.tacticalClears : {};
      const tb = s.tacticalBestStars && typeof s.tacticalBestStars === 'object' ? s.tacticalBestStars : {};
      for (const k of ['convoy_escort', 'multi_rescue', 'low_radar_run']) {
        out.stats.tacticalClears[k] = nonNegInt(tc[k]);
        out.stats.tacticalBestStars[k] = Math.min(3, nonNegInt(tb[k]));
      }
    }
    return out;
  }

  _load() {
    // 各标签页独立持有内存副本。改动前读取最新档案，避免旧页面覆盖其他页的战果。
    if (!this.storage || typeof this.storage.getItem !== 'function') return;
    let raw;
    try {
      raw = this.storage.getItem(CAREER_KEY);
    } catch (e) {
      this.storage = null;
      this._storageState = { state: 'error' };
      return;
    }
    if (raw === this._lastRaw) return;
    this._lastRaw = raw;
    let parsed;
    try {
      parsed = raw ? JSON.parse(raw) : null;
    } catch (e) {
      // 损坏的存档不覆盖已有的内存数据；原串先备份，下次写入才会覆盖主键
      this._backupUnreadable(raw);
      return;
    }
    if (raw && (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)
      || parsed.schema_version !== CAREER_SCHEMA)) this._backupUnreadable(raw);
    this._mem = this._sanitize(parsed);
  }

  _persist() {
    if (this.storage && typeof this.storage.setItem !== 'function') {
      // 只读存储允许首次载入；首次修改后切到内存模式，避免后续 _load 用旧值覆盖。
      this.storage = null;
      this._storageState = { state: 'session' };
      return;
    }
    try {
      if (this.storage) {
        const raw = JSON.stringify(this._mem);
        this.storage.setItem(CAREER_KEY, raw);
        this._lastRaw = raw;
        this._storageState = { state: 'saved' };
      }
    } catch (e) { this.storage = null; this._storageState = { state: 'error' }; } // 写入失败后仅使用内存，避免下次读回旧档。
  }

  catalog() {
    return {
      maxEquip: CAREER_MAX_EQUIP,
      ranks: CAREER_RANKS.map(r => ({ ...r })),
      upgrades: CAREER_UPGRADES.map(u => ({ ...u, fx: { ...u.fx } })),
      mutators: CAREER_MUTATORS.map(m => ({ ...m, fx: { ...m.fx } })),
      drops: ENDLESS_DROPS.map(d => ({ ...d })),
    };
  }

  rankInfo(campaignStars = 0) {
    this._load();
    const stars = Math.max(0, Number(campaignStars) || 0);
    const wave = this._mem.stats.bestEndlessWave || 0;
    const points = Math.round(stars + wave * 2);
    let idx = 0;
    for (let i = 0; i < CAREER_RANKS.length; i++) {
      if (points >= CAREER_RANKS[i].min) idx = i;
    }
    const current = CAREER_RANKS[idx];
    const next = idx + 1 < CAREER_RANKS.length ? CAREER_RANKS[idx + 1] : null;
    const progressPct = next
      ? Math.max(0, Math.min(100, Math.round((points - current.min) / Math.max(1, next.min - current.min) * 100)))
      : 100;
    return { current: { ...current, tier: idx + 1 }, next: next ? { ...next, tier: idx + 2 } : null, points, progressPct };
  }

  isUpgradeUnlocked(id, campaignStars = 0, allUnlocked = false) {
    const u = CAREER_UPGRADES.find(item => item.id === id);
    if (!u) return false;
    return !!allUnlocked || (Number(campaignStars) || 0) >= u.reqStars;
  }

  toggleUpgrade(id, campaignStars = 0, allUnlocked = false) {
    this._load();
    const u = CAREER_UPGRADES.find(item => item.id === id);
    if (!u) return { ok: false, reason: '未知改装件', equipped: this._mem.equipped.slice() };
    const idx = this._mem.equipped.indexOf(id);
    if (idx >= 0) {
      this._mem.equipped.splice(idx, 1);
      this._persist();
      return { ok: true, equipped: this._mem.equipped.slice(), removed: true };
    }
    if (!this.isUpgradeUnlocked(id, campaignStars, allUnlocked)) {
      return { ok: false, reason: '需要战役累计 ' + u.reqStars + '★ 解锁（或开启演练特权）', equipped: this._mem.equipped.slice() };
    }
    this._mem.equipped = this._mem.equipped.filter(item => this.isUpgradeUnlocked(item, campaignStars, allUnlocked));
    if (this._mem.equipped.length >= CAREER_MAX_EQUIP) {
      return { ok: false, reason: '最多装备 ' + CAREER_MAX_EQUIP + ' 项战区改装，请先卸下一项', equipped: this._mem.equipped.slice() };
    }
    this._mem.equipped.push(id);
    this._persist();
    return { ok: true, equipped: this._mem.equipped.slice(), added: true };
  }

  toggleMutator(id) {
    this._load();
    if (!_CR_MUT_IDS.has(id)) return { ok: false, reason: '未知挑战协议', mutators: this._mem.mutators.slice() };
    const idx = this._mem.mutators.indexOf(id);
    if (idx >= 0) this._mem.mutators.splice(idx, 1);
    else this._mem.mutators.push(id);
    this._persist();
    return { ok: true, mutators: this._mem.mutators.slice(), active: idx < 0 };
  }

  activeModifiers(campaignStars = 0, allUnlocked = false, training = false) {
    this._load();
    const out = {
      equipped: [],
      mutators: this._mem.mutators.filter(id => !training || id !== 'night_ops'),
      fuelRateMul: 1,
      flareBonus: 0,
      flareCoolMul: 1,
      dmgTakenMul: 1,
      spreadMul: 1,
      jamRiskMul: 1,
      rtbTimeMul: 1,
      farpHealBonus: 0,
      comboWindowAdd: 0,
      comboCapAdd: 0,
      forbidRtb: false,
      forceNight: false,
      aaRateMul: 1,
      scoreMul: 1,
    };
    for (const id of this._mem.equipped) {
      if (!this.isUpgradeUnlocked(id, campaignStars, allUnlocked)) continue;
      const u = CAREER_UPGRADES.find(item => item.id === id);
      if (!u) continue;
      out.equipped.push(id);
      const f = u.fx;
      if (f.fuelRateMul) out.fuelRateMul *= f.fuelRateMul;
      if (f.flareBonus) out.flareBonus += f.flareBonus;
      if (f.flareCoolMul) out.flareCoolMul *= f.flareCoolMul;
      if (f.dmgTakenMul) out.dmgTakenMul *= f.dmgTakenMul;
      if (f.spreadMul) out.spreadMul *= f.spreadMul;
      if (f.jamRiskMul) out.jamRiskMul *= f.jamRiskMul;
      if (f.rtbTimeMul) out.rtbTimeMul *= f.rtbTimeMul;
      if (f.farpHealBonus) out.farpHealBonus += f.farpHealBonus;
      if (f.comboWindowAdd) out.comboWindowAdd += f.comboWindowAdd;
      if (f.comboCapAdd) out.comboCapAdd += f.comboCapAdd;
    }
    let scoreMul = 1;
    for (const id of out.mutators) {
      const m = CAREER_MUTATORS.find(item => item.id === id);
      if (!m) continue;
      scoreMul *= m.scoreMul;
      const f = m.fx;
      if (f.forbidRtb) out.forbidRtb = true;
      if (f.forceNight) out.forceNight = true;
      if (f.aaRateMul) out.aaRateMul *= f.aaRateMul;
      if (f.dmgTakenMul) out.dmgTakenMul *= f.dmgTakenMul;
    }
    out.scoreMul = Math.min(CAREER_SCORE_CAP, Math.round(scoreMul * 100) / 100);
    out.dmgTakenMul = Math.round(out.dmgTakenMul * 1000) / 1000;
    return out;
  }

  endlessWaveTheme(wave, forceNight = false) {
    const w = Math.max(1, parseInt(wave, 10) || 1);
    const t = ENDLESS_THEMES[(w - 1) % ENDLESS_THEMES.length];
    return {
      wave: w,
      id: t.id,
      name: t.name,
      env: forceNight ? 'night' : t.env,
      weather: t.weather,
      bonusMul: t.bonusMul,
      desc: forceNight && t.id === 'recon' ? '夜间推进 · 熟悉防线节奏' : t.desc,
      hpAdd: Math.floor(w / 2),
    };
  }

  starGapAdvice(level, result, grade) {
    if (!level || !result || result.stars >= 3) return [];
    const out = [];
    const targetGrade = (level.stars && level.stars.three) || 'A';
    const gRank = _CR_GRADE_ORDER.indexOf(grade);
    const tRank = _CR_GRADE_ORDER.indexOf(targetGrade);
    if (tRank >= 0 && (gRank < 0 || gRank > tRank)) {
      out.push('评级需达到 ' + targetGrade + ' 级（当前 ' + (grade || '—') + ' 级）');
    }
    if (Array.isArray(result.bonus)) {
      for (const b of result.bonus) {
        if (b && !b.ok) out.push('未完成附加目标：' + b.label);
      }
    }
    if (!out.length) out.push('提升命中率与通关速度可获得更高星级评价');
    return out;
  }

  noteEndlessWave(wave, score = 0) {
    this._load();
    const w = Math.max(0, parseInt(wave, 10) || 0);
    const sc = Math.max(0, Math.round(Number(score) || 0));
    const st = this._mem.stats;
    const newBestWave = w > st.bestEndlessWave;
    const newBestScore = sc > st.bestEndlessScore;
    if (newBestWave) st.bestEndlessWave = w;
    if (newBestScore) st.bestEndlessScore = sc;
    if (newBestWave || newBestScore) this._persist();
    return { newBestWave, newBestScore, bestWave: st.bestEndlessWave, bestScore: st.bestEndlessScore };
  }

  recordSortieEnd(rec = {}) {
    this._load();
    const st = this._mem.stats;
    st.sorties += 1;
    if (rec.won) st.clears += 1;
    st.kills += Math.max(0, Math.round(Number(rec.kills) || 0));
    st.airKills += Math.max(0, Math.round(Number(rec.airKills) || 0));
    if (rec.radarKilled) st.radarKills += 1;
    st.bestCombo = Math.max(st.bestCombo, Math.max(1, Math.round(Number(rec.comboMax) || 1)));
    const score = Math.max(0, Math.round(Number(rec.score) || 0));
    st.totalScore += score;

    // Sprint 6：三大新玩法通关/最佳星级累计
    if (rec.won && rec.variant && Object.prototype.hasOwnProperty.call(st.tacticalClears, rec.variant)) {
      st.tacticalClears[rec.variant] += 1;
      const ts = Math.max(0, Math.min(3, parseInt(rec.tactStars, 10) || 0));
      if (ts > st.tacticalBestStars[rec.variant]) st.tacticalBestStars[rec.variant] = ts;
    }
    let newBestWave = false, newBestScore = false;
    if (rec.variant === 'endless') {
      const wave = Math.max(1, parseInt(rec.wave, 10) || 1);
      newBestWave = rec.newBestWave === true || wave > st.bestEndlessWave;
      newBestScore = rec.newBestScore === true || score > st.bestEndlessScore;
      st.bestEndlessWave = Math.max(wave, st.bestEndlessWave);
      st.bestEndlessScore = Math.max(score, st.bestEndlessScore);
    }

    const newMedals = [];
    if (Array.isArray(rec.ach)) {
      const owned = new Set(this._mem.medals);
      for (const id of rec.ach) {
        if (typeof id === 'string' && id && !owned.has(id)) {
          owned.add(id);
          this._mem.medals.push(id);
          newMedals.push(id);
        }
      }
    }
    this._persist();
    return {
      newMedals,
      newBestWave, newBestScore,
      newEndlessBest: newBestWave || newBestScore,
      rank: this.rankInfo(rec.stars || 0),
    };
  }

  reset() {
    this._mem = this._fresh();
    this._persist();
    return this.state();
  }

  state() {
    this._load();
    return JSON.parse(JSON.stringify(this._mem));
  }
}

HOST.makeCareer = (opts) => new CareerModule(opts);
