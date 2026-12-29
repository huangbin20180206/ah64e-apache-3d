// ============================================================
// 92-progress.js — 游戏模式存档 v3（星级 / 解锁 / 战役情报迁移）
// ============================================================
// 纯逻辑：零 THREE、零 DOM；storage 依赖注入（缺省 localStorage，失败内存降级）。
//   键 ah64_progress：{ schema_version: 3, levels: { '2-1': {stars,bestGrade,bestScore,clears,diff} },
//                       extraUnlocked: ['2-3', …], migratedFrom: 1|null, campaignIntel: {...} }
//   解锁：沿 ready 关序列——第一个 ready 关恒解锁；其余关在「前一个 ready 关 ≥1 星」
//        或出现在 extraUnlocked（旧档迁移带来的已解锁进度，只增不减）时解锁。
//   迁移：首次创建 v3 档时读旧 ah64_campaign（v1，6 关链）——旧关号按变体映射到
//        新关 id（0→2-1 1→2-2 2→2-3 3→2-1 4→2-2 5→3-1），评级/分数取最优，
//        星级按新关门槛重算（旧档没有 bonus 记录 → 最多 2 星）；旧 unlocked 覆盖到
//        的关写入 extraUnlocked。旧档原样保留（legacy 战役 chips 继续读它）。
//   容错：损坏 JSON / 未来版本 / 非对象 → 全新档（不炸页面）。
// 拓扑：70 层经 HOST.makeProgress() 取用；关卡数据读 HOST.levels（91 注册）。
// ============================================================

const PROGRESS_KEY = 'ah64_progress';
const PROGRESS_SCHEMA = 3;
const PROGRESS_BACKUP_KEY = 'ah64_progress_unreadable';   // v6-g4：不可读存档原串备份键
// v8-g4：导入前自动备份当前进度（导入是整档覆盖，粘错旧码会永久丢进度）；
// schema 2→3 迁移前保留原串（回退到旧版本时可手动恢复，旧版本读不懂 schema 3）
const PROGRESS_PREIMPORT_KEY = 'ah64_progress_before_import';
const PROGRESS_V2_BACKUP_KEY = 'ah64_progress_v2_backup';
const PROGRESS_V1_MAP = ['2-1', '2-2', '2-3', '2-1', '2-2', '3-1'];
const CAMPAIGN_INTEL_SOURCES = ['3-1', '5-4'];
const _PG_RANK = { S: 0, A: 1, B: 2, C: 3 };
// v8-g4：评级合法性只认自有键——`'toString' in _PG_RANK` 为 true，篡改/导入的
// bestGrade:'constructor' 等会被当成合法评级写进存档并显示在关卡卡片上
const _pgGradeOk = g => typeof g === 'string' && Object.prototype.hasOwnProperty.call(_PG_RANK, g);
// 难度字段只收短标识符（rookie/standard/veteran 等），挡住导入档里的超长/非文本值
const _pgDiff = d => (typeof d === 'string' && /^[a-z_]{1,16}$/.test(d)) ? d : '';

class ProgressModule {
  constructor(opts = {}) {
    this.L = opts.levels || HOST.levels;
    this._storageState = { state: 'session', message: '尚无本地存档；首次战果后自动保存' };
    try {
      this.storage = opts.storage !== undefined ? opts.storage
        : (typeof globalThis !== 'undefined' ? globalThis.localStorage : undefined);
    } catch (e) {
      this.storage = null;
      this._storageState = { state: 'error', message: '浏览器存储不可用；进度仅保留在本次会话，请导出备份' };
    }
    if ((!this.storage || typeof this.storage.setItem !== 'function') && this._storageState.state !== 'error') {
      this._storageState = { state: 'session', message: '本地存储不可用；进度仅保留在本次会话，请导出备份' };
    }
    this.last = null;                  // 最近一次 record() 结果（结算面板读）
    this._load();
  }
  _fresh() { return { schema_version: PROGRESS_SCHEMA, levels: {}, extraUnlocked: [], migratedFrom: null,
    allUnlocked: false, campaignIntel: {} }; }
  _get(k) {
    try { return this.storage && this.storage.getItem ? this.storage.getItem(k) : null; }
    catch (e) {
      this._storageState = { state: 'error', message: '本地存档读取失败；请导入备份或导出当前会话进度' };
      return null;
    }
  }
  _sanitizeCampaignIntel(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const srcId of CAMPAIGN_INTEL_SOURCES) {
      const sead = raw[srcId];
      if (sead && typeof sead === 'object' && !Array.isArray(sead)
        && sead.version === 1 && sead.radarSuppressed === true) {
        out[srcId] = { version: 1, radarSuppressed: true };
      }
    }
    return out;
  }
  _sanitize(raw) {
    const out = this._fresh();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    if (raw.schema_version !== PROGRESS_SCHEMA) return out;
    if (raw.levels && typeof raw.levels === 'object') {
      for (const id of Object.keys(raw.levels)) {
        if (!this.L.byId(id)) continue;
        const r = raw.levels[id] || {};
        const st = parseInt(r.stars, 10);
        out.levels[id] = {
          stars: Number.isFinite(st) ? Math.max(0, Math.min(3, st)) : 0,
          bestGrade: _pgGradeOk(r.bestGrade) ? r.bestGrade : '',
          bestScore: Math.max(0, parseInt(r.bestScore, 10) || 0),
          clears: Math.max(0, parseInt(r.clears, 10) || 0),
          diff: _pgDiff(r.diff),
        };
      }
    }
    if (Array.isArray(raw.extraUnlocked)) out.extraUnlocked = raw.extraUnlocked.filter(id => !!this.L.byId(id));
    out.migratedFrom = raw.migratedFrom === 1 ? 1 : null;
    out.allUnlocked = !!raw.allUnlocked;
    out.campaignIntel = this._sanitizeCampaignIntel(raw.campaignIntel);
    return out;
  }
  // schema 2 → schema 3：保留进度与解锁；旧档没有可信的战役情报，始终迁为未知。
  migrateV2(v2) {
    if (!v2 || typeof v2 !== 'object' || Array.isArray(v2) || v2.schema_version !== 2) return this._fresh();
    return this._sanitize(Object.assign({}, v2, { schema_version: PROGRESS_SCHEMA, campaignIntel: {} }));
  }
  // v1（90-campaign 的 ah64_campaign）→ v3
  migrateV1(v1) {
    const out = this._fresh();
    if (!v1 || typeof v1 !== 'object' || !Array.isArray(v1.levels)) return out;
    // 旧键加载和手动导入共用迁移入口，未来或错误版本不得按旧数组格式授予战果。
    if (Object.prototype.hasOwnProperty.call(v1, 'schema_version') && v1.schema_version !== 1) return out;
    out.migratedFrom = 1;
    v1.levels.forEach((old, i) => {
      const id = PROGRESS_V1_MAP[i];
      const L = id && this.L.byId(id);
      if (!L || !old || typeof old !== 'object') return;
      const g = _pgGradeOk(old.bestGrade) ? old.bestGrade : '';
      const cur = out.levels[id] || { stars: 0, bestGrade: '', bestScore: 0, clears: 0, diff: '' };
      if (g && (!cur.bestGrade || _PG_RANK[g] < _PG_RANK[cur.bestGrade])) cur.bestGrade = g;
      cur.bestScore = Math.max(cur.bestScore, parseInt(old.bestScore, 10) || 0);
      if (g) { cur.clears = Math.max(cur.clears, 1); cur.stars = Math.max(cur.stars, this.L.stars(L, g, false)); }
      out.levels[id] = cur;
    });
    const u = parseInt(v1.unlocked, 10);
    if (Number.isFinite(u)) {
      for (let i = 0; i < Math.min(u, PROGRESS_V1_MAP.length); i++) {
        const id = PROGRESS_V1_MAP[i];
        if (!out.extraUnlocked.includes(id)) out.extraUnlocked.push(id);
      }
    }
    return out;
  }
  _load() {
    const s = this._get(PROGRESS_KEY);
    if (s) {
      let raw = null;
      try { raw = JSON.parse(s); } catch (e) { raw = null; }
      const migrate = raw && raw.schema_version === 2;
      this._mem = migrate ? this.migrateV2(raw) : this._sanitize(raw);
      if (raw && (raw.schema_version === PROGRESS_SCHEMA || migrate) && this._storageState.state !== 'error') {
        if (migrate) { this._backupOnce(PROGRESS_V2_BACKUP_KEY, s); this._persist(); }
        else this._storageState = { state: 'saved', message: '已读取本地存档；战果将自动保存' };
      } else if (this._storageState.state !== 'error') {
        // v6-g4：损坏或来自更新版本的存档在首次结算时会被新档覆盖——先把原串一次性
        // 备份到独立键（已有备份不覆盖），切回新版本或人工恢复时进度不至于永久丢失
        this._backupUnreadable(s);
        this._storageState = { state: 'session', message: this._unreadableBacked
          ? '旧存档无法读取（已另存备份）；当前为新会话，首次战果后自动保存'
          : '旧存档无法读取；当前为新会话，首次战果后自动保存' };
      }
      return;
    }
    // 无当前进度档：尝试从 v1 迁移（一次性，写回 schema 3）
    let v1 = null;
    try { const t = this._get('ah64_campaign'); if (t) v1 = JSON.parse(t); } catch (e) { v1 = null; }
    this._mem = v1 ? this.migrateV1(v1) : this._fresh();
    if (v1) this._persist();
  }
  // 只在键为空时写入（首份原串最有价值）；配额满/隐私模式静默失败，不影响主流程
  _backupOnce(key, raw) {
    try {
      if (!this.storage || typeof this.storage.setItem !== 'function' || !raw) return false;
      if (this.storage.getItem && this.storage.getItem(key)) return true;
      this.storage.setItem(key, String(raw));
      return true;
    } catch (e) { return false; }
  }
  _backupUnreadable(raw) {
    this._unreadableBacked = false;
    try {
      if (!this.storage || typeof this.storage.setItem !== 'function' || !raw) return;
      if (this.storage.getItem && this.storage.getItem(PROGRESS_BACKUP_KEY)) { this._unreadableBacked = true; return; }
      this.storage.setItem(PROGRESS_BACKUP_KEY, String(raw));
      this._unreadableBacked = true;
    } catch (e) { /* 配额满/隐私模式：保持原行为 */ }
  }
  _persist() {
    try {
      if (!this.storage || typeof this.storage.setItem !== 'function') {
        this._storageState = { state: 'session', message: '本地存储不可用；进度仅保留在本次会话，请导出备份' };
        return;
      }
      this.storage.setItem(PROGRESS_KEY, JSON.stringify(this._mem));
      this._storageState = { state: 'saved', message: '本地自动存档：已保存当前进度' };
    } catch (e) {
      this._storageState = { state: 'error', message: '本地写入失败；进度仅保留在本次会话，请立即导出备份' };
    }
  }
  storageState() { return Object.assign({}, this._storageState); }
  rec(id) { return this._mem.levels[id] || { stars: 0, bestGrade: '', bestScore: 0, clears: 0, diff: '' }; }
  campaignIntel(sourceLevelId) {
    const intel = this._mem.campaignIntel[sourceLevelId];
    return intel ? Object.assign({}, intel) : null;
  }
  isUnlocked(id) {
    const L = this.L.byId(id);
    if (!L || !L.ready) return false;
    if (this._mem.allUnlocked) return true;
    const prev = this.L.prevReady(id);
    if (!prev) return true;
    return this.rec(prev.id).stars >= 1 || this._mem.extraUnlocked.includes(id);
  }
  isAllUnlocked() { return !!this._mem.allUnlocked; }
  toggleAllUnlocked() {
    this._mem.allUnlocked = !this._mem.allUnlocked;
    this._persist();
    return this._mem.allUnlocked;
  }
  exportJson() {
    return JSON.stringify(this._mem, null, 2);
  }
  exportCode() {
    try {
      const jsonStr = JSON.stringify(this._mem);
      if (typeof btoa !== 'undefined') {
        return btoa(encodeURIComponent(jsonStr).replace(/%([0-9A-F]{2})/g, (match, p1) => String.fromCharCode('0x' + p1)));
      }
      if (typeof globalThis !== 'undefined' && globalThis.Buffer) {
        return globalThis.Buffer.from(jsonStr, 'utf8').toString('base64');
      }
      return jsonStr;
    } catch (e) {
      return JSON.stringify(this._mem);
    }
  }
  importData(inputStr) {
    if (!inputStr || typeof inputStr !== 'string') return false;
    let raw = null;
    const trimmed = inputStr.trim();
    // 优先尝试 Base64 解码
    try {
      let decoded = '';
      if (typeof atob !== 'undefined') {
        decoded = decodeURIComponent(atob(trimmed).split('').map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join(''));
      } else if (typeof globalThis !== 'undefined' && globalThis.Buffer) {
        decoded = globalThis.Buffer.from(trimmed, 'base64').toString('utf8');
      }
      if (decoded && (decoded.startsWith('{') || decoded.startsWith('['))) {
        raw = JSON.parse(decoded);
      }
    } catch (e) {
      raw = null;
    }
    // 其次尝试直接作为 JSON 解析
    if (!raw) {
      try { raw = JSON.parse(trimmed); } catch (e) { raw = null; }
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
    let next;
    if (raw.schema_version === PROGRESS_SCHEMA) {
      next = this._sanitize(raw);
    } else if (raw.schema_version === 2) {
      next = this.migrateV2(raw);
    } else if ((raw.schema_version === 1 || !Object.prototype.hasOwnProperty.call(raw, 'schema_version'))
      && Array.isArray(raw.levels)) {
      next = this.migrateV1(raw);
    } else {
      return false;
    }
    // v8-g4：导入是整档覆盖——先把当前进度留一份（内存 + 本地键，每次导入刷新为
    // 导入前的那一份），可经 restoreBeforeImport() 撤销；存储不可用时仍有内存副本
    const prev = JSON.stringify(this._mem);
    this._preImport = prev;
    try {
      if (this.storage && typeof this.storage.setItem === 'function') this.storage.setItem(PROGRESS_PREIMPORT_KEY, prev);
    } catch (e) { /* 配额满/隐私模式：只保留内存副本 */ }
    this._mem = next;
    this._persist();
    this.lastImport = { ok: true, persisted: this._storageState.state === 'saved' };
    return true;
  }
  // 撤销最近一次导入：优先内存副本，其次本地备份键；无可恢复内容返回 false
  hasImportBackup() { return !!(this._preImport || this._get(PROGRESS_PREIMPORT_KEY)); }
  restoreBeforeImport() {
    const s = this._preImport || this._get(PROGRESS_PREIMPORT_KEY);
    if (!s) return false;
    let raw = null;
    try { raw = JSON.parse(s); } catch (e) { return false; }
    if (!raw || raw.schema_version !== PROGRESS_SCHEMA) return false;
    this._mem = this._sanitize(raw);
    this._preImport = null;
    try { if (this.storage && this.storage.removeItem) this.storage.removeItem(PROGRESS_PREIMPORT_KEY); } catch (e) { /* 忽略 */ }
    this._persist();
    return true;
  }
  // 下一个 ready 关（结算面板的「下一关」）
  nextOf(id) {
    const R = this.L.ready();
    const i = R.findIndex(L => L.id === id);
    return i >= 0 && i < R.length - 1 ? R[i + 1] : null;
  }
  // 结算记档：ctx = 关卡 bonus 判定输入（levelBonus），grade = 90-campaign 评级
  record(id, grade, score, ctx, diff, continuityResult) {
    const L = this.L.byId(id);
    if (!L) return null;
    const bonus = this.L.bonus(L, ctx);
    const allOk = bonus.length > 0 && bonus.every(b => b.ok);
    const stars = this.L.stars(L, grade, allOk);
    const r = Object.assign({}, this.rec(id));
    const nxt = this.nextOf(id);
    const wasLocked = nxt ? !this.isUnlocked(nxt.id) : false;
    // 记档前快照全部未解锁的 ready 关：一关可能同时解锁多关（如 1-1 → 1-2 与 2-1）
    const lockedBefore = this.L.ready().filter(R0 => !this.isUnlocked(R0.id)).map(R0 => R0.id);
    const prevStars = r.stars;
    r.stars = Math.max(r.stars, stars);
    if (_pgGradeOk(grade) && (!r.bestGrade || _PG_RANK[grade] < _PG_RANK[r.bestGrade])) r.bestGrade = grade;
    const sc = Math.round(Number(score) || 0);
    r.bestScore = Math.max(r.bestScore, Number.isFinite(sc) ? Math.max(0, sc) : 0);
    r.clears += 1;
    if (_pgDiff(diff)) r.diff = diff;
    this._mem.levels[id] = r;
    const intel = CAMPAIGN_INTEL_SOURCES.includes(id)
      ? this._sanitizeCampaignIntel({ [id]: continuityResult })[id] : null;
    if (intel) this._mem.campaignIntel[id] = intel;
    this._persist();
    const unlockedNext = !!(nxt && wasLocked && this.isUnlocked(nxt.id));
    const unlocked = lockedBefore.filter(lid => this.isUnlocked(lid));   // 本次新解锁的全部关卡（按 ready 顺序）
    this.last = { id, stars, bestStars: r.stars, newBest: r.stars > prevStars, bonus, unlockedNext,
      next: nxt ? nxt.id : null, unlocked };
    return this.last;
  }
  totals() {
    const R = this.L.ready();
    let stars = 0, cleared = 0;
    for (const L of R) { const s = this.rec(L.id).stars; stars += s; if (s > 0) cleared++; }
    return { stars, maxStars: R.length * 3, cleared, ready: R.length, total: this.L.list.length };
  }
  get save_data() { return JSON.parse(JSON.stringify(this._mem)); }
  reset() { this._mem = this._fresh(); this._persist(); }
}

HOST.makeProgress = (opts) => new ProgressModule(opts);
