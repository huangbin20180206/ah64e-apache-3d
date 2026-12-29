// ============================================================
// 70-mission.js — 任务系统：变体/难度/战役 chip、简报、面板、结算、训练引导
// ============================================================
// 2026-10-12 自 70-app.js 拆出（纯搬移 + 帧逻辑提成具名函数，行为不变）。
// 同前缀 70-* 文件在拓扑检查里同级（互引不算反向引用），拼接顺序按文件名。

// ---------- 任务面板（P2-2：简报→实时战况→结算；P6 统一任务状态机） ----------
// S._mission 唯一任务状态源：phase=briefing|active|done|failed；done 保留（兼容
// 既有断言）；frozen 冻结结算面板（后续时间/切场不漂移）；failedReason 记失败原因。
// 所有进度/统计从 targets/rig 状态源实时推导，不落 DOM 反推。
function fmtMissionTime(t) {
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  return m + ':' + String(s).padStart(2, '0');
}
// v8-g3：倒计时向上取整——向下取整会在判负前近 1 秒就显示 0:00（剩 0.9s 显示 0:01）
function fmtMissionLeft(t) {
  return fmtMissionTime(Math.ceil(Math.max(0, Number.isFinite(t) ? t : 0)));
}
// opt1：曲线数值只在 90-campaign GRADE_BASE 一处（经宿主槽读取，守拓扑：低编号不直接引用 90）
function missionRating(elapsed, acc) {
  return HOST.baseGrade ? HOST.baseGrade(elapsed, acc) : 'C';
}
function missionScoredTime(m, elapsed) {
  const d = m && m.deployment;
  return Math.max(0, elapsed - (d && !d.training ? d.ratingAllowance || 0 : 0));
}
function missionDisplayName(m, variant) {
  return m && m.deployment && m.variant === 'finale' ? '区域总部 · 三阶段突袭' : variant.name;
}
// 注：原 `const MISSION_TIMEOUT = 360` 已删除（审核 2026-10-25）——全库零引用，
// 实际超时走 MISSION_VARIANTS[].timeout 与关卡表 layout/关卡级 timeout。
// 留着会让人误以为改这里能调超时。
// Phase 11 C1/C2：任务挑战变体——统一状态机 S._mission 上的 variant 标记，
// 不新建第二套状态机/评级系统（missionRating() 全变体共用一条曲线）。
// 各变体只改：简报文案、弹药初始、时限、完成条件四件事。
const MISSION_VARIANTS = {
  standard:     { name: '标准任务', timeout: 360, goal: '摧毁全部 10 个目标' },
  timed_rescue: { name: '限时救援', timeout: 240, goal: '摧毁全部目标 + 至少完成 1 次救援' },
  limited_ammo: { name: '受限弹药', timeout: 360, goal: '弹药减半下摧毁全部目标' },
  // Phase 24：SEAD 变体——完成条件在标准全歼之上追加「摧毁雷达站+防空发射车」。
  // 不计入 all_variants（MISSION_VARIANT_KEYS 保持 3 核心，既有「全能」成就语义不变）。
  sead_strike:  { name: '压制防空', timeout: 360, goal: '摧毁敌雷达站+防空发射车（SEAD）并清剿全部地面目标' },
  // C005：制空作战——胜利条件与地面目标**完全无关**（击落全部来袭敌机），故其
  // 完成判定不挂在 aliveCount===0 上，而是 loop 内的独立并列判定（见下方注释）。
  // 同样不计入 all_variants（MISSION_VARIANT_KEYS 保持 3 核心，仿 SEAD 先例）。
  air_superiority: { name: '制空作战', timeout: 300, goal: '击落全部来袭敌机' },
  // 玩法批 C（2026-10-12）：城镇突击——基地北侧小城镇（10 栋可炸塌建筑 + 5 辆楼后伏兵）。
  // 完成条件仍是 aliveCount===0（伏兵挂进同一 targets 数组），不计入 all_variants。
  urban_strike: { name: '城镇突击', timeout: 420, goal: '摧毁基地 10 个目标 + 城镇 5 辆伏兵（楼后伏兵会探头开火，楼可炸塌）' },
  // 玩法批 D（2026-10-12）：峡谷突防——从峡谷南端出发贴谷底飞，崖顶雷达盯着高于
  // 崖顶的直升机。完成条件仍是 aliveCount===0（峡谷伏兵挂进同一 targets 数组），不计入 all_variants。
  canyon_run: { name: '峡谷突防', timeout: 480, goal: '摧毁峡谷 6 辆伏兵 + 基地 10 个目标（高于崖顶会被雷达锁定）' },
  // P3（2026-10-13）：训练营 4 关。train=true：靶场不还击（targets.passive）、不放敌机、
  // 起飞即开始计时；bench = targets.applyTraining 的布场方式。旧版 chips 不列出它们
  //（只从游戏模式关卡表进入），all_variants 成就不计。
  // P3（2026-10-13）：终关 4-3 三阶段——①致盲（雷达+防空车）②清场（地面全歼+击退升空拦截的敌机）
  // ③救出被俘飞行员送回停机坪。noAirStart：开局不放敌机（阶段二才升空）；par：评级用时折算系数
  finale: { name: '终关 · 斩首', timeout: 720, noAirStart: true, levelOnly: true, par: 2.6,
    goal: '三阶段：致盲防空 → 清剿基地并击退拦截敌机 → 救出被俘飞行员' },
  train_flight:   { name: '首飞训练', timeout: 600, train: true, bench: 'none', noCombat: true,
    goal: '穿过 3 个航点圈 → 在悬停区稳住 10 秒 → 回停机坪降落' },
  train_weapons:  { name: '武器训练', timeout: 600, train: true, bench: 'static6',
    goal: '用机炮和火箭摧毁 6 个静止靶（靶场不还击）' },
  train_hellfire: { name: '地狱火训练', timeout: 300, train: true, bench: 'tanks3',
    goal: '锁定并摧毁 3 辆移动中的坦克' },
  train_rescue:   { name: '救援训练', timeout: 300, train: true, bench: 'none', noCombat: true,
    goal: '找到幸存者，悬停放下绞车救起，送回停机坪' },
};
// 战区无尽生存（方案 B）：多波次动态防御 + FARP 野战补给（属性挂载保持正则匹配纯净）
MISSION_VARIANTS.endless = {
  name: '无尽生存', timeout: 99999, endless: true, par: 1.0,
  goal: '动态波次防御 · 击退多波海陆空进犯部队（支持停机坪/FARP野战补给）',
};
// Sprint 6 三大新任务玩法元数据（状态机在 10-tactical.js；这里只挂属性与文案）
MISSION_VARIANTS.convoy_escort = {
  name: '车队护航', timeout: 420,
  goal: '护送友军车队抵达终点（沿途伏兵存活会持续消耗车队完好度；完好度归零即失败）',
};
MISSION_VARIANTS.multi_rescue = {
  name: '多人质撤离', timeout: 420,
  goal: '依次找到并绞车救起 3 名人质，全部送抵停机坪',
};
MISSION_VARIANTS.low_radar_run = {
  name: '低空盲区突防', timeout: 420, noAirStart: true, noAir: true,
  goal: '保持离地 ≤ 18 米穿过雷达覆盖圈抵达终点（高于盲区累积暴露，暴露满即被击落）',
};
// C005 制空作战：波次耐力战（每波 2 架并发 × 3 波 = 总 6 击落）。
// 复用 87 既有 2 单元（ENEMYCFG.N=2 是编队结构，不许改），当前波被打光且未满
// AIRSUP_KILLS 时再调一次 spawn 开下一波——零结构改动、不新增单元。
const AIRSUP_KILLS = 6;
const AIRSUP_WAVES = 3;
// 当前波是否已被"打光"：两架都 phase==='down'（被击落）。
// **撤离退场不算打光**——老黄 2026-09-20 拍板"退场就退场吧，不要再回来了，正常
// 游戏逻辑"：withdraw 出界的敌机（on=false，phase 仍为 'withdraw'）永久退场，
// 不得以"满血新波"的形式回来（否则逃逸等于白逃）。代价：逃逸过多则本局凑不满
// 6 击落，按正常逻辑超时判负；逃机在出界前仍可被追击击落（玩家须咬住）。
// 读注入的 enemyAir 引用（拓扑：70 低编号不得静态引用 87），不反向 import。
function _airWaveCleared(countWithdrawn) {
  if (!enemyAir || !enemyAir.units || !enemyAir.units.length) return false;
  return enemyAir.units.every(u => u.phase === 'down' || (countWithdrawn && !u.on));
}
// 制空作战续波锚点 = 与首波同一锚点（startMission 时快照靶场 baseCenter，
// 靶场重建也不漂移）。无尽模式推后至 z=80（约 180~235m 外空域，巡逻南缘恰入索敌视距），留出从容起飞接敌距离。
function _airSupAnchor() {
  const m = S._mission;
  if (m && m.variant === 'endless') return { x: 0, z: 80 };
  if (m && m._airAnchor) return m._airAnchor;
  if (targets && targets.baseCenter) return targets.baseCenter;
  return { x: BASE_C.x, z: BASE_C.z };
}
// Phase 24：SEAD 变体目标达成判定——雷达与防空发射车均已摧毁（读 81 的 state()
// 公开遥测，不反向引用 81 内部；无叙事层时不阻塞完成）。函数声明会提升，供上方
// loop 完成判定调用。
// P3 终关：阶段推进（只进不退）。1 致盲 → 2 清场（进入时敌机升空）→ 3 救援（进入时
// 被俘飞行员出现在基地西侧）→ 4 完成。阶段 1-2 期间救援目标隐藏且不可作业（rescue.ok=false）。
const FINALE_POW = { x: -14, z: BASE_C.z + 8 };   // 基地西北侧（BASE_C 相对，旧绝对值 (-14,50)=BC+8）
function _placeRescue(x, z) {
  if (!rescue) return;
  const y = HOST.groundHeightAt ? HOST.groundHeightAt(x, z) : 0;
  rescue._home = { x, y, z };
  rescue.g.position.set(x, y, z);
  rescue.smoke.position.set(x, y + 2.4, z);
  rescue.beacon.position.set(x + 0.45, y + 0.07, z + 0.3);   // 与 48-rescue 一致：频闪灯在人身旁
}
// P3c：雷达联动防空——雷达活着时基地火力更密，致盲后明显稀疏（3-1）
function _tickLevelThreat() {
  const m = S._mission;
  const LVd = m && m.levelId && HOST.levels ? HOST.levels.byId(m.levelId) : null;
  if (!LVd || !LVd.layout || !targets) return;
  if (LVd.layout.radarFlak) targets.aaRateMul = (narrative && narrative.radarAlive()) ? 1.45 : 0.6;
}
function _tickFinale() {
  const m = S._mission;
  if (!m._fin) m._fin = 1;
  if (rescue && m._fin < 3 && rescue.state === 'idle') {
    rescue.ok = false;
    rescue.g.visible = rescue.smoke.visible = rescue.beacon.visible = false;
  }
  if (m._fin === 1 && _seadObjectiveDone()) {
    m._fin = 2;
    if (enemyAir) { enemyAir.spawn(_airSupAnchor()); m._finAir = true; }
    toast('阶段一完成：防空已致盲——敌机升空拦截！击退敌机并清剿基地');
    if (betty) betty.warn('BANDITS', 3);
    if (music) music.brass();
  } else if (m._fin === 2 && targets.aliveCount === 0 &&
             (!enemyAir || !m._finAir || enemyAir.units.every(u => !u.on))) {
    m._fin = 3;
    if (rescue) {
      const offset = m.deployment ? m.deployment.offset : { x: 0, z: 0 };
      rescue.resetRound(m.deployment ? m.deployment.terrain : 'desert');
      _placeRescue(FINALE_POW.x + offset.x, FINALE_POW.z + offset.z);
    }
    toast('阶段二完成：基地已肃清——被俘飞行员在基地西侧（看烟柱），救出并送回停机坪');
    if (music) music.brass();
  } else if (m._fin === 3 && rescue && rescue.state === 'delivered') {
    m._fin = 4;
  }
}
function _seadObjectiveDone() {
  if (!narrative) return true;
  const st = narrative.state();
  const sam = st.strikes.find(s => s.key === 'sam');
  return !st.radarAlive && !!sam && !sam.alive;
}
// 战役情报只采信实际观察到的 SEAD 设施状态；兼容结算回退不能伪造成功情报。
function missionContinuityResult(m) {
  if (!m || (m.levelId !== '3-1' && m.levelId !== '5-4') || m.variant !== 'sead_strike' || !narrative || typeof narrative.state !== 'function') return null;
  let state;
  try { state = narrative.state(); } catch (e) { return null; }
  const strikes = state && Array.isArray(state.strikes) ? state.strikes : [];
  const sam = strikes.find(item => item && item.key === 'sam');
  return state && state.radarAlive === false && sam && sam.alive === false
    ? { version: 1, radarSuppressed: true } : null;
}
// 结算面板「已解锁」提示：列出本次记档新解锁的全部关卡（92-progress record 的 unlocked）；
// 旧结果对象没有 unlocked 时退回 unlockedNext/next。返回 HTML 片段，无新解锁返回空串。
function missionUnlockHint(r) {
  if (!r) return '';
  const ids = Array.isArray(r.unlocked) ? r.unlocked.slice()
    : (r.unlockedNext && r.next ? [r.next] : []);
  const names = [];
  for (const id of ids) {
    const L = HOST.levels && HOST.levels.byId ? HOST.levels.byId(id) : null;
    names.push(L ? id + ' ' + L.name : id);
  }
  return names.length ? '<div class="mhint">已解锁 ' + names.join('、') + '</div>' : '';
}
function missionVariant() {
  const m = S._mission;
  return (m && MISSION_VARIANTS[m.variant]) ? MISSION_VARIANTS[m.variant] : MISSION_VARIANTS.standard;
}
function missionTimeout() {
  // Phase 18：变体时限 × 难度时限系数（standard ×1 原值不变；rookie 宽、veteran 紧）。
  // 系数读任务快照 m.difficulty（startMission 时冻结，任务中/结算后不随面板切换）；
  // 快照缺失时回退当前选定难度（coeffs() 内部处理）。
  const mul = arcade ? arcade.timeoutMul(S._mission) : 1;
  const level = _missionLevel();
  return (level && level.timeout ? level.timeout : missionVariant().timeout) * mul;
}

// Phase 11 T1/T3：训练分步引导（S._train 1..5，0=关）。步骤表 = 提示文案，
// 完成判定全部复用 __dbg 既有状态源（S.running/S.spin/FLY.state/rig.gunAmmo/
// rescue.state），提示走既有 toast 通道（HOST.toast），不新建浮层。
const TRAIN_STEPS = [
  '按 空格 启动旋翼',
  '按 T 起飞至悬停',
  '按 C 进座舱观察（或拖拽画面环绕）',
  '按住 G 机炮射击（或鼠标左键）',
  '切到草地/沙漠场地，飞近幸存者按 K 放绞车',
];
const TRAIN_NUM = '①②③④⑤';
// T4：prefers-reduced-motion 时训练提示停留 8s（正常 4s）；判定推进不受影响
function trainToastMs() {
  let reduce = false;
  try { reduce = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  return reduce ? 8000 : 4000;
}
function trainAdvance() {
  S._train++;
  if (S._train === 4) S._trainGun0 = rig ? rig.gunAmmo : 0;   // ④ 弹药基准=进入该步时快照
  toast('训练 ' + TRAIN_NUM[S._train - 1] + '/⑤ ' + (HOST.keyBindings ? HOST.keyBindings.formatHint(TRAIN_STEPS[S._train - 1]) : TRAIN_STEPS[S._train - 1]), trainToastMs());
}
function trainFinish() {
  S._train = 0;
  S._trainFp = S._trainOrbit = S._trainRescue = false;
  try { localStorage.setItem('ah64_train', '5'); } catch (e) {}   // T5：记录已完成（可重入时提示"重新训练"）
  toast('训练完成——可切到任务模式挑战实战', trainToastMs());
}
function showMissionBriefing() {
  const mp = UI('mission');
  // 新简报开始前结束战报阅读，并清除上一局结果状态。
  if (HOST.readingHint) HOST.readingHint.stop('result');
  mp.classList.remove('result'); mp.classList.remove('active'); if (mp.dataset) mp.dataset.view = 'briefing';
  // Phase 11 C1：简报阶段允许交互（变体 chip 选择），其余阶段保持
  // pointer-events:none（P4-B 纯只读展示契约——既有断言按非简报态读取不变）
  mp.classList.add('briefing'); mp.classList.remove('fin');
  renderCampaignChips();
  renderVariantChips();
  renderDiffChips();
  renderBriefing();
  mp.classList.add('show');
}
// Phase 20-D：战役关卡 chips（旧战役 6 关解锁链，见 90-campaign CAMPAIGN_LEVELS；动态渲染照 renderVariantChips
// 先例自补可访问性——enhanceA11y 静态扫描覆盖不到动态 DOM）。选中关卡经
// startCampaign 快照难度进入对应变体；锁定关卡 disabled+锁标（前关达 B 解锁）。
function renderCampaignChips() {
  const row = UI('mission-campaign'); if (!row) return;
  if (!campaign) { row.innerHTML = ''; return; }
  const cur = S._mission && S._mission.levelIdx != null ? S._mission.levelIdx : -1;
  row.innerHTML = '';
  const openIndexes = campaign.levels.map((level, index) => campaign.canPlay(index) ? index : -1).filter(index => index >= 0);
  const selected = openIndexes.includes(cur) ? cur : (openIndexes[0] ?? -1);
  const moveRadio = (index, event) => {
    if (!openIndexes.length) return;
    const current = Number(index);
    const at = openIndexes.indexOf(current);
    let next;
    if (event.key === 'Home') next = openIndexes[0];
    else if (event.key === 'End') next = openIndexes[openIndexes.length - 1];
    else {
      const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
      next = openIndexes[(Math.max(0, at) + delta + openIndexes.length) % openIndexes.length];
    }
    event.preventDefault(); event.stopPropagation();
    startCampaign(next);
    const target = [...row.children].find(chip => Number(chip.dataset.campaign) === next);
    if (target) target.focus({ preventScroll: true });
  };
  campaign.levels.forEach((L, i) => {
    const c = document.createElement('div');
    const open = campaign.canPlay(i);
    c.className = 'chip' + (i === selected ? ' on' : '') + (open ? '' : ' locked');
    c.dataset.campaign = i;
    c.setAttribute('role', 'radio');
    c.setAttribute('aria-checked', i === selected ? 'true' : 'false');
    c.setAttribute('aria-disabled', open ? 'false' : 'true');
    c.setAttribute('aria-label', (open ? '战役关卡：' : '未解锁关卡：') + L.name);
    c.textContent = (open ? '' : '🔒') + L.name.split(' · ')[0];
    c.tabIndex = open && i === selected ? 0 : -1;
    if (open) {
      c.addEventListener('keydown', e => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown'
          || e.key === 'Home' || e.key === 'End') { moveRadio(i, e); return; }
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault(); e.stopPropagation();
        c.click();
      });
      c.onclick = () => startCampaign(i);
    }
    row.appendChild(c);
  });
}
// 变体 chip（role=radio 组，radiogroup 语义 + 方向键切换在 72-uibind 处理；
// 动态渲染的 chip 不在 enhanceA11y 静态扫描范围，这里补全可访问性属性：
// aria-pressed 满足 X4 断言、tabindex/Enter/空格键盘激活满足纯键盘可达）
function renderVariantChips() {
  const row = UI('mission-variants'); if (!row) return;
  const cur = (S._mission && S._mission.variant) || 'standard';
  row.innerHTML = '';
  for (const k of Object.keys(MISSION_VARIANTS)) {
    if (MISSION_VARIANTS[k].train || MISSION_VARIANTS[k].levelOnly) continue;     // P3：训练关/终关只从关卡表进入
    const c = document.createElement('div');
    c.className = 'chip' + (k === cur ? ' on' : '');
    c.dataset.variant = k;
    c.setAttribute('role', 'radio');
    c.setAttribute('aria-checked', k === cur ? 'true' : 'false');
    c.setAttribute('aria-pressed', k === cur ? 'true' : 'false');
    c.setAttribute('aria-label', '任务变体：' + MISSION_VARIANTS[k].name);
    c.textContent = MISSION_VARIANTS[k].name;
    c.tabIndex = 0;
    c.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault(); e.stopPropagation();
      c.click();
    });
    c.onclick = () => setMissionVariant(k);
    row.appendChild(c);
  }
}
// 选中变体：标记 S._mission.variant + 应用弹药 + 重绘 chips/简报（唯一入口）
function setMissionVariant(k) {
  const m = S._mission;
  if (!m || !MISSION_VARIANTS[k] || m.phase !== 'briefing' || m.frozen) return;
  m.variant = k;
  // Sprint 6：切换变体时重建/清除新玩法状态机
  if (typeof HOST !== 'undefined' && typeof HOST.makeTactical === 'function'
      && (k === 'convoy_escort' || k === 'multi_rescue' || k === 'low_radar_run')) {
    const tacticalLevel = _missionLevel();
    tactFx = HOST.makeTactical(k, { offset: m.deployment ? m.deployment.offset : null,
      tactical: tacticalLevel && tacticalLevel.layout && tacticalLevel.layout.tactical });
    m._tact = tactFx;
    if (k === 'multi_rescue' && rescue && m._tact.currentHostage()) {
      const h0 = m._tact.currentHostage(); _placeRescue(h0.x, h0.z);
    }
  } else { m._tact = null; tactFx = null; }
  const VT = MISSION_VARIANTS[k];
  const hasProg = typeof progress !== 'undefined' && progress;
  const careerStars = hasProg ? hasProg.totals().stars : 0;
  const careerAllUnl = !!(hasProg && hasProg.isAllUnlocked && hasProg.isAllUnlocked());
  m._careerMods = HOST.career && HOST.career.activeModifiers
    ? HOST.career.activeModifiers(careerStars, careerAllUnl, !!VT.train) : null;
  if (samwar && samwar.setCareerMods) samwar.setCareerMods(m._careerMods);
  if (damageSys && damageSys.setCareerMods) damageSys.setCareerMods(m._careerMods);
  _applyMissionTheme(m);
  if (VT && VT.train && targets) targets.applyTraining(VT.bench);
  else if (targets && !m.levelId) targets.reset();
  if (typeof kamikaze !== 'undefined' && kamikaze && !m.levelId) kamikaze.reset();   // v5-drone：自由局切变体不留无人机
  if (enemyAir && targets && targets.baseCenter) {
    if (VT && (VT.train || VT.noAirStart)) {
      enemyAir.reset();
    } else {
      m._airAnchor = k === 'endless' ? { x: 0, z: 80 } : { x: targets.baseCenter.x, z: targets.baseCenter.z };
      enemyAir.spawn(m._airAnchor);
    }
  }
  applyVariantAmmo();
  renderVariantChips();
  renderBriefing();
  toast('任务变体：' + MISSION_VARIANTS[k].name);
}
// Phase 18：难度 chip（仅简报阶段可选；与变体 chip 同渲染/同数据源模式）。
// 难度存 arcade.difficulty，startMission 快照进 S._mission.difficulty 冻结本局；
// 非简报阶段点击 = 选择"下一局生效"（面板 briefing 态 class 已 gate pointer-events）
function renderDiffChips(focusDiff) {
  const row = UI('mission-difficulties'); if (!row) return;
  if (!arcade) return;                  // 工厂槽未就绪（finish 前）不渲染
  const cur = arcade.difficulty || 'standard';
  const hadFocus = document.activeElement && row.contains(document.activeElement);
  const restore = hadFocus && (focusDiff || document.activeElement.dataset.diff);
  const keys = arcade.diffKeys();
  row.innerHTML = '';
  for (const k of keys) {
    const c = document.createElement('button');
    c.type = 'button';
    c.className = 'chip' + (k === cur ? ' on' : '');
    c.dataset.diff = k;
    c.setAttribute('role', 'radio');
    c.setAttribute('aria-checked', k === cur ? 'true' : 'false');
    c.setAttribute('aria-pressed', k === cur ? 'true' : 'false');
    c.setAttribute('aria-label', '难度：' + arcade.diffName(k));
    c.textContent = arcade.diffName(k);
    c.tabIndex = 0;
    c.addEventListener('keydown', e => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault(); e.stopPropagation();
        const next = (keys.indexOf(k) + (e.key === 'ArrowRight' ? 1 : -1) + keys.length) % keys.length;
        setMissionDifficulty(keys[next]);
        return;
      }
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault(); e.stopPropagation();
      c.click();
    });
    c.onclick = () => setMissionDifficulty(k);
    row.appendChild(c);
  }
  if (restore) {
    const next = [...row.children].find(chip => chip.dataset.diff === restore);
    if (next) next.focus({ preventScroll: true });
  }
}
function setMissionDifficulty(k) {
  if (!arcade || !arcade.setDifficulty(k)) return;
  const m = S._mission;
  if (m && m.phase === 'briefing' && !m.frozen) m.difficulty = k;   // 简报中即时快照本局
  renderDiffChips(k);
  toast('难度：' + arcade.diffName(k) + (m && m.phase === 'briefing' ? '（本局生效）' : '（下一局生效）'));
}
// 受限弹药：机炮/火箭减半（地狱火不变）。先恢复满弹再按变体减半——
// 重试/切回标准不会把弹药越减越少（startMission 也会先恢复满弹再应用）。
// 审核 2026-10-25 修复：旧实现只写 rig.hfAmmo = 8，不动挂架节点与 launched 集合。
// 而 launchHf() 挑选条件是 `o.visible && !this.launched.has(o)`——8 发打完后挂架全部
// invisible 且全在 launched 里，于是新任务 HUD 显示 8 发、按 F 却永远失败并提示
// "地狱火已打完或未挂载"（提示本身也是错的）。修法：改走 rig.reload() 通道，
// 它会清 launched 并恢复挂架可见性。
// 挂载与否应尊重用户手动取消勾选"AGM-114 地狱火 ×8"（apache.setWeapons 把挂架置
// invisible）——不应被强行挂回。
// 【历史方案，已废弃，勿据此类推】曾按"挂架里有节点 visible 且不在 launched 中"
// 判断是否挂载：该判据与 294-298 行的现行实现矛盾，且在 8 发全打光后恒为 false
// （Hark 305dc4f 实测：第二局显示 8 发却打不出去）。现行唯一判据 = 面板勾选
// chk-hellfire（与 V 键/装填按钮/武备面板四路同源），见函数内注释。
function weaponReloadHint() {
  const m = S._mission;
  if (m?._careerMods?.forbidRtb) return '铁人协议禁止返场补给';
  if (m) return m.variant === 'limited_ammo'
    ? '受限弹药任务禁止补弹，请谨慎分配现有弹药'
    : `请返回 FARP 停机坪低空稳定悬停 ${Math.round(30 * (m._careerMods?.rtbTimeMul || 1)) / 10} 秒补给`;
  return '按 ' + (HOST.keyBindings ? HOST.keyBindings.display('reload') : 'V') + ' 装填';
}
function requestWeaponReload() {
  if (!rig) return false;
  if (S._mission) { toast('任务中不可手动装填——' + weaponReloadHint()); return false; }
  const ck = UI('chk-hellfire');
  rig.reload(ck ? ck.checked : true);
  toast('弹药已装填');
  return true;
}
HOST.requestWeaponReload = requestWeaponReload;
HOST.weaponReloadHint = weaponReloadHint;
// 发射事件独立于库存：返场补给只恢复库存，不能擦除本局射击记录。
function recordMissionShot(weapon) {
  const m = S._mission, pow = { gun: 1, rk: 2, hf: 3 }[weapon];
  if (!m || m.phase !== 'active' || m.frozen || !pow) return;
  const used = m.shotsBy || (m.shotsBy = { 1: 0, 2: 0, 3: 0 });
  used[pow]++;
}
function recordMissionHit(power) {
  const m = S._mission;
  if (!m || m.phase !== 'active' || m.frozen) return;
  const pow = power >= 3 ? 3 : power === 2 ? 2 : 1;
  m.hits++;
  const hb = m.hitsBy || (m.hitsBy = { 1: 0, 2: 0, 3: 0 });
  hb[pow]++;
}
function missionAmmoUsed(m) {
  const u = m.shotsBy;
  // 兼容旧快照/调试注入；正常新任务从 beginMission 起都有累计记录。
  const gun = u ? u[1] || 0 : Math.max(0, m.gun0 - rig.gunAmmo);
  const rk = u ? u[2] || 0 : Math.max(0, m.rk0 - rig.rocketAmmo);
  const hf = u ? u[3] || 0 : Math.max(0, m.hf0 - rig.hfAmmo);
  return { gun, rk, hf, total: gun + rk + hf };
}
// v9（Kyle 2026-12-27 定）：结算“剩余弹药”奖分只认出击时带出的弹药——
// 每种武器按 min(当前存量, 出击基数 − 本局已发射) 计，回 FARP 补满不再能刷奖分/省弹成就。
function missionAmmoLeftScored(m, cur) {
  const used = missionAmmoUsed(m);
  const one = (now, base, u) => Math.max(0, Math.min(Math.max(0, Number(now) || 0), Math.max(0, (Number(base) || 0) - u)));
  const gun = one(cur.gunAmmo, m.gun0, used.gun), rk = one(cur.rocketAmmo, m.rk0, used.rk), hf = one(cur.hfAmmo, m.hf0, used.hf);
  return { gun, rk, hf, total: gun + rk + hf };
}
function applyVariantAmmo() {
  if (!rig) return;
  // 试点挂载遵循准备快照；其余任务仍读面板勾选（与 V 键/装填按钮同源）。
  // 旧判据"挂架里还有未发射的可见节点"在 8 发全打光后恒为 false → reload(false) 把挂架藏起，
  // 新任务仍显示 8 发却打不出去（浏览器实测复现）。
  const m = S._mission, ammo = HOST.missionPreparation.ammo(m);
  const ck = UI('chk-hellfire');
  const mountOn = ammo ? ammo.hellfire > 0 : ck ? ck.checked : true;
  rig.reload(mountOn);                     // 清 launched + 按 mountOn 恢复挂架可见性 + 弹药回满
  if (ammo) {
    rig.gunAmmo = ammo.gun; rig.rocketAmmo = ammo.rocket; rig.hfAmmo = ammo.hellfire;
  } else if (m && m.variant === 'limited_ammo') {
    rig.gunAmmo = Math.floor(GUN.AMMO / 2);
    rig.rocketAmmo = Math.floor(ROCKET.AMMO / 2);
  }
  S._ga = -1; S._rk = -1; S._ha = -1;      // HUD 缓存失配，下帧自动刷新
}
// P2：关卡局辅助（HOST.levels 由 91-levels 注册；70 低编号只经宿主取用）
function _missionLevel() {
  const m = S._mission;
  return m && m.levelId && HOST.levels ? HOST.levels.byId(m.levelId) : null;
}
// 准备选择只在本局地面简报期间开放；起飞状态先于 phase 切换，直接读飞行事实源。
function missionPreparationLocked() {
  const m = S._mission, cs = HOST.cutsceneState;
  const cutsceneOn = cs ? (cs.isOn ? cs.isOn() : cs.state ? !!cs.state().on : !!cs.on) : false;
  return !m || !m.preparation || !HOST.operations.supportsPreparation(_missionLevel())
    || !!m.frozen || m.phase !== 'briefing' || FLY.state !== 'ground' || !!S._autoTO
    || cutsceneOn || !!(HOST.camSeq && HOST.camSeq.owner);
}
function updateMissionPreparation(routeId, loadoutId) {
  if (missionPreparationLocked()) return false;
  const m = S._mission, level = _missionLevel();
  if (!HOST.operations.validPreparation(level, { routeId, loadoutId })) return false;
  if (m.preparation.routeId === routeId && m.preparation.loadoutId === loadoutId) return true;
  const loadoutChanged = m.preparation.loadoutId !== loadoutId;
  const next = HOST.operations.preparation(level, { routeId, loadoutId });
  m.preparation = next;
  // deployment 本体及所有空间锚点保留，只复制准备路线，不触发清场或装填。
  m.deployment.route = next.route.map(point => ({ ...point }));
  HOST.missionPreparation.syncWeapons();
  if (loadoutChanged) applyVariantAmmo();
  showMissionBriefing();
  return true;
}
function missionPreparationAmmo(m) {
  return missionPreparationAmmoInto(m, {});
}
// v6-g3（F4）：写入调用方对象的同义版本——_tickResources 每帧调用，旧实现每次展开新对象。
function missionPreparationAmmoInto(m, out) {
  if (!m || !m.preparation) return null;
  const src = m.preparation.ammo;
  for (const k in src) out[k] = src[k];
  if (m.variant === 'limited_ammo') {
    out.gun = Math.floor(out.gun / 2); out.rocket = Math.floor(out.rocket / 2);
  }
  return out;
}
function syncMissionPreparationWeapons() {
  const m = S._mission;
  if (!m || !m.preparation) return;
  if (!m._preparationWeaponPreference) {
    m._preparationWeaponPreference = {};
    for (const id of ['chk-hellfire', 'chk-rocket', 'chk-gun']) {
      const ck = UI(id);
      if (ck) m._preparationWeaponPreference[id] = { checked: ck.checked, disabled: ck.disabled };
    }
  }
  const hellfire = m.preparation.ammo.hellfire > 0;
  for (const id of ['chk-hellfire', 'chk-rocket', 'chk-gun']) {
    const ck = UI(id);
    if (ck) { ck.checked = id === 'chk-hellfire' ? hellfire : true; ck.disabled = true; }
  }
  const radar = UI('chk-radar');
  if (apache) apache.setWeapons({ hellfire, rockets: true, gun: true, radar: radar ? radar.checked : false });
  if (rig) for (const node of rig.launched) node.visible = false;
}
function restoreMissionPreparationWeapons(m = S._mission) {
  if (!m || !m._preparationWeaponPreference) return;
  for (const [id, old] of Object.entries(m._preparationWeaponPreference)) {
    const ck = UI(id);
    if (ck) { ck.checked = old.checked; ck.disabled = old.disabled; }
  }
  if (apache) apache.setWeapons({ hellfire: UI('chk-hellfire').checked, rockets: UI('chk-rocket').checked,
    gun: UI('chk-gun').checked, radar: UI('chk-radar').checked });
  if (rig) for (const node of rig.launched) node.visible = false;
  delete m._preparationWeaponPreference;
}
HOST.missionPreparation = { locked: missionPreparationLocked, update: updateMissionPreparation,
  ammo: missionPreparationAmmo, ammoInto: missionPreparationAmmoInto, syncWeapons: syncMissionPreparationWeapons, restoreWeapons: restoreMissionPreparationWeapons };
function _levelListHtml(title, arr) {
  if (!arr || !arr.length) return '';
  return '<div class="mobj"><em>' + title + '</em>' + arr.map(o => '<i>□ ' + o.label + '</i>').join('') + '</div>';
}
// 任务内目标清单（勾选式）——判定快照读既有状态源，语义与各 variant 完成判定一致
function _levelProgressHtml() {
  const LV = _missionLevel(); const m = S._mission;
  if (!LV || !m || !targets) return '';
  const tactState = m._tact ? m._tact.state() : null;
  const convoy = tactState && tactState.variant === 'convoy_escort' ? tactState.convoy : null;
  const rescueCount = tactState && tactState.variant === 'multi_rescue' ? tactState.delivered : 0;
  const lowRadar = tactState && tactState.variant === 'low_radar_run' ? tactState.lowRadar : null;
  const snap = { alive: targets.aliveCount, total: targets.totalCount,
    rescued: !!(rescue && rescue.state === 'delivered'), seadDone: _seadObjectiveDone(), airKills: m._airKills || m._airDowns || 0,
    rescueDelivered: rescueCount,
    lowRadarReached: !!(lowRadar && lowRadar.reached),
    lowRadarFailed: !!(tactState && tactState.variant === 'low_radar_run' && tactState.failed),
    lowRadarExposure: lowRadar ? lowRadar.maxExposure : 0,
    convoyDone: !!(m._tact && m._tact.variant === 'convoy_escort' && m._tact.goalMet()),
    convoyPct: convoy ? convoy.progress * 100 : 0,
    finStage: m.variant === 'finale' ? (m._fin || 1) : 0,
    finAir: m.variant === 'finale' && enemyAir ? enemyAir.units.filter(u => u.on).length : 0,
    course: course && course.active ? { stage: course.stage, hoverT: course.hoverT } : null };
  return '<div class="mobj"><em>目标</em>' + HOST.levels.objectives(LV, snap).map(o =>
    '<i class="' + (o.ok ? 'ok' : '') + '">' + (o.ok ? '■ ' : '□ ') + o.label + (o.prog ? '　' + o.prog : '') + '</i>').join('') + '</div>';
}
// P3：训练关操作提示（简报底部）
const TRAIN_HINT = {
  finale: '阶段推进才会出现下一批威胁：防空没拔掉前别贴近基地；敌机升空后先打飞机；救人前确认基地已清空',
  train_flight: '空格 启动旋翼 · T 起飞/降落 · 方向键 前后左右平移 · A/D 转向 · 金色圈是下一个航点，竖直光柱指示位置',
  train_weapons: 'G 或鼠标左键 机炮（打卡车） · X 火箭（打油桶会殉爆） · 靶场不还击，慢慢瞄',
  train_hellfire: 'F 发射地狱火：先把坦克放进准星锁定框，锁定后再发射 · 坦克在来回机动',
  train_rescue: '跟着烟柱和信标找到幸存者 · 低速悬停在他正上方按 K 放绞车 · 救起后飞回停机坪',
};
function renderBriefing() {
  const preparationView = HOST.operationUI && HOST.operationUI.capturePreparationState
    ? HOST.operationUI.capturePreparationState() : null;
  const V = missionVariant();
  const v = (S._mission && S._mission.variant) || 'standard';
  let extra = '';
  if (v === 'timed_rescue') extra = '<div class="mrow"><span>救援</span><b>至少完成 1 次救援（救起并送抵停机坪）</b></div>';
  else if (v === 'limited_ammo' && !(S._mission && S._mission.preparation)) extra = '<div class="mrow"><span>弹药</span><b>机炮 ' + Math.floor(GUN.AMMO / 2) + ' · 火箭 ' + Math.floor(ROCKET.AMMO / 2) + '（减半）</b></div>';
  else if (v === 'urban_strike') extra = '<div class="mrow"><span>城镇</span><b>基地北侧 · 楼后伏兵锁不上——等它探头，或用火箭/地狱火把楼炸塌</b></div>';
  else if (v === 'canyon_run') extra = '<div class="mrow"><span>峡谷</span><b>' + (S._mission.deployment ? '经集结点抵达峡谷南口' : '从峡谷南端出发') + '，贴谷底飞；高于崖顶会被雷达锁定，用机炮/火箭打掉 2 座崖顶雷达站即可解除</b></div>' +
    '<div class="mrow"><span>操纵</span><b>C 第一人称（W 前进 · R 升 Q 降）· 环绕模式 PageUp/PageDown 升降 · 旋翼别碰岩壁</b></div>';
  else if (v === 'convoy_escort') extra = '<div class="mrow"><span>护航</span><b>友军车队沿补给线前行约 250 米；伏兵未清除则车队持续受损，车队完好度归零即失败</b></div>';
  else if (v === 'multi_rescue') extra = '<div class="mrow"><span>人质</span><b>3 名人质分散在基地外围；逐个悬停放下绞车救起，满载后回停机坪送抵，再往返下一人</b></div>';
  else if (v === 'low_radar_run') extra = '<div class="mrow"><span>盲区</span><b>雷达覆盖圈内保持离地 ≤ 18 米；高于此高度暴露值累积，满 1.0 即被防空锁定击落</b></div>';
  const LV = _missionLevel();
  const LO = LV && LV.layout;   // P3c：有独立布场的关卡用自己的目标/完成条件/提示
  UI('mission-title').textContent = LV ? LV.id + ' · ' + LV.name : '作战简报';
  UI('mission-body').innerHTML =
    (LV ? '<div class="mintro">' + LV.intro + '</div>' + _levelListHtml('目标', LV.objectives) + _levelListHtml('附加', LV.bonus) : '') +
    '<div class="mrow"><span>挑战</span><b>' + missionDisplayName(S._mission, V) + '</b></div>' +
    '<div class="mrow"><span>目标</span><b>' + (LO && LO.brief ? LO.brief : v === 'air_superiority'
      ? '来袭敌机 ×' + AIRSUP_KILLS + '（' + AIRSUP_WAVES + ' 波编队，每波 2 架）'
      : v === 'urban_strike' ? '载具 ×15（基地 10 + 城镇伏兵 5）'
      : v === 'canyon_run' ? '载具 ×16（峡谷伏兵 6 + 基地 10）'
      : v === 'finale' ? '雷达站 + 防空车 → 基地 10 目标 + 拦截敌机 → 被俘飞行员'
      : v === 'train_flight' ? '航点圈 ×3 · 悬停区 · 停机坪'
      : v === 'train_rescue' ? '幸存者 ×1（看烟和信标找人）'
      : v === 'train_weapons' ? '静止靶 ×6（4 辆卡车 + 2 个油桶）'
      : v === 'train_hellfire' ? '移动坦克 ×3'
      : v === 'convoy_escort' ? '护送车队抵达终点（完好度 > 0）'
      : v === 'multi_rescue' ? '人质 ×3 全部送抵停机坪'
      : v === 'low_radar_run' ? '低空穿越雷达圈抵达终点（未被发现）'
      : v === 'endless' ? '动态波次防御：全歼当波地面与空中敌军即推进下一波'
      : '载具 ×10（接近基地后锁定攻击）') + '</b></div>' +
    extra +
    '<div class="mrow"><span>完成条件</span><b>' + (V.endless && S._mission._careerMods?.forbidRtb
      ? '尽量推进波次 · 铁人协议仅可通过空投补给' : LO && LO.goal ? LO.goal : V.goal) + '</b></div>' +
    // 本地修补：endless 的 timeout=99999，通用文案会渲染成"1667 分钟内未完成"
    '<div class="mrow"><span>失败条件</span><b>' + (V.endless
      ? '尽可能存活——机体损伤过重即强制返航'
      : fmtMissionTime(missionTimeout()) + ' 内未完成' + (V.train ? '' : '（或机体损伤过重）')) + '</b></div>' +
    '<div class="mhint">' + ((LO && LO.hint) || TRAIN_HINT[v] || '起飞后沿机头方向前进，接近后锁定并攻击；随时可按 B 重试') + '</div>';
  if (HOST.operationUI) {
    const m = S._mission, preparation = HOST.missionPreparation;
    const intelSrc = LV ? ({ '3-2': '3-1', '5-5': '5-4' })[LV.id] : null;
    const campaignIntel = intelSrc && progress && progress.isUnlocked
      && progress.isUnlocked(LV.id) && typeof progress.campaignIntel === 'function'
      ? progress.campaignIntel(intelSrc) : undefined;
    HOST.operationUI.briefing(LV, m && m.deployment, m && m.preparation,
      preparation ? preparation.locked() : true, preparation ? preparation.update : undefined,
      preparation && preparation.ammo ? preparation.ammo(m) : null, campaignIntel);
    if (HOST.operationUI.restorePreparationState) HOST.operationUI.restorePreparationState(preparationView);
  }
}
// 活跃任务卡固定节点：只在阶段切换时创建 DOM，数值变化时写字段。
// 完整目标仍由 _levelProgressHtml() 从关卡与仿真状态派生，不在 UI 复制完成判定。
function _missionActiveShell(mp) {
  if (!mp.dataset) mp.dataset = {};   // 兼容无 DOM 纯逻辑驱动器；浏览器始终已有 dataset。
  if (mp.dataset.view === 'active') return;
  mp.dataset.view = 'active';
  UI('mission-body').innerHTML =
    '<div id="mission-primary" class="mission-primary" role="status" aria-live="polite" aria-atomic="true"></div>' +
    '<div class="mission-stats" role="group" aria-label="任务进度">' +
      '<div class="mrow"><span id="mission-stat-a-label"></span><b id="mission-stat-a-value"></b></div>' +
      '<div class="mrow"><span id="mission-stat-b-label"></span><b id="mission-stat-b-value"></b></div>' +
      '<div class="mrow"><span id="mission-stat-c-label"></span><b id="mission-stat-c-value"></b></div>' +
      '<div class="mrow"><span id="mission-stat-d-label"></span><b id="mission-stat-d-value"></b></div>' +
    '</div>' +
    '<div id="mission-next" class="mhint" role="status" aria-live="polite" aria-atomic="true" hidden></div>' +
    '<div class="mission-actions">' +
      '<button id="mission-action-arcade" type="button" aria-label="打开成就面板">成就</button>' +
      '<button id="mission-action-shot" type="button" aria-label="保存当前画面">截图</button>' +
    '</div>' +
    '<details id="mission-objectives" class="mission-objectives"><summary>目标明细</summary><div id="mission-objectives-detail"></div></details>';
  const arcadeAction = UI('mission-action-arcade'), shotAction = UI('mission-action-shot');
  if (arcadeAction) arcadeAction.onclick = () => UI('btn-arcade').click();
  if (shotAction) shotAction.onclick = () => UI('btn-shot').click();
}
function _missionPanelText(id, value) {
  const el = UI(id), text = String(value ?? '');
  if (!el || el.textContent === text) return;
  el.textContent = text;
  // 阶段主目标变化时给一次短促视觉提示；不重建任务卡，也不让计时字段触发动画。
  if (id === 'mission-primary') {
    el.classList.remove('mission-stage-change');
    void el.offsetWidth;
    el.classList.add('mission-stage-change');
    clearTimeout(_missionPanelText._stageTimer);
    _missionPanelText._stageTimer = setTimeout(() => el.classList.remove('mission-stage-change'), 700);
  }
}
function _missionPanelStat(slot, label, value) {
  const labelEl = UI('mission-stat-' + slot + '-label'), valueEl = UI('mission-stat-' + slot + '-value');
  if (!labelEl || !valueEl) return;
  const show = label != null;
  labelEl.parentElement.style.display = show ? '' : 'none';
  if (!show) return;
  _missionPanelText('mission-stat-' + slot + '-label', label);
  _missionPanelText('mission-stat-' + slot + '-value', value);
}
function _missionPrimary(m, remain) {
  if (m.returning) return '返回友军起降区';
  if (m.variant === 'timed_rescue' && remain === 0) return '完成救援并送抵停机坪';
  if (m.variant === 'sead_strike') {
    if (!_seadObjectiveDone()) return '摧毁雷达站与防空发射车';
    if (remain > 0) return '清剿全部地面目标';
  }
  const LV = _missionLevel();
  if (LV && LV.objectives && LV.objectives.length) {
    let index = 0;
    if (m.variant === 'finale') index = Math.max(0, Math.min(LV.objectives.length - 1, (m._fin || 1) - 1));
    else if (m.variant === 'train_flight' && course && course.active) index = Math.max(0, Math.min(LV.objectives.length - 1, course.stage - 1));
    return LV.objectives[index].label;
  }
  return missionVariant().goal;
}
function updateMissionPanel() {
  const mp = UI('mission');
  // 锁状态可由起飞、镜头或冻结改变；只同步 disabled，不逐帧替换准备 DOM。
  if (S._mission && S._mission.preparation && HOST.operationUI && HOST.operationUI.syncPreparationLock
    && HOST.missionPreparation) HOST.operationUI.syncPreparationLock(HOST.missionPreparation.locked());
  if (!mp.classList.contains('show') || !S._mission || !targets) return;
  if (S._mission.frozen || S._mission.phase === 'briefing') return;
  const m = S._mission;
  _missionActiveShell(mp);
  mp.classList.remove('briefing'); mp.classList.add('active');
  const el = Math.max(0, S.time - m.t0), remain = targets.aliveCount;
  const left = fmtMissionLeft(missionTimeout() - el);   // v8-g3：倒计时向上取整
  _missionPanelText('mission-primary', _missionPrimary(m, remain));
  let next = '';
  if (m.returning) {
    UI('mission-title').textContent = '目标完成 · 返回友军起降区';
    _missionPanelStat('a', '剩余时间', left); _missionPanelStat('b', null); _missionPanelStat('c', null); _missionPanelStat('d', null);
    next = '保持警戒，沿航线返航；在停机坪低空稳定后记录战果';
  } else if (m.variant === 'air_superiority') {
    const ak = m._airKills || 0, wave = Math.min(AIRSUP_WAVES, Math.floor(ak / 2) + 1);
    _missionPanelStat('a', '已击落敌机', ak + ' / ' + AIRSUP_KILLS);
    _missionPanelStat('b', '当前波次', '第 ' + wave + ' / ' + AIRSUP_WAVES + ' 波');
    _missionPanelStat('c', '用时', fmtMissionTime(el)); _missionPanelStat('d', '剩余时间', left);
  } else if (m.variant === 'train_flight' || m.variant === 'train_rescue') {
    _missionPanelStat('a', '剩余时间', left); _missionPanelStat('b', '用时', fmtMissionTime(el));
    _missionPanelStat('c', course && course.active && course.stage === 3 ? '悬停计时' : null,
      course && course.active && course.stage === 3 ? course.hoverT.toFixed(1) + ' / 10 秒' : '');
    _missionPanelStat('d', null);
  } else if (m.variant === 'endless') {
    const airLive = enemyAir && enemyAir.state ? enemyAir.state().live : 0;
    const th = m._waveTheme, thName = th ? th.name + ' · 赏金 ×' + th.bonusMul.toFixed(2) : '常规防线';
    _missionPanelStat('a', '当前波次', '第 ' + (m.wave || 1) + ' 波 · ' + thName);
    _missionPanelStat('b', '剩余地面目标', remain); _missionPanelStat('c', '敌直升机活动', airLive);
    _missionPanelStat('d', '用时', fmtMissionTime(el));
  } else {
    _missionPanelStat('a', '剩余目标', remain); _missionPanelStat('b', '已摧毁', targets.totalCount - remain);
    _missionPanelStat('c', '用时', fmtMissionTime(el)); _missionPanelStat('d', '剩余时间', left);
    if (m.variant === 'timed_rescue' && remain === 0 && (!rescue || rescue.state !== 'delivered'))
      next = '目标已全歼——还需完成救援：飞近幸存者放绞车并送抵停机坪';
    if (m.variant === 'sead_strike' && remain === 0 && !_seadObjectiveDone())
      next = '地面已清剿——还需摧毁敌雷达站与防空发射车完成 SEAD 压制';
  }
  _missionPanelText('mission-next', next);
  const nextEl = UI('mission-next'); if (nextEl) nextEl.hidden = !next;
  const detail = UI('mission-objectives-detail');
  if (detail) { const html = _levelProgressHtml(); if (detail.innerHTML !== html) detail.innerHTML = html; }
}
// opt1（2026-10-20）：各变体"附加完成条件"唯一来源——结算复核（completeMission）
// 与主循环判定（_tickMission）共用，新增变体只改这里。地面全歼由调用方另判。
function variantGoalMet(m) {
  // Sprint 6：新玩法目标由 10-tactical 状态机判定（不写 case 进 switch——
  // test_single_source 要求 case 键均在 MISSION_VARIANTS 字面量块内）
  if (m._tact && typeof m._tact.goalMet === 'function') return m._tact.goalMet();
  switch (m.variant) {
    case 'timed_rescue':                                   // Phase 11 C2：全歼 + 救援送达
    case 'train_rescue': return !!(rescue && rescue.state === 'delivered');
    case 'sead_strike': return _seadObjectiveDone();       // Phase 24：雷达 + 防空车已毁
    case 'air_superiority': return (m._airKills || 0) >= AIRSUP_KILLS;   // C005
    case 'finale': return m._fin === 4;
    case 'train_flight': return !!(course && course.done);
    default: return true;
  }
}
function completeMission() {
  const m = S._mission;
  if (!m || m.frozen) return;                    // 冻结/已结算不重复
  if (!m.returning && !variantGoalMet(m)) return; // 返航沿用已确认战果，避免状态清理重复要求目标。
  if (sortieAwaitReturn(m)) return;
  m.done = true; m.phase = 'done'; m.frozen = true;
  if (HOST.threatFeedback) HOST.threatFeedback.reset();
  if (HOST.hideEndlessDrop) HOST.hideEndlessDrop();
  stopSortieCruise();
  radioSay('done');   // E2 无线电
  const el = S.time - m.t0;
  const scoredTime = missionScoredTime(m, el);
  const used = missionAmmoUsed(m), shots = used.total;
  // P3：非战斗训练关（首飞/救援）没开火 → 命中率按 100% 计，评级只看用时
  const acc = shots > 0 ? Math.min(100, Math.round(m.hits / shots * 100)) : ((MISSION_VARIANTS[m.variant] || {}).noCombat ? 100 : 0);
  const dmgLv = targets ? targets._heliDmg : 0;
  // Phase 20-C：七输入评级（90-campaign grade）——基础档=旧 missionRating
  // 曲线，只降不升调整（damage 既有语义/燃油<25%/弹药耗尽/rookie 封顶 A）
  // + 连击≥5 保档。兼容性黄金用例（纯 pytest grade_compat）证明既有测试
  // 场景输出与旧公式逐位一致——73 项断言零改动的前提。
  const fuelPct = resources ? resources.state().fuel : 100;
  const ammoDry = resources
    ? resources.ammoDry(rig.gunAmmo, rig.rocketAmmo, rig.hfAmmo) : false;
  const gr = campaign ? campaign.grade({
    // P3：长关按 par 折算用时
    elapsed: scoredTime / ((MISSION_VARIANTS[m.variant] || {}).par || 1), acc: acc / 100, fuelPct,
    // 审核 2026-10-25 修复：ammoDry / damage 此前被写在上一行的行尾注释里（"…折算用时 ammoDry,
    // damage: dmgLv,"），等于从未传给 campaign.grade —— 90-campaign 里 `ctx.damage || 0` 恒为 0、
    // `ctx.ammoDry` 恒为 undefined，导致「机体损伤降档」「弹药耗尽降档」两条评级规则静默失效，
    // 连带下游 `dmgDrop`（依赖 gr.drops 含 damage 项）恒为 false。此处移出注释、独立成行。
    ammoDry, damage: dmgLv,
    comboMax: arcade ? arcade.state().comboMax : 1, difficulty: m.difficulty,
  }) : { grade: missionRating(scoredTime, acc / 100), drops: [], kept: null, detail: [] };
  let grade = gr.grade;
  const dmgDrop = (gr.drops || []).some(d => d.item === 'damage');
  // Phase 11 C3：结算显示变体名称 + 变体特有数据（限时救援=是否完成救援、
  // 受限弹药=弹药效率）；评级曲线 missionRating() 全变体共用不变
  const V = missionVariant();
  let vExtra = m.variant === 'timed_rescue'
    ? '<div class="mrow"><span>救援完成</span><b>' + (rescue && rescue.state === 'delivered' ? '是' : '否') + '</b></div>'
    : m.variant === 'limited_ammo'
    ? '<div class="mrow"><span>弹药效率</span><b>' + acc + '%</b></div>'
    : m.variant === 'air_superiority'
    ? '<div class="mrow"><span>击落敌机</span><b>' + (m._airKills || 0) + ' / ' + AIRSUP_KILLS + '</b></div>'
    : m.variant === 'urban_strike' && targets && targets.town
    ? '<div class="mrow"><span>炸塌建筑</span><b>' + targets.town.buildings.filter(b => !b.alive).length + ' / ' + targets.town.buildings.length + '</b></div>'
    : m.variant === 'canyon_run' && targets && targets.canyon
    ? '<div class="mrow"><span>崖顶雷达站</span><b>' + (targets.canyon.radars.length - targets.canyon.radarsAlive) + ' / ' + targets.canyon.radars.length + '</b></div>' +
      '<div class="mrow"><span>岩壁擦碰</span><b>' + targets.canyon.strikes + ' 次</b></div>'
    : m._tact
    ? (m._tact.variant === 'convoy_escort'
      ? '<div class="mrow"><span>车队完好度</span><b>' + m._tact.state().convoy.pct + '%</b></div>'
      : m._tact.variant === 'multi_rescue'
      ? '<div class="mrow"><span>人质送抵</span><b>' + m._tact.state().delivered + ' / ' + m._tact.state().hostages.length + '</b></div>'
      : m._tact.variant === 'low_radar_run'
      ? '<div class="mrow"><span>最大雷达暴露</span><b>' + m._tact.state().lowRadar.maxExposure.toFixed(2) + '</b></div>'
      : '')
    : '';
  // Sprint 6：新玩法三星条件（10-tactical 单一来源）——自由局也显示
  if (m._tact && typeof m._tact.stars === 'function') {
    const tst = m._tact.stars();
    vExtra += '<div class="mrow"><span>玩法三星</span><b>' + '★'.repeat(tst.stars) + '☆'.repeat(3 - tst.stars) + '</b></div>' +
      tst.criteria.map(c => '<div class="mrow"><span>·' + c.label + '</span><b>' + (c.ok ? '✓' : '✗') + '</b></div>').join('');
  }
  // Phase 20-C：逐项明细（label 带 · 前缀——与主体行"用时/命中率"等同名
  // span 区分，值级测试按 span 文本定位提取不受干扰）
  const detailHtml = (gr.detail || []).map(d =>
    '<div class="mrow"><span>·' + d.label + '</span><b>' + d.value + '　' + d.impact + '</b></div>').join('');
  UI('mission-title').textContent = '任务完成';
  UI('mission-body').innerHTML =
    '<div class="mrow"><span>挑战</span><b>' + missionDisplayName(m, V) + '</b></div>' +
    vExtra +
    '<div class="mrow"><span>用时</span><b>' + fmtMissionTime(el) + '</b></div>' +
    (m.deployment && !m.deployment.training ? '<div class="mrow"><span>评级计时</span><b>' + fmtMissionTime(scoredTime) + '（固定航程额度 ' + m.deployment.ratingAllowance + ' 秒）</b></div>' : '') +
    '<div class="mrow"><span>命中率</span><b>' + acc + '%</b></div>' +
    '<div class="mrow"><span>机体受损</span><b>' + dmgLv + (dmgDrop ? '（评级-降档）' : '') + '</b></div>' +
    '<div class="mrow"><span>剩余燃油</span><b>' + Math.round(fuelPct) + '%</b></div>' +
    '<div class="mrow"><span>弹药</span><b>机炮 ' + used.gun +
    ' · 火箭 ' + used.rk + ' · 地狱火 ' + used.hf + '</b></div>' +
    '<div class="mrow"><span>评级</span><b style="color:var(--accent2)">' + grade + '</b></div>' +
    detailHtml +
    '<div class="mhint">按 B 或点重试可再来一次</div>';
  UI('mission').classList.add('show');
  UI('mission').classList.remove('briefing');   // 结算阶段恢复纯只读（pointer-events:none）
  UI('mission').classList.add('fin');   // game3：战报可滚动
  UI('mission').classList.add('result'); UI('mission').classList.remove('active'); if (UI('mission').dataset) UI('mission').dataset.view = 'result';        // 结算态标记（窄屏字号等）
  if (betty) { if (betty.settle) betty.settle(); betty.speak('GOOD EFFECT'); }
  if (music) music.setMode('victory');                       // Phase 13-S4：胜利旋律
  const rb = UI('btn-mission-retry'); if (rb) rb.style.display = '';   // 结算后显示重试
  // Phase 18：结算奖励 + 成就判定（唯一结算入口；得分/最高分随结果面板展示）。
  // ammoLeftPct = 剩余弹药占任务起始装填百分比（frugal 判定 ≥50 即"用弹不多于一半"）
  if (arcade) {
    const ammoLeft = missionAmmoLeftScored(m, rig).total;
    const base = (m.gun0 + m.rk0 + m.hf0) || 1;
    const ammoLeftPct = Math.round(ammoLeft / base * 100);
    const bonus = arcade.onMissionDone({
      difficulty: m.difficulty, damage: dmgLv, elapsed: scoredTime, totalElapsed: el, variant: m.variant,
      _careerMods: m._careerMods,
      grade: grade, ammoLeft: ammoLeft, ammoLeftPct: ammoLeftPct,
      missionTimeout: missionTimeout(),
      tactStars: m._tact && typeof m._tact.stars === 'function' ? m._tact.stars().stars : 0,
      damageMul: damageSys ? damageSys.bonusMul() : 1,   // Phase 19：战损风险回报系数
    });
    // P5-G4：步兵全歼奖励（基础 150 × 难度得分系数；不改 onMissionDone 既有公式）
    m._infBonus = 0;
    if (infantry && infantry.active && infantry.men.length && infantry.aliveCount() === 0) {
      m._infBonus = arcade.addBonus(150 * arcade.coeffs(m).scoreMul);
      radioSay('inf');
    }
    m._settleBonus = bonus;
    UI('mission-body').insertAdjacentHTML('beforeend',
      '<div class="mrow"><span>得分</span><b>' + bonus + '</b></div>' +
      (m._infBonus > 0 ? '<div class="mrow"><span>步兵全歼奖励</span><b>+' + m._infBonus + '</b></div>' : '') +
      // Phase 23：本局摧毁雷达则单列 SEAD 压制奖励（已含在得分内，此行仅可见化战果）
      (arcade._lastSeadBonus > 0 ? '<div class="mrow"><span>SEAD 压制奖励</span><b>+' + arcade._lastSeadBonus + '</b></div>' : '') +
      // v9（Kyle 2026-12-27 定）：关卡局由战报的“本关最佳”对比，这里只给总分，避免两个“最高/最佳”并列；
      // 自由局没有关卡记录，仍显示本难度最高分
      (_missionLevel() && progress
        ? '<div class="mrow"><span>总分</span><b>' + arcade.score + '</b></div>'
        : '<div class="mrow"><span>总分 / 本难度最高分</span><b>' + arcade.score + ' / ' + arcade.hi(m.difficulty) + '</b></div>') +
      '<div class="mrow"><span>难度</span><b>' + arcade.diffName(m.difficulty) + '</b></div>');
    // C：战绩分享卡（本地画 canvas，可复制/保存，不接任何外部服务）
    try {
      const card = {
        title: missionDisplayName(m, V), score: arcade.score, hi: arcade.hi(m.difficulty), time: fmtMissionTime(el),
        kills: targets ? (targets.totalCount - targets.aliveCount) : 0, total: targets ? targets.totalCount : 0,
        grade: grade, diff: arcade.diffName(m.difficulty),
      };
      const draw = () => {
        const c = document.createElement('canvas'); c.width = 900; c.height = 480;
        const g = c.getContext('2d');
        const bg = g.createLinearGradient(0, 0, 900, 480); bg.addColorStop(0, '#0b1a12'); bg.addColorStop(1, '#1d2b1a');
        g.fillStyle = bg; g.fillRect(0, 0, 900, 480);
        g.strokeStyle = '#8fd16a'; g.lineWidth = 4; g.strokeRect(14, 14, 872, 452);
        g.fillStyle = '#8fd16a'; g.font = 'bold 30px sans-serif'; g.fillText('AH-64E 阿帕奇 · 任务完成', 44, 70);
        g.fillStyle = '#e8f0e0'; g.font = '26px sans-serif'; g.fillText(card.title + '（' + card.diff + '）', 44, 115);
        g.font = 'bold 120px sans-serif'; g.fillStyle = '#ffd24a'; g.fillText(String(card.score), 44, 250);
        g.font = '24px sans-serif'; g.fillStyle = '#b8c8b0'; g.fillText('总分（最高 ' + card.hi + '）', 48, 285);
        g.font = 'bold 150px sans-serif'; g.fillStyle = '#8fd16a'; g.fillText(String(card.grade), 700, 250);
        g.font = '24px sans-serif'; g.fillStyle = '#b8c8b0'; g.fillText('评级', 720, 285);
        g.fillStyle = '#e8f0e0'; g.font = '34px sans-serif';
        g.fillText('用时 ' + card.time, 48, 370);
        g.fillText('击毁 ' + card.kills + (card.total ? ' / ' + card.total : ''), 48, 420);
        g.font = '20px sans-serif'; g.fillStyle = '#7f8f78'; g.fillText('huangbin20180206.github.io/ah64e-apache-3d', 420, 440);
        return c;
      };
      const row = document.createElement('div'); row.className = 'mhint mission-share'; row.style.pointerEvents = 'auto';
      const mk = (txt, fn) => { const button = _missionActionButton(txt, fn); row.appendChild(button); return button; };
      // 审核 2026-10-25 修复 BUG-2：旧实现把 navigator.clipboard.write 放在 canvas.toBlob 的
      // 异步回调里 —— toBlob 回调已脱离用户手势的同步调用栈，Chrome 会直接拒写
      // （NotAllowedError: Document is not focused），于是"复制战绩图"点了永远只显示
      // "复制不了，请用保存"，是个摆设。
      // 修法：结算时就**预先**把 Blob 备好（canvas 只画一次），点击时在同步栈里直接写入，
      // 手势上下文不丢。另：非安全上下文（http、file://）下 navigator.clipboard 本身就是
      // undefined，这种情况直接不出"复制"按钮，而不是给个点了必失败的按钮。
      const _canCopyImg = typeof ClipboardItem !== 'undefined'
        && !!(navigator.clipboard && navigator.clipboard.write);
      let _cardBlob = null;
      const _mkBlob = () => {   // 一次生成，多次复用（保存/复制共用同一张图）
        if (_cardBlob) return _cardBlob;
        try {
          const c = draw();
          const d = c.toDataURL('image/png');
          const bin = atob(d.slice(d.indexOf(',') + 1));
          const u8 = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
          _cardBlob = new Blob([u8], { type: 'image/png' });
        } catch (e) { _cardBlob = null; }
        return _cardBlob;
      };
      _mkBlob();   // 结算时预生成——点击时才来得及落进同步栈
      const saveBtn = mk('保存战绩图', () => {
        const b = _mkBlob();
        if (!b) return;
        const u = URL.createObjectURL(b);
        const l = document.createElement('a'); l.href = u; l.download = 'apache-score.png'; l.click();
        setTimeout(() => URL.revokeObjectURL(u), 3000);
      });
      if (_canCopyImg) {
        // 点击 → 同步 write（Blob 已就绪，中间没有 await，手势上下文完整）
        const cpBtn = mk('复制战绩图', () => {
          const b = _mkBlob();
          if (!b) return;
          const ok = () => { cpBtn.textContent = '已复制'; setTimeout(() => { cpBtn.textContent = '复制战绩图'; }, 2000); };
          const bad = () => { cpBtn.textContent = '复制失败，请用保存'; setTimeout(() => { cpBtn.textContent = '复制战绩图'; }, 2500); };
          try {
            const p = navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]);
            if (p && p.then) p.then(ok, bad); else ok();
          } catch (e) { bad(); }
        });
      }
      UI('mission-body').appendChild(row);
      window.__shareCard = () => draw();   // 测试用
      window.__shareCardBlob = _mkBlob;    // 测试用（返回预生成的 PNG Blob）
    } catch (e) { /* 分享卡失败不影响结算 */ }
    // Phase 20-D：战役记档——仅关卡局（startCampaign 选关）；自由局（直接
    // startMission 无 levelIdx）不入档。最高分/评级保留最优、成就并集、
    // 累计机务损伤；前关达 B 解锁下一关（90-campaign complete）。
    if (campaign && m.levelIdx != null) {
      campaign.complete(m.levelIdx, {
        score: arcade.score, grade: grade,
        ach: arcade.state().unlocked, dmg: dmgLv,
      });
    }
  }
  // P2：关卡局记档（星级 + 附加目标 + 解锁下一关）——92-progress record
  const LV = _missionLevel();
  const prevBest = LV && progress ? (progress.rec(LV.id).bestScore || 0) : null;   // P5-G4 个人最佳对比（记档前快照）
  _appendDebrief(m, prevBest);                    // 战报放在关卡按钮（下一关/重玩）之前
  if (LV && progress) {
    const r = progress.record(LV.id, grade, arcade ? arcade.score : 0, {
      damage: dmgLv, acc: acc / 100, elapsed: scoredTime, totalElapsed: el, fuelPct,
      airKills: m._airKills || m._airDowns || 0,
      wallStrikes: targets && targets.canyon ? targets.canyon.strikes : 0,
      gunUsed: used.gun, rkUsed: used.rk, hfUsed: used.hf,
    }, m.difficulty, missionContinuityResult(m));
    if (r) {
      const starTxt = '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars);
      const gaps = (r.stars < 3 && HOST.career && HOST.career.starGapAdvice)
        ? HOST.career.starGapAdvice(LV, r, grade) : [];
      const gapHtml = gaps.length
        ? '<div class="mstar-gap"><b>距离 3★ 还差：</b>' + gaps.map(g => '<span>· ' + g + '</span>').join('') + '</div>'
        : '';
      UI('mission-title').textContent = LV.id + ' · ' + LV.name + ' — 完成';
      UI('mission-body').insertAdjacentHTML('afterbegin',
        '<div class="mstars" data-stars="' + r.stars + '">' + starTxt + '</div>' +
        gapHtml +
        (r.bonus.length ? '<div class="mobj"><em>附加</em>' + r.bonus.map(b =>
          '<i class="' + (b.ok ? 'ok' : '') + '">' + (b.ok ? '■ ' : '□ ') + b.label + '</i>').join('') + '</div>' : '') +
        missionUnlockHint(r));
    }
    if (HOST.onLevelResult) HOST.onLevelResult(r);
  }
  if (HOST.career && HOST.career.recordSortieEnd) {
    const arcS = arcade ? arcade.state() : { kills: _kills, comboMax: 1, unlocked: [] };
    const cr = HOST.career.recordSortieEnd({
      won: true,
      variant: m.variant,
      wave: m.wave || 0,
      score: arcade ? arcade.score : 0,
      kills: arcS.kills,
      airKills: m._airKills || m._airDowns || 0,
      radarKilled: !!(arcade && arcade._radarKilled),
      comboMax: arcS.comboMax,
      ach: arcS.unlocked,
      stars: progress ? progress.totals().stars : 0,
      tactStars: m._tact && typeof m._tact.stars === 'function' ? m._tact.stars().stars : 0,
    });
    const cat = HOST.career.catalog();
    const cm = m._careerMods;
    const modTags = [];
    if (cm && cm.equipped && cm.equipped.length) {
      modTags.push('改装：' + cm.equipped.map(id => (cat.upgrades.find(u => u.id === id) || {}).name || id).join(' + '));
    }
    if (cm && cm.mutators && cm.mutators.length) {
      modTags.push('协议：' + cm.mutators.map(id => (cat.mutators.find(x => x.id === id) || {}).name || id).join(' + ') + '（×' + cm.scoreMul + '）');
    }
    const achList = arcade && arcade.achList ? arcade.achList() : [];
    const medalNames = (cr.newMedals || []).map(id => (achList.find(a => a.id === id) || {}).name || id);
    UI('mission-body').insertAdjacentHTML('beforeend',
      '<div class="mcareer-summary"><div class="p5-deb-h">飞行员生涯</div>' +
      '<div class="mrow"><span>当前军衔</span><b>' + cr.rank.current.badge + ' · ' + cr.rank.current.title + '（' + cr.rank.points + ' 积分）</b></div>' +
      (modTags.length ? '<div class="mrow"><span>本局配置</span><b>' + modTags.join(' | ') + '</b></div>' : '') +
      (medalNames.length ? '<div class="mrow"><span>新获永久勋章</span><b style="color:var(--accent2)">' + medalNames.join(' · ') + '</b></div>' : '') +
      '</div>');
  }
  if (HOST.operationUI) HOST.operationUI.result(LV);
  if (typeof replayOffer === 'function') replayOffer();
  _presentMissionResult(m, { grade, elapsed: el });
}

function _missionActionButton(text, action) {
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'chip'; button.textContent = text;
  button.onclick = event => { event.stopPropagation(); action(); };
  return button;
}
function _missionTelemetryNumber(value) {
  if (value == null || (typeof value === 'string' && value.trim() === '')) return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}
function _failureMissionAdvice(reason, telemetry = {}) {
  if (telemetry.forbidRtb && (reason === 'ammo' || reason === 'fuel')) {
    return '铁人协议禁止返场补给。下次请提前规划' + (reason === 'ammo' ? '弹药用量。' : '燃油用量。');
  }
  const limitedAmmo = telemetry.variant === 'limited_ammo';
  if (reason === 'fuel') {
    return limitedAmmo
      ? '本次因燃油耗尽失败；受限弹药任务禁止返场补给，下次预留返航油量并减少无效往返。'
      : '本次因燃油耗尽失败；下次预留返航油量，并在返场补给后继续任务。';
  }
  if (reason === 'ammo') {
    return limitedAmmo
      ? '本次弹药耗尽且目标未清；受限弹药任务禁止返场补给，下次按目标优先级分配弹药并确认锁定后再开火。'
      : '本次弹药耗尽且目标未清；下次先规划返场补给窗口，再继续处理目标。';
  }
  if (reason === 'timeout') {
    const remaining = _missionTelemetryNumber(telemetry.remainingTargets);
    return remaining != null && remaining > 0 ? '仍有目标未清；下次优先处理剩余目标，减少目标间切换。' : '';
  }
  if (reason === 'damage') return telemetry.hasDamageRecord
    ? '本次机体损伤导致任务失败；复核战报中已记录的受击来源，并尝试改变接敌路线。'
    : '本次机体损伤导致任务失败；下次减少暴露并尝试改变接敌路线。';
  const shots = _missionTelemetryNumber(telemetry.shots);
  const hits = _missionTelemetryNumber(telemetry.hits);
  if (shots == null || hits == null || shots < 5 || hits > shots || hits / shots >= 0.3) return '';
  return '本次命中率低于 30%；下次放慢交战节奏并确认锁定后再开火。';
}
function _appendFailureDebrief(m, reason) {
  const body = UI('mission-body');
  if (!body || !m) return;
  const numberText = value => {
    const number = _missionTelemetryNumber(value);
    return number == null ? '—' : String(number);
  };
  const node = (tag, cls, text) => {
    const element = document.createElement(tag);
    element.className = cls;
    element.textContent = String(text);
    return element;
  };
  const review = node('section', 'mission-failure-review', '');
  review.setAttribute('aria-label', '失败任务复盘');
  review.appendChild(node('h3', 'mission-failure-review-title', '失败复盘'));
  const rows = node('div', 'mission-failure-review-grid', '');
  const used = missionAmmoUsed(m);
  const weaponTelemetry = m.shotsBy;
  const hitTelemetry = m.hitsBy;
  const ammoFields = [['机炮', 'gun', 1, 'gun0', 'gunAmmo'], ['火箭', 'rk', 2, 'rk0', 'rocketAmmo'], ['地狱火', 'hf', 3, 'hf0', 'hfAmmo']];
  const knownShots = [];
  for (const [label, key, id, initialKey, currentKey] of ammoFields) {
    const hasShotCount = weaponTelemetry && Object.prototype.hasOwnProperty.call(weaponTelemetry, id)
      && _missionTelemetryNumber(weaponTelemetry[id]) != null;
    const hasAmmoSnapshot = !weaponTelemetry && _missionTelemetryNumber(m[initialKey]) != null && rig
      && _missionTelemetryNumber(rig[currentKey]) != null;
    const shotRaw = hasShotCount || hasAmmoSnapshot ? used[key] : null;
    const shots = _missionTelemetryNumber(shotRaw);
    const hits = hitTelemetry && Object.prototype.hasOwnProperty.call(hitTelemetry, id)
      ? _missionTelemetryNumber(hitTelemetry[id]) : null;
    if (shots != null) knownShots.push(shots);
    const value = shots == null ? '—' : shots === 0 ? '未使用'
      : hits == null ? shots + '发 · 命中— · 命中率—'
      : shots + '发 · ' + hits + '中 · ' + (hits <= shots ? Math.round(hits / shots * 100) + '%' : '—');
    rows.appendChild(node('p', 'mission-failure-review-row', label + '：' + value));
  }
  const totalShots = knownShots.length === ammoFields.length ? knownShots.reduce((sum, value) => sum + value, 0) : null;
  const totalHitsRaw = _missionTelemetryNumber(m.hits);
  const totalHits = totalHitsRaw != null ? totalHitsRaw : hitTelemetry
    && [1, 2, 3].every(id => Object.prototype.hasOwnProperty.call(hitTelemetry, id)
      && _missionTelemetryNumber(hitTelemetry[id]) != null)
    ? [1, 2, 3].reduce((sum, id) => sum + Number(hitTelemetry[id]), 0) : null;
  const airMission = m.variant === 'air_superiority';
  const airGoal = typeof AIRSUP_KILLS === 'number' ? AIRSUP_KILLS : 6;
  const airKills = airMission ? _missionTelemetryNumber(m._airKills) : null;
  const remaining = airMission
    ? (airKills == null ? null : Math.max(0, airGoal - airKills))
    : (targets ? _missionTelemetryNumber(targets.aliveCount) : null);
  const total = airMission ? (airKills == null ? null : airGoal)
    : (targets ? _missionTelemetryNumber(targets.totalCount) : null);
  const remainingText = airMission
    ? (remaining == null ? '—' : numberText(remaining) + ' / ' + numberText(total))
    : (remaining == null && total == null ? '—' : numberText(remaining) + ' / ' + numberText(total));
  let killsText = '—';
  if (arcade) {
    const stats = arcade.stats();
    if (stats && stats.killsBy && typeof stats.killsBy === 'object') {
      const kills = Object.entries(stats.killsBy).filter(([, count]) => _missionTelemetryNumber(count) != null)
        .map(([type, count]) => (_KILL_NAMES[type] || type) + ' ×' + count);
      killsText = kills.join(' · ') || '无';
    }
  }
  const fuelState = resources && typeof resources.state === 'function' ? resources.state() : null;
  const fuel = fuelState ? _missionTelemetryNumber(fuelState.fuel) : null;
  const damage = targets ? _missionTelemetryNumber(targets._heliDmg) : null;
  const taken = _missionTelemetryNumber(m.hitsTaken);
  rows.appendChild(node('p', 'mission-failure-review-row', (airMission ? '剩余敌机：' : '剩余目标：') + remainingText));
  rows.appendChild(node('p', 'mission-failure-review-row', '击毁类别：' + killsText));
  rows.appendChild(node('p', 'mission-failure-review-row', '剩余燃油：' + (fuel == null ? '—' : numberText(fuel) + '%')));
  rows.appendChild(node('p', 'mission-failure-review-row', '机体损伤：' + numberText(damage)));
  rows.appendChild(node('p', 'mission-failure-review-row', '受击次数：' + numberText(taken)));
  review.appendChild(rows);
  const hasDamageRecord = Array.isArray(m._dmgLog) && m._dmgLog.some(entry => entry
    && typeof entry.src === 'string' && entry.src.trim()
    && _missionTelemetryNumber(entry.dmg) != null && Number(entry.dmg) > 0);
  const advice = _failureMissionAdvice(reason, { shots: totalShots, hits: totalHits, remainingTargets: remaining,
    variant: m.variant, forbidRtb: m._careerMods?.forbidRtb, hasDamageRecord });
  if (advice) review.appendChild(node('p', 'mission-failure-review-advice', advice));
  body.appendChild(review);
}
// 结果页只重新组织既有展示节点；评级、记档及宿主回调已在调用前完成。
function _presentMissionResult(m, options) {
  const body = UI('mission-body');
  if (!body || !body.replaceChildren) return;
  if (HOST.readingHint) HOST.readingHint.stop('result');
  const node = (tag, cls, text) => {
    const element = document.createElement(tag);
    element.className = cls;
    if (text != null) element.textContent = String(text);
    return element;
  };
  const summary = node('section', 'mission-summary');
  summary.setAttribute('aria-label', '本次行动摘要');
  summary.appendChild(node('strong', 'mission-result-status', m.phase === 'failed' ? '行动未完成' : '行动完成 · 战果已结算'));
  const metrics = node('dl', 'mission-result-metrics');
  const values = options.grade ? [['评级', options.grade], ['总分', arcade ? arcade.score : 0], ['用时', fmtMissionTime(options.elapsed)]]
    : [['结果', '失败'], [m.variant === 'endless' ? '本波已摧毁' : '已摧毁', targets ? (targets.totalCount - targets.aliveCount) + '/' + targets.totalCount : '—'], ['用时', fmtMissionTime(options.elapsed)]];
  for (const [label, value] of values) {
    const metric = node('div', 'mission-metric');
    metric.appendChild(node('dt', '', label)); metric.appendChild(node('dd', '', value)); metrics.appendChild(metric);
  }
  summary.appendChild(metrics);
  if (options.reason) summary.appendChild(node('p', 'mission-result-reason', options.reason));
  const actions = body.querySelector('.mact');
  const share = body.querySelector('.mission-share');
  // v5-g2：「精彩回放」入口必须留在折叠战报之外——旧实现把 .rp-btn 一并塞进
  // 默认收起的 <details>，结算后看不到回放按钮（只能先展开完整战报才找得到）。
  const replay = body.querySelector('.rp-btn');
  const report = node('details', 'mission-report');
  report.appendChild(node('summary', '', '展开完整战报与行动后果'));
  // 移动原节点以保留星级、附加目标、战报和所有既有回归选择器。
  for (const child of [...body.children]) {
    if (child === actions || child === share || child === replay) continue;
    if ((m.phase === 'failed' && child.classList.contains('mission-failure-review'))
      || child.classList.contains('mstars') || child.classList.contains('mobj')
      || child.classList.contains('mstar-gap') || child.classList.contains('mcareer-summary')
      || (child.classList.contains('mhint') && child.textContent.startsWith('已解锁'))) summary.appendChild(child);
    else report.appendChild(child);
  }
  body.replaceChildren();
  if (actions) body.appendChild(actions);
  body.appendChild(summary);
  if (share) body.appendChild(share);
  if (replay) body.appendChild(replay);
  body.appendChild(report);
  body.scrollTop = 0;
  // 结果正文为实际滚动容器；仍归零外壳以兼容简报遗留滚动。
  const panel = UI('mission');
  if (panel) panel.scrollTop = 0;
  if (HOST.readingHint) HOST.readingHint.sync();
}

// ---- P5-G4 战报（2026-10-16）：结算面板末尾追加——分武器命中、击毁明细、中弹次数、
// 最高连击、得分来源、个人最佳对比。只读展示，不改评级与既有得分公式。
const _KILL_NAMES = { tank: '坦克', truck: '卡车', barrel: '油桶', drone: '无人机', balloon: '热气球', plane: '靶机',
  enemy: '敌直升机', radar: '雷达', sam: '防空导弹车', ammo: '弹药库', infantry: '步兵', moto: '摩托侦察兵' };
function _appendDebrief(m, prevBest) {
  const body = UI('mission-body');
  if (!body || !rig) return;
  const hb = m.hitsBy || { 1: 0, 2: 0, 3: 0 };
  const w = (name, used, hit) => used > 0
    ? '<i>' + name + ' 中 ' + hit + ' / 发 ' + used + '（' + Math.round(Math.min(1, hit / used) * 100) + '%）</i>'
    : '<i class="off">' + name + ' 未使用</i>';
  const used = missionAmmoUsed(m), gunU = used.gun, rkU = used.rk, hfU = used.hf;
  const st = arcade ? arcade.stats() : { killsBy: {}, killScore: 0 };
  const kills = Object.entries(st.killsBy).map(([k, n]) => (_KILL_NAMES[k] || k) + ' ×' + n).join(' · ') || '无';
  const as = arcade ? arcade.state() : null;
  const score = arcade ? arcade.score : 0;
  const src = arcade ? '击毁 ' + st.killScore + ' · 结算 ' + (m._settleBonus || 0) + (m._infBonus ? ' · 步兵全歼 ' + m._infBonus : '') +
    (m.civKills ? ' · 误伤平民 −' + m.civKills * CIV_PENALTY : '') : '—';
  let pb = '';
  if (prevBest != null) {
    pb = score > prevBest
      ? '<div class="mrow p5-pb new"><span>本关最佳</span><b>' + score + '　新纪录！（原 ' + prevBest + '）</b></div>'
      : '<div class="mrow p5-pb"><span>本关最佳</span><b>' + prevBest + '　本局差 ' + (prevBest - score) + '</b></div>';
  }
  body.insertAdjacentHTML('beforeend',
    '<div class="p5-deb"><div class="p5-deb-h">战报</div>' +
    '<div class="mrow"><span>武器</span><b class="p5-w">' + w('机炮', gunU, hb[1]) + w('火箭', rkU, hb[2]) + w('地狱火', hfU, hb[3]) + '</b></div>' +
    '<div class="mrow"><span>击毁</span><b>' + kills + '</b></div>' +
    '<div class="mrow"><span>中弹</span><b>' + (m.hitsTaken || 0) + ' 次' + ((m.hitsTaken || 0) === 0 ? '　无伤！' : '') + '</b></div>' +
    '<div class="mrow"><span>连击</span><b>×' + (as ? as.comboMax : 1) + '</b></div>' +
    '<div class="mrow"><span>来源</span><b>' + src + '</b></div>' +
    pb + '</div>');
  if (!document.getElementById('p5-deb-css')) {
    const s = document.createElement('style'); s.id = 'p5-deb-css';
    s.textContent = '.p5-deb{margin-top:8px;padding-top:6px;border-top:1px solid rgba(255,255,255,.15)}' +
      '.p5-deb-h{font-size:12px;letter-spacing:4px;opacity:.7;margin-bottom:2px}' +
      '.p5-deb .mrow span{flex:0 0 auto;white-space:nowrap;margin-right:12px}.p5-deb .mrow b{text-align:right}'+
      '.p5-w i{display:block;font-style:normal;white-space:nowrap}.p5-w i.off{opacity:.45}' +
      '.p5-pb.new b{color:var(--accent2)}';
    document.head.appendChild(s);
  }
}
// P6：失败路径——超时未全歼即失败，结果冻结并给出可重试入口
function failMission(reason) {
  const m = S._mission;
  if (!m || m.frozen) return;
  m.done = true; m.phase = 'failed'; m.frozen = true; m.failedReason = reason;
  if (HOST.threatFeedback) HOST.threatFeedback.reset();
  if (HOST.hideEndlessDrop) HOST.hideEndlessDrop();
  stopSortieCruise();
  radioSay('fail');   // E2 无线电
  const el = S.time - m.t0;
  UI('mission-title').textContent = '任务失败';
  // P8：失败归因可解释——damage=机体损伤过重强制返航；timeout=超时未全歼。
  // Phase 11 C2/C3：超时文案按变体时限（限时救援 240s→4 分钟），结算显示变体名称
  // Phase 20-B：fuel=燃油耗尽迫降；ammo=弹药耗尽未完成（返场补给是唯一补弹途径）
  const reasonTxt = reason === 'timeout' ? '超过 ' + fmtMissionTime(missionTimeout()) + ' 未达成目标'
    : reason === 'damage' ? '机体损伤过重（Lv.3）——被迫返航，任务失败'
    : m._careerMods?.forbidRtb && (reason === 'ammo' || reason === 'fuel')
      ? (reason === 'ammo' ? '弹药耗尽且目标未清' : '燃油耗尽') + '——铁人协议禁止返场补给'
    : reason === 'fuel' ? (m.variant === 'limited_ammo'
      ? '燃油耗尽——迫降失败（受限弹药任务禁止返场补给）'
      : '燃油耗尽——迫降失败（下次规划返场补给）')
    : reason === 'ammo' ? (m.variant === 'limited_ammo'
      ? '弹药耗尽且目标未清——受限弹药任务禁止返场补给'
      : '弹药耗尽且目标未清——返场补给窗口是唯一补弹途径')
    : reason === 'escaped' ? '敌机脱离战区——剩余敌机不足以凑满 ' + AIRSUP_KILLS + ' 架击落（逃机不再返场）'
    : reason === 'convoy' ? '车队完好度归零——护航失败'
    : reason === 'detected' ? '雷达暴露值已满——被防空火力锁定击落'
    : '任务条件未达成';   // v8-g3：未知键名（如 'failed'）不再原样显示英文
  UI('mission-body').innerHTML =
    '<div class="mrow"><span>挑战</span><b>' + missionVariant().name + '</b></div>' +
    '<div class="mrow"><span>结果</span><b style="color:var(--warn)">失败</b></div>' +
    '<div class="mrow"><span>原因</span><b>' + reasonTxt + '</b></div>' +
    '<div class="mrow"><span>用时</span><b>' + fmtMissionTime(el) + '</b></div>' +
    '<div class="mrow"><span>已摧毁</span><b>' + (targets.totalCount - targets.aliveCount) + '/' + targets.totalCount + '</b></div>' +
    '<div class="mrow"><span>机体受损</span><b>' + (targets ? targets._heliDmg : 0) + '</b></div>' +
    // 死因分析：损伤失败时说明"被谁、从哪、怎么避免"（其他失败原因有受击记录也展示）
    _deathAnalysisHtml(m) +
    '<div class="mhint">按 B 或点重试可再来一次</div>';
  if (!document.getElementById('p5-death-css')) {
    const s = document.createElement('style'); s.id = 'p5-death-css';
    s.textContent = '.p5-death{margin-top:8px;padding-top:6px;border-top:1px solid rgba(255,90,70,.35)}' +
      '.p5-death .p5-deb-h{font-size:12px;letter-spacing:4px;color:#ff8a70;margin-bottom:2px}' +
      '.p5-death .mrow span{flex:0 0 auto;white-space:nowrap;margin-right:12px}.p5-death .mrow b{text-align:right}' +
      '.p5-death .p5-w i{display:block;font-style:normal;white-space:nowrap}' +
      '.p5-death .p5-tip i{white-space:normal;text-align:left;font-weight:400;opacity:.9;line-height:1.45}' +
      '.p5-flight{margin-top:8px;padding-top:6px;border-top:1px solid rgba(240,180,90,.25)}' +
      '.p5-flight .p5-deb-h{color:#f0b45a}';
    document.head.appendChild(s);
  }
  UI('mission').classList.add('show');
  UI('mission').classList.remove('briefing');
  UI('mission').classList.add('fin');   // game3：战报可滚动
  UI('mission').classList.add('result'); UI('mission').classList.remove('active'); if (UI('mission').dataset) UI('mission').dataset.view = 'result';
  if (betty) { if (betty.settle) betty.settle(); betty.speak('MISSION FAILED'); }
  if (music) music.setMode('ambient');                       // Phase 13-S4：失败回落氛围
  const rb = UI('btn-mission-retry'); if (rb) rb.style.display = '';   // 结算后显示重试
  // Phase 18：失败不得分（结算奖励 0），连击清零；本局已得击毁分保留在 HUD
  if (arcade) arcade.onMissionFailed();
  if (HOST.career && HOST.career.recordSortieEnd) {
    const arcS = arcade ? arcade.state() : { kills: _kills, comboMax: 1, unlocked: [] };
    const cr = HOST.career.recordSortieEnd({
      won: false,
      variant: m.variant,
      wave: m.wave || 0,
      newBestWave: m._newBestWave, newBestScore: m._newBestScore,
      score: arcade ? arcade.score : 0,
      kills: arcS.kills,
      airKills: m._airKills || m._airDowns || 0,
      radarKilled: !!(arcade && arcade._radarKilled),
      comboMax: arcS.comboMax,
      ach: arcS.unlocked,
      stars: progress ? progress.totals().stars : 0,
    });
    if (m.variant === 'endless') {
      UI('mission-body').insertAdjacentHTML('beforeend',
        '<div class="mcareer-summary"><div class="p5-deb-h">无尽防守战报</div>' +
        '<div class="mrow"><span>推进波次</span><b>第 ' + (m.wave || 1) + ' 波' + (cr.newBestWave ? '（新纪录！）' : '') + '</b></div>' +
        '<div class="mrow"><span>本局总分</span><b>' + (arcade ? arcade.score : 0) + (cr.newBestScore ? '（新纪录！）' : '') + '</b></div></div>');
    }
  }
  // P2：关卡局失败——标题带关卡名，结算按钮区刷新（不记档）
  const LVf = _missionLevel();
  if (LVf) UI('mission-title').textContent = LVf.id + ' · ' + LVf.name + ' — 失败';
  if (HOST.operationUI) HOST.operationUI.result(LVf, { failed: true });
  if (LVf && HOST.onLevelResult) HOST.onLevelResult(null);
  _appendFailureDebrief(m, reason);
  if (typeof replayOffer === 'function') replayOffer();
  _presentMissionResult(m, { elapsed: el, reason: reasonTxt });
}
// P6：任务模式显式入口——标准起点（沙漠+正午+地面）+ 清全部任务相关状态。
// Phase 11 C1：startMission(variant) 接受变体参数（standard/timed_rescue/limited_ammo），
// 变体只标记 S._mission.variant 并影响弹药初始/时限/完成条件，不新建状态机。
// Phase 20-D：levelIdx（可选）= 战役关卡序号——startCampaign 经此进入，
// completeMission 按它记档（最高分/评级/成就/累计损伤+解锁链）；自由局
// 不传（levelIdx=null）→ 不入战役存档。
// 审核 2026-10-25：把"清任务相关状态"抽成公共函数，供两条重开路径共用。
// 背景：旧实现里 startMission 会复位树/步兵/平民/照明弹，而"重置靶场"按钮
//（72-uibind 的 resetRange）不会——同一个"重置"语义两种行为，点重置靶场后
// 上一局炸倒的树、死亡/开火中的步兵、打光的照明弹原地留着，与用户预期不符。
// 抽出后此处为唯一事实来源，两条路径行为一致。
// 由 72-uibind 经 HOST.resetScenario 调用（守拓扑：72 高编号可直接引用 70-* 的同级函数，
// 但走 HOST 更稳，避免将来 70-mission 重命名时静默失联）。
// v6-g3：resetScenarioState 体长受回归正则窗口约束，威胁/资源复位搬到此处（顺序不变）。
// 注意 kamikaze 复位仍留在主函数内（test_v5_drone_wiring 断言），调用位置夹在两者之间。
function _resetScenarioThreats() {
  if (samwar) samwar.reset();   // Phase 19：清 SAM（干扰弹/导弹/相位）
  if (damageSys) damageSys.reset();   // Phase 19：清机务损伤（含卡壳/过热处置）
  if (enemyAir) enemyAir.reset();   // Phase 20：清 A2A 状态
  if (narrative) narrative.resetStrikes();
  if (enemyVis) enemyVis.clearVisual();
  if (resources) resources.start();
}
// v6-g3（F1）：跨局瞬态。旧实现只在补给/空投抢修时清座舱裂纹，重试或重置靶场后
// 新局 FPV 仍是裂屏；备用雷达窗口按连续的 S.time 计，新局开场仍显示"备用雷达开机"；
// 上一局最后一击的特写（遮幅+慢动作）会带进新简报。
function _resetScenarioTransientFx() {
  S._crack = 0; S._redStrobe = 0; S._emi = 0;
  S._backupRadarUntil = 0; S._battlefieldEvent = '';
  if (narrative) narrative.backupRadar = false;
  const kc = HOST.killcam;   // 经宿主槽位（70-killcam 注册），不新增跨文件符号
  if (kc && (kc.on || kc.blending) && kc.end) kc.end();   // v7-fix：回切过渡中重试也立即结束
  S._hitstop = 0;
  // v8-g3：上局击毁慢动作/白闪/震屏与无线电字幕、优先级窗口不得带进新局
  //（否则新局开场台词被上局 fail/done 的高优先级窗口吞掉，字幕残留最长约 4 秒）
  S._slowmo = 0; S._flash = 0; S._shake = 0;
  const R = HOST.radio;   // 经宿主槽位（70-radio 注册）
  if (R) { R.curP = 0; R.until = 0; R.hideT = 0; if (R.el) R.el.classList.remove('on'); }
}
function resetScenarioState() {
  const hadDeployment = !!(S._mission && S._mission.deployment);
  resetSortie();
  applyOperationSpace(null);
  if (hadDeployment) {
    FLY.state = 'ground'; FLY.x = 0; FLY.z = 0; FLY.alt = 0; FLY.yaw = 0;
    FLY.pitch = 0; FLY.roll = 0; FLY.auto = false; FLY.fp = false; FLY.userAlt = null;
    FLY.vrs = false; FLY.vrsBuffet = 0; FLY.ige = 1.0;
    S._autoTO = false;
    if (fp && fp.active) fp.exitNormalized();
  }
  if (rig) { rig.retainImpacts = false; rig.clearImpacts(); }
  if (targets) {
    targets.retainWrecks = false;
    targets.reset();   // 先关闭跨波保留，再一次性释放当前与已退役残骸。
  }
  if (scenery) scenery.resetTrees();
  if (rig && rig.clearImpacts) rig.clearImpacts();
  if (air) air.reset();
  if (infantry) infantry.reset();   // P5-G2 步兵归位复活
  if (life) life.reset();   // 2026-10-18 平民/摩托归位
  resetNightOps();   // P5-G3 照明弹补满
  _resetScenarioThreats();   // SAM/机务/敌机/叙事/资源（顺序同旧内联）
  if (typeof kamikaze !== 'undefined') kamikaze?.reset();   // 自杀无人机
  _resetScenarioTransientFx();   // v6-g3：座舱裂纹/备用雷达/特写等跨局瞬态
  if (rig) { rig.clearTransient(); rig._dmgPenalty = 0; rig._fireBlocked = false; }
  _kills = 0; updateTargetHUD(null);
  if (typeof chainFx !== 'undefined') chainFx?.reset?.();
  if (HOST.replay) replayClear();
}
HOST.resetScenario = resetScenarioState;

// 选关、简报切换与续波共用同一主题入口。夜间协议只改变时段，保留波次天气。
function _applyMissionTheme(m) {
  const night = !!m._careerMods?.forceNight;
  const theme = m.variant === 'endless' ? HOST.career?.endlessWaveTheme?.(m.wave || 1, night) : null;
  m._waveTheme = theme || null;
  m._endlessWaveMul = theme ? theme.bonusMul : 1;
  m._endlessComboWinAdd = 0;
  if (typeof document === 'undefined' || !document.querySelector) return;
  const scene = m.levelId && HOST.levels ? HOST.levels.byId(m.levelId)?.scene : null;
  const env = night ? 'night' : (theme || scene)?.env;
  const weatherKey = theme ? theme.weather : scene ? scene.weather || 'none' : null;
  if (env && S.env !== env) document.querySelector('#env-row [data-env="' + env + '"]')?.click();
  if (weatherKey && S.weather !== weatherKey) document.querySelector('#weather-row [data-weather="' + weatherKey + '"]')?.click();
  // Sprint 5：黄昏开局的任务在 90 秒后渐变入夜（局内时段渐变；展示/训练关不触发）
  if (env === 'dusk' && m && !m.training && HOST._beginEnvTrend) HOST._beginEnvTrend('night', 90);
}

function startMission(variant, levelIdx, levelId, choice) {
  // 最终闭环修复（唯一相机所有权）：FPV 激活时经 exitNormalized 显式退出并
  // 完整规范化（camera.up/速度/输入累积/userAlt/S._alt/pitch/roll 全清）——
  // 裸 fp.exit 会残留 camera.up 旋转、驾驶速度与高度缓存，下一帧 FPV 改写
  // 高度/相机与任务复位/过场竞争。规范化完成才启动任务过场。
  if (fp && fp.active) fp.exitNormalized();
  const operationLevel = levelId && HOST.levels ? HOST.levels.byId(levelId) : null;
  const preparation = HOST.operations.preparation(operationLevel, choice || {});
  const deployment = HOST.operations.make(operationLevel, preparation);
  const oldMission = S._mission;
  if (!preparation) HOST.missionPreparation.restoreWeapons(oldMission);
  // P6 修复批：先固定任务场地（desert），再以最终 W.terrainKey 初始化救援——
  // 旧实现先 rescue.setTerrain(旧场地键) 再切 desert，救援生成依赖 loop 的
  // _rescueTerr 检测在下一帧间接修复（从 pad/grass/water 启动时幸存者/烟/信标
  // 不会立即可见）。顺序：切场地 → 用最终键初始化救援 → 同步 _rescueTerr。
  const surface = deployment ? deployment.terrain : 'desert';
  if (W.setTerrain) W.setTerrain(surface);
  const medium = surface === 'grass' ? 'grass' : surface === 'water' ? 'spray' : surface === 'pad' ? 'dust' : 'sand';
  if (washfx) washfx.setMedium(medium);
  if (audio) audio.setMedium(medium);
  const tk = W.terrainKey;                        // 最终场地键（desert）
  S._rescueTerr = tk;                             // 同步救援场地检测，防下帧重复触发
  // 清任务相关状态：靶场/空中目标复位、武器瞬态清空、救援重生成、HUD/击毁计数清零
  // 审核 2026-10-25：改调公共 resetScenarioState()（与"重置靶场"共用同一份清理逻辑）
  resetScenarioState();
  if (HOST.tacticalVisuals) HOST.tacticalVisuals.clear();
  // 最终闭环修复（救援状态跨任务泄漏）：用 resetRound 清 delivered/aboard 等
  // 终态并重新生成幸存者——setTerrain 会保留 delivered（同局切地形语义），
  // 但新任务轮次必须真正重置，否则 timed_rescue 上一局 delivered 泄漏使
  // 完成条件在未重新救援时即满足。
  if (rescue) rescue.resetRound(tk);
  // 下一轮动态事件/夜视状态在轮次 ID 确定后复位。
  // （_kills / updateTargetHUD 的清零已在 resetScenarioState() 内完成，此处不重复）
  // P14-A（幂等）：round 递增需在重建前捕获上一任务轮次阶段——简报/进行中
  // 重复点击"开始/重试"属同一轮，不得 roll（否则 cutscene 重排、power 重复播放）。
  // 仅"全新任务 / 上一轮已结算（done/failed）"才递增轮次（retry=新轮合法）。
  if (HOST.hideEndlessDrop) HOST.hideEndlessDrop();
  const prevM = S._mission;
  const prevPhase = prevM ? prevM.phase : null;
  const nextVariant = variant || 'standard';
  const nextIdx = (levelIdx == null ? null : levelIdx);
  const nextId = levelId || null;
  const targetChanged = !prevM || prevM.variant !== nextVariant || prevM.levelIdx !== nextIdx || prevM.levelId !== nextId;
  if (targetChanged && HOST.cutsceneState && HOST.cutsceneState.cancel) {
    HOST.cutsceneState.cancel();
  }
  const hasProg = typeof progress !== 'undefined' && progress;
  const careerStars = hasProg ? hasProg.totals().stars : 0;
  const careerAllUnl = !!(hasProg && hasProg.isAllUnlocked && hasProg.isAllUnlocked());
  const careerMods = (HOST.career && HOST.career.activeModifiers)
    ? HOST.career.activeModifiers(careerStars, careerAllUnl, !!MISSION_VARIANTS[nextVariant]?.train) : null;
  S._mission = { t0: null, gun0: null, rk0: null, hf0: null, shotsBy: { 1: 0, 2: 0, 3: 0 }, hits: 0, done: false,
    phase: 'briefing', failedReason: null, frozen: false, variant: nextVariant,
    // Phase 18：难度快照（本局冻结；结算/超时/AA 系数均读此值，任务中切面板不改）
    difficulty: (arcade && arcade.difficulty) || 'standard',
    // Phase 20-D：战役关卡序号（null=自由局不入档）
    levelIdx: nextIdx,
    // P2：游戏模式关卡 id（91-levels；null=非关卡局）。结算按它记星级（92-progress）
    levelId: nextId, deployment, preparation,
    _careerMods: careerMods };
  _applyMissionTheme(S._mission);
  // Sprint 5：连锁设施与本次任务部署点保持同一坐标偏移。
  if (typeof chainFx !== 'undefined' && chainFx && typeof chainFx.reset === 'function') {
    chainFx.reset(deployment ? deployment.offset : { x: 0, z: 0 });
  }
  // Sprint 6：三大新玩法状态机（10-tactical；enemyAir 先重置，避免对空敌机干扰低空突防）
  if (typeof HOST !== 'undefined' && typeof HOST.makeTactical === 'function'
      && (nextVariant === 'convoy_escort' || nextVariant === 'multi_rescue' || nextVariant === 'low_radar_run')) {
    tactFx = HOST.makeTactical(nextVariant, { offset: deployment ? deployment.offset : null,
      tactical: operationLevel && operationLevel.layout && operationLevel.layout.tactical });
    S._mission._tact = tactFx;
  }
  if (typeof samwar !== 'undefined' && samwar && samwar.setCareerMods) samwar.setCareerMods(careerMods);
  if (typeof damageSys !== 'undefined' && damageSys && damageSys.setCareerMods) damageSys.setCareerMods(careerMods);
  if (preparation && oldMission && oldMission._preparationWeaponPreference) {
    S._mission._preparationWeaponPreference = oldMission._preparationWeaponPreference;
  }
  HOST.missionPreparation.syncWeapons();
  applyOperationSpace(deployment);
  // Phase 18：本局计分/连击/成就状态清零（最高分与跨局变体记录保留）
  if (arcade) arcade.onMissionStart();
  S._baseFound = false;
  // Phase 13-S4：任务开始 → 战斗配乐（鼓点+贝斯；垫乐压低）
  if (music) music.setMode('battle');
  // Phase 13-M6：任务 cutscene（round 制：每新任务轮次或切换不同关卡/变体时递增）；rescue
  // replay 标记复位（新轮次重新具备资格）
  const isNewRound = targetChanged || prevPhase === null || prevPhase === 'done' || prevPhase === 'failed';
  if (isNewRound) S._missionRound = (S._missionRound || 0) + 1;   // 新轮次 ID（round 制）
  // 新一轮清空动态事件与夜视状态；同一任务 seed 重试可复现。
  if (battlefield) battlefield.reset(S._missionRound, nextId);
  if (nightVision) nightVision.reset();
  if (HOST.threatFeedback) HOST.threatFeedback.reset({ full: true });
  S._rescueCut = false; S._winchCam = false;   // game5：新一轮清绞车镜头标记
  // 弹药恢复满 + 按变体应用（受限弹药减半、切回标准即满弹）——重试不累积
  applyVariantAmmo();
  // Phase 20-A：A2A 敌机编队进场——巡逻锚=敌方基地方位（靶场基地外延环）。
  // spawn 在敌机 reset 之后（startMission 统一入口），2 机从巡逻环就位。
  const VT = MISSION_VARIANTS[S._mission.variant];
  if (VT && VT.train && targets) targets.applyTraining(VT.bench);   // P3：训练关布场（reset 之后）
  // P3c：关卡独立布场 / 救援点 / 威胁（数据在 91-levels 的 level.layout）
  const LVd = S._mission.levelId && HOST.levels ? HOST.levels.byId(S._mission.levelId) : null;
  const LO = LVd && LVd.layout;
  if (LO && LO.units && targets) targets.applyLayout(deployment ? HOST.operations.units(LO.units, deployment.offset) : LO.units);
  if (LO && LO.rescueAt) _placeRescue(LO.rescueAt.x + (deployment ? deployment.offset.x : 0), LO.rescueAt.z + (deployment ? deployment.offset.z : 0));
  else if (deployment && !deployment.training) _placeRescue(deployment.offset.x + 26, deployment.offset.z - 14);
  if (S._mission._tact && S._mission._tact.variant === 'multi_rescue' && rescue) {
    const h0 = S._mission._tact.currentHostage();
    if (h0) _placeRescue(h0.x, h0.z);
  }
  if (enemyAir && targets && targets.baseCenter && !(VT && (VT.train || VT.noAirStart)) && !(LO && LO.noAir)) {
    // C005：锚点快照进 mission——制空作战续波必须用与首波同一锚点（无尽模式推后至 z=80 外空域）
    if (S._mission.variant === 'endless') {
      S._mission._airAnchor = { x: 0, z: 80 };
    } else {
      S._mission._airAnchor = deployment ? { ...deployment.airAnchor } : (LO && LO.airAnchor) ? { x: LO.airAnchor.x, z: LO.airAnchor.z }
        : { x: targets.baseCenter.x, z: targets.baseCenter.z };   // P3c：关卡可移出基地
    }
    enemyAir.spawn(S._mission._airAnchor);
  }
  // v5-drone：自杀无人机只在关卡表判定的中后期战役关出现（KamikazeModule.countFor：
  // 第 3 章起、非 noAir、非峡谷突防/限时救援）；1-1 等训练关与自由局恒 0 架。
  if (typeof kamikaze !== 'undefined' && kamikaze && LVd && !(VT && VT.train)) {
    const kn = kamikaze.countFor(LVd);
    if (kn > 0) {
      const a = S._mission._airAnchor || (deployment && deployment.airAnchor)
        || (targets && targets.baseCenter ? { x: targets.baseCenter.x, z: targets.baseCenter.z } : null);
      kamikaze.spawn(kn, a, LVd.id);
    }
  }
  // 回到地面停放态，简报先出（规范化全部飞行状态——FPV 退出后的残留一并清零）
  FLY.state = 'ground'; FLY.alt = 0; FLY.x = 0; FLY.z = 0; FLY.yaw = deployment ? deployment.home.yaw : 0;
  FLY.pitch = 0; FLY.roll = 0; FLY.fp = false;
  FLY.auto = false; FLY.userAlt = null;   // B2：任务复位补全飞行残留（初值见 45-flight）
  FLY.vrs = false; FLY.vrsBuffet = 0; FLY.ige = 1.0;   // 触地清理同值，防跨任务残留
  const rb = UI('btn-mission-retry'); if (rb) rb.style.display = 'none';  // 新一轮开始隐藏重试
  showMissionBriefing();
  // 开场目标导览与进场过场（在 applyTraining / applyLayout / _placeRescue 全部就位后启动，确保导览读取真实布局坐标）
  if (HOST.cutsceneState) HOST.cutsceneState.maybe('mission', S._missionRound);
}
// Phase 20-D：战役关卡入口——按解锁链选关（canPlay 门控），快照难度并进入
// 对应变体；levelIdx 记进 S._mission 供结算记档。
function startCampaign(i) {
  if (!campaign || !campaign.canPlay(i)) { toast('该关卡尚未解锁——前关达 B 评级解锁下一关'); return; }
  const p = campaign.levelParams(i);
  if (!p) return;
  if (arcade) arcade.setDifficulty(p.difficulty);
  startMission(p.variant, i);
  toast('战役 ' + p.name + '——难度 ' + arcade.diffName(p.difficulty));
}
// P6：从简报/结算进入进行中（简报确认按钮/接近触发共用）
function beginMission() {
  const m = S._mission;
  if (!m || m.phase !== 'briefing') return;
  // 三种过场入口统一从实际离地开始，整备/阅读简报不消耗出动时限。
  if (m.deployment && FLY.state === 'ground') return;
  m.phase = 'active'; UI('mission').classList.remove('fin');   // game3
  // 正式游戏进入可操作阶段后让出战场；挂载与键位仍可从顶栏面板或暂停页进入。
  if (HOST.appMode && HOST.appMode.mode === 'play' && HOST.setControlPanel) HOST.setControlPanel(false);
  // 同步解除上一帧由 briefing 写入的循环闩锁；当前 phase 已切为 active，
  // 实际发射门控此刻安全解除，无需等下一帧更新循环。
  if (rig) rig._fireBlocked = false;
  radioSay('start');   // E2 无线电开场
  if (m.t0 == null) m.t0 = S.time;
  if (m.gun0 == null) { m.gun0 = rig ? rig.gunAmmo : 0; m.rk0 = rig ? rig.rocketAmmo : 0; m.hf0 = rig ? rig.hfAmmo : 0; }
  if (!m.shotsBy) m.shotsBy = { 1: 0, 2: 0, 3: 0 };
  const ae = document.activeElement;
  if (ae && ae.closest && ae.closest('#mission') && ae.blur) ae.blur();
  // 任务进行中靶场必须启用（直接设状态源；不依赖 72-uibind 闭包内的 syncTargetsVis）
  if (targets) { targets.enabled = true; for (const t of targets.targets) t.group.visible = t.alive; }
  // 2026-10-19：游戏模式开打时切到作战视角（70-camera setView 内按模式取景）；FPV/过场持有镜头时不动
  if (HOST.appMode && HOST.appMode.mode === 'play' && !(HOST.fp && HOST.fp.active) && !(HOST.camSeq && HOST.camSeq.owner)) setView(0);
  updateMissionPanel();
}
// P6：重试——与 startMission 相同清场语义（任务面板由 startMission 重新渲染）。
// Phase 11 C3：重试同一变体（保留当前 variant，不做默认回退）
// Phase 20-D：同时保留战役关卡序号（重试同一关）
function retryMission() {
  const m = S._mission;
  const v = (m && m.variant) || 'standard';
  const li = m ? m.levelIdx : null;
  startMission(v, li, m ? m.levelId : null);
  // 本地修补：重试不走 startLevel，70-play 的 syncPlayActions 不会被调——顶栏
  // "下一关 X →"按钮与 playState.next 残留旧局状态，新局按 N 会中途跳关。
  // onLevelResult 即 syncPlayActions 的宿主出口，phase 已非 done 时会清干净。
  if (HOST.onLevelResult) HOST.onLevelResult();
  toast(HOST.keyBindings ? HOST.keyBindings.formatHint('任务已重置——按 T 起飞出发') : '任务已重置——按 T 起飞出发');
}

// 2026-11-08 P2-2：帧逻辑（_tickMission / _tickMissionMaps）已拆到
// 70-missiontick.js；本文件只留任务状态、简报 UI 与结算流程。
