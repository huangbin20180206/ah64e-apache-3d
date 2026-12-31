// ============================================================
// 70-play.js — 游戏模式：战役地图 / 关卡入口 / 结算按钮区（P2，2026-10-13）
// ============================================================
// 数据：HOST.levels（91-levels，纯数据）；存档：progress（92-progress，70-start 创建）。
// 流程：进入游戏 → 战役地图（多章多关、星级、锁）→ 选关 → 简报（70-mission
//      renderBriefing 读 levelId 渲染关卡目标）→ 出击 → 结算（星级/附加目标/解锁）
//      → 面板按钮「下一关」/「关卡地图」/「重试」。
// 开局走既有 startMission(variant, null, levelId)：不复制任务状态机；关卡场景
//（环境/天气）经面板 chip 的同一点击入口切换，不绕开既有 setter。
// 同前缀 70-*：互引不算反向引用；appModeInit（70-appmode）调用 showLevelMap。
// ============================================================

// 存档工具和战备整备折叠状态只保留在本次会话，地图重建时不改变战役存档。
const playState = { mapOpen: false, lastLevel: null, query: '', chapter: '', status: 'all', preview: '', saveToolsOpen: false, careerOpen: false, previewOrigin: null };
const levelMapCompactQuery = '(max-width:720px), (max-width:1000px) and (max-height:560px)';
let levelMapMedia = null;
const levelMapVisible = node => !!(node && !node.closest('[hidden]') && node.getClientRects().length
  && getComputedStyle(node).visibility !== 'hidden');
function syncLevelMapMedia() {
  const box = UI('levelmap'), active = document.activeElement;
  if (!box || !box.contains(active) || levelMapVisible(active)) return;
  const target = levelMapMedia && levelMapMedia.matches ? box.querySelector('.lm-sb-manage')
    : box.querySelector('.lm-sb-export');
  if (levelMapVisible(target)) target.focus({ preventScroll: true });
}

function _starStr(n) { return '★'.repeat(n) + '☆'.repeat(3 - n); }

// 推荐与筛选只读取关卡和真实战果，绝不改变解锁或启动任务。
function recommendedLevel(levels, records) {
  if (!levels || !records) return null;
  const available = levels.ready().filter(level => records.isUnlocked(level.id));
  return available.find(level => records.rec(level.id).stars === 0)
    || available.find(level => records.rec(level.id).stars < 3) || available[0] || null;
}
function levelMatchesWorkspace(level, state, levels, records) {
  if (state.chapter && String(level.chapter) !== String(state.chapter)) return false;
  const record = records.rec(level.id);
  const available = level.ready && records.isUnlocked(level.id);
  if (state.status === 'available' && !available) return false;
  if (state.status === 'uncleared' && (!level.ready || record.stars > 0)) return false;
  if (state.status === 'stars' && (!available || record.stars >= 3)) return false;
  const chapter = levels.chapters.find(item => item.n === level.chapter);
  const story = level.story || {};
  const haystack = [level.id, level.name, level.mech, chapter && chapter.name, story.location, story.time,
    story.situation, ...(level.objectives || []).map(item => item.label)].join(' ').toLocaleLowerCase();
  return String(state.query || '').trim().toLocaleLowerCase().split(/\s+/).every(term => haystack.includes(term));
}
function _playNode(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = String(text);
  return node;
}
function syncStorageStatus() {
  const status = document.querySelector('#levelmap .lm-sb-status');
  if (!status || !progress) return;
  const storage = progress.storageState ? progress.storageState() : { state: 'session', message: '当前会话进度可导出备份' };
  status.dataset.state = storage.state;
  status.textContent = storage.message;
}

function saveImportMessage(progressObj, label) {
  const persisted = !!(progressObj && progressObj.lastImport && progressObj.lastImport.persisted);
  return persisted ? '✅ ' + label + '成功并已保存'
    : '⚠ ' + label + '已导入到本次会话，但浏览器未能保存；可点击“撤销导入”恢复';
}

function careerStorageStatus(careerObj) {
  try {
    const status = careerObj && typeof careerObj.storageState === 'function' ? careerObj.storageState() : null;
    if (status && typeof status.message === 'string') return { state: String(status.state || 'session'), message: status.message };
  } catch (_) { /* 状态不可读时仍给玩家一个明确的临时保存提示 */ }
  return { state: 'session', message: '生涯数据仅保存在本次会话' };
}

function closeSaveModal(fromDialog) {
  const m = UI('save-modal');
  if (m) m.style.display = 'none';
  if (m && HOST.dialogs && !fromDialog) HOST.dialogs.close(m);
  if (HOST.uiSession) HOST.uiSession.sync();
}

function openSaveModal(mode) {
  const modal = UI('save-modal');
  const title = UI('sm-title');
  const desc = UI('sm-desc');
  const text = UI('sm-text');
  const btnCopy = UI('sm-btn-copy');
  const btnDownload = UI('sm-btn-download');
  const btnUpload = UI('sm-btn-upload');
  const btnConfirm = UI('sm-btn-confirm');
  const btnClose = UI('sm-close');
  const fileInput = UI('sm-file');
  if (!modal || !title || !desc || !text) return;

  if (btnClose) btnClose.onclick = () => closeSaveModal();
  modal.onclick = (e) => { if (e.target === modal) closeSaveModal(); };

  if (mode === 'export') {
    title.textContent = '战役存档导出 / 备份';
    desc.textContent = '以下是您的完整战役存档代码（包含星级、通关数和最高分）。您可以一键复制文本，或下载为 .json 存档文件以在其他设备导入：';
    const code = progress && progress.exportCode ? progress.exportCode() : (progress ? JSON.stringify(progress.save_data) : '');
    text.value = code;
    text.readOnly = true;
    if (btnCopy) btnCopy.style.display = '';
    if (btnDownload) btnDownload.style.display = '';
    if (btnUpload) btnUpload.style.display = 'none';
    if (btnConfirm) btnConfirm.style.display = 'none';

    if (btnCopy) {
      btnCopy.onclick = () => {
        const fallback = () => {
          text.focus({ preventScroll: true });
          text.select();
          let copied = false;
          try { copied = document.execCommand('copy') === true; } catch (_) { /* 保留选区供手动复制。 */ }
          toast(copied ? '✅ 存档代码已复制！' : '自动复制失败，请手动复制已选中的存档代码');
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          return navigator.clipboard.writeText(text.value).then(() => toast('✅ 存档代码已复制到剪贴板！')).catch(fallback);
        } else fallback();
      };
    }
    if (btnDownload) {
      btnDownload.onclick = () => {
        try {
          const jsonStr = progress && progress.exportJson ? progress.exportJson() : JSON.stringify(progress.save_data, null, 2);
          const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'ah64e_campaign_save_' + new Date().toISOString().slice(0, 10) + '.json';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
          toast('✅ 存档文件已下载！');
        } catch (e) {
          toast('❌ 下载存档失败：' + (e.message || e));
        }
      };
    }
  } else {
    title.textContent = '导入战役存档';
    desc.textContent = '请在下方文本框中粘贴存档代码或 JSON，也可以直接点击“从文件导入”上传之前的 .json 存档：';
    text.value = '';
    text.readOnly = false;
    text.placeholder = '在此粘贴存档代码（Base64）或 JSON 文本...';
    if (btnCopy) btnCopy.style.display = 'none';
    if (btnDownload) btnDownload.style.display = 'none';
    if (btnUpload) btnUpload.style.display = '';
    if (btnConfirm) btnConfirm.style.display = '';

    if (btnUpload && fileInput) {
      btnUpload.onclick = () => fileInput.click();
      fileInput.onchange = () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (e) => {
          const content = e.target.result;
          if (progress && progress.importData && progress.importData(content)) {
            toast(saveImportMessage(progress, '存档文件'));
            closeSaveModal();
            renderLevelMap();
          } else {
            toast('❌ 存档格式不正确或解析失败');
          }
        };
        reader.readAsText(file);
      };
    }
    if (btnConfirm) {
      btnConfirm.onclick = () => {
        const val = text.value.trim();
        if (!val) { toast('请先输入或粘贴存档内容'); return; }
        if (progress && progress.importData && progress.importData(val)) {
          toast(saveImportMessage(progress, '战役存档'));
          closeSaveModal();
          renderLevelMap();
        } else {
          toast('❌ 存档解析失败，请检查代码是否完整');
        }
      };
    }
  }

  modal.style.display = 'flex';
  if (HOST.dialogs) HOST.dialogs.open(modal, { initialFocus: text,
    returnFocus: UI('levelmap') && UI('levelmap').querySelector('#lm-search'), onClose: () => closeSaveModal(true) });
  else text.focus();
  if (HOST.uiSession) HOST.uiSession.sync();
}

function renderLevelMap() {
  const box = UI('levelmap');
  if (!box || !HOST.levels || !progress) return;
  const active = box.contains(document.activeElement) ? document.activeElement : null;
  const focusKey = active && { id: active.id, level: active.dataset.level, preview: active.dataset.preview,
    diff: active.dataset.diff, chapter: active.dataset.chapter, cls: active.className,
    upgrade: active.dataset.upgrade, mutator: active.dataset.mutator,
    saveAction: ['manage', 'unlock', 'export', 'import', 'undo-import', 'reset'].find(action => active.classList.contains('lm-sb-' + action)) };
  const scroll = box.scrollTop;
  const oldCols = box.querySelector('.lm-cols');
  const listScroll = oldCols ? oldCols.scrollTop : 0;
  const oldPreview = box.querySelector('.lm-preview');
  const previewScroll = oldPreview ? oldPreview.scrollTop : 0;
  const LV = HOST.levels;
  const tot = progress.totals();
  const diffs = arcade ? arcade.diffKeys() : ['standard'];
  const curDiff = (arcade && arcade.difficulty) || 'standard';
  // 地图预览下一次出击的难度，不借用仍在进行或已结算任务的难度快照。
  const timeoutMul = arcade ? arcade.timeoutMul({ difficulty: curDiff }) : 1;
  const isAllUnlocked = progress.isAllUnlocked ? progress.isAllUnlocked() : false;
  const undoImportAvailable = !!(progress.hasImportBackup && progress.hasImportBackup());
  const saveBarHtml = '<div class="lm-savebar' + (playState.saveToolsOpen ? ' lm-savebar-expanded' : '') + '">' +
    '<div class="lm-sb-left">' +
    '<span class="lm-sb-status" role="status"></span>' +
    '</div>' +
    '<button type="button" id="lm-save-manage" class="lm-sb-btn lm-sb-manage" aria-controls="lm-save-actions" aria-expanded="' +
    String(playState.saveToolsOpen) + '">存档管理</button>' +
    '<div id="lm-save-actions" class="lm-sb-actions">' +
    '<button class="lm-sb-btn lm-sb-unlock' + (isAllUnlocked ? ' lm-sb-unlocked' : '') + '" title="无需逐关通关，即刻解锁全部' + tot.ready + '关进行演练与自由出击">' +
    (isAllUnlocked ? '🔓 已解锁全部关卡 (演练中)' : '🔓 解锁全部关卡 (演练特权)') + '</button>' +
    '<button class="lm-sb-btn lm-sb-export" title="导出存档代码或下载JSON存档文件">📤 导出/备份</button>' +
    '<button class="lm-sb-btn lm-sb-import" title="粘贴代码或上传JSON存档恢复进度">📥 导入存档</button>' +
    (undoImportAvailable ? '<button type="button" class="lm-sb-btn lm-sb-undo-import" title="恢复最近一次导入前的战役存档">↶ 撤销导入</button>' : '') +
    '<button class="lm-sb-btn lm-sb-danger lm-sb-reset" title="清空全部战役关卡进度与星级">🔄 重置进度</button>' +
    '<span class="lm-sb-tip">换浏览器/清除缓存可导出备份；支持一键开启演练特权自由选关</span>' +
    '</div></div>';
  const careerObj = HOST.career;
  const careerStorage = careerStorageStatus(careerObj);
  const careerSnap = careerObj ? careerObj.state() : null;
  const careerRank = careerObj ? careerObj.rankInfo(tot.stars) : null;
  const careerMods = careerObj ? careerObj.activeModifiers(tot.stars, isAllUnlocked) : null;
  const careerCat = careerObj ? careerObj.catalog() : null;
  const achTotal = arcade && arcade.achList ? arcade.achList().length : 10;
  let careerBarHtml = '';
  if (careerObj && careerSnap && careerRank && careerMods && careerCat) {
    const eqNames = careerMods.equipped.map(id => (careerCat.upgrades.find(u => u.id === id) || {}).name || id);
    const mutCnt = careerMods.mutators.length;
    const summaryTxt = careerRank.current.badge + ' · ' + careerRank.current.title
      + '（' + careerRank.points + ' 积分） · 改装 ' + eqNames.length + '/' + careerCat.maxEquip
      + (mutCnt ? ' · 协议 ×' + mutCnt + '（得分×' + careerMods.scoreMul + '）' : '')
      + ' · 勋章 ' + careerSnap.medals.length + '/' + achTotal;
    const upgHtml = careerCat.upgrades.map(u => {
      const unlocked = careerObj.isUpgradeUnlocked(u.id, tot.stars, isAllUnlocked);
      const eq = careerMods.equipped.includes(u.id);
      return '<button type="button" class="lm-cr-btn' + (eq ? ' on' : '') + (unlocked ? '' : ' locked') + '" data-upgrade="' + u.id + '"'
        + (unlocked ? '' : ' disabled aria-disabled="true"') + ' aria-pressed="' + String(eq) + '">'
        + '<strong>' + (eq ? '✓ ' : unlocked ? '' : '🔒 ') + u.name + '</strong>'
        + '<span>' + u.desc + '</span>'
        + '<em>' + (unlocked ? (eq ? '已装备 · 点击卸下' : '已解锁 · 点击装备') : ('需战役 ' + u.reqStars + '★ 解锁')) + '</em>'
        + '</button>';
    }).join('');
    const mutHtml = careerCat.mutators.map(mt => {
      const on = careerSnap.mutators.includes(mt.id);
      return '<button type="button" class="lm-cr-btn lm-cr-mut' + (on ? ' on' : '') + '" data-mutator="' + mt.id + '" aria-pressed="' + String(on) + '">'
        + '<strong>' + (on ? '✓ ' : '') + mt.name + '</strong>'
        + '<span>' + mt.desc + '</span>'
        + '<em>' + (on ? '已启用' : '点击启用') + '</em>'
        + '</button>';
    }).join('');
    const achs = arcade && arcade.achList ? arcade.achList() : [];
    const medalHtml = achs.map(a => {
      const has = careerSnap.medals.includes(a.id);
      return '<span class="lm-cr-medal' + (has ? ' on' : '') + '" title="' + a.desc + '">'
        + (has ? '🏅 ' : '○ ') + a.name + '</span>';
    }).join('');
    const st = careerSnap.stats;
    careerBarHtml = '<section id="lm-career" class="lm-career' + (playState.careerOpen ? ' open' : '') + '" aria-label="飞行员档案与战备整备">'
      + '<div class="lm-cr-bar">'
      + '<div class="lm-cr-rank"><b>' + summaryTxt + '</b>'
      + '<span class="lm-cr-sub">累计出击 ' + st.sorties + ' · 击毁 ' + st.kills + ' · 最高连击 ×' + st.bestCombo
      + (st.bestEndlessWave > 0 ? ' · 无尽最高第 ' + st.bestEndlessWave + ' 波' : '') + '</span></div>'
      + '<span class="lm-cr-sub lm-cr-storage" role="status" data-state="' + careerStorage.state + '">' + careerStorage.message + '</span>'
      + '<button type="button" id="lm-career-toggle" class="lm-sb-btn lm-cr-toggle" aria-controls="lm-career-drawer" aria-expanded="' + String(playState.careerOpen) + '">'
      + (playState.careerOpen ? '收起战备与档案 ▲' : '飞行员战备 / 改装 / 协议 ▼') + '</button></div>'
      + '<div id="lm-career-drawer" class="lm-cr-drawer"' + (playState.careerOpen ? '' : ' hidden') + '>'
      + '<div class="lm-cr-sec"><h4>战区改装件（最多装备 ' + careerCat.maxEquip + ' 项 · 随战役星数解锁）</h4><div class="lm-cr-grid">' + upgHtml + '</div></div>'
      + '<div class="lm-cr-sec"><h4>战术挑战协议（可自由叠加 · 当前得分加成 ×' + careerMods.scoreMul + '）</h4><div class="lm-cr-grid">' + mutHtml + '</div></div>'
      + '<div class="lm-cr-sec"><h4>永久勋章墙（' + careerSnap.medals.length + ' / ' + achs.length + '）</h4><div class="lm-cr-medals">' + medalHtml + '</div></div>'
      + '</div></section>';
  }
  const endlessBestHint = careerSnap && careerSnap.stats.bestEndlessWave > 0
    ? ' · 个人最佳：第 ' + careerSnap.stats.bestEndlessWave + ' 波 / ' + careerSnap.stats.bestEndlessScore + ' 分'
    : '';
  let html = '<div class="lm-head"><div><div class="lm-k">CAMPAIGN</div><div class="lm-t">战役地图</div></div>' +
    '<div class="lm-tot"><b>' + tot.stars + '</b> / ' + tot.maxStars + ' ★<span>已通关 ' + tot.cleared + ' / ' + tot.ready + '</span></div>' +
    '<div class="lm-diff" role="radiogroup" aria-label="难度">' +
    diffs.map(k => '<button class="lm-dchip' + (k === curDiff ? ' on' : '') + '" data-diff="' + k + '" role="radio" aria-checked="' +
      (k === curDiff) + '">' + (arcade ? arcade.diffName(k) : k) + '</button>').join('') + '</div>' +
    '<button class="lm-close" aria-label="关闭战役地图">×</button></div>' +
    saveBarHtml +
    careerBarHtml +
    '<div class="lm-tools"><label for="lm-search">搜索行动<input id="lm-search" type="search" placeholder="任务名、地点、目标或编号" autocomplete="off"></label>' +
    '<label for="lm-status">任务状态<select id="lm-status"><option value="all">全部任务</option><option value="available">可出击</option>' +
    '<option value="uncleared">未通关</option><option value="stars">三星挑战</option></select></label><button type="button" class="lm-clear">清空条件</button>' +
    '<span id="lm-count" role="status" aria-live="polite"></span></div><nav class="lm-chapters" aria-label="战役章节">' +
    '<button type="button" class="lm-chapter" data-chapter="">全部章节</button>' +
    LV.chapters.map(ch => '<button type="button" class="lm-chapter" data-chapter="' + ch.n + '">' + ch.name + '</button>').join('') +
    '</nav><div class="lm-workspace"><div class="lm-cols">';
  for (const ch of LV.chapters) {
    html += '<div class="lm-ch" data-chapter="' + ch.n + '"><div class="lm-chh"><i>0' + ch.n + '</i>' + ch.name + '<span>' + ch.en + '</span></div>';
    for (const L of LV.list.filter(x => x.chapter === ch.n)) {
      const rec = progress.rec(L.id);
      const open = progress.isUnlocked(L.id);
      const cls = 'lm-lv' + (L.ready ? '' : ' wip') + (open ? '' : ' locked') + (playState.lastLevel === L.id ? ' cur' : '');
      const badge = !L.ready ? '<em class="b-wip">制作中</em>' : !open ? '<em class="b-lock">未解锁</em>'
        : '<em class="b-star">' + _starStr(rec.stars) + '</em>';
      html += '<div class="lm-entry" data-level="' + L.id + '"><button type="button" class="' + cls + '" data-level="' + L.id + '"' + (open ? '' : ' aria-disabled="true"') + '>' +
        '<span class="lv-id">' + L.id + '</span><span class="lv-n">' + L.name + '</span>' + badge +
        '<span class="lv-m">' + L.mech + (L.timeout ? ' · 时限 ' + fmtMissionTime(L.timeout * timeoutMul) : '') + '</span>' +
        // P5-G4：已通关显示本关最高分 / 最佳评级 / 三星条件提示
        (open && L.ready && rec.clears > 0 ? '<span class="lv-best">最高 ' + (rec.bestScore || 0) + ' · 最佳 ' + (rec.bestGrade || '—') +
          (rec.stars < 3 && L.stars ? ' · 3★需 ' + L.stars.three + ' 级' + (L.bonus && L.bonus.length ? '+' + L.bonus.map(b => b.label).join('、') : '') : '') + '</span>' : '') +
        '</button><button type="button" class="lm-preview-btn" data-preview="' + L.id + '" aria-label="预览 ' + L.id + ' ' + L.name + '">行动预览</button></div>';
    }
    html += '</div>';
  }
  html += '<div class="lm-empty" hidden><b>没有符合条件的行动</b><p>试试其他地点、章节或任务状态，或清空筛选条件。</p><button type="button" class="lm-empty-clear">显示全部任务</button></div></div>' +
    '<aside class="lm-preview" aria-label="行动预览"></aside></div>' +
    '<div class="lm-endless-wrap">' +
    '<button class="lm-endless-btn" >' +
    '<span class="leb-tag">SPECIAL OP</span>' +
    '<div class="leb-main"><b>战区无尽生存 · ENDLESS DEFENSE</b><span>动态多波次主题轮换 · 清波战术空投三选一 · ' +
    (careerMods?.forbidRtb ? '铁人协议禁止返场补给' : '支持 FARP 野战补给') + endlessBestHint + '</span></div>' +
    '<span class="leb-act">出击 ➔</span></button></div>' +
    '<div class="lm-foot">上一关拿到 1 颗星即解锁下一关 · 评级达标 2 星 · 再完成附加目标 3 星</div>';
  box.innerHTML = html;
  syncStorageStatus();
  updateLauncherProgress();
  if (HOST.operationUI) HOST.operationUI.map(box, LV, progress);
  const search = box.querySelector('#lm-search');
  const status = box.querySelector('#lm-status');
  search.value = playState.query;
  status.value = playState.status;
  search.oninput = () => { playState.query = search.value; filterLevelMap(); };
  status.onchange = () => { playState.status = status.value; filterLevelMap(); };
  const clear = () => {
    playState.query = ''; playState.chapter = ''; playState.status = 'all';
    search.value = ''; status.value = 'all'; filterLevelMap(); search.focus({ preventScroll: true });
  };
  box.querySelector('.lm-clear').onclick = clear;
  box.querySelector('.lm-empty-clear').onclick = clear;
  for (const button of box.querySelectorAll('.lm-chapter')) button.onclick = () => {
    playState.chapter = button.dataset.chapter; filterLevelMap();
  };
  for (const button of box.querySelectorAll('.lm-preview-btn')) button.onclick = () => {
    playState.previewOrigin = { id: button.dataset.preview, mapScroll: box.scrollTop,
      listScroll: box.querySelector('.lm-cols').scrollTop };
    playState.preview = button.dataset.preview; renderLevelPreview();
    revealLevelPreview(box);
  };
  if (!LV.byId(playState.preview)) playState.preview = (recommendedLevel(LV, progress) || LV.list[0] || {}).id || '';
  filterLevelMap();
  renderLevelPreview();
  const btnEndless = box.querySelector('.lm-endless-btn');
  if (btnEndless) {
    btnEndless.onclick = () => {
      if (!_confirmPlayLeave(btnEndless, '开始无尽生存')) return;
      hideLevelMap();
      if (HOST.setPlayMode && S.mode !== 'mission') HOST.setPlayMode('mission');
      startMission('endless');
      // 本地修补：endless 不经 startLevel，需手动同步——否则上一战役关的
      // "下一关 X →"按钮与 playState.next 残留，局中按 N 会丢弃当前无尽局跳关
      syncPlayActions();
    };
  }
  for (const b of box.querySelectorAll('.lm-lv')) {
    b.onclick = () => {
      const id = b.dataset.level;
      const L = LV.byId(id);
      if (!L.ready) { toast(id + ' ' + L.name + ' 还在制作中'); return; }
      if (!progress.isUnlocked(id)) { toast('先在上一关拿到 1 颗星'); return; }
      if (!_confirmPlayLeave(b, '切换到 ' + L.id + ' ' + L.name)) return;
      startLevel(id);
    };
  }
  const difficultyChips = [...box.querySelectorAll('.lm-dchip')];
  for (const b of difficultyChips) {
    b.tabIndex = b.dataset.diff === curDiff ? 0 : -1;
    b.addEventListener('keydown', e => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
      const keys = arcade ? arcade.diffKeys() : difficultyChips.map(chip => chip.dataset.diff);
      if (!keys.length) return;
      const at = keys.indexOf(b.dataset.diff);
      const next = e.key === 'Home' ? keys[0] : e.key === 'End' ? keys[keys.length - 1]
        : keys[(Math.max(0, at) + (e.key === 'ArrowRight' ? 1 : -1) + keys.length) % keys.length];
      e.preventDefault(); e.stopPropagation();
      if (arcade && arcade.setDifficulty(next)) {
        renderLevelMap();
        const fresh = box.querySelector('.lm-dchip[data-diff="' + next + '"]');
        if (fresh) fresh.focus({ preventScroll: true });
      }
    });
    b.onclick = () => { if (arcade && arcade.setDifficulty(b.dataset.diff)) renderLevelMap(); };
  }
  // compact按需展开存档动作；尺寸监听只在地图打开期间连接。
  const btnManage = box.querySelector('.lm-sb-manage');
  btnManage.onclick = () => {
    playState.saveToolsOpen = !playState.saveToolsOpen;
    box.querySelector('.lm-savebar').classList.toggle('lm-savebar-expanded', playState.saveToolsOpen);
    btnManage.setAttribute('aria-expanded', String(playState.saveToolsOpen));
  };
  const btnUnlock = box.querySelector('.lm-sb-unlock');
  if (btnUnlock) {
    btnUnlock.onclick = () => {
      const now = progress.toggleAllUnlocked ? progress.toggleAllUnlocked() : false;
      toast(now ? '🔓 已开启演练特权：全部 ' + progress.totals().ready + ' 关即刻开放自由出击！' : '🔒 已恢复标准逐关解锁模式');
      renderLevelMap();
    };
  }
  const btnExport = box.querySelector('.lm-sb-export');
  if (btnExport) {
    btnExport.onclick = () => openSaveModal('export');
  }
  const btnImport = box.querySelector('.lm-sb-import');
  if (btnImport) {
    btnImport.onclick = () => openSaveModal('import');
  }
  const btnUndoImport = box.querySelector('.lm-sb-undo-import');
  if (btnUndoImport) {
    btnUndoImport.onclick = () => {
      if (progress.restoreBeforeImport && progress.restoreBeforeImport()) {
        toast('↶ 已恢复导入前的战役存档');
        renderLevelMap();
      } else toast('当前没有可撤销的存档导入');
    };
  }
  const btnReset = box.querySelector('.lm-sb-reset');
  if (btnReset) {
    btnReset.onclick = () => {
      if (confirm('确定要清空战役存档吗？\n将重置所有 ' + progress.totals().ready + ' 个关卡的通关记录、星级与最高分。')) {
        progress.reset();
        toast('已重置战役存档为初始状态');
        renderLevelMap();
      }
    };
  }
  // 飞行员战备与改装协议事件绑定
  const btnCareer = box.querySelector('#lm-career-toggle');
  if (btnCareer) {
    btnCareer.onclick = () => {
      playState.careerOpen = !playState.careerOpen;
      renderLevelMap();
    };
  }
  if (careerObj) {
    for (const ub of box.querySelectorAll('.lm-cr-btn[data-upgrade]')) {
      ub.onclick = () => {
        const res = careerObj.toggleUpgrade(ub.dataset.upgrade, tot.stars, isAllUnlocked);
        if (!res.ok) toast(res.reason);
        else toast(res.added ? '已装备改装件' : '已卸下改装件');
        renderLevelMap();
      };
    }
    for (const mb of box.querySelectorAll('.lm-cr-btn[data-mutator]')) {
      mb.onclick = () => {
        const res = careerObj.toggleMutator(mb.dataset.mutator);
        if (res.ok) toast(res.active ? '已启用战术挑战协议' : '已关闭战术挑战协议');
        renderLevelMap();
      };
    }
  }
  const c = box.querySelector('.lm-close'); if (c) c.onclick = () => hideLevelMap();
  // 地图重建保留存档展开状态；用稳定动作标识恢复演练切换前的焦点和滚动位置。
  if (focusKey) {
    const candidates = [...box.querySelectorAll('button,input,select,textarea')];
    const target = candidates.find(node => focusKey.id ? node.id === focusKey.id
      : focusKey.upgrade ? node.dataset.upgrade === focusKey.upgrade
      : focusKey.mutator ? node.dataset.mutator === focusKey.mutator
      : focusKey.level ? node.classList.contains('lm-lv') && node.dataset.level === focusKey.level
      : focusKey.preview ? node.dataset.preview === focusKey.preview
      : focusKey.diff ? node.dataset.diff === focusKey.diff
      : focusKey.chapter != null ? node.classList.contains('lm-chapter') && node.dataset.chapter === focusKey.chapter
      : focusKey.saveAction ? node.classList.contains('lm-sb-' + focusKey.saveAction)
      : node.className === focusKey.cls);
    (levelMapVisible(target) ? target : focusKey.saveAction && levelMapVisible(btnManage) ? btnManage : search).focus({ preventScroll: true });
  }
  box.scrollTop = scroll;
  box.querySelector('.lm-cols').scrollTop = listScroll;
  box.querySelector('.lm-preview').scrollTop = previewScroll;
}

function filterLevelMap() {
  const box = UI('levelmap');
  if (!box || !HOST.levels || !progress) return;
  let count = 0;
  for (const entry of box.querySelectorAll('.lm-entry')) {
    const level = HOST.levels.byId(entry.dataset.level);
    entry.hidden = !levelMatchesWorkspace(level, playState, HOST.levels, progress);
    if (!entry.hidden) count++;
  }
  for (const chapter of box.querySelectorAll('.lm-ch')) chapter.hidden = !chapter.querySelector('.lm-entry:not([hidden])');
  for (const button of box.querySelectorAll('.lm-chapter')) {
    const selected = button.dataset.chapter === String(playState.chapter);
    button.classList.toggle('on', selected); button.setAttribute('aria-pressed', String(selected));
  }
  box.querySelector('#lm-count').textContent = '显示 ' + count + ' / ' + HOST.levels.list.length + ' 个任务';
  box.querySelector('.lm-empty').hidden = count !== 0;
}
// 只响应主动预览；筛选、难度及存档重绘保持原滚动和焦点。媒体条件与产品样式单列断点一致。
function revealLevelPreview(box) {
  if (typeof matchMedia !== 'function' || !matchMedia(levelMapCompactQuery).matches) return;
  const heading = box.querySelector('.lm-preview-title');
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ block: 'start', behavior: 'auto' });
}
function returnToLevelList() {
  const box = UI('levelmap'), origin = playState.previewOrigin;
  if (!box) return;
  const source = origin && [...box.querySelectorAll('.lm-preview-btn')].find(button => button.dataset.preview === origin.id);
  const target = levelMapVisible(source) ? source : box.querySelector('#lm-search');
  if (levelMapVisible(target)) target.focus({ preventScroll: true });
  if (origin) {
    box.scrollTop = origin.mapScroll;
    box.querySelector('.lm-cols').scrollTop = origin.listScroll;
  }
  // 来源被筛掉时，回到真实可见的筛选入口，避免焦点停在屏外。
  if (!levelMapVisible(source) && target) target.scrollIntoView({ block: 'nearest', behavior: 'auto' });
}
function renderLevelPreview() {
  const box = UI('levelmap');
  const preview = box && box.querySelector('.lm-preview');
  const level = HOST.levels && HOST.levels.byId(playState.preview);
  if (!preview || !level || !progress) return;
  const record = progress.rec(level.id);
  const unlocked = progress.isUnlocked(level.id);
  const previous = HOST.levels.prevReady(level.id);
  const difficulty = arcade ? arcade.diffName(arcade.difficulty) : '标准';
  const timeout = level.timeout * (arcade ? arcade.timeoutMul({ difficulty: arcade.difficulty }) : 1);
  preview.replaceChildren();
  preview.appendChild(_playNode('div', 'operation-kicker', '行动预览 / ' + level.id));
  preview.appendChild(_playNode('h2', 'lm-preview-title', level.name));
  const intelSrc = ({ '3-2': '3-1', '5-5': '5-4' })[level.id];
  const campaignIntel = intelSrc && unlocked && progress.campaignIntel
    ? progress.campaignIntel(intelSrc) : undefined;
  if (HOST.operationUI && HOST.operationUI.preview) HOST.operationUI.preview(preview, level, record, campaignIntel);
  preview.appendChild(_playNode('p', 'lm-preview-mech', level.mech + ' · ' + difficulty + (timeout ? ' · 时限 ' + fmtMissionTime(timeout) : '')));
  const objectives = _playNode('ul', 'lm-preview-objectives');
  for (const objective of level.objectives || []) objectives.appendChild(_playNode('li', '', objective.label));
  preview.appendChild(objectives);
  preview.appendChild(_playNode('p', 'lm-preview-unlock', !level.ready ? '任务制作中' : unlocked ? '已解锁 · 可准备出击'
    : '解锁条件：' + (previous ? previous.id + ' ' + previous.name + ' 获得至少 1 颗星' : '完成前置任务')));
  preview.appendChild(_playNode('p', 'lm-preview-best', record.clears > 0 ? '已通关 ' + record.clears + ' 次 · ' + _starStr(record.stars)
    + ' · 最高 ' + record.bestScore + ' · 最佳 ' + (record.bestGrade || '—') : '尚无通关战果'));
  if (level.stars) preview.appendChild(_playNode('p', 'lm-preview-stars', '三星条件：' + level.stars.three + ' 级'
    + (level.bonus && level.bonus.length ? '；' + level.bonus.map(item => item.label).join('；') : '')));
  const start = _playNode('button', 'lm-preview-start', unlocked ? '准备 ' + level.id + ' · ' + level.name : '任务尚未解锁');
  start.type = 'button'; start.disabled = !unlocked || !level.ready;
  start.onclick = () => { if (_confirmPlayLeave(start, '切换到 ' + level.id + ' ' + level.name)) startLevel(level.id); };
  preview.appendChild(start);
  const back = _playNode('button', 'lm-preview-back', '返回任务列表');
  back.type = 'button'; back.onclick = returnToLevelList; preview.appendChild(back);
  for (const button of box.querySelectorAll('.lm-preview-btn')) button.setAttribute('aria-pressed', String(button.dataset.preview === level.id));
}

function showLevelMap() {
  const box = UI('levelmap');
  if (!box) return;
  if (HOST.releaseGameplayInput) HOST.releaseGameplayInput();
  if (HOST.operationUI) HOST.operationUI.clear();
  renderLevelMap();
  box.classList.add('show');
  document.body.classList.add('lm-open');
  playState.mapOpen = true;
  if (!levelMapMedia && typeof matchMedia === 'function') {
    levelMapMedia = matchMedia(levelMapCompactQuery);
    levelMapMedia.addEventListener('change', syncLevelMapMedia);
  }
  const f = box.querySelector('.lm-lv:not(.locked):not(.wip)');
  if (HOST.dialogs) HOST.dialogs.open(box, { initialFocus: box.querySelector('#lm-search') || f,
    returnFocus: UI('btn-pause') || UI('btn-levelmap'), onClose: () => hideLevelMap(true) });
  else if (f) f.focus({ preventScroll: true });
  if (HOST.uiSession) HOST.uiSession.sync();
}
function hideLevelMap(fromDialog) {
  const box = UI('levelmap');
  if (box) box.classList.remove('show');
  document.body.classList.remove('lm-open');
  playState.mapOpen = false;
  if (levelMapMedia) levelMapMedia.removeEventListener('change', syncLevelMapMedia);
  levelMapMedia = null;
  playState.previewOrigin = null;
  if (box && HOST.dialogs && !fromDialog) HOST.dialogs.close(box);
  if (HOST.uiSession) HOST.uiSession.sync();
}

// 任务进行中从地图切关/开无尽前先二次确认（复用暂停菜单的 HOST.uiSession.confirmLeave 两段式）。
// 非进行中（简报/已结算/无任务）直接放行；无 uiSession 时也放行。
function _confirmPlayLeave(btn, label) {
  if (!HOST.uiSession || typeof HOST.uiSession.confirmLeave !== 'function') return true;
  return HOST.uiSession.confirmLeave(btn, label);
}

// 关卡入口：场景 → 玩法模式 → startMission(variant, null, id)
function startLevel(id) {
  const L = HOST.levels && HOST.levels.byId(id);
  if (!L || !L.ready || !progress || !progress.isUnlocked(id)) return false;
  hideLevelMap();
  playState.lastLevel = id;
  if (HOST.setPlayMode && S.mode !== 'mission') HOST.setPlayMode('mission');
  startMission(L.variant, null, id);
  // 简报由startMission中的renderBriefing统一呈现，避免重复重建故事节点。
  syncPlayActions();
  toast(L.id + ' ' + L.name + '——按 T 起飞出发');
  if (HOST.showKeycard) HOST.showKeycard(id);   // 第二轮 A：第一次进关卡弹按键图 + 一句话目标（73-keycard）
  try { history.replaceState(null, '', location.pathname + location.search + '#play/' + id); } catch (e) {}
  return true;
}

// 面板按钮区（游戏模式专属）：关卡地图 / 下一关
function syncPlayActions() {
  const nx = UI('btn-next-level');
  if (!nx) return;
  const m = S._mission;
  const r = progress && progress.last;
  const show = !!(m && m.phase === 'done' && m.levelId && r && r.id === m.levelId && r.next && progress.isUnlocked(r.next));
  nx.style.display = show ? '' : 'none';
  if (show) nx.textContent = '下一关 ' + r.next + ' →';
  syncResultActions(show ? r.next : '');
}

// 结算卡内的操作条（2026-10-14 用户反馈：右侧面板收起时找不到“下一关”）
// 关卡局结束（完成/失败）后在 #mission-body 末尾放：下一关(N) / 重玩 / 战役地图
function syncResultActions(next) {
  const body = UI('mission-body');
  if (!body) return;
  const old = body.querySelector('.mact');
  if (old) old.remove();
  const m = S._mission;
  // 无尽局的操作条由 70-mission 的失败结算写入（再战无尽 / 战役地图），这里不重复建条
  if (!m || !m.levelId || m.variant === 'endless' || (m.phase !== 'done' && m.phase !== 'failed')) { playState.next = ''; return; }
  playState.next = next || '';
  const bar = document.createElement('div');
  bar.className = 'mact';
  const mk = (id, txt, fn, primary) => {
    const b = document.createElement('button');
    b.className = 'chip' + (primary ? ' on mission-primary' : '');
    b.id = id; b.type = 'button';
    b.textContent = txt;
    b.onclick = (e) => { e.stopPropagation(); fn(); };
    bar.appendChild(b);
  };
  if (next) mk('res-next', '下一关 ' + next + ' → (N)', () => startLevel(next), true);
  mk('res-retry', '重玩本关', () => startLevel(m.levelId), !next);
  mk('res-map', '战役地图', () => showLevelMap(), false);
  body.appendChild(bar);
}
HOST.onLevelResult = () => syncPlayActions();

function bindPlayUI() {
  const lm = UI('btn-levelmap');
  if (lm) lm.onclick = () => showLevelMap();
  // 简报阶段的「返回战役地图」：无战果可丢，直接回地图；仅真实 play 流程显示
  const mm = UI('btn-mission-map');
  if (mm) mm.onclick = () => { const m = S._mission; if (m && m.phase === 'briefing') showLevelMap(); };
  const nx = UI('btn-next-level');
  // 本地修补：任务进行中（briefing/active）禁止跳关——防止过期 playState.next
  // 在重打本关/无尽局中被 N 键或顶栏按钮触发，无声丢弃当前局
  const _missionBusy = () => { const m = S._mission; return !!(m && (m.phase === 'briefing' || m.phase === 'active')); };
  if (nx) nx.onclick = () => { if (_missionBusy()) return; const r = progress && progress.last; if (r && r.next) startLevel(r.next); };
  addEventListener('keydown', e => {
    const target = e.target;
    const editing = target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
    // 文本编辑与原生控件的键盘行为必须先到达目标，再在气泡阶段拦住驾驶逻辑。
    if (editing) return;
    // N：结算后直接进入下一关（仅当下一关已解锁且结算卡显示了按钮）
    if (!playState.mapOpen && (e.key === 'n' || e.key === 'N') && playState.next && !_missionBusy()
      && HOST.appMode && HOST.appMode.mode === 'play' && S._mission && S._mission.phase === 'done'
      && !HOST.isKeyboardInputBlocked(e) && !(HOST.dialogs && HOST.dialogs.top())) {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      e.preventDefault(); e.stopImmediatePropagation();
      startLevel(playState.next);
      return;
    }
    const sm = UI('save-modal');
    if (sm && sm.style.display && sm.style.display !== 'none') {
      if (e.key === 'Escape' && !HOST.dialogs) { e.preventDefault(); e.stopImmediatePropagation(); closeSaveModal(); return; }
      if (HOST.dialogs && (e.key === 'Escape' || e.key === 'Tab')) return;
      e.stopImmediatePropagation();
      return;
    }
    if (!playState.mapOpen) return;
    if (e.key === 'Escape' && !HOST.dialogs) { e.stopImmediatePropagation(); hideLevelMap(); }
    // 地图打开时吞掉驾驶/开火/机位键（按钮自身的回车/空格激活不受影响：未 preventDefault）
    else if (e.key === ' ' || /^[-=a-z0-9]$/i.test(e.key)) e.stopImmediatePropagation();
  }, true);
  for (const element of [UI('levelmap'), UI('save-modal')]) if (element) {
    for (const event of ['keydown', 'keyup']) element.addEventListener(event, e => {
      if (e.key !== 'Escape' && e.key !== 'Tab') e.stopPropagation();
    });
  }
}
