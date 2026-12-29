// ============================================================
// 01-host.js — 宿主层（Phase 1-A：显式契约中枢）
// ============================================================
// 单 IIFE 拼接架构下，低编号模块曾依赖"恰好 70-app 先声明了同名 const"
// （实测 16 条反向引用，清单与规则见 docs/module-contracts.md）。本文件
// 编号最小，承担两件事：
//   1. UI / toast —— 宿主自有的纯 DOM 能力，在此声明，全链路正向引用，
//      调用点零改动；
//   2. HOST —— 运行期实例容器：renderer / orbit / S / rig / bindUI 由
//      创建方（70-app / 72-uibind）在实例化后注册，低编号消费者
//      （30-world / 45-flight / 46-fpview / 47-betty）经 HOST 取用，
//      不再依赖拼接顺序里的同名 const。
// 拓扑约束由 tools/check_topology.mjs 在构建时强制（build.mjs 前置检查：
// 无反向引用 / 跨文件依赖 ≤ 契约声明 / 被引用符号必须入契约 provides）。
// ============================================================

// DOM 查询别名（原 70-app 顶部声明，纯函数随宿主前移）
const UI = id => document.getElementById(id);

// 运行期实例容器（各槽位由创建方注册，见对应文件的注册行）
const HOST = {
  // 持续输入按来源合并；设备松开只释放自己，稳态写入不分配快照。
  makeHeldInputs(names) {
    const sources = Object.create(null), values = Object.create(null), state = {};
    const update = key => {
      let on = false;
      for (const source in sources) if (sources[source][key]) { on = true; break; }
      values[key] = on;
    };
    const ensure = key => {
      if (Object.prototype.hasOwnProperty.call(state, key)) return;
      values[key] = false;
      Object.defineProperty(state, key, { enumerable: true,
        get: () => values[key], set: on => input.set('direct', key, on) });
    };
    const input = { state,
      set(source, key, on) {
        ensure(key);
        const own = sources[source] || (sources[source] = Object.create(null));
        on = !!on;
        if (own[key] === on) return;
        own[key] = on; update(key);
      },
      clear(source) {
        for (const name in sources) {
          if (source !== undefined && name !== source) continue;
          const own = sources[name];
          for (const key in own) if (own[key]) { own[key] = false; update(key); }
        }
      },
      clearKey(key) {
        ensure(key);
        for (const source in sources) sources[source][key] = false;
        values[key] = false;
      },
    };
    for (const key of (names || [])) ensure(key);
    return input;
  },
  renderer: null,   // WebGLRenderer（70-app 顶部创建后注册）
  orbit: null,      // 环绕控制器（70-app 创建后注册；45-flight 触地复位取用）
  S: null,          // 应用状态容器（70-app 声明后注册；30-world/46-fpview/47-betty 取用）
  rig: null,        // 武器系统实例（70-app finish 装配后注册；47-betty 弹药告警取用）
  bindUI: null,     // UI 绑定入口（72-uibind 声明后注册；70-app finish 调用）
  setPlayMode: null,// P1：玩法模式切换（72-uibind bindUI 注册 setMode；70-appmode 调用）
  coachTip: null,  // Q1：训练关实时教练提示函数（73-coach 注册；70-hud 提示条取用）
  onLevelResult: null, // P2：关卡结算回调（70-play 注册；70-mission 结算后调用，刷新面板按钮区）
  resetScenario: null, // 审核 2026-10-25：任务场景清理（70-mission resetScenarioState 注册；
                       //   72-uibind 的"重置靶场"与 70-mission 的 startMission 共用，保证两条重开路径一致）
  levels: null,     // P2：关卡表（91-levels 注册；70 层只经此取用）
  appMode: null,    // P1：产品层模式（70-appmode 注册；menu/show/play/all 只读状态 + 测试出口）
  uiReady: false,   // UI 绑定完成标志（72-uibind bindUI 置 true；78-cinematic 替代轮询 window.__dbg）
  mobileSticks: null, // 触屏双摇杆实例（76-mobile 注册；72-uibind 经 HOST 暴露诊断入口）
  mobileFire: null,   // 触屏武备栏实例（77-mobilefire 注册；72-uibind 经 HOST 暴露诊断入口）
  tourState: null,  // 导览状态对象（74-tour 声明后注册；72-uibind __dbg 经此读取，P2-B4）
  fp: null,         // FPV 控制器实例（70-app finish 创建 fp 后注册；Phase 14-A modeState 取用）
  cinemaState: null,// 开场电影状态对象（78-cinematic 声明后注册；Phase 14-A modeState 取用）
  VIEWS: null,      // 机位预设表（50-controls 声明后注册；46-fpview exit 平滑过渡取用，P14-C）
  // 相机序列导演（最终闭环修复·唯一镜头所有权）：cinematic（开场）/ cutscene
  //（任务过场/救援回放）同一时间只能有一个活跃 owner。78/82 各自 start 前
  // request()（冲突返回 false=拒绝，调用方选择不播/重试），end 时 release()。
  // 结束方不得在仍有其他 owner 时 setView 覆盖（release 后 owner 为空才恢复机位）。
  camSeq: {
    owner: null,
    request(key) {
      if (this.owner && this.owner !== key) return false;   // 已有其他活跃序列 → 拒绝
      this.owner = key;
      return true;
    },
    release(key) {
      if (this.owner === key) this.owner = null;
    },
    get active() { return this.owner; },
  },
  // Phase 14-A：唯一相机/模式 owner 可观测接口（测试/调试出口）。
  // 单一事实来源：fp.active / cinema.on / cutscene.on —— fp 实例经 HOST.fp
  //（70-app 注册）、cinema 状态经 HOST.cinemaState（78-cinematic 注册）、
  // cutscene 经 HOST.cutsceneState（82-cutscene 已注册）。此方法只读派生，
  // 供测试断言"任何时刻只有一个相机 owner"；不写入任何状态。
  modeState() {
    const fpOn = !!(this.fp && this.fp.active);
    const cinOn = !!(this.cinemaState && this.cinemaState.on);
    let cutOn = false;
    if (this.cutsceneState && this.cutsceneState.state) cutOn = !!this.cutsceneState.state().on;
    else if (this.cutsceneState && typeof this.cutsceneState === 'object') cutOn = !!this.cutsceneState.on;
    let owner = 'orbit';
    if (cutOn) owner = 'cutscene';
    else if (cinOn) owner = 'cinematic';
    else if (fpOn) owner = 'fp';
    // P14 返修 R3：可观测冲突字段——任何时刻只允许 <=1 个真实活跃相机所有者。
    // owner 派生用优先级仅为渲染语义（不掩盖冲突），conflict 显式暴露非法并发，
    // 测试以 activeOwnerCount/conflict 断言契约而非只看 owner 字符串。
    const activeOwnerCount = Number(!!fpOn) + Number(!!cinOn) + Number(!!cutOn);
    const conflict = activeOwnerCount > 1;
    return {
      owner,                       // orbit | fp | cinematic | cutscene（渲染语义）
      fp: fpOn,
      cinematic: cinOn,
      cutscene: cutOn,
      activeOwnerCount,            // Number(fp)+Number(cinematic)+Number(cutscene)
      conflict,                    // activeOwnerCount > 1（非法并发显式暴露）
      camSeq: this.camSeq ? this.camSeq.owner : null,
      mode: this.S ? this.S.mode : null,     // show | train | mission
      mission: this.S && this.S._mission ? this.S._mission.phase : null,  // briefing|active|done|failed
      plLocked: !!(document && document.pointerLockElement),
    };
  },
};

// ---------- 轻提示（原 70-app，纯 DOM 自包含，随宿主层前移） ----------
let toastT = null;
// 可选第二参 ms：默认 2000ms；训练/引导类提示用更长停留（T4：reduced-motion 时 8s）
function toast(msg, ms) {
  if (HOST.notifications) HOST.notifications.record(msg);
  const t = UI('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), ms || 2000);
}

// 短提示保持即时响应，历史采用有界记录，避免新操作被旧消息排队延迟。
HOST.notifications = (() => {
  const entries = [], listeners = new Set();
  let serial = 0;
  return {
    record(message) {
      const text = String(message || '').trim();
      if (!text) return;
      const last = entries[entries.length - 1], now = Date.now();
      if (last && last.text === text && now - last.time < 5000) {
        last.count++; last.time = now;
      } else {
        entries.push({ id: ++serial, text, count: 1, time: now });
        if (entries.length > 32) entries.shift();
      }
      for (const listener of listeners) listener();
    },
    list() { return entries.map(entry => Object.assign({}, entry)); },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  };
})();

// 对话框只管理焦点和键盘边界；模拟暂停由会话层统一派生。
HOST.dialogs = (() => {
  const stack = [];
  const visible = el => !!(el && el.isConnected && !el.closest('[hidden],[inert]') && el.getClientRects().length
    && getComputedStyle(el).visibility !== 'hidden');
  const focusable = el => {
    if (!visible(el) || el === document.body || el === document.documentElement) return false;
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
    if (/^(BUTTON|INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || (el.tagName === 'A' && el.hasAttribute('href'))) return true;
    return el.tabIndex >= 0;
  };
  const controls = root => Array.from(root.querySelectorAll(
    'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]'
  )).filter(el => visible(el) && el.getAttribute('aria-disabled') !== 'true');
  // v7-fix：打开时写入的 aria-modal / tabindex 在关闭时还原为打开前的原值
  //（#hint/#arcade 模板声明 aria-modal="false"，旧实现打开一次后永久变成 true；
  // 非栈顶关闭也必须还原，不能因提前 return 而残留）。
  const getAttr = (el, k) => (typeof el.getAttribute === 'function' ? el.getAttribute(k) : null);
  const putAttr = (el, k, v) => {
    if (v == null) { if (typeof el.removeAttribute === 'function') el.removeAttribute(k); }
    else if (typeof el.setAttribute === 'function') el.setAttribute(k, v);
  };
  const restore = entry => {
    putAttr(entry.root, 'aria-modal', entry.prevModal);
    if (entry.touchedTab) putAttr(entry.root, 'tabindex', entry.prevTab);
  };
  const focus = (entry, preferred) => {
    const el = visible(preferred) ? preferred : controls(entry.root)[0];
    if (el) el.focus({ preventScroll: true });
    else {
      // v7-fix：兜底把容器设为可编程聚焦时记下原 tabindex，关闭时还原
      if (!entry.touchedTab) { entry.touchedTab = true; entry.prevTab = getAttr(entry.root, 'tabindex'); }
      entry.root.tabIndex = -1; entry.root.focus({ preventScroll: true });
    }
  };
  const api = {
    open(root, options) {
      if (!root) return;
      const existing = stack.find(entry => entry.root === root);
      if (existing) return;
      const entry = { root, options: options || {}, previous: document.activeElement,
        prevModal: getAttr(root, 'aria-modal'), touchedTab: false, prevTab: null };
      stack.push(entry);
      root.setAttribute('aria-modal', 'true');
      if (HOST.releaseGameplayInput) HOST.releaseGameplayInput();
      queueMicrotask(() => { if (stack[stack.length - 1] === entry) focus(entry, entry.options.initialFocus); });
    },
    close(root) {
      const i = stack.findIndex(entry => entry.root === root);
      if (i < 0) return;
      const entry = stack[i], wasTop = i === stack.length - 1;
      stack.splice(i, 1);
      restore(entry);
      if (!wasTop) return;
      const parent = stack[stack.length - 1];
      const target = entry.previous;
      if (parent) focus(parent, parent.root.contains(target) && focusable(target) ? target : null);
      else if (focusable(target)) target.focus({ preventScroll: true });
      else if (focusable(entry.options.returnFocus)) entry.options.returnFocus.focus({ preventScroll: true });
      else if (document.activeElement && (root.contains(document.activeElement) || !visible(document.activeElement))) {
        try { document.activeElement.blur(); } catch (_) {}
      }
    },
    top() { return stack.length ? stack[stack.length - 1].root : null; },
  };
  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    const entry = stack[stack.length - 1];
    if (!entry || !visible(entry.root)) return;
    if (HOST.keyBindings && HOST.keyBindings.isCapturing()) return;
    if (e.key === 'Escape' && entry.options.onClose) {
      e.preventDefault(); e.stopImmediatePropagation(); entry.options.onClose(); return;
    }
    if (e.key !== 'Tab') return;
    const items = controls(entry.root);
    const index = items.indexOf(document.activeElement);
    if (!items.length) { e.preventDefault(); focus(entry); return; }
    if (index < 0 || (!e.shiftKey && index === items.length - 1) || (e.shiftKey && index === 0)) {
      e.preventDefault(); (e.shiftKey ? items[items.length - 1] : items[0]).focus();
    }
  }, true);
  return api;
})();

// ---------- v8-g1：资源健康登记 + GLB 弱网重试 + 首屏慢网提示 ----------
// 发布审核发现：① 几十个 GLB 的失败回调多为空函数，玩家只看到“模型变成方块/少了东西”，
// 没有任何可见说明；② 一次网络抖动（断流、5xx）就永久失败，没有重试；③ 首屏机体
// GLB 在弱网下长时间停在同一进度（服务器未给 Content-Length 时进度条完全不动），
// 用户无法判断是“慢”还是“卡死”。这里在宿主层统一接住，调用方零改动：
//   · HOST.assets.fail/ok/snapshot —— 失败登记、去重、聚合成一条可见提示（载入层
//     还在时延后到进入游戏再提示，不与载入错误混淆）；音频等可降级资源只登记不提示。
//   · THREE.GLTFLoader 再包一层：网络类错误（fetch 断开 / 408 / 429 / 5xx）按
//     RETRY_MS 退避重试，404 与解析错误不重试；最终失败才回调调用方并登记。
//   · 首屏关键模型（机体 GLB）超过 SLOW_MS 未完成 → 载入层显示“网络较慢”与已下载量；
//     超过 STUCK_MS 再给“重新载入”按钮。完成/失败后自动移除。
HOST.assets = (() => {
  const failed = new Map();          // url → { kind, count, at }
  const pending = new Map();         // id → { url, t0, loaded, slowT, stuckT }
  const QUIET = { audio: true };     // 可降级资源：只登记不弹提示
  let seq = 0, retried = 0, recovered = 0, notified = 0, notifyT = 0, lastNotifyAt = -1e9, hintEl = null;
  const st = (fn, ms) => (typeof setTimeout === 'function' ? setTimeout(fn, ms) : 0);
  const ct = id => { if (id && typeof clearTimeout === 'function') clearTimeout(id); };
  const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
  const doc = () => (typeof document !== 'undefined' ? document : null);
  // 载入层仍覆盖画面（未淡出、未进入错误态）
  const overlayUp = () => {
    const d = doc(), l = d && d.getElementById && d.getElementById('loading');
    return !!(l && !(l.classList && l.classList.contains('done')));
  };
  const overlayError = () => {
    const d = doc(), l = d && d.getElementById && d.getElementById('loading');
    return !!(l && l.dataset && l.dataset.error);
  };
  const short = url => String(url || '').replace(/^.*\//, '');
  const api = {
    RETRY_MS: [1200, 4000],          // 两次重试的退避间隔
    SLOW_MS: 12000,                  // 首屏关键模型超过此时长显示“网络较慢”
    STUCK_MS: 45000,                 // 再久则提供“重新载入”按钮
    NOTIFY_GAP_MS: 60000,            // 两次失败提示之间的最短间隔
    CRITICAL: /apache_v2\.glb$/,
    fail(url, kind, err) {
      const k = kind || 'model', key = String(url || '?');
      const rec = failed.get(key) || { kind: k, count: 0, at: 0 };
      rec.count++; rec.at = now(); rec.msg = err && (err.message || String(err)) || '';
      failed.set(key, rec);
      if (!QUIET[k]) api._scheduleNotify(1500);
    },
    // 成功：曾失败或经重试才成功的计为“恢复”
    ok(url, wasRetry) { if (failed.delete(String(url || '?')) || wasRetry) recovered++; },
    noteRetry() { retried++; },
    // 可见失败数（不含静默类）
    visibleFailCount() { let n = 0; for (const r of failed.values()) if (!QUIET[r.kind]) n++; return n; },
    _scheduleNotify(ms) {
      if (notifyT) return;
      notifyT = st(() => { notifyT = 0; api._notify(); }, ms);
    },
    _notify() {
      const n = api.visibleFailCount();
      if (!n) return;
      // 载入层还在：等进入画面后再说，避免被遮挡或与载入错误叠在一起
      if (overlayUp()) { if (!overlayError()) api._scheduleNotify(2000); return; }
      const t = now();
      if (t - lastNotifyAt < api.NOTIFY_GAP_MS) { api._scheduleNotify(api.NOTIFY_GAP_MS - (t - lastNotifyAt)); return; }
      if (n <= notified) return;     // 没有新增失败，不重复打扰
      notified = n; lastNotifyAt = t;
      if (typeof toast === 'function') toast('⚠ 网络不稳：' + n + ' 个模型未能下载，已用简化外观代替（网络恢复后刷新页面可补全）', 6000);
      if (typeof console !== 'undefined') console.warn('[assets] 下载失败：' + [...failed.keys()].join(', '));
    },
    // —— 首屏关键模型的慢网提示 ——
    begin(url) {
      const id = ++seq;
      if (!api.CRITICAL.test(String(url))) return id;
      const p = { url, t0: now(), loaded: 0, slowT: 0, stuckT: 0 };
      p.slowT = st(() => api._hint(id, 1), api.SLOW_MS);
      p.stuckT = st(() => api._hint(id, 2), api.STUCK_MS);
      pending.set(id, p);
      return id;
    },
    progress(id, loaded) { const p = pending.get(id); if (p && loaded > 0) { p.loaded = loaded; if (p.level) api._hint(id, p.level); } },
    end(id) {
      const p = pending.get(id);
      if (!p) return;
      ct(p.slowT); ct(p.stuckT); pending.delete(id);
      if (!pending.size && hintEl) { if (hintEl.remove) hintEl.remove(); hintEl = null; }
    },
    _hint(id, level) {
      const p = pending.get(id), d = doc();
      if (!p || !d || !overlayUp() || overlayError()) return;
      p.level = Math.max(p.level || 0, level);
      const l = d.getElementById('loading');
      if (!hintEl) {
        hintEl = d.createElement('div');
        hintEl.className = 'load-net';
        hintEl.setAttribute('role', 'status');
        hintEl.style.cssText = 'font:12px/1.5 system-ui,sans-serif;color:#e8c27a;text-align:center;max-width:82vw';
        l.appendChild(hintEl);
      }
      const mb = p.loaded > 0 ? '（已下载 ' + (p.loaded / 1048576).toFixed(1) + ' MB）' : '';
      if (p.level >= 2) {
        hintEl.textContent = '下载时间过长' + mb + '——请检查网络，或重新载入';
        if (!hintEl.querySelector || !hintEl.querySelector('button')) {
          const b = d.createElement('button');
          b.textContent = '重新载入';
          b.style.cssText = 'display:block;margin:8px auto 0;padding:6px 18px;background:rgba(232,194,122,.14);' +
            'border:1px solid #e8c27a;border-radius:4px;color:#e8c27a;font:12px/1.4 system-ui,sans-serif;cursor:pointer';
          b.onclick = () => { if (typeof location !== 'undefined') location.reload(); };
          hintEl.appendChild(b);
        }
      } else {
        hintEl.textContent = '网络较慢，机体模型仍在下载' + mb + '，请稍候…';
      }
    },
    snapshot() {
      return { failed: [...failed.entries()].map(([url, r]) => ({ url, kind: r.kind, count: r.count })),
        visibleFailed: api.visibleFailCount(), retried, recovered, notified, slowPending: pending.size, hint: !!hintEl };
    },
  };
  // 网络类错误才值得重试：fetch 断开（TypeError）、408/429/5xx；404 与解析错误重试也没用
  api.retryable = e => {
    if (!e) return false;
    if (e.code === 'GLB_QUEUE_TIMEOUT') return false;
    const r = e.response;
    if (r && typeof r.status === 'number') return r.status === 408 || r.status === 429 || r.status >= 500;
    return e.name === 'TypeError' || /network|failed to fetch|load failed|timeout/i.test(String(e.message || ''));
  };
  api.short = short;
  return api;
})();

// GLTFLoader 再包一层（build.mjs 注入的下载队列/meshopt 版本之上），全应用 GLB 统一获得
// 重试、失败登记与首屏慢网提示；幂等，测试环境无 THREE/GLTFLoader 时跳过。
(() => {
  try {
    if (typeof THREE === 'undefined' || !THREE.GLTFLoader || THREE.GLTFLoader.__v8Retry) return;
    const Base = THREE.GLTFLoader, A = HOST.assets;
    const Wrapped = class extends Base {
      load(url, onLoad, onProgress, onError) {
        const id = A.begin(url);
        let attempt = 0;
        const run = () => super.load(url,
          g => { A.end(id); A.ok(url, attempt > 0); if (onLoad) onLoad(g); },
          e => { if (e && e.loaded) A.progress(id, e.loaded); if (onProgress) onProgress(e); },
          e => {
            const wait = A.RETRY_MS[attempt];
            if (wait !== undefined && A.retryable(e) && typeof setTimeout === 'function') {
              attempt++; A.noteRetry();
              setTimeout(run, wait);
              return;
            }
            A.end(id);
            A.fail(url, 'model', e);
            if (onError) onError(e);
          });
        run();
      }
    };
    Wrapped.__v8Retry = true;
    THREE.GLTFLoader = Wrapped;
  } catch (e) { /* 包装失败保持原加载器（不影响主流程） */ }
})();
