// ============================================================
// 72-uibind.js — UI 绑定与事件路由（从 70-app.js 拆出）
// ============================================================
// bindUI 是唯一入口，boot() 尾部调用一次；引用的全部符号
//（S/W/renderer/composer/apache/rig/…）都是同 IIFE 顶层声明。
// ============================================================

// —— 无障碍补齐 ——
// 面板里的 .chip 是 div 伪按钮：鼠标能点，键盘 Tab 到不了、读屏软件也念不出
// 它是可操作控件。这里统一升级为 role=button + tabindex=0 + 回车/空格触发。
// 不改成真 <button> 是为了不动既有 CSS 和 12 处 onclick 绑定；语义与键盘可达
// 靠属性补齐即可。views 机位条在 bindUI 之前就建好了，所以一次扫描能全覆盖。
// aria-pressed 用 MutationObserver 镜像 .on 类：现有六处 setter 都是
// classList.toggle('on', …)，观察 class 变化比逐个改 setter 更不容易漏。
function enhanceA11y() {
  const chips = document.querySelectorAll('.chip');
  for (const c of chips) {
    if (!c.getAttribute('role')) c.setAttribute('role', 'button');
    if (!c.hasAttribute('tabindex')) c.tabIndex = 0;
    // 有 data-scheme/env/terrain/sfx 的是互斥选项组，语义上更接近开关按钮；
    // Phase 11 X1：模式 chip（data-mode）与任务变体 chip（data-variant）同规则；
    // Phase 13-M4：天气 chip（data-weather）同规则
    if (c.dataset.scheme || c.dataset.env || c.dataset.terrain || c.dataset.sfx
        || c.dataset.mode || c.dataset.variant || c.dataset.weather) {
      c.setAttribute('aria-pressed', c.classList.contains('on') ? 'true' : 'false');
    }
    c.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      // 机位 radio 已消费的激活键仍拦住全局空格，但不能再生成第二次 click。
      if (e.defaultPrevented) { e.stopPropagation(); return; }
      e.preventDefault();          // 空格默认滚动页面，且会与"启停旋翼"全局键冲突
      e.stopPropagation();         // 防止冒泡到 window 的键位路由（空格=启停旋翼）
      c.click();
    });
  }
  // .on 类变化 → aria-pressed 同步（只在用户切换时触发，不是逐帧开销）
  const obs = new MutationObserver(muts => {
    for (const m of muts) {
      const el = m.target;
      if (el.hasAttribute('aria-pressed')) {
        el.setAttribute('aria-pressed', el.classList.contains('on') ? 'true' : 'false');
      }
    }
  });
  for (const c of chips) {
    if (c.hasAttribute('aria-pressed')) obs.observe(c, { attributes: true, attributeFilter: ['class'] });
  }
}

// Q1：绞车 / 两类干扰动作——键盘 K / J / ; 与触屏键共用
function actHoist() { if (rescue && apache) rescue.toggle(apache.root.position); }
function actChaff() {
  if (!samwar) return;
  if (samwar.dispenseFlare()) toast('热焰弹投放——剩余 ' + samwar.flares + ' 发');
  else toast(samwar.flares > 0 ? '热焰弹冷却中…' : '热焰弹已耗尽');
}
function actRadarChaff() {
  if (!samwar) return;
  if (samwar.dispenseChaff()) toast('箔条投放——剩余 ' + samwar.chaffs + ' 发');
  else toast(samwar.chaffs > 0 ? '箔条冷却中…' : '箔条已耗尽');
}
HOST.dispenseChaff = actChaff; // 保留历史宿主入口，J / 手柄 LB 仍投热焰弹
HOST.dispenseRadarChaff = actRadarChaff;

// 机务处置的唯一入口：复用原损伤状态机与任务装填门控，不复制计时/冷却规则。
HOST.serviceActions = (() => {
  let expanded = false;
  const displayKey = (action, fallback) => {
    const key = HOST.keyBindings && HOST.keyBindings.display ? HOST.keyBindings.display(action) : '';
    return key || fallback;
  };
  const buttons = () => ({ cycle: UI('service-cycle'), reboot: UI('service-reboot'),
    power: UI('service-power'), reload: UI('service-reload') });
  const blocked = () => !!((HOST.uiSession && HOST.uiSession.paused)
    || HOST.isGameplayInputBlocked()
    || (HOST.cutsceneState && HOST.cutsceneState.isOn && HOST.cutsceneState.isOn()));
  const close = () => {
    expanded = false;
    const panel = UI('service-panel'), toggle = UI('service-toggle');
    if (panel) panel.hidden = true;
    if (toggle) toggle.setAttribute('aria-expanded', 'false');
  };
  const state = () => {
    const d = damageSys, s = d && d.state ? d.state() : null;
    const m = S._mission;
    const busy = !!(s && (s.jamBusy || s.rebootBusy));
    const cooldown = !!(s && (s.jamCool > 0 || s.rebootCool > 0));
    let guidance = '';
    if (s && s.jammed && !s.jamBusy) guidance = s.jamCool > 0
      ? '上膛机构冷却中 · ' + Math.ceil(s.jamCool) + ' 秒后可重新上膛'
      : '武器卡壳 · 按 ' + displayKey('cycle', 'N') + ' 重新上膛';
    else if (s && s.hudDead) guidance = '航电重启中 · 读数恢复后继续任务';
    else if (s && s.hudFail) guidance = s.rebootCool > 0
      ? '航电读数间歇失效 · 重启冷却 ' + Math.ceil(s.rebootCool) + ' 秒'
      : '航电读数间歇失效 · 按 ' + displayKey('reboot', 'I') + ' 重启';
    else if (s && s.overheat >= 1 && !s.mitigate) guidance = '引擎超温 · 按 ' + displayKey('power', 'U') + ' 降功率持续冷却';
    else if (s && s.mitigate) guidance = '引擎降功率处置中 · ' + Math.round(s.overheat * 100) + '% 温度';
    else if (busy) guidance = '机务处置进行中';
    else if (cooldown) guidance = '机务处置冷却中';
    else guidance = '待命 · 卡壳时上膛，航电失效时重启，引擎超温时降功率';
    return Object.freeze({ available: !!d, jammed: !!(s && s.jammed), jamBusy: !!(s && s.jamBusy),
      jamCool: s ? s.jamCool : 0, hudFail: !!(s && s.hudFail), hudDead: !!(s && s.hudDead),
      rebootBusy: !!(s && s.rebootBusy), rebootCool: s ? s.rebootCool : 0,
      overheat: s ? s.overheat : 0, mitigate: !!(s && s.mitigate),
      reloadAllowed: !m, limitedAmmo: !!(m && m.variant === 'limited_ammo'), guidance });
  };
  const action = name => {
    if (blocked() || !damageSys && name !== 'reload') { close(); return false; }
    if (name === 'power') {
      damageSys.mitigate = !damageSys.mitigate;
      toast(damageSys.mitigate ? '引擎降功率处置——功率上限 -15%，持续降温' : '引擎恢复正常功率');
      return true;
    }
    if (name === 'cycle') {
      if (!damageSys.jammed) { toast('武器未卡壳，无需上膛'); return false; }
      if (damageSys.weaponsCycle()) { toast('重新上膛中…（3 秒）'); return true; }
      toast(damageSys.wcCool > 0 ? '上膛机构冷却中…' : '上膛进行中…'); return false;
    }
    if (name === 'reboot') {
      if (damageSys.avionicsReboot()) { toast('航电重启中…（2 秒，读数全黑）'); return true; }
      toast(damageSys.abCool > 0 ? '航电重启冷却中…' : '重启进行中…'); return false;
    }
    if (name === 'reload') return HOST.requestWeaponReload();
    return false;
  };
  const sync = () => {
    const panel = UI('service-panel'), toggle = UI('service-toggle');
    if (!panel || !toggle) return state();
    if (blocked() || S.app === 'menu' || document.hidden) close();
    const s = state(), b = buttons();
    // 收起时仍给出可执行建议；航电读数失效也不遮挡独立机务入口。
    const alert = UI('service-alert'), faults = [];
    if (s.jammed) faults.push(s.jamBusy ? '上膛中' : s.jamCool > 0 ? '卡壳 · 上膛冷却中' : '卡壳 → 上膛 · ' + displayKey('cycle', 'N'));
    if (s.hudDead || s.hudFail) faults.push(s.rebootBusy ? '航电重启中' : s.rebootCool > 0 ? '航电失效 · 重启冷却中' : '航电失效 → 重启 · ' + displayKey('reboot', 'I'));
    if (s.overheat >= 1) faults.push(s.mitigate ? '超温 · 降功率冷却中' : '超温 → 降功率 · ' + displayKey('power', 'U'));
    if (alert) {
      const text = faults.join(' / ');
      if (alert.textContent !== text) alert.textContent = text;
      alert.hidden = expanded || !text;
    }
    if (toggle.getAttribute('aria-expanded') !== String(expanded)) toggle.setAttribute('aria-expanded', String(expanded));
    if (panel.hidden === expanded) panel.hidden = !expanded;
    // v6-g4：HUD 2Hz 调用——文本/属性无变化时不写 DOM（原实现每次重写 4 个按钮与 title）
    const setText = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
    if (b.power) {
      setText(b.power, (s.mitigate ? '恢复功率 · ' : '降功率 · ') + displayKey('power', 'U'));
      if (b.power.getAttribute('aria-pressed') !== String(s.mitigate)) b.power.setAttribute('aria-pressed', String(s.mitigate));
    }
    setText(b.cycle, s.jamBusy ? '重新上膛中…' : s.jamCool > 0 ? '上膛冷却 ' + Math.ceil(s.jamCool) + '秒' : '重新上膛 · ' + displayKey('cycle', 'N'));
    setText(b.reboot, s.hudDead ? '航电重启中…' : s.rebootCool > 0 ? '重启冷却 ' + Math.ceil(s.rebootCool) + '秒' : '航电重启 · ' + displayKey('reboot', 'I'));
    setText(b.reload, (s.reloadAllowed ? '装填弹药 · ' : s.limitedAmmo ? '补弹受限 · ' : '返场补给 · ') + displayKey('reload', 'V'));
    for (const key of ['cycle', 'reboot', 'power', 'reload']) {
      const dis = !s.available || (key === 'cycle' && s.jamBusy) || (key === 'reboot' && s.rebootBusy);
      if (b[key] && b[key].disabled !== dis) b[key].disabled = dis;
    }
    const note = UI('service-status');
    if (note && note.textContent !== s.guidance) note.textContent = s.guidance;
    const tt = expanded ? '收起机务处置' : '展开机务处置';
    if (toggle.title !== tt) toggle.title = tt;
    return s;
  };
  const syncBlock = () => {
    if (expanded && (blocked() || S.app === 'menu' || document.hidden)) close();
  };
  return {
    state, action, sync, syncBlock, close,
    open() { if (blocked() || S.app === 'menu' || document.hidden) return false; expanded = true; sync(); return true; },
    toggle() { if (expanded) close(); else this.open(); sync(); return expanded; },
  };
})();

const FPV_SENS_KEY = 'ah64_fpv_sensitivity';
function clampFpvSensitivity(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(Math.max(0.5, Math.min(2, n)) * 10) / 10 : 1;
}
function loadFpvSensitivity() {
  try {
    const raw = localStorage.getItem(FPV_SENS_KEY);
    return raw == null || String(raw).trim() === '' ? 1 : clampFpvSensitivity(raw);
  } catch (_) { return 1; }
}
function persistFpvSensitivity(value) {
  const next = clampFpvSensitivity(value);
  try { localStorage.setItem(FPV_SENS_KEY, String(next)); } catch (_) { /* 隐私模式或配额满时保持本局设置 */ }
  return next;
}

function bindUI() {
  const bindingHint = text => HOST.keyBindings ? HOST.keyBindings.formatHint(text) : text;
  const btnStart = UI('btn-start');
  const serviceToggle = UI('service-toggle'), servicePanel = UI('service-panel');
  const serviceActions = HOST.serviceActions;
  if (serviceToggle && servicePanel) {
    serviceToggle.addEventListener('click', e => { e.stopPropagation(); serviceActions.toggle(); });
    serviceToggle.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.stopPropagation();
        // 首次按键保留原生 click；长按重复 keydown 不得反复展开/收起面板。
        if (e.repeat) e.preventDefault();
      }
    });
    servicePanel.addEventListener('pointerdown', e => e.stopPropagation());
    servicePanel.addEventListener('click', e => e.stopPropagation());
    servicePanel.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.stopPropagation();
        // 首次按键保留原生 click；长按重复 keydown 不得再次执行机务动作。
        if (e.repeat) e.preventDefault();
      }
    });
    for (const [id, action] of [['service-cycle', 'cycle'], ['service-reboot', 'reboot'],
      ['service-power', 'power'], ['service-reload', 'reload']]) {
      const button = UI(id);
      if (button) button.addEventListener('click', e => {
        e.stopPropagation(); serviceActions.action(action); serviceActions.sync();
      });
    }
    UI('service-close').addEventListener('click', e => { e.stopPropagation(); serviceActions.close(); });
    const closeOnPageState = new MutationObserver(() => {
      if (document.body.classList.contains('app-menu') || document.body.classList.contains('session-paused')) serviceActions.close();
    });
    closeOnPageState.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    addEventListener('blur', serviceActions.close);
    document.addEventListener('visibilitychange', () => { if (document.hidden) serviceActions.close(); });
  }
  // P6：三模式定位（展示/训练/任务）+ 任务入口
  const modeRow = UI('mode-row');
  const setMode = key => {
    // P6 修复批：离开任务模式（切到 show/train）时，briefing/active/frozen 的
    // 任务一律统一清理——否则 S._mission 残留，loop 仍会继续计时/推进/完成/超时，
    // 违反"展示模式零任务污染"。清理走 resetRange 同一路径（不复制第二套逻辑）；
    // 从 show/train 切回 mission 不自动生成旧任务，必须由"开始任务"入口重建。
    if (S.mode === 'mission' && key !== 'mission') {
      resetRange();
    }
    // Phase 11 T1：训练路径不阻塞展示模式——切出 train（show/mission）即清除训练状态
    if (S.mode === 'train' && key !== 'train') {
      S._train = 0; S._trainFp = S._trainOrbit = S._trainRescue = false;
    }
    S.mode = key;
    [...modeRow.children].forEach(c => c.classList.toggle('on', c.dataset.mode === key));
    const act = UI('mission-actions');
    act.style.display = key === 'mission' ? '' : 'none';
    if (key === 'mission' && !S._mission) {
      // 首次进入任务模式：仅给出入口（不自动开始），用户点"开始任务"
      toast('任务模式：点「开始任务」进入统一任务');
    }
    // 训练模式（Phase 11 T1/T5）：结构化分步引导替换单条 toast。
    // S._train（1..5，0=关）与首访引导 S._guide（1..3）互不混用——首访任意
    // 模式触发、训练仅 train 模式触发；不新建独立步骤管理器（S 即状态源）。
    if (key === 'train') {
      if (S._guide > 0) S._guide = 0;   // T2：进入训练先完成/跳过首访引导
      if (!S._train) {
        S._train = 1;
        S._trainFp = S._trainOrbit = S._trainRescue = false;
        let done = false;
        try { done = localStorage.getItem('ah64_train') === '5'; } catch (e) {}
        toast(bindingHint(done ? '重新训练？按 Esc 跳过——' + TRAIN_NUM[0] + '/⑤ ' + TRAIN_STEPS[0]
                  : '训练 ' + TRAIN_NUM[0] + '/⑤ ' + TRAIN_STEPS[0]), trainToastMs());
      } else {
        // 重入提示补当前步操作指令（用户反馈：原提示只说"继续第 N 步"
        // 没说该做什么——补上 TRAIN_STEPS 具体按键；guide 条另有常驻）
        toast(bindingHint('训练 ' + TRAIN_NUM[S._train - 1] + '/⑤ ' + TRAIN_STEPS[S._train - 1] + '（按 Esc 跳过）'), trainToastMs());
      }
    }
  };
  [...modeRow.children].forEach(c => c.onclick = () => setMode(c.dataset.mode));
  HOST.setPlayMode = setMode;   // P1：70-appmode 经宿主切玩法模式（同一清理路径）
  UI('btn-mission-start').onclick = () => {
    if (S.mode !== 'mission') setMode('mission');
    startMission();
    toast(bindingHint('任务简报已下发——按 T 起飞出发，接近基地后锁定攻击'));
  };
  UI('btn-mission-retry').onclick = () => {
    if (S.mode !== 'mission') setMode('mission');
    retryMission();
  };

  const setRun = on => {
    if (!on && FLY.state !== 'ground') { toast('飞行中禁止关停发动机'); return; }
    S.running = on;
    btnStart.textContent = on ? '关停旋翼' : '启动旋翼';
    btnStart.classList.toggle('on', on);
  };
  btnStart.onclick = () => setRun(!S.running);

  // 起飞 / 降落：旋翼转速不足禁止起飞
  const toggleFly = () => {
    if (FLY.state === 'ground') {
      if (!S.running || S.spin < FLY.MIN_SPIN) {
        // 第二轮 A（2026-10-23）：游戏关卡里按 T 不用先记"先空格"——旋翼没开就顺手启动，
        // 转速到 92% 由 70-loop 自动起飞（S._autoTO）。展示/旧全功能模式保持原提示。
        if (appState.mode === 'play' && S.mode === 'mission') {
          if (!S.running) setRun(true);
          S._autoTO = true;
          if (HOST.operationUI && HOST.operationUI.syncPreparationLock && HOST.missionPreparation)
            HOST.operationUI.syncPreparationLock(HOST.missionPreparation.locked());
          toast('旋翼启动中——转速够了自动起飞');
          return;
        }
        // Sprint 4 街机快飞：一键起飞（冷机也先热机，转速到 92% 自动离地）
        if (S.arcadeFly) {
          if (!S.running) setRun(true);
          S._autoTO = true;
          if (HOST.operationUI && HOST.operationUI.syncPreparationLock && HOST.missionPreparation)
            HOST.operationUI.syncPreparationLock(HOST.missionPreparation.locked());
          toast('街机快飞：热机并自动起飞中…');
          return;
        }
        toast('旋翼转速不足，先启动并等待转速达到 92% 以上');
        return;
      }
      FLY.state = 'up';
      if (HOST.operationUI && HOST.operationUI.syncPreparationLock && HOST.missionPreparation)
        HOST.operationUI.syncPreparationLock(HOST.missionPreparation.locked());
    } else if (FLY.state === 'hover') {
      FLY.state = 'down';
    } else {
      toast('起飞/降落进行中…');
    }
    syncFlyText();
  };
  UI('btn-fly').onclick = toggleFly;
  syncFlyText();

  const ck = (id, fn) => { const e = UI(id); e.onchange = () => fn(e.checked); };
  ck('chk-disc', v => S.disc = v);
  ck('chk-vib', v => S.vib = v);
  ck('chk-scan', v => S.scan = v);
  {
    const ca = UI('chk-assist');
    let savedAssist = false;
    try { savedAssist = localStorage.getItem('ah64_assist') === '1'; } catch (_) {}
    S.flightAssist = savedAssist;
    if (ca) ca.checked = savedAssist;
    ck('chk-assist', v => {
      S.flightAssist = v;
      try { localStorage.setItem('ah64_assist', v ? '1' : '0'); } catch (_) {}
      toast(v ? '飞控模式：稳飞辅助（自动刹停悬停 · 抑制涡环失速）' : '飞控模式：标准拟真（完整惯性 · 涡环/侧风）');
    });
  }
  // Sprint 4：街机快飞开关（默认关闭，持久化 ah64_arcade_fly）——开启后：热机一键起飞 + 准星智能吸附
  {
    const cx = UI('chk-arcade');
    let savedArcadefly = false;
    try { savedArcadefly = localStorage.getItem('ah64_arcade_fly') === '1'; } catch (_) {}
    S.arcadeFly = savedArcadefly;
    if (cx) cx.checked = savedArcadefly;
    ck('chk-arcade', v => {
      S.arcadeFly = v;
      try { localStorage.setItem('ah64_arcade_fly', v ? '1' : '0'); } catch (_) {}
      toast(v ? '街机快飞已开启：热机一键起飞 + 准星智能吸附（上限 ' + ASSIST_CFG.MAX_DEG + '°）' : '街机快飞已关闭：恢复拟真手感');
    });
  }
  // Sprint 4：手柄 Dual-Rumble 总开关（默认开启；关闭后所有震动请求一律静默）
  {
    const cr = UI('chk-padrumble');
    let savedRumble = true;
    try { const sv = localStorage.getItem('ah64_pad_rumble'); if (sv === '0') savedRumble = false; } catch (_) {}
    S.padRumble = savedRumble;
    if (cr) cr.checked = savedRumble;
    ck('chk-padrumble', v => {
      S.padRumble = v;
      try { localStorage.setItem('ah64_pad_rumble', v ? '1' : '0'); } catch (_) {}
      toast(v ? '手柄震动已开启（Dual-Rumble：机炮弱高频 · 火箭中 · 中弹/爆炸强低频）' : '手柄震动已关闭');
    });
  }
  // Sprint 4：陀螺仪微调瞄准（必须用户显式勾选授权；iOS 走 DeviceOrientationEvent.requestPermission）
  {
    const cg = UI('chk-gyro');
    if (cg) {
      cg.checked = false;
      ck('chk-gyro', v => {
        if (HOST.requestGyroAim) HOST.requestGyroAim(v, ok => { cg.checked = !!ok; });
      });
    }
  }
  const rBtn = UI('tac-radar-range');
  if (rBtn) rBtn.onclick = () => { if (HOST.cycleRadarRange) HOST.cycleRadarRange(); };
  ck('chk-shadow', v => { apache.setShadows(v); W.pad.receiveShadow = v; });
  ck('chk-wire', v => apache.setWireframe(v));
  ck('chk-auto', v => orbit.auto = v);
  ck('chk-labels', v => {
    S.labels = v;
    labelBox.style.display = v ? 'block' : 'none';
    if (!v) hideLabelInfo();   // P2-B3：关闭标签时解说牌一并隐藏
    if (v) updateLabels();
  });
  labelBox.style.display = 'none';

  const wp = () => {
    if (S._mission && S._mission.preparation) {
      HOST.missionPreparation.syncWeapons();
      return;
    }
    apache.setWeapons({
      hellfire: UI('chk-hellfire').checked,
      rockets: UI('chk-rocket').checked,
      gun: UI('chk-gun').checked,
      radar: UI('chk-radar').checked,
    });
    // 挂载重开不复活已离架的地狱火
    if (rig) for (const n of rig.launched) n.visible = false;
  };
  ck('chk-hellfire', wp); ck('chk-rocket', wp); ck('chk-gun', wp); ck('chk-radar', wp);

  // 武备：机炮按住连发 / 火箭按住连发 / 地狱火单发 / 装填
  // 按钮自身指针捕获与释放，避免 window 级 pointerup 误停多指触控中的 77-mobilefire 扳机
  const holdBtn = (btn, prop) => {
    btn.addEventListener('pointerdown', e => {
      e.preventDefault(); if (!rig) return;
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
      rig.setTrigger('panel', prop, true); btn.classList.add('on');
    });
    const rel = () => {
      if (!btn.classList.contains('on')) return;
      if (rig) rig.setTrigger('panel', prop, false);
      btn.classList.remove('on');
    };
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) btn.addEventListener(ev, rel);
  };
  const gunBtn = UI('btn-gun');
  holdBtn(gunBtn, 'gun');
  const rkBtn = UI('btn-rk');
  holdBtn(rkBtn, 'rocket');
  const notifyHfUnavailable = () => {
    if (rig && rig.isFireBlocked && rig.isFireBlocked()) return;
    const mission = S._mission;
    if (mission && (mission.phase === 'briefing' || mission.frozen)) return;
    const r = rig && rig.weaponReadiness ? rig.weaponReadiness('hf') : null;
    if (r && r.state === 'offline') toast(r.reason + '，' + r.action);
    else toast('地狱火已打完或未挂载，' + weaponReloadHint());
  };
  UI('btn-hf').onclick = () => {
    if (rig && !rig.launchHf()) notifyHfUnavailable();
  };
  UI('btn-v').onclick = () => {
    HOST.serviceActions.action('reload');
    HOST.serviceActions.sync();
  };

  // 靶场：显隐 + 重置（湖面场地强制隐藏——靶车浮在湖面上不合理）
  const syncTargetsVis = () => {
    if (!targets) return;
    const on = UI('chk-targets').checked && W.terrainKey !== 'water';
    targets.enabled = on;
    for (const t of targets.targets) t.group.visible = on && t.alive;
  };
  ck('chk-targets', v => syncTargetsVis());
  // P6：重置升级为完整清理（air 空中目标/rescue 救援重生成/武器瞬态/任务状态一并复位）
  // 审核 2026-10-25：清理项改由 HOST.resetScenario（70-mission 的 resetScenarioState）
  // 统一提供——此前本函数漏了 scenery.resetTrees / infantry.reset / life.reset /
  // resetNightOps 四项，导致"重置靶场"后上一局炸倒的树、死亡/开火中的步兵、打光的
  // 照明弹原地残留，与 startMission 行为不一致。现两条路径共用同一份逻辑。
  const resetRange = () => {
    const oldMission = S._mission;
    if (HOST.cutsceneState && HOST.cutsceneState.cancel) HOST.cutsceneState.cancel();
    if (HOST.resetScenario) HOST.resetScenario();
    else if (targets) targets.reset();    // 兜底：极端时序下宿主槽位未注册
    if (samvis) samvis.clearVisual();    // Phase 19：兜底隐藏导弹/干扰弹网格
    if (rescue && W) rescue.setTerrain(W.terrainKey);
    syncTargetsVis(); toast('靶场已重置');
    S._mission = null; S._baseFound = false; tactFx = null;
    if (rig) rig._fireBlocked = false;
    HOST.missionPreparation.restoreWeapons(oldMission);
    if (battlefield) battlefield.reset(0, '');
    if (nightVision) { nightVision.reset(); resetNightOps(); }
    if (music) music.setMode('ambient');   // Phase 13-S4：清场回落氛围垫乐
    HOST.readingHint?.stop('result');
    const mp = UI('mission'); if (mp) mp.classList.remove('show', 'result', 'fin', 'briefing');
    const rb = UI('btn-mission-retry'); if (rb) rb.style.display = 'none';
    const bm = UI('btn-mission-map'); if (bm) bm.style.display = 'none';
  };
  UI('btn-reset-targets').onclick = resetRange;
  // P4-B: rescue K touch entry - same rescue.toggle channel as keydown 'k' (no parallel state machine)
  UI('btn-rescue').onclick = () => { if (rescue && apache) rescue.toggle(apache.root.position); };

  // 涂装切换
  const schemeRow = UI('scheme-row');
  const setScheme = key => {
    S.scheme = key;
    apache.setScheme(key);
    [...schemeRow.children].forEach(c => c.classList.toggle('on', c.dataset.scheme === key));
    UI('brand').innerHTML = key === 'army'
      ? 'AH-64E APACHE<small>US ARMY · LONGBOW</small>'
      : 'AH-64E APACHE<small>USMC LOW-VIS · LONGBOW</small>';
  };
  [...schemeRow.children].forEach(c => c.onclick = () => setScheme(c.dataset.scheme));

  // 环境
  const envRow = UI('env-row');
  let _envTrendColors = null, _envTrendApplying = false;
  const setEnv = key => {
    const m = S._mission;
    if (key !== 'night' && m && !m.frozen && m._careerMods?.forceNight && S.mode === 'mission') {
      toast('夜间突防已启用，本局固定为夜间');
      return;
    }
    // 用户手动切换环境时取消待执行的渐变；自动完成路径由 _envTrendApplying 标记。
    if (!_envTrendApplying && S._envTrendT > 0) { S._envTrendT = 0; S._envTrendTo = ''; _envTrendColors = null; }
    const P = applyPreset(W, renderer, key);
    if (!P) return;
    if (washfx) washfx.syncFog();
    S._qCool = 10;                          // Phase 2-A1：切环境短暂豁免自动降档
    if (washfx) washfx.setLighting(P);       // 下洗粒子跟随环境色调
    if (washfx) washfx.grass.syncLighting(W); // 草叶光照同步
    if (refl) refl.syncLighting(P);          // 湖面倒影跟随环境色调
    if (nlights) nlights.syncEnv(key);       // 指示灯：夜间全开/黄昏 85%/其余关
    if (apache) apache.setEnvIntensity(P);   // P5-A(C)：机体环境反射随预设（夜间降/黄昏中值）
    S.env = key;
    [...envRow.children].forEach(c => c.classList.toggle('on', c.dataset.env === key));
    UI('exposure').value = P.exposure; UI('bloom').value = P.bloom;
    composer.exposure = P.exposure; composer.strength = P.bloom;
    UI('v-exp').textContent = P.exposure.toFixed(2);
    UI('v-bloom').textContent = P.bloom.toFixed(2);
    if (washfx) washfx.grass.syncLighting(W);   // 草叶自带光照，换预设要同步
  };
  [...envRow.children].forEach(c => c.onclick = () => setEnv(c.dataset.env));
  // 黄昏→夜间只在这一小段时窗插值核心天空、太阳光、环境光、雾与曝光；
  // 到期再走 setEnv 完整同步材质、地面、UI 与反射，避免每帧重烘环境。
  const mixEnvTrend = t => {
    const S = HOST.S, from = ENV_PRESETS[S._envTrendFrom], to = ENV_PRESETS[S._envTrendTo];
    if (!from || !to || !_envTrendColors) return;
    const u = W.skyMat.uniforms, mix = (a, b) => a + (b - a) * t;
    for (const k of ['zenith', 'horizon', 'ground', 'sunCol', 'fog']) {
      const dst = k === 'fog' ? W.scene.fog.color : u[k === 'zenith' ? 'uZenith' : k === 'horizon' ? 'uHorizon' : k === 'ground' ? 'uGround' : 'uSunCol'].value;
      const pair = _envTrendColors[k];
      if (dst && pair) dst.lerpColors(pair[0], pair[1], t);
    }
    for (const [key, a, b] of [['uSunI','skySunI','skySunI'], ['uHaze','haze','haze'], ['uCloud','cloud','cloud'], ['uStars','stars','stars']]) {
      if (u[key]) u[key].value = mix(from[a] || 0, to[b] || 0, t);
    }
    const el = mix(from.sunEl, to.sunEl) * Math.PI / 180, az = mix(from.sunAz, to.sunAz) * Math.PI / 180;
    const dir = u.uSunDir.value.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
    W.sun.position.copy(dir).multiplyScalar(18); W.sun.intensity = mix(from.sunI, to.sunI);
    W.sun.color.lerpColors(_envTrendColors.sunCol[0], _envTrendColors.sunCol[1], t);
    W.sun.target.position.set(0, 0.6, 0);
    if (W.sunFar) { W.sunFar.position.copy(dir).multiplyScalar(115); W.sunFar.target.position.set(0, 0.6, 0); }
    W.fill.intensity = mix(from.fill, to.fill);
    W.rim.intensity = mix(from.rim != null ? from.rim : from.fill * 1.1, to.rim != null ? to.rim : to.fill * 1.1);
    W.rim.color.copy(W.sun.color);
    W.hemi.intensity = mix(from.hemi, to.hemi);
    W.hemi.color.lerpColors(_envTrendColors.horizon[0], _envTrendColors.horizon[1], t);
    W.hemi.groundColor.lerpColors(_envTrendColors.ground[0], _envTrendColors.ground[1], t);
    const T = TERRAINS[W.terrainKey];
    W.fogBase.c = W.scene.fog.color.getHex();
    W.fogBase.d = T && T.fog ? T.fog[1] : mix(from.fog[1], to.fog[1]);
    if (washfx) washfx.syncFog();
    else W.scene.fog.density = W.fogBase.d * (W.weatherFogMul || 1);
    composer.exposure = mix(from.exposure, to.exposure); composer.strength = mix(from.bloom, to.bloom);
  };
  HOST._tickEnvTrend = dt => {
    const S = HOST.S; if (!S || !(S._envTrendT > 0)) return;
    S._envTrendT = Math.max(0, S._envTrendT - dt);
    const t = 1 - S._envTrendT / S._envTrendDur;
    mixEnvTrend(t);
    if (S._envTrendT <= 0) {
      const to = S._envTrendTo || 'night';
      if (S.env !== to) {
        _envTrendApplying = true; setEnv(to); _envTrendApplying = false;
        toast('天色渐暗——入夜');
      }
      S._envTrendTo = ''; _envTrendColors = null;
    }
  };
  HOST._beginEnvTrend = (to, secs) => {
    const S = HOST.S; if (!S) return;
    const from = S.env, target = to || 'night', duration = Math.max(1, secs || 90);
    const a = ENV_PRESETS[from], b = ENV_PRESETS[target];
    if (!a || !b || from === target) { S._envTrendT = 0; S._envTrendTo = ''; _envTrendColors = null; return; }
    S._envTrendFrom = from; S._envTrendTo = target; S._envTrendT = duration; S._envTrendDur = duration;
    _envTrendColors = {};
    for (const k of ['zenith', 'horizon', 'ground', 'sunCol']) _envTrendColors[k] = [new THREE.Color(a[k]), new THREE.Color(b[k])];
    _envTrendColors.fog = [new THREE.Color(a.fog[0]), new THREE.Color(b.fog[0])];
    if (target === 'night' && from === 'dusk') toast('环境趋势：黄昏将逐渐转入夜战（' + Math.round(duration) + ' 秒）');
  };

  // 起降场地切换：换地面材质/远景/雾 + 同步下洗介质
  const terrainRow = UI('terrain-row');
  const setTerrain = key => {
    if (!W.setTerrain(key)) return;
    S._qCool = 10;                        // Phase 2-A1：切场景短暂豁免自动降档
    if (washfx) washfx.setMedium(TERRAINS[key].wash);
    if (audio) audio.setMedium(TERRAINS[key].wash);
    if (refl) refl.setEnabled(key === 'water');
    // P5-C：切场地即清空飞行中的弹体/烟尘/破片（对象池 invisible，不销毁）——
    // 否则发射中的火箭/曳光横跨进入新场地（验收点 4.2"无残留"违反）
    if (rig) rig.clearTransient();
    syncTargetsVis();                     // 湖面隐藏靶场（防靶车浮水）
    [...terrainRow.children].forEach(c => c.classList.toggle('on', c.dataset.terrain === key));
  };
  [...terrainRow.children].forEach(c => c.onclick = () => setTerrain(c.dataset.terrain));

  // Phase 13-M4：天气切换（沙暴/夜雷暴/无）——S.weather 为状态源，WeatherFX 消费
  // Sprint 5：新增 暴雨 / 雪原；晴→沙暴渐变入口 HOST.beginWeatherTransition
  const weatherRow = UI('weather-row');
  HOST.beginWeatherTransition = (fromKey, toKey, secs) => {
    if (!weather) return false;
    if (fromKey && S.weather !== fromKey) { S.weather = fromKey; weather.setWeather(fromKey); }
    [...weatherRow.children].forEach(c => c.classList.toggle('on', c.dataset.weather === fromKey));
    return weather.beginTransition(toKey, secs || 30, () => {
      S.weather = toKey;
      [...weatherRow.children].forEach(c => c.classList.toggle('on', c.dataset.weather === toKey));
    });
  };
  const setWeatherFx = key => {
    if (!weather) return;
    S.weather = key;
    weather.setWeather(key);
    [...weatherRow.children].forEach(c => c.classList.toggle('on', c.dataset.weather === key));
  };
  [...weatherRow.children].forEach(c => c.onclick = () => setWeatherFx(c.dataset.weather));

  // 音效开关（旋翼声 / 场地声学）
  const sfxRow = UI('sfx-row');
  const audioBtn = UI('btn-audio');
  const syncAudioControls = on => {
    [...sfxRow.children].forEach(x => x.classList.toggle('on', x.dataset.sfx === (on ? 'on' : 'off')));
    audioBtn.classList.toggle('on', on);
    audioBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    audioBtn.setAttribute('aria-label', on ? '关闭声音' : '开启声音');
    audioBtn.title = on ? '声音：开' : '声音：关';
    const sessionAudio = UI('session-audio');
    if (sessionAudio) sessionAudio.checked = on;
  };
  const setAudioEnabled = on => {
    if (!audio) return;
    audio.ensureStarted();
    if (audio.enabled !== on) audio.toggle();
    syncAudioControls(audio.enabled);
  };
  [...sfxRow.children].forEach(c => c.onclick = () => setAudioEnabled(c.dataset.sfx === 'on'));
  audioBtn.onclick = () => setAudioEnabled(!audio.enabled);

  const sl = (id, out, fn, dp = 2) => {
    const e = UI(id);
    e.oninput = () => { const v = parseFloat(e.value); UI(out).textContent = v.toFixed(dp); fn(v); };
  };
  sl('exposure', 'v-exp', v => composer.exposure = v);
  sl('bloom', 'v-bloom', v => composer.strength = v);
  // PERF-AUDIT C1：爆炸分解时隐藏镜像（合并体不参与逐节点分解——取舍见审计）
  sl('explode', 'v-exp2', v => { apache.setExplode(v); if (refl) refl.setExplodeMode(v > 0.01); });
  // FPV 灵敏度（倍率 0.5~2x，基础 0.004；保存到本机并在下次启动恢复）
  const fpSensInput = UI('fpsens'), fpSensOutput = UI('v-fpsens');
  const initialFpSens = loadFpvSensitivity();
  S.fpSens = initialFpSens;
  if (fpSensInput) fpSensInput.value = String(initialFpSens);
  if (fpSensOutput) fpSensOutput.textContent = initialFpSens.toFixed(1);
  if (fpSensInput) fpSensInput.oninput = () => {
    const value = persistFpvSensitivity(fpSensInput.value);
    S.fpSens = value;
    if (fp) fp.sens = 0.004 * value;
    fpSensInput.value = String(value);
    if (fpSensOutput) fpSensOutput.textContent = value.toFixed(1);
  };

  // 画质档位：分辨率 + bloom 级数 + 特效密度联动（applyQuality 是唯一入口）
  UI('sel-quality').onchange = e => {
    S._qManual = true;                     // 手动选过之后自动降档不再插手
    S._qCool = 10;                         // Phase 2-A1：手动选画质后短暂豁免
    applyQuality(parseFloat(e.target.value));
    toast('画质：' + qName(S.quality));
  };

  // P4e 画质三档 + 自动（白话 UI；隐藏的 sel-quality / chk-qauto 仍是唯一后端）
  const qName = q => q >= 2 ? '极致' : q >= 1.5 ? '高' : q >= 1 ? '正常' : '低';
  const QHINT = { auto: '自动：跑得动就调高，卡了就调低', '0.75': '低画质：最流畅，画面稍粗', '1': '正常画质：清楚又流畅，大多数电脑选这个',
    '1.5': '高画质：最清楚、影子最细，电脑吃力时会卡', '2': '极致画质：分辨率与各向异性最高，需要高性能显卡' };
  S._qSync = () => {
    const auto = !S._qManual && !S._qAutoOff;
    const key = auto ? 'auto' : (S.quality >= 2 ? '2' : S.quality >= 1.5 ? '1.5' : S.quality >= 1 ? '1' : '0.75');
    document.querySelectorAll('#qual-row .chip').forEach(c => c.classList.toggle('on', c.dataset.q === key));
    const h = UI('qual-hint');
    if (h) h.textContent = auto ? QHINT.auto + '（现在：' + qName(S.quality) + '）' : QHINT[key];
  };
  const pickQ = (key) => {
    if (key === 'auto') {
      S._qManual = false; S._qAutoOff = false; S._qCool = 10; S._qCeil = 1.5; S._up = 0; S._slow = 0;
      UI('chk-qauto').checked = true;
      toast('自动画质：电脑跑得动就调高，卡了就调低');
    } else {
      const s = UI('sel-quality'); s.value = key; s.dispatchEvent(new Event('change'));
    }
    S._qSync();
  };
  S._qSync();
  document.querySelectorAll('#qual-row .chip').forEach(el => {
    el.addEventListener('click', () => pickQ(el.dataset.q));
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickQ(el.dataset.q); } });
  });

  // Phase 2-A1：低帧自动降档开关——取消勾选 = 宁掉帧也要画质（HOST.S._qAutoOff 让自动降档彻底让位）
  UI('chk-qauto').onchange = e => {
    S._qAutoOff = !e.target.checked;
    toast(S._qAutoOff ? '已关闭自动画质' : '已开启自动画质');
    if (S._qSync) S._qSync();
  };

  // 顶栏按钮
  const hint = UI('hint');
  const arcadeEl = UI('arcade');
  // v6-g4：抽屉关闭时若焦点仍在抽屉内（关闭按钮/「再看」按钮），回焦到顶栏触发按钮，
  // 不让焦点随隐藏元素掉回 body（读屏与键盘用户会丢失位置）
  const returnFocus = (drawer, opener) => {
    const a = document.activeElement;
    if (drawer && opener && a && a !== document.body && drawer.contains(a)) {
      try { opener.focus({ preventScroll: true }); } catch (_) { /* 旧浏览器忽略 */ }
    }
  };
  const closeHint = () => {
    hint.classList.remove('show');
    UI('btn-help').classList.remove('on');
    UI('btn-help').setAttribute('aria-expanded', 'false');
    returnFocus(hint, UI('btn-help'));
  };
  const closeArcade = () => {
    if (!arcadeEl) return;
    arcadeEl.classList.remove('show');
    UI('btn-arcade').classList.remove('on');
    UI('btn-arcade').setAttribute('aria-expanded', 'false');
    const opener = document.body.classList.contains('mission-active') ? UI('mission-action-arcade') : UI('btn-arcade');
    returnFocus(arcadeEl, opener);
  };
  const toggleHint = () => {
    hint.classList.toggle('show');
    const on = hint.classList.contains('show');
    if (on) closeArcade(); else returnFocus(hint, UI('btn-help'));
    UI('btn-help').classList.toggle('on', on);
    UI('btn-help').setAttribute('aria-expanded', on ? 'true' : 'false');
  };
  UI('btn-help').onclick = toggleHint;
  // 关闭按钮只做关闭（不 toggle）——否则在面板未弹出时点关闭反而会打开它
  UI('hint-close').onclick = closeHint;

  // P18：成就面板（★ 按钮 / A 键）——各难度最高分 + 8 项成就。内容经
  // arcade.state() 只读遥测渲染（83 模块 achList/diffKeys/diffName/hi 读取口），
  // 打开时重渲染；单局语义：未持久化成就仅本会话局内解锁记录，all_variants
  // 读跨局累计（st.allVariants）。与 #hint 同款抽屉（样式与焦点恢复同 P11 模式）
  const renderArcade = () => {
    if (!arcade) return;
    const st = arcade.state();
    UI('arcade-hi').innerHTML = arcade.diffKeys().map(k =>
      '「' + arcade.diffName(k) + '」最高分 <b>' + arcade.hi(k) + '</b>').join(' · ');
    const list = UI('arcade-ach');
    list.innerHTML = '';
    for (const a of arcade.achList()) {
      const on = st.unlocked.includes(a.id) || (a.id === 'all_variants' && st.allVariants);
      const row = document.createElement('div');
      row.className = 'ach' + (on ? ' on' : '');
      row.dataset.id = a.id;
      row.setAttribute('role', 'status');
      row.setAttribute('aria-label', a.name + '：' + a.desc + (on ? '（已解锁）' : '（未达成）'));
      row.innerHTML = '<span>' + a.name + '<div class="ach-d">' + a.desc + '</div></span>' +
        '<span class="ach-s">' + (on ? '✓ 已解锁' : '未达成') + '</span>';
      list.appendChild(row);
    }
  };
  const toggleArcade = () => {
    if (!arcadeEl) return;
    arcadeEl.classList.toggle('show');
    const on = arcadeEl.classList.contains('show');
    if (on) { closeHint(); renderArcade(); setTimeout(() => UI('arcade-close').focus(), 0); }
    else returnFocus(arcadeEl, UI('btn-arcade'));
    UI('btn-arcade').classList.toggle('on', on);
    UI('btn-arcade').setAttribute('aria-expanded', on ? 'true' : 'false');
  };
  UI('btn-arcade').onclick = toggleArcade;
  UI('arcade-close').onclick = closeArcade;
  UI('btn-shot').onclick = () => shotPending = true;
  // 控制面板只有一个显隐入口，供按钮与任务生命周期共用，避免 DOM 与 ARIA 状态分叉。
  HOST.setControlPanel = visible => {
    const p = UI('panel'), on = !!visible;
    p.classList.toggle('hide', !on);
    UI('btn-panel').classList.toggle('on', on);
    UI('btn-panel').setAttribute('aria-expanded', on ? 'true' : 'false');
    UI('btn-panel').setAttribute('aria-label', on ? '隐藏控制面板' : '显示控制面板');
    UI('btn-panel').setAttribute('title', on ? '隐藏控制面板' : '显示控制面板');
    return on;
  };
  UI('btn-panel').onclick = () => HOST.setControlPanel(UI('panel').classList.contains('hide'));

  // PC 键位：独立纯逻辑模型保存用户映射；捕获时暂停驾驶输入并拦截菜单快捷键。
  const keyBindings = HOST.keyBindings;
  const keybindRoot = UI('keybind-list');
  const clearKeyboardInput = () => {
    HOST.inputEpoch = (HOST.inputEpoch || 0) + 1;
    if (gamepad) gamepad.reset();
    if (rig && rig._padPulseUntil) { rig._padPulseUntil.cannon = 0; rig._padPulseUntil.rocket = 0; }
    if (HOST.mobileSticks) HOST.mobileSticks.reset();
    if (HOST.mobileFire) HOST.mobileFire.reset();
    if (HOST.clearFPKeys) HOST.clearFPKeys();
    if (fp) {
      fp.pitchKeys = 0;
      if (fp.cursor) fp.cursor.on = false;
    }
    if (rig) { rig.gunOn = false; rig.rocketOn = false; }
  };
  addEventListener('focusin', e => { if (HOST.isKeyboardInputBlocked(e)) clearKeyboardInput(); });
  const focusKeyBinding = action => {
    const button = keybindRoot && keybindRoot.querySelector('[data-keybinding="' + action + '"]');
    if (button) button.focus();
  };
  const renderKeyBindings = () => {
    if (!keybindRoot || !keyBindings) return;
    keybindRoot.innerHTML = '';
    const pending = keyBindings.captureAction();
    for (const item of keyBindings.list()) {
      document.querySelectorAll('[data-kb-help="' + item.action + '"]').forEach(el => { el.textContent = item.display; });
    }
    for (const item of keyBindings.list()) {
      const row = document.createElement('div'); row.className = 'keybind-row'; row.setAttribute('role', 'listitem');
      const label = document.createElement('span'); label.className = 'keybind-label'; label.textContent = item.label;
      const button = document.createElement('button'); button.type = 'button'; button.className = 'keybind-key';
      button.dataset.keybinding = item.action;
      button.textContent = pending === item.action ? '按下新键…' : item.display;
      if (pending === item.action) button.classList.add('pending');
      button.setAttribute('aria-label', item.label + '，当前按键 ' + item.display + (pending === item.action ? '，等待新按键，Esc 取消' : '，点击后可修改'));
      button.setAttribute('aria-pressed', pending === item.action ? 'true' : 'false');
      button.onclick = () => {
        if (!keyBindings.beginCapture(item.action)) return;
        clearKeyboardInput();
        const status = UI('keybind-status'); if (status) status.textContent = '按下要绑定的新按键；Esc 取消。';
        renderKeyBindings();
        focusKeyBinding(item.action);
      };
      row.append(label, button); keybindRoot.appendChild(row);
    }
    if (typeof syncFlyText === 'function') syncFlyText();
  };
  renderKeyBindings();
  const resetKeyBindings = UI('btn-keybind-reset');
  if (resetKeyBindings) resetKeyBindings.onclick = () => {
    if (!keyBindings) return;
    keyBindings.finishCapture(); keyBindings.reset();
    clearKeyboardInput();
    const resetMessage = keyBindings.lastSaveSucceeded() ? '已恢复默认键位。' : '默认键位本次已生效，但无法保存，刷新后可能恢复旧设置。';
    const status = UI('keybind-status'); if (status) status.textContent = resetMessage;
    renderKeyBindings(); toast(resetMessage);
  };
  addEventListener('keydown', e => {
    if (!keyBindings) return;
    // 捕获键的整次长按均属于设置操作，成功、冲突和复位后仍吞掉重复事件。
    if (keyBindings.isConsumedCode(e.code)) {
      if (e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      // 失焦可能漏发 keyup；新的非重复 keydown 代表下一次物理按压。
      keyBindings.releaseCode(e.code);
    }
    if (!keyBindings.isCapturing()) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat || e.isComposing || e.ctrlKey || e.altKey || e.metaKey
        || /^(Shift|Control|Alt|Meta)(Left|Right)$/.test(e.code)) return;
    keyBindings.consumeCode(e.code);
    const action = keyBindings.captureAction();
    if (e.code === 'Escape') {
      keyBindings.finishCapture(); renderKeyBindings();
      focusKeyBinding(action);
      const status = UI('keybind-status'); if (status) status.textContent = '已取消键位修改。';
      return;
    }
    const result = keyBindings.bind(action, e.code);
    keyBindings.finishCapture();
    clearKeyboardInput();
    const status = UI('keybind-status');
    const message = result.ok ? '已将「' + keyBindings.label(action) + '」改为 ' + result.display + '。'
      + (result.persisted ? '' : '本次已生效，但无法保存，刷新后可能恢复旧设置。') : result.reason + '。';
    if (status) status.textContent = message;
    renderKeyBindings();
    focusKeyBinding(action);
    toast(result.ok && result.persisted ? '键位已更新：' + result.display : message);
  }, true);
  addEventListener('keyup', e => { if (keyBindings) keyBindings.releaseCode(e.code); }, true);

  // 键盘
  const VKEYS = VIEWS.map(v => v.key);
  const runReboundAction = action => {
    if (action === 'rotor') { setRun(!S.running); return; }
    if (action === 'takeoff') { if (fp && fp.active) fp.exit(); toggleFly(); return; }
    if (action === 'fpv') { if (fp) fp.toggle(); return; }
    if (action === 'gun') { if (rig) rig.setTrigger('keyboard', 'gun', true); return; }
    if (action === 'rocket') { if (rig) rig.setTrigger('keyboard', 'rocket', true); return; }
    if (action === 'hellfire') { if (rig && !rig.launchHf()) notifyHfUnavailable(); return; }
    if (action === 'reload') { HOST.serviceActions.action('reload'); return; }
    if (action === 'chaff') { actChaff(); return; }
    if (action === 'radarChaff') { actRadarChaff(); return; }
    if (action === 'hoist') { actHoist(); return; }
    if (action === 'nightVision') { cycleNightVision(); return; }
    if (action === 'flare') launchFlare();
  };
  addEventListener('keydown', e => {
    if (HOST.isKeyboardInputBlocked(e)) return;
    // 键盘用户 Tab 到按钮上按空格/回车时，浏览器已经派发了 click；
    // 若继续走全局键位路由，空格会同时触发"启停旋翼"（按钮点一次、旋翼也切一次）。
    // 原生 <button> 的空格由浏览器直接转 click 且会冒泡到这里，必须显式让位。
    // classList 判空：window 上派发的合成键（导览 tourKey）target=window，
    // classList 是 undefined，直接 .contains 会崩（曾把导览的启旋/起降键全炸掉）
    if (e.target && (e.target.tagName === 'BUTTON' || (e.target.classList && e.target.classList.contains('chip')))
        && (e.key === ' ' || e.key === 'Enter')) return;
    // P5-D(C1)：长按空格/任意键的自动重复（keydown repeat）不得反复触发
    // 一次性的启停/起飞/切换操作——否则按住空格旋翼会以 ~30Hz 疯狂启停抖动
    //（探针实测 5 次 repeat 翻转 5 态）。唯一允许 repeat 的是 G/X 扳机键——
    // 它们由 keyup 配对，按住期间重复 keydown 只是把 gunOn/rocketOn 再置 true
    //（幂等无害），其余一字性操作全部忽略。
    const boundAction = keyBindings && keyBindings.actionForCode(e.code);
    const intercepted = keyBindings && keyBindings.isInterceptedCode(e.code);
    const fpOn = fp && fp.active;
    if (e.repeat && !(boundAction === 'gun' || boundAction === 'rocket'
        || (!intercepted && (e.key.toLowerCase() === 'g' || e.key.toLowerCase() === 'x')))) return;
    // 默认键与改绑键统一按物理位置派发，避免切换输入语言后武器失效。
    if (boundAction && !keyBindings.isFlightAction(boundAction)) {
      e.preventDefault(); runReboundAction(boundAction); return;
    }
    // FPV 轴键只在座舱接管时工作；改绑后闲置的旧轴键保留非 FPV 快捷键语义。
    const releasedFlightShortcut = intercepted && !fpOn && !boundAction && keyBindings.isReleasedFlightCode(e.code);
    if (intercepted && !releasedFlightShortcut) {
      e.preventDefault();
      if (boundAction) runReboundAction(boundAction);
      return;
    }
    const k = e.key;
    if (k === 'Tab' && fpOn && !HOST.dialogs.top()) {
      e.preventDefault();
      fp.cycleTarget();
      return;
    }
    // Phase 11 T1：Esc 关闭快捷键帮助/成就抽屉，或跳过整个训练路径（S._train = 0）；导览的 Esc 交还在 74-tour
    if (k === 'Escape') {
      if (hint && hint.classList.contains('show')) { closeHint(); return; }
      if (arcadeEl && arcadeEl.classList.contains('show')) { closeArcade(); return; }
      if (S._train) S._train = 0;
      return;
    }
    if (k === ' ') { e.preventDefault(); setRun(!S.running); return; }
    const vi = VKEYS.indexOf(k);
    // P2-B2：键盘切机位时面板可能收起，用户只见画面在动——一次性 toast
    // 报出机位名（2s 自动隐藏；面板内点击有 chip 高亮反馈，不再重复弹）
    if (vi >= 0) { setView(vi); toast('机位：' + VIEWS[vi].name); return; }
    const key = k.toLowerCase();
    // FP 接管期间 W/R 是驾驶键（线框/自动旋转挂起），C 进出视角，T 先退 FP 再起降
    if (key === 'c') { if (fp) fp.toggle(); return; }
    if (key === 't') { if (fpOn) fp.exit(); toggleFly(); return; }
    if (key === 'r' && !fpOn) { const c = UI('chk-auto'); c.checked = !c.checked; orbit.auto = c.checked; }
    else if (key === 'l') { const c = UI('chk-labels'); c.checked = !c.checked; c.onchange(); }
    else if (key === 'w' && !fpOn) { const c = UI('chk-wire'); c.checked = !c.checked; apache.setWireframe(c.checked); }
    else if (key === 'e' && !fpOn) setScheme(S.scheme === 'army' ? 'lowvis' : 'army');   // 本地修补：FPV 中 E=右侧飞（46-fpview），换涂装让位
    else if (key === 'p') shotPending = true;
    else if (key === 'h') toggleHint();
    // P18：成就面板（FP 中 A=左转向，让位）。本地修补：再加"飞行中不触发"——
    // 70-loop 悬停/平飞时 A 是尾桨左舵（偏航），原实现只在 FPV 让位，第三人称
    // 飞行中按 A 会一边左转一边弹出成就面板遮挡视野。仅地面待机保留快捷键。
    else if (key === 'a' && !fpOn && !(S.running && FLY.state !== 'ground')) toggleArcade();
    else if (key === 'f') { if (rig && !rig.launchHf()) notifyHfUnavailable(); }
    else if (key === 'k') actHoist();                    // 与 77-mobilefire 触屏键同一份逻辑
    else if (key === 'v') { HOST.serviceActions.action('reload'); HOST.serviceActions.sync(); }
    // Phase 19 WP1：J 投放热焰弹（IR）；Semicolon 投放箔条（雷达）。
    else if (key === 'j') actChaff();                    // 与触屏/手柄 LB 的热焰弹动作一致
    else if (e.code === 'Semicolon') actRadarChaff();
    // Phase 19 机务处置：U 引擎降功率（持续开关）/ N 武器重新上膛 /
    // I 航电重启（一次性；hudFail 窗口中提示条不可见——信息战语义）
    else if (key === 'u') {
      serviceActions.action('power');
      serviceActions.sync();
    }
    else if (key === 'n') {
      serviceActions.action('cycle');
      serviceActions.sync();
    }
    else if (key === 'i') {
      serviceActions.action('reboot');
      serviceActions.sync();
    }
    // game4：游戏线关卡里 B = 重打本关（与"重试"按钮同一入口）；旧版 all 模式/无关卡仍是靶场重置
    else if (key === 'b') {
      if (S.app === 'play' && S._mission && S._mission.levelId) { if (S.mode !== 'mission') setMode('mission'); retryMission(); }
      else resetRange();
    }
    else if (key === 'o') cycleNightVision();          // P5-G3：夜视四档循环
    else if (key === 'y') launchFlare();                // P5-G3 照明弹
    else if (key === 'm') { if (HOST.cycleRadarRange) HOST.cycleRadarRange(); }
    else if (key === 'g') { if (rig) rig.setTrigger('keyboard', 'gun', true); }
    else if (key === 'x') { if (rig) rig.setTrigger('keyboard', 'rocket', true); }
  });
  addEventListener('keyup', e => {
    const action = keyBindings && keyBindings.actionForCode(e.code);
    if (keyBindings && (action || keyBindings.isInterceptedCode(e.code))) {
      if (action === 'gun' && rig) rig.setTrigger('keyboard', 'gun', false);
      if (action === 'rocket' && rig) rig.setTrigger('keyboard', 'rocket', false);
      return;
    }
    const k = e.key.toLowerCase();
    if (k === 'g' && rig) rig.setTrigger('keyboard', 'gun', false);
    if (k === 'x' && rig) rig.setTrigger('keyboard', 'rocket', false);
  });
  // 浏览器失焦或指针锁定丢失时可能没有对应的 keyup/mouseup，
  // 必须主动释放扳机，避免回到页面后武器继续连发。
  const releaseTriggers = () => {
    if (!releaseTriggers._keepSortie && HOST.sortie) HOST.sortie.stop();
    clearKeyboardInput();
    if (orbit && orbit.releaseInput) orbit.releaseInput();
    if (rig) {
      if (rig.setTrigger) { rig.setTrigger('panel', 'gun', false); rig.setTrigger('panel', 'rocket', false); }
      rig.gunOn = false; rig.rocketOn = false;
    }
    gunBtn.classList.remove('on');
    rkBtn.classList.remove('on');
  };
  HOST.releaseGameplayInput = releaseTriggers;
  addEventListener('blur', releaseTriggers);
  document.addEventListener('pointerlockchange', () => {
    // fp.exit() 触发的异步 exitPointerLock 不得误停刚接通的航线巡航
    if (!document.pointerLockElement) {
      releaseTriggers._keepSortie = !(fp && fp.active);
      try { releaseTriggers(); } finally { releaseTriggers._keepSortie = false; }
    }
  });
  // P5-D(C3)：移动端切后台（来电阻断/切应用/浏览器隐藏）时 pointerup 不会送达，
  // 必须与 76-mobile 的 visibilitychange 同语义释放扳机——否则回到页面后
  // 机炮/火箭继续连发（"状态已清但视觉卡死"的反向：状态没清，行为残留）
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseTriggers();
  });

  // 第一人称：指针锁定下的鼠标输入（移动=瞄准，按住左右键=机炮/火箭扳机）
  addEventListener('mousemove', e => {
    if (!fp || !fp.active || HOST.isGameplayInputBlocked()) return;
    if (document.pointerLockElement) { fp.mouse(e.movementX, e.movementY); return; }
    // 2026-10-14 备用瞄准：环境不支持指针锁定时，按光标相对画面中心的偏移瞄准
    const r = canvas.getBoundingClientRect();
    fp.cursor = { on: true, x: ((e.clientX - r.left) / r.width) * 2 - 1, y: ((e.clientY - r.top) / r.height) * 2 - 1 };
  });
  canvas.addEventListener('mouseleave', () => { if (fp && fp.cursor) fp.cursor.on = false; });
  // 第一人称方向键俯仰（↓ 机头下俯 / ↑ 抬头）
  const _pitchKey = (e, down) => {
    if (!fp || !fp.active || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    if (down && (HOST.isKeyboardInputBlocked(e) || (HOST.keyBindings
        && (HOST.keyBindings.isCapturing() || HOST.keyBindings.actionForCode(e.code))))) return;
    e.preventDefault();
    const v = e.key === 'ArrowDown' ? 1 : -1;
    if (down) fp.pitchKeys = v; else if (fp.pitchKeys === v) fp.pitchKeys = 0;
  };
  addEventListener('keydown', e => _pitchKey(e, true));
  addEventListener('keyup', e => _pitchKey(e, false));
  addEventListener('mousedown', e => {
    if (!fp || !fp.active || !rig) return;
    if (!document.pointerLockElement && !(fp.noLock && e.target === canvas)) return;
    if (HOST.isGameplayInputBlocked()) return;
    // Sprint 4：径向轮盘选中的主武器决定左键行为（默认 gun 保持原语义）；右键恒为火箭
    const sel = S.weaponSel || 'gun';
    if (e.button === 0) {
      if (sel === 'rk') rig.setTrigger('mouse', 'rocket', true);
      else if (sel === 'hf') { if (!rig.launchHf()) notifyHfUnavailable(); }
      else rig.setTrigger('mouse', 'gun', true);
    }
    if (e.button === 2) rig.setTrigger('mouse', 'rocket', true);
  });
  addEventListener('mouseup', e => {
    if (!rig) return;
    const sel = S.weaponSel || 'gun';
    if (e.button === 0) {
      if (sel === 'rk') rig.setTrigger('mouse', 'rocket', false);
      else if (sel !== 'hf') rig.setTrigger('mouse', 'gun', false);
    }
    if (e.button === 2) rig.setTrigger('mouse', 'rocket', false);
  });
  addEventListener('contextmenu', e => { if (fp && fp.active) e.preventDefault(); });
  canvas.addEventListener('click', () => {
    if (fp && fp.active) {
      if (fp.noLock) return;          // 已确认不支持：直接用光标备用瞄准，不再反复请求
      let lock = null;
      try { lock = canvas.requestPointerLock(); } catch (err) { fp.noLock = true; }
      if (lock && lock.catch) lock.catch(() => {
        fp.noLock = true;
        toast('当前环境不支持指针锁定——已切到光标瞄准：光标偏离中心即转向/俯仰，左键机炮、右键火箭');
      });
    }
  });
  // 面板按钮与 C 键等效
  UI('btn-fp').onclick = () => { if (fp) fp.toggle(); };

  buildLabels();
  enhanceA11y();               // .chip 伪按钮补 role/tabindex/键盘触发（须在机位条建好后）
  HOST.uiReady = true;         // UI 与运行期入口绑定完成，供 78-cinematic 等模块安全检测就绪
  // 暴露给浏览器控制台，方便排查（不参与渲染逻辑）；APACHE_PUBLIC_BUILD=1 公开构建关闭此出口
  if (!(window.__BUILD_ID && window.__BUILD_ID.public_build)) window.__dbg = { S, W, HOST, orbit, composer, renderer, FLY, VIEWS, LABELS, toast,
    get mobile() { return HOST.mobileSticks; },
    get mobileFire() { return HOST.mobileFire; },
    get cinema() { return HOST.cinemaState; },
    step: stepFrames,            // 批 E：测试同步步进游戏时间（70-loop.js），正常运行不调用
    get apache() { return apache; }, get rig() { return rig; }, get targets() { return targets; },
    get washfx() { return washfx; },
    get audio() { return audio; },
    get betty() { return betty; },
    get rescue() { return rescue; },
    get refl() { return refl; },
    get air() { return air; },
    get infantry() { return infantry; },     // P5-G2：敌方步兵遥测
    get life() { return life; },             // 2026-10-18：平民 + 摩托侦察兵（27-life）
    get nl() { return nlights; },
    get fp() { return fp; },
    get weather() { return weather; },        // Phase 13-M4：天气遥测
    get airflow() { return airflow; },        // 确定性阵风/低空气流遥测
    get battlefield() { return battlefield; },
    get nightVision() { return nightVision; },
    get gamepad() { return gamepad; },
    applyGamepad, cycleNightVision,
    get music() { return music; },            // Phase 13-S4：配乐遥测
    get narrative() { return narrative; },    // Phase 13-M5：环境叙事遥测
    get arcade() { return arcade; },          // Phase 18：轻街机层遥测（难度/分数/成就 state()）
    get samwar() { return samwar; },          // Phase 19：SAM 威胁遥测（state() 只读）
    get chain() { return chainFx; },          // Sprint 5：可破坏连锁遥测（state() 只读）
    get tactical() { return tactFx; },        // Sprint 6：新玩法状态机遥测（state() 只读）
    get samvis() { return samvis; },           // Phase 19：SAM 视觉层遥测（state() 只读）
    get damageSys() { return damageSys; },     // Phase 19：机务损伤遥测（state() 只读）
    get enemyAir() { return enemyAir; },       // Phase 20：A2A 敌机遥测（state() 只读）
    get enemyVis() { return enemyVis; },       // Phase 20：敌机视觉层遥测（state() 只读）
    get kamikaze() { return kamikaze; },       // v5-drone：自杀无人机遥测（state() 只读）
    get resources() { return resources; },     // Phase 20：燃油/补给遥测（state() 只读）
    get campaign() { return campaign; },       // Phase 20：战役存档/评级遥测（state() 只读）
    get career() { return HOST.career; },      // 飞行员生涯/战区改装/战术协议
    pickEndlessDrop: id => HOST.pickEndlessDrop && HOST.pickEndlessDrop(id),
    get arcSlot() { return !!HOST.arcade; },  // P18 M3：HOST.arcade 槽位真正装配断言（拓扑检查器
                                              // 查不出"只被引用、从未赋值"，此处运行时值级兜底）
    get dp() { return dp; },                     // P10：重点部件细节件诊断（stats() 只读）
    get tourState() { return HOST.tourState; },   // P2-B4：经 HOST 取导览状态（正向引用；槽名避开 74 符号名）
    // 最终闭环：相机序列导演 owner（cinematic/cutscene 唯一活跃序列遥测）
    get camSeqOwner() { return HOST.camSeq ? HOST.camSeq.owner : null; },
    // Phase 14-A：统一模式/相机 owner 只读状态（测试断言单 owner 契约）
    get modeState() { return HOST.modeState(); },
    // M6 过场叙事状态：getter 名用 cutsceneState（避开 82 顶层符号 cutscene——
    // 拓扑检查器按标识符扫描，getter 名撞符号名即判反向引用，P2-B4 教训）
    get cutsceneState() { return HOST.cutsceneState ? HOST.cutsceneState.state() : null; },
    keys,                                  // FP 驾驶键状态（触屏方向键回归测试出口）
    hitMark,
    updateLabels, flyUpdate,
    // P6：任务闭环调试出口（只读状态/触发函数，供值级测试调用）
    startMission, retryMission, failMission, beginMission, resetRange, setMode,
    startCampaign,                          // Phase 20-D：战役关卡入口（测试/调试出口）
    startLevel,                             // P2/P3：游戏模式关卡入口（与战役地图点击同一入口）
    get course() { return course; },        // P3：1-1 首飞航线状态
    get progress() { return progress; },    // P2/P3：存档 v3
    // Phase 11 C1：变体选择调试出口（与简报 chip 同一入口）
    setMissionVariant,
    // Phase 18：难度 chips 调试出口（test_arcade A1/A2 与 UI 同入口）
    setMissionDifficulty, renderDiffChips,
    get mission() { return S._mission; },
    get threatFeedback() { return HOST.threatFeedback; },
    missionTimeout, missionVariant,          // P18：A5 时限系数真源读口（变体时限 × 难度系数）
    updateMissionPanel };
  // Phase 11 X4：变体 chip 方向键切换——radiogroup 内 ArrowLeft/Right 在
  // chip 间移动焦点并选中（el.click() 走与鼠标/触控完全相同的入口）。
  // 注意：setMissionVariant 重绘 chips（innerHTML 重建）会销毁刚聚焦的元素，
  // 焦点掉回 body 导致连续方向键失效——重绘后把焦点设回新选中 chip
  const vrow = UI('mission-variants');
  if (vrow) vrow.addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault(); e.stopPropagation();
    const chips = [...vrow.querySelectorAll('.chip')];
    if (!chips.length) return;
    const cur = vrow.querySelector('.chip.on') || chips[0];
    const i = chips.indexOf(cur);
    const n = (i + (e.key === 'ArrowRight' ? 1 : -1) + chips.length) % chips.length;
    const nk = chips[n].dataset.variant;
    chips[n].focus();
    chips[n].click();
    setTimeout(() => {
      const next = vrow.querySelector('[data-variant="' + nk + '"]');
      if (next) next.focus();
    }, 0);
  });
  // 首次进入启动三步引导（Phase 2-A3）；之后不再打扰。隐私模式下引导不可用但主功能不受影响。
  try {
    if (!localStorage.getItem('ah64_seen')) {
      localStorage.setItem('ah64_seen', '1');
      S._guide = 1;   // ①空格启动旋翼 → ②T 起飞 → ③▶ 导览；点击画面跳过
    }
  } catch (e) { /* 隐私模式或禁用存储时不影响主功能 */ }

  // Phase 2-A3：首访引导——任意画面按下即跳过（点击即可，无需区分拖拽）
  // Phase 11 T1：训练引导——点击画面跳过整个训练；但"拖拽环绕"是第 ③ 步的
  // 合法完成动作：按下后位移超过 8px 视为观察操作（不跳过），全程无位移的
  // 点击才跳过。Orbit 控制器已消费拖拽，这里只做区分不做环绕。
  let _trainDown = null;
  UI('gl').addEventListener('pointerdown', e => {
    S._guide = 0;
    if (S._train) _trainDown = { x: e.clientX, y: e.clientY };
  });
  UI('gl').addEventListener('pointermove', e => {
    if (S._train === 3 && _trainDown) {
      if (Math.hypot(e.clientX - _trainDown.x, e.clientY - _trainDown.y) > 8) {
        S._trainOrbit = true;      // 拖拽环绕 = 完成"观察/机位"一步
        _trainDown = null;
      }
    }
  });
  UI('gl').addEventListener('pointerup', e => {
    if (S._train && _trainDown) {
      if (Math.hypot(e.clientX - _trainDown.x, e.clientY - _trainDown.y) < 8) S._train = 0;   // 点击=跳过训练
    }
    _trainDown = null;
  });

  // Phase 2-A5：prefers-reduced-motion——前庭敏感用户默认关闭机体振动与自动旋转
  // （面板 checkbox 可手动开回；chk-auto 默认已关，此处冗余防御）
  // R1：同一偏好也必须关闭击毁白闪、震屏、FPV 过载晃动与慢动作；只关机身振动
  // 不足以保护前庭敏感用户，后处理 UV 抖动和模拟时间缩放仍会引发不适。
  try {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const vib = UI('chk-vib'); vib.checked = false; S.vib = false;
      const auto = UI('chk-auto'); auto.checked = false; if (orbit) orbit.auto = false;
      S._reducedMotion = true;
      document.body.classList.add('reduced-motion');
      if (composer) { composer.grain = 0; composer.chroma = 0; composer.vignette = 0.2; }
    }
  } catch (err) { /* matchMedia 不可用不影响主功能 */ }
}

// Phase 1-A：注册 UI 绑定入口——70-app finish 经 HOST.bindUI() 调用。
// 拼接顺序上 72 在 70 之后声明，旧代码"70 直接调 72 的函数声明"靠函数
// 提升成立（隐式环），现改为显式注册进宿主容器（01-host.js）。
HOST.bindUI = bindUI;
