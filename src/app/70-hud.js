// ============================================================
// 70-hud.js — HUD 与后处理帧逻辑（光晕/体积光/景深/白闪、模式徽标、RPM/弹药/FPS/引导）
// ============================================================
// 2026-10-12 自 70-app.js 拆出（纯搬移 + 帧逻辑提成具名函数，行为不变）。
// 同前缀 70-* 文件在拓扑检查里同级（互引不算反向引用），拼接顺序按文件名。

// 缓存节点和派生对象；帧循环仅比较值，不读取布局。
const _weaponHud = { notice: null, until: 0, text: '', shown: '', states: {}, nodes: {}, out: {} };
const _HUD_WEATHER_LABELS = Object.freeze({ none: '', sand: '沙暴', storm: '雷暴', rain: '暴雨', snow: '降雪' });
const _weaponHudWeapons = ['gun', 'rk', 'hf'];
function _weaponFeedbackWrite(text) {
  if (!_weaponHud.notice) _weaponHud.notice = UI('weapon-feedback');
  if (_weaponHud.shown === text) return;
  _weaponHud.shown = text;
  if (_weaponHud.notice) { _weaponHud.notice.textContent = text; _weaponHud.notice.hidden = !text; }
}
function _weaponFeedbackClear() {
  _weaponHud.until = 0; _weaponHud.text = '';
  for (const weapon of _weaponHudWeapons) delete _weaponHud.states[weapon];
  _weaponFeedbackWrite('');
}
function _weaponFeedbackOutcome(event) {
  if (S.app === 'menu' || event.kind !== 'terrain-blocked') return;
  const name = event.weapon === 'gun' ? '机炮' : event.weapon === 'rk' ? '火箭' : '地狱火';
  _weaponHud.text = name + '被地形拦截 · 调整射角';
  _weaponHud.until = S.time + .8;
  _weaponFeedbackWrite(_weaponHud.text);
}
function _tickWeaponFeedback() {
  if (!rig || S.app === 'menu') { _weaponFeedbackClear(); return; }
  for (const weapon of _weaponHudWeapons) {
    const r = rig.weaponReadiness(weapon, _weaponHud.out);
    // v6-g3（F10）：分字段比较，旧实现每帧每武器拼一次 state|reason|action 字符串
    const prev = _weaponHud.states[weapon];
    if (prev && prev.state === r.state && prev.reason === r.reason && prev.action === r.action) continue;
    const hadState = prev !== undefined;
    _weaponHud.states[weapon] = { state: r.state, reason: r.reason, action: r.action };
    const node = _weaponHud.nodes[weapon] || (_weaponHud.nodes[weapon] = UI('ready-' + weapon));
    if (node) { node.textContent = r.reason; node.title = r.action; node.dataset.state = r.state; }
    if (hadState && r.state !== 'ready') {
      _weaponHud.text = r.reason + ' · ' + r.action;
      _weaponHud.until = S.time + .8;
      _weaponFeedbackWrite(_weaponHud.text);
    }
  }
  if (_weaponHud.until && S.time >= _weaponHud.until) { _weaponHud.until = 0; _weaponFeedbackWrite(''); }
}
if (typeof HOST !== 'undefined') HOST.weaponFeedback = { clear: _weaponFeedbackClear, outcome: _weaponFeedbackOutcome };

function _hudKey(action, fallback) {
  return HOST.keyBindings && HOST.keyBindings.display ? HOST.keyBindings.display(action) || fallback : fallback;
}

// 行动提示只读既有任务、部署与救援状态；返航原因交给同一归队接口。
function _hudMissionActionTip() {
  const m = S._mission, d = m && m.deployment;
  if (!d || d.training || S.mode === 'train' || (m.variant && m.variant.startsWith('train_'))
    || m.frozen || (m.phase !== 'active' && m.phase !== 'briefing')) return '';
  // 正式部署在地面仍处于简报阶段；旋翼就绪后继续提示起飞与出发。
  if (m.phase === 'briefing') return '出发 · 使用「航线巡航」前往集结点';
  const passenger = rescue && rescue.state === 'aboard';
  if (m.returning || m._homeRequested || passenger) {
    const guidance = HOST.sortie && HOST.sortie.homeGuidance ? HOST.sortie.homeGuidance() : '';
    return (passenger ? '送返医疗点' : m.returning ? '目标完成 · 返航' : '返航补给')
      + (guidance ? ' · ' + guidance : ' · 沿航线返回友军起降区');
  }
  if (rescue && rescue.ok) {
    if (rescue.state === 'lifting') return '救援 · 保持悬停，等待幸存者登机';
    if (rescue.state === 'deploying' || rescue.state === 'holding') return '救援 · 保持低速悬停，对准幸存者等待挂接';
    if (rescue.state === 'retracting') return '救援 · 绞车收回中，保持悬停';
    if (m.rallyReached && (m.variant === 'timed_rescue' || (m.variant === 'finale' && m._fin === 3))
      && rescue.state !== 'delivered') {
      return '救援 · 跟随烟柱与信标找人，低速悬停后' + (_hudTouch ? '点「绞车」' : '按 ' + _hudKey('hoist', 'K') + ' 放绞车');
    }
  }
  return m.rallyReached ? '接敌 · 跟随目标标记，确认目标后开火' : '出发 · 使用「航线巡航」前往集结点';
}

// 保留首访、训练教练与起降优先级，稳态由调用方缓存实际文案。
function _hudContextTip(rotorKey, takeoffKey, fpvKey) {
  const action = _hudMissionActionTip();
  let tip = '';
  if (fp && fp.active) tip = '';
  else if (FLY.state === 'ground' && !S.running) tip = '按 ' + rotorKey + ' 启动旋翼';
  else if (FLY.state === 'ground' && S.spin < FLY.MIN_SPIN) tip = '旋翼加速中…转速 92% 后按 ' + takeoffKey + ' 起飞';
  else if (FLY.state === 'ground') tip = '按 ' + takeoffKey + ' 起飞 · ' + (action || fpvKey + ' 第一人称驾驶 · 环境切夜间看灯光');
  else if (FLY.state === 'up') tip = '爬升中…';
  else if (FLY.state === 'hover') tip = action || fpvKey + ' 第一人称驾驶 · ' + takeoffKey + ' 降落 · 切场地与环境换玩法';
  else tip = '降落中…';
  // Phase 2-A3：首访三步引导——覆盖默认提示，点击画面跳过
  // Phase 11 T2：第三步改为"导览或训练"双入口；引导结束（2→3 完成时）
  // 不再自动消失——给"进入训练/自由探索"的选择 toast（localStorage 键沿用 ah64_seen）
  // Q1：训练关由 73-coach 实时教练接管，首访引导（含「切到训练模式」提示）让位
  const lc = HOST.coachTip ? HOST.coachTip() : '';
  // 正式任务空中由行动阶段主导；训练及地面起降仍保留教练必要动作。
  const missionAction = action && FLY.state === 'hover';
  if (lc && !missionAction && S._guide) S._guide = 0;
  if (S._guide) {
    if (S._guide === 1 && S.running) S._guide = 2;                 // ①→②：旋翼已启动
    if (S._guide === 2 && FLY.state === 'hover') {                 // ②→③：已到悬停
      S._guide = 3;
      toast(action ? '首访起飞完成——' + action : '首访引导完成——切到「训练」模式学习完整操作，或点击画面自由探索', 4000);
    }
    if (S._guide === 1) tip = '① 按 ' + rotorKey + ' 启动旋翼（点击画面跳过引导）';
    else if (S._guide === 2) tip = '② 按 ' + takeoffKey + ' 起飞至悬停';
    else if (S._guide === 3) tip = action ? '③ ' + action : '③ 点右上角 ▶ 一键导览，或切到「训练」模式学习操作（点击画面跳过）';
    else tip = '';
  }
  // Phase 11 用户反馈：训练提示只靠 4s toast 会消失、看完就忘——训练
  // 进行中在 #guide 提示条常驻显示当前步操作（完成/跳过/切模式即消失）；
  // 与首访引导互斥（进 train 时已清 S._guide），优先级高于默认上下文提示
  if (S.mode === 'train' && S._train) {
    tip = '训练 ' + TRAIN_NUM[S._train - 1] + '/⑤ ' + (HOST.keyBindings ? HOST.keyBindings.formatHint(TRAIN_STEPS[S._train - 1]) : TRAIN_STEPS[S._train - 1]) + '（按 Esc 跳过）';
  }
  // Q1：训练关（1-1~1-4）实时教练——按关卡状态给「第 n 步」，覆盖通用提示（73-coach）
  if (lc && !missionAction && !(fp && fp.active)) tip = lc;
  // polish3c：触屏展示模式没有键盘——把"按 空格 / T / C"换成面板按钮名（教练 lc 已自带触屏措辞，不再替换）
  if (_hudTouch && tip && tip !== lc) {
    tip = tip.replace('按 ' + rotorKey + ' 启动旋翼', '点面板「启动旋翼」').replace('后按 ' + takeoffKey + ' 起飞', '后点「起飞」')
      .replace('按 ' + takeoffKey + ' 起飞至悬停', '点「起飞」升到悬停').replace('按 ' + takeoffKey + ' 起飞', '点「起飞」')
      .replace(fpvKey + ' 第一人称驾驶', '「第一人称」驾驶').replace(takeoffKey + ' 降落', '「降落」');
    const pnl = document.getElementById('panel');
    if (pnl && pnl.classList.contains('hide')) tip = tip.replace('点面板「', '点右上 ☰ 打开面板，再点「');
  }
  return fp && fp.active ? '' : tip;
}

function syncFlyText() {
  const takeoffKey = _hudKey('takeoff', 'T'), fpvKey = _hudKey('fpv', 'C');
  const m = { ground: '地面', up: '起飞中', hover: '悬停', down: '降落中' };
  UI('fly-state').textContent = m[FLY.state];
  const b = UI('btn-fly');
  b.textContent = FLY.state === 'ground' ? '起飞 (' + takeoffKey + ')' : FLY.state === 'hover' ? '降落 (' + takeoffKey + ')' : '飞行中…';
  b.classList.toggle('on', FLY.state !== 'ground');
  const fpButton = UI('btn-fp');
  if (fpButton) fpButton.textContent = '第一人称 (' + fpvKey + ')';
  S._hudTakeoffKey = takeoffKey; S._hudFpvKey = fpvKey;
}

  // 电影镜头包 S2/S3：太阳屏幕投影（光晕）+ 白闪/震屏衰减 + 击毁慢动作。
  // timeScale 只作用于 dt（整个模拟放慢），白闪/震屏衰减用原始 rawDt。
// 返回 timeScale（慢动作 0.25，否则 1）；后续模拟的 dt 须乘以它。
// polish3c：触屏设备（无键盘）提示条改说按钮名
const _hudTouch = (typeof matchMedia === 'function') && matchMedia('(pointer:coarse)').matches;   // polish3c
// E3：相机看向太阳的视线被多少烟柱挡住（0..0.8）。烟柱近似为残骸上方竖直圆柱
//（半径 2.4u、高 10u；明火期浓、阴燃期淡），只算正在燃烧的残骸。
const _ssD = new THREE.Vector3();
function _smokeSunOcc() {
  if (!targets || !targets.enabled || !W.sun) return 0;
  const C = W.camera.position;
  _ssD.copy(W.sun.position).sub(W.sun.target.position).normalize();
  const hx = _ssD.x, hz = _ssD.z, h2 = hx * hx + hz * hz;
  if (h2 < 1e-4) return 0;
  let occ = 0;
  for (const t of targets.targets) {
    if (t.alive || !(t.burn > 0) || !t.wreck) continue;
    const w = t.wreck.position;
    const s = ((w.x - C.x) * hx + (w.z - C.z) * hz) / h2;   // 视线水平投影上离烟柱最近处
    if (s <= 0) continue;
    const py = C.y + s * _ssD.y;
    if (py < 0 || py > 10) continue;
    const dx = C.x + s * hx - w.x, dz = C.z + s * hz - w.z;
    const dh = Math.sqrt(dx * dx + dz * dz);
    if (dh > 2.4) continue;
    const dens = t.burn > (t.burn0 || 22) * 0.4 ? 0.6 : 0.3;
    occ += dens * (1 - dh / 2.4);
  }
  if (typeof chainFx !== 'undefined' && chainFx && typeof chainFx.smokeSunOcc === 'function') {
    const sd = _ssD;   // 已归一化太阳方向
    occ += chainFx.smokeSunOcc(C, sd);
  }
  return Math.min(0.8, occ);
}

// ===== Sprint3 打击沉浸：后座力 / 座舱损伤反馈 / 过载惯性 / 导弹多普勒 =====
// 状态都在 S 上（_recoil/_crack/_redStrobe/_emi/_slap），“降低动态”偏好下后坐力与惯性关闭、红闪与干扰不闪烁。
function _recoilKick(weapon) {
  const k = weapon === 'gun' ? 5 : weapon === 'hf' ? 16 : 11;   // 像素：机炮小跳、火箭中、地狱火最大
  S._recoil = Math.min(22, (S._recoil || 0) + k * (S._reducedMotion ? 0.25 : 1));
  if (weapon !== 'gun') S._shake = Math.max(S._shake || 0, weapon === 'hf' ? 0.22 : 0.14);
}
function _cockpitHit(isHeavy) {
  S._crack = Math.min(1, (S._crack || 0) + (isHeavy ? 0.34 : 0.12));   // 裂纹持久累积，补给/重置清零
  S._redStrobe = isHeavy ? 1.6 : 0.6;
  S._emi = Math.max(S._emi || 0, isHeavy ? 1.0 : 0.45);
}
const _CK_CRACK = '<svg viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%">'
  + '<g fill="none" stroke="rgba(235,248,255,.8)" stroke-width=".35"><path d="M71 18L60 31L64 40L52 49L55 61L44 72"/><path d="M60 31L48 29L41 36"/>'
  + '<path d="M52 49L38 51L30 46"/><path d="M64 40L78 47L86 44"/><path d="M55 61L67 66L72 78"/></g></svg>';
function _ckEl() {
  if (_ckEl.el !== undefined) return _ckEl.el;
  const r = UI('fp-reticle');
  if (!r || !r.parentNode) return null;   // 不缓存 null，HUD 尚未就绪时下帧重试
  const el = document.createElement('div');
  el.id = 'cockpit-fx';
  el.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:6;display:none';
  el.innerHTML = '<div class="ck-frame" style="position:absolute;inset:-24px;box-shadow:inset 0 0 90px 30px rgba(0,0,0,.35)"></div>'
    + '<div class="ck-crack" style="position:absolute;inset:0;opacity:0">' + _CK_CRACK + '</div>'
    + '<div class="ck-red" style="position:absolute;inset:0;background:rgba(255,30,20,.5);opacity:0"></div>'
    + '<div class="ck-emi" style="position:absolute;inset:0;opacity:0;mix-blend-mode:screen;'
    + 'background:repeating-linear-gradient(0deg,rgba(160,255,220,.22) 0 2px,rgba(0,0,0,0) 2px 5px)"></div>';
  r.parentNode.appendChild(el);
  _ckEl.el = el;
  return el;
}
// v6-g3（F5）：样式值缓存——同值不写。旧实现每帧无条件写准星 translate，且座舱裂纹
// 在补给前持久存在，裂纹期间 #cockpit-fx 6 个样式整局逐帧重写。
const _ckStyle = { reticle: null, display: null, fr: null, ck: null, rd: null, em: null, emT: null };
function _ckSet(node, prop, key, v) {
  if (_ckStyle[key] === v) return;
  _ckStyle[key] = v;
  node.style[prop] = v;
}
function _tickCockpitFx(rawDt) {
  const dt = Math.min(0.1, rawDt || 0);
  if (S._recoil > 0) S._recoil = Math.max(0, S._recoil - dt * 60);
  const r = UI('fp-reticle');
  if (r) _ckSet(r, 'translate', 'reticle', S._recoil > 0.05 ? '0 ' + (-S._recoil).toFixed(1) + 'px' : '');   // 准星上跳回落
  // 垂直过载（平滑后的竖直加速度）：驱动座舱边框惯性位移 + Blade Slap 强度
  let g = 0;
  if (apache && dt > 0) {
    const y = apache.root.position.y;
    // v6-g3（F6）：复位/落位等瞬移（单帧 >3u）不是真实过载，重置差分基准，
    // 避免座舱边框跳动与桨拍声误升
    if (S._ckY !== undefined && Math.abs(y - S._ckY) > 3) { S._ckVy = undefined; S._ckAy = 0; S._ckY = y; }
    const vy = S._ckY === undefined ? 0 : (y - S._ckY) / dt;
    S._ckY = y;
    const ay = S._ckVy === undefined ? 0 : (vy - S._ckVy) / dt;
    S._ckVy = vy;
    S._ckAy = (S._ckAy || 0) * 0.85 + clamp(ay, -60, 60) * 0.15;
    g = S._ckAy;
  }
  const spd = Math.hypot((fp && fp.active ? fp.spd : 0) || 0, (fp && fp.active ? fp.vSide : 0) || 0);
  S._slap = clamp((spd - 14) / 12 + Math.abs(g) / 40, 0, 1);
  // 导弹多普勒：SAM 导弹进入 60 单位内并逼近时触发一次呼啸（每枚导弹仅一次）
  // WP4-C4：直接读 84-samwar 的导弹池（零分配）；旧桩无 missiles 时才退回 state() 快照。
  // 旧实现每帧调 state() 会新建 activeList 与每弹 {x,y,z,seeker} 对象，且 _dop 只写在临时副本上，
  // 同一枚导弹在 60u 内会每帧重复播报；现在标记落在池对象上，弹体回收（!on）时清掉。
  if (audio && samwar && apache) {
    const hp = apache.root.position;
    if (Array.isArray(samwar.missiles)) {
      for (const ms of samwar.missiles) {
        if (!ms) continue;
        if (!ms.on) { ms._dop = false; continue; }
        if (ms.decoyed || ms.lost || ms._dop) continue;
        if (Math.hypot((ms.x || 0) - hp.x, (ms.y || 0) - hp.y, (ms.z || 0) - hp.z) < 60) {
          ms._dop = true;
          audio.playSfx('doppler', 0.9, { x: ms.x || 0, y: ms.y || 0, z: ms.z || 0 });
        }
      }
    } else if (samwar.state) {
      const sw = samwar.state();
      const _actList = sw && (Array.isArray(sw.activeMissiles) ? sw.activeMissiles : sw.activeList);
      if (_actList) for (const ms of _actList) {
        if (!ms || ms._dop) continue;
        if (Math.hypot((ms.x || 0) - hp.x, (ms.y || 0) - hp.y, (ms.z || 0) - hp.z) < 60) {
          ms._dop = true;
          audio.playSfx('doppler', 0.9, { x: ms.x || 0, y: ms.y || 0, z: ms.z || 0 });
        }
      }
    }
  }
  // 座舱损伤视觉
  if (S._redStrobe > 0) S._redStrobe = Math.max(0, S._redStrobe - dt);
  if (S._emi > 0) S._emi = Math.max(0, S._emi - dt * 0.9);
  const active = (S._crack || 0) > 0.01 || S._redStrobe > 0 || S._emi > 0.01;
  if (!active && _ckEl.el === undefined) return;
  const el = _ckEl();
  if (!el) return;
  _ckSet(el, 'display', 'display', active || Math.abs(g) > 3 ? 'block' : 'none');
  const rm = !!S._reducedMotion;
  const fr = el.children[0], ck = el.children[1], rd = el.children[2], em = el.children[3];
  _ckSet(fr, 'transform', 'fr', rm ? '' : 'translateY(' + clamp(g * 0.35, -14, 14).toFixed(1) + 'px)');
  _ckSet(ck, 'opacity', 'ck', (S._crack || 0).toFixed(2));
  // 红灯频闪 ~6Hz（降低动态时改恒定低透明度，不闪烁）
  _ckSet(rd, 'opacity', 'rd', S._redStrobe > 0 ? (rm ? 0.12 : (Math.floor(S._redStrobe * 12) % 2 ? 0.35 : 0.05)).toFixed(2) : '0');
  const emi = S._emi || 0;
  _ckSet(em, 'opacity', 'em', rm ? '0' : Math.min(0.6, emi * 0.6).toFixed(2));
  // EMI 使用仿真时钟的复合正弦，视觉回放与截图可复现；干扰结束写一次空值。
  const emiJitter = (Math.sin(S.time * 47.3) + Math.sin(S.time * 83.1 + 1.7)) * 0.5;
  _ckSet(em, 'transform', 'emT', rm || emi <= 0 ? '' : 'translateX(' + (emiJitter * 5 * emi).toFixed(1) + 'px)');
}

function _tickPostFx(rawDt) {
  if (typeof UI === 'function') _tickCockpitFx(rawDt);
  const ts = S._slowmo > 0 ? 0.25 : 1;
  if (S._slowmo > 0) S._slowmo = Math.max(0, S._slowmo - rawDt);
  if (S._flash > 0) S._flash = Math.max(0, S._flash - rawDt * 2.2);
  if (S._shake > 0) S._shake = Math.max(0, S._shake - rawDt * 2.8);
  // 太阳方向（世界）投影到屏幕：屏内才有光晕（强度随预设天空太阳强度）
  _v.copy(W.sun.position).sub(W.sun.target.position).normalize().multiplyScalar(300).add(W.camera.position).project(W.camera);
  composer.sunPos.set(_v.x * 0.5 + 0.5, _v.y * 0.5 + 0.5);
  const onScreen = _v.z < 1 && composer.sunPos.x > -0.15 && composer.sunPos.x < 1.15
                && composer.sunPos.y > -0.15 && composer.sunPos.y < 1.15;
  composer.flare = onScreen ? clamp(ENV_PRESETS[S.env].skySunI * 0.55, 0.2, 1.0) : 0;
  // M3 体积光：强度随预设天空太阳（黄昏最强/正午中/夜间弱）+ 沙暴尘隙加成；
  // 太阳屏外时 Composer 内部自动跳过光柱 pass（uGod=0）。godCol=太阳光色
  //（W.sun.color 线性域，dusk 暖橙 → 光柱着色自然）
  composer.god = onScreen
    ? clamp(ENV_PRESETS[S.env].skySunI * 0.22 * (S.weather === 'sand' ? 1.8 : 1), 0, 0.9)
    : 0;
  composer.godCol.set(W.sun.color.r, W.sun.color.g, W.sun.color.b);
  // E3 浓烟遮日：相机→太阳视线穿过燃烧残骸烟柱时，光晕/光柱减弱、阳光变暗（最多 −45%）
  const occ = _smokeSunOcc();
  S._smokeOcc = lerp(S._smokeOcc || 0, occ, Math.min(1, rawDt * 3));
  const ko = S._smokeOcc;
  composer.flare *= 1 - ko; composer.god *= 1 - ko;
  if (W.sun.intensity !== S._sunSet) S._sunBase = W.sun.intensity;   // 预设/天气改过阳光 → 重取基准
  if (S._sunBase != null) { S._sunSet = S._sunBase * (1 - 0.45 * ko); W.sun.intensity = S._sunSet; }
  // M2 景深：仅 FPV 模式启用——锁定目标时聚焦目标距离（目标清晰/背景散焦），
  // 无锁定聚焦默认 45u（P16 验收修复：原 12u 近焦把 35~48u 交战区靶标环
  // 整片散焦，用户"目标模糊/不能瞄准"——改用战场距离保搜索视野清晰；
  // 锁定后仍精确聚焦目标，lockD 路径不变）；环绕模式关闭。0.75 档由
  // composer.dofOn=false 门控，uDof=0 零开销
  if (composer.dofOn && KC.on) {
    // E1 击毁特写：对焦爆炸点
    composer.focus = Math.max(2, W.camera.position.distanceTo(_v.set(KC.x, KC.gy + 1, KC.z)));
    composer.dof = 0.7;
  } else if (composer.dofOn && fp && fp.active) {
    composer.focus = (fp.lockD && fp.lockD > 1) ? fp.lockD : 45;
    composer.dof = 0.85;
  } else if (composer.dofOn && S._photo) {
    // P4c 摄影模式：对焦机体（相机到机身距离），前后景散焦
    composer.focus = Math.max(2, W.camera.position.distanceTo(apache.root.position));
    composer.dof = 0.9;
  } else {
    composer.dof = 0;
  }
  // 实战优先保留边缘目标与地表细节；颗粒、色散和暗角只在展示/摄影状态略作镜头修饰。
  const _show = appState.mode === 'show' || appState.mode === 'menu';
  composer.grain = S._reducedMotion ? 0 : (S._photo ? 0.08 : _show ? 0.16 : 0.24);
  composer.chroma = S._reducedMotion ? 0 : (S._photo ? 0.10 : _show ? 0.18 : 0.20);
  composer.vignette = S._reducedMotion ? 0.16 : (S._photo ? 0.20 : _show ? 0.30 : 0.32);
  composer.flash = S._reducedMotion ? 0 : (S._flash || 0);
  composer.shake = S._reducedMotion ? 0 : (S._shake || 0) * 0.012;
  // 审核 2026-10-25 订正注释：此前写"调用方 dt *= 返回值"，但 70-loop 的
  // `_tickPostFx(rawDt)` 调用处**丢弃了返回值**——慢动作缩放实际在帧首
  // （70-loop 开头 `if (S._slowmo > 0 && KC.allow) dt *= 0.25;`）完成。
  // 保留返回值供其他消费方/调试读取，勿据此认为它驱动了 dt。
  return ts;   // 慢动作 timeScale（只读派生量）
}

  // P14-B+E：模式/输入状态徽标——每帧只读派生，状态翻转才写 DOM（dataset 缓存
  // 比较）。Phase 19 性能审计 A1：原实现经 HOST.modeState() 每帧新建 2 个对象
  // （modeState 返回对象 + cutscene.state() 返回对象，稳态 ~120 对象/s 进新生代）。
  // 这里改为直接读既有标量（fp.active / cutscene.on / cinema.on / S._mission.phase
  // / S.mode），派生优先级与 modeState() 保持一致（cutscene > cinematic > fp）；
  // modeState() 本体保留给 __dbg 与 P14 测试契约。**注意：首版声称"零行为差异"
  // 与事实不符**——cutscene 活跃态读错属性名，造成两条既有测试回归，已修（见下方注释）。
function _tickModeChip() {
  if (HOST.serviceActions) HOST.serviceActions.syncBlock();
  const fpOn = !!(fp && fp.active);
  const cinOn = !!(HOST.cinemaState && HOST.cinemaState.on);
  // cutscene 活跃态必须与 01-host modeState() 同源：该对象暴露的是 state() 方法，
  // 顶层没有 .on。Phase 19 的"零分配"优化版此处只读了 .on，导致 cutOn 恒为 false、
  // chip 永远显示不出"过场影像"——合并后实测 69/73，test_mode_chip 与
  // test_phase14_feedback 双双卡死超时，且单独跑同样失败（非抖动，是真回归）。
  let cutOn = false;
  // 本地优化 2026-10-30：优先走 isOn() 标量通道（82-cutscene，零分配）——
  // state() 每帧新建 6 字段对象；无 isOn 的旧注册对象按原链回退，行为不变。
  if (HOST.cutsceneState && HOST.cutsceneState.isOn) cutOn = HOST.cutsceneState.isOn();
  else if (HOST.cutsceneState && HOST.cutsceneState.state) cutOn = !!HOST.cutsceneState.state().on;
  else if (HOST.cutsceneState) cutOn = !!HOST.cutsceneState.on;
  let label = '';
  let warn = false;
  if (cutOn || cinOn) label = '过场影像';
  else if (fpOn) label = '第一人称';
  else if (S._mission && S._mission.phase === 'briefing') label = '任务·简报';
  else if (S._mission && S._mission.phase === 'active') label = '任务·进行中';
  else if (S._mission && S._mission.phase === 'done') label = '任务·完成';
  else if (S._mission && S._mission.phase === 'failed') label = '任务·失败';
  else if (S.mode === 'mission') label = '任务';
  else if (S.mode === 'train') label = '训练';
  else label = '展示';
  // 输入不可用原因：仅 FPV 模式且指针未锁定
  if (fpOn && !document.pointerLockElement) { label += ' · 指针未锁定'; warn = true; }
  // 徽标只读模式标量，避免每帧复制热目标快照；旧注册对象保留兼容回退。
  const nvMode = nightVision ? (nightVision.getMode ? nightVision.getMode() : nightVision.state().mode) : 'off';
  const nvLabel = nvMode === 'flir' ? 'FLIR' : nvMode === 'whitehot' ? 'WHT' : nvMode === 'blackhot' ? 'BLK' : 'OFF';
  const nvEl = UI('nv-mode');
  if (nvEl && nvEl.dataset.v !== nvLabel) { nvEl.dataset.v = nvLabel; nvEl.textContent = nvLabel; nvEl.style.display = nvLabel === 'OFF' ? 'none' : ''; }
  const ch = UI('mode-chip');
  if (ch && (ch.dataset.v !== label || ch.dataset.w !== String(warn))) {
    ch.dataset.v = label; ch.dataset.w = String(warn);
    ch.textContent = label;
    ch.classList.toggle('warn', warn);
  }
}

// 2026-12-15 Sprint 1：动态分辨率缩放（DRS：0.65×..1.0×，仅缩 WebGL 渲染目标，HUD 保持 100% 锐利）
// 零每帧分配：固定环形采样缓冲 + 独立排序拷贝缓冲；自动化测试（webdriver）默认关闭，可经 HOST.drs 显式启用。
const _DRS = {
  min: 0.65, max: 1.0, step: 0.05, highMs: 22.0, severeMs: 30.0, lowMs: 17.5,
  enabled: !(typeof navigator !== 'undefined' && navigator.webdriver),
  ring: new Float32Array(45), sortBuf: new Float32Array(45),
  head: 0, count: 0, hi: 0, lo: 0, cool: 0, p95Ms: 0, resizes: 0, sessionResizes: 0,
};
function _drsComputeP95() {
  const n = _DRS.count;
  if (n <= 0) return 0;
  for (let i = 0; i < n; i++) _DRS.sortBuf[i] = _DRS.ring[i];
  const sub = _DRS.sortBuf.subarray(0, n);
  sub.sort();
  return +sub[Math.min(n - 1, Math.floor(n * 0.95))].toFixed(1);
}
function _drsSetScale(v) {
  const next = Math.round(Math.max(_DRS.min, Math.min(_DRS.max, v)) * 100) / 100;
  if (Math.abs((S._drsScale || 1) - next) < 1e-4) return false;
  S._drsScale = next;
  _DRS.resizes++; _DRS.sessionResizes++;
  if (typeof HOST !== 'undefined' && HOST.resize) HOST.resize();
  return true;
}
function _drsReset(keepEnabled) {
  _DRS.head = 0; _DRS.count = 0; _DRS.hi = 0; _DRS.lo = 0; _DRS.cool = 0; _DRS.p95Ms = 0;
  _DRS.sessionResizes = 0;   // 本次会话（自上次 reset 起）的 DRS 缩放次数；resizes 保留为累计总数
  if (!keepEnabled) _DRS.enabled = !(typeof navigator !== 'undefined' && navigator.webdriver);
}
if (typeof HOST !== 'undefined') {
  HOST.drs = {
    state: () => ({
      enabled: !!_DRS.enabled,
      scale: Number.isFinite(S._drsScale) ? S._drsScale : 1,
      p95Ms: _DRS.p95Ms,
      samples: _DRS.count,
      resizes: _DRS.resizes,
      sessionResizes: _DRS.sessionResizes,
      totalResizes: _DRS.resizes,
      min: _DRS.min,
      max: _DRS.max,
    }),
    setEnabled(on) { _DRS.enabled = !!on; if (!on) _drsSetScale(1); },
    setScale(v) { return _drsSetScale(v); },
    feed(dt) { _tickRenderFps(dt); },
    reset(keepEnabled = true) { _drsReset(keepEnabled); _drsSetScale(1); },
  };
}

// 真实渲染墙钟独立于模拟 dt；诊断 step 从不调用此采样器。
function _resetRenderTiming() { S._fa = 0; S._ft = 0; S._slow = 0; S._up = 0; _drsReset(true); }
function _tickRenderFps(renderDt) {
  if (!Number.isFinite(renderDt) || renderDt <= 0) return;
  if (S._fpsApp !== S.app) { _resetRenderTiming(); S._fpsApp = S.app; }
  S._fa = (S._fa || 0) + 1; S._ft = (S._ft || 0) + renderDt;
  _DRS.ring[_DRS.head] = renderDt * 1000;
  _DRS.head = (_DRS.head + 1) % _DRS.ring.length;
  if (_DRS.count < _DRS.ring.length) _DRS.count++;
  if (S._ft >= 0.5) {
    const fps = S._fa / S._ft;
    UI('hud-fps').textContent = fps.toFixed(0);
    if (_DRS.enabled && S.app !== 'menu' && !S._photo && !S._qManual && !S._qAutoOff && !(S._qCool > 0)) {
      const p95 = _drsComputeP95();
      _DRS.p95Ms = p95;
      if (_DRS.cool > 0) _DRS.cool--;
      const curScale = Number.isFinite(S._drsScale) ? S._drsScale : 1;
      if (p95 > _DRS.highMs) {
        _DRS.hi++; _DRS.lo = 0;
        if (_DRS.cool <= 0 && _DRS.hi >= 2 && curScale > _DRS.min) {
          const drop = p95 > _DRS.severeMs ? 0.10 : _DRS.step;
          _drsSetScale(curScale - drop);
          _DRS.cool = 3; _DRS.hi = 0;
        }
      } else if (p95 < _DRS.lowMs) {
        _DRS.lo++; _DRS.hi = 0;
        if (_DRS.cool <= 0 && _DRS.lo >= 4 && curScale < _DRS.max) {
          _drsSetScale(curScale + _DRS.step);
          _DRS.cool = 3; _DRS.lo = 0;
        }
      } else {
        _DRS.hi = 0; _DRS.lo = 0;
      }
    }
    // 自动降档（P0-④ 防抖+滞回+冷却；P2-A1 修死变量 + 开关）：
    //   降档阈值 <38fps / 恢复提示阈值 >48fps（滞回差 10fps 防止阈值附近反复跳档）
    //   连续 3 个采样窗（约 1.5s）低于阈值才触发；冷却 = _qCool 采样窗倒计时
    //   （降档/切场景/切环境/手动选画质时置 10 ≈ 5s，防止切换瞬间的短暂掉帧误触）
    //   用户手动选过档位或勾选"停用自动降档"后彻底让位
    // P4e 自动画质：逐档 低0.75 ↔ 正常1 ↔ 高1.5。降一档后把上限压到降档前的下一档（_qCeil），防止来回跳
    if (S.app !== 'menu' && !S._qManual && !S._qAutoOff) {
      S._qCool = Math.max(0, S._qCool - 1);   // 冷却倒计时（切场景/环境/画质后短暂豁免）
      S._slow = fps < 38 ? (S._slow || 0) + 1 : 0;
      S._up = fps > 55 ? (S._up || 0) + 1 : 0;
      const STEPS = [0.75, 1, 1.5];
      const cur = STEPS.reduce((b, v) => (S.quality >= v ? v : b), 0.75);
      const i = STEPS.indexOf(cur);
      if (S._qCeil === undefined) S._qCeil = 1.5;
      // 护栏（2026-10-26 审核）：_qCeil 被压低后，唯一重置回 1.5 的路径是
      // 72-uibind.js pickQ('auto')（用户手动切回自动画质）。若未来新增"开启自动"
      // 的入口，必须同步重置 S._qCeil，否则自动升档会被旧上限永久卡住。
      if (S._qCool <= 0 && S._slow >= 3 && i > 0) {
        S._slow = 0; S._up = 0; S._qAuto = true; S._qCool = 10;
        S._qCeil = STEPS[i - 1];
        UI('sel-quality').value = String(STEPS[i - 1]);
        applyQuality(STEPS[i - 1]);
        toast('画面有点卡，已自动调低画质');
      } else if (S._qCool <= 0 && S._up >= 20 && i < 2 && STEPS[i + 1] <= S._qCeil) {
        S._up = 0; S._slow = 0; S._qCool = 10;
        UI('sel-quality').value = String(STEPS[i + 1]);
        applyQuality(STEPS[i + 1]);
        toast('电脑跑得很顺，已自动调高画质');
      }
    }
    S._fa = 0; S._ft = 0;
  }
}

function _syncThreatHud(hudUnavailable) {
  const tf = (typeof HOST !== 'undefined' && HOST.threatFeedback)
    ? (HOST.threatFeedback.peek ? HOST.threatFeedback.peek() : HOST.threatFeedback.state()) : null;
  if (samwar) {
    const rEl = UI('hud-rwr');
    const suppressed = samwar.phase === 'idle' && narrative && !narrative.radarAlive();
    // v5-drone：自杀无人机锁定/俯冲也要反映到顶栏 RWR（此前只读 SAM，预警时仍显示「安全」）。
    // 优先级：SAM 来袭 > 无人机俯冲 > SAM 锁定 > 无人机锁定 > 扫描/压制/安全；结算冻结后不再显示无人机。
    const tid0 = tf && tf.top ? tf.top.id : '';
    const frozen = !!(S._mission && S._mission.frozen);
    const dDive = !frozen && tid0 === 'drone_dive';
    const dLock = !frozen && tid0 === 'drone_lock';
    const sp = samwar.phase;
    const rTxt = hudUnavailable ? '---' : sp === 'launch' ? '来袭' : dDive ? '来袭' : sp === 'lock' ? '锁定'
      : dLock ? '锁定' : sp === 'track' ? '扫描' : suppressed ? '压制' : '安全';
    const rCol = (sp === 'launch' || dDive) ? 'var(--warn)'
      : (sp !== 'idle' || dLock || suppressed) ? 'var(--accent2)' : '';
    if (rEl) {
      if (rEl.dataset.v !== rTxt || rEl.dataset.c !== rCol) {
        rEl.dataset.v = rTxt;
        rEl.dataset.c = rCol;
        rEl.textContent = rTxt;
        rEl.style.color = rCol;
      }
      const tid = tf && tf.top ? tf.top.id : 'clear';
      const ttier = tf && tf.top ? String(tf.top.tier) : '0';
      if (rEl.dataset.threatId !== tid) rEl.dataset.threatId = tid;
      if (rEl.dataset.threatTier !== ttier) rEl.dataset.threatTier = ttier;
    }
    const fEl = UI('hud-flare'), cEl = UI('hud-chaff');
    if (fEl && fEl.dataset.v !== String(samwar.flares)) {
      fEl.dataset.v = String(samwar.flares);
      fEl.textContent = String(samwar.flares);
    }
    if (cEl && cEl.dataset.v !== String(samwar.chaffs)) {
      cEl.dataset.v = String(samwar.chaffs);
      cEl.textContent = String(samwar.chaffs);
    }
  }
  const cueEl = UI('hud-threat-cue');
  if (cueEl) {
    const inCombat = !!(S.mode === 'mission' || (targets && targets.enabled && !targets.passive));
    const showCue = !!(inCombat && tf && tf.top && tf.top.tier >= 2 && !(S._mission && S._mission.frozen));
    const sev = showCue ? (tf.hudUnavailable ? 'warn' : tf.top.severity) : '';
    const seeker = showCue && !tf.hudUnavailable ? (tf.top.seeker || '') : '';
    const txt = showCue ? (tf.hudUnavailable ? 'RWR / 威胁指示失效 ---' : (tf.displayLabel + (tf.displayAction ? ' · ' + tf.displayAction : ''))) : '';
    const key = (showCue ? '1:' : '0:') + sev + ':' + seeker + ':' + txt;
    if (cueEl.dataset.k !== key) {
      cueEl.dataset.k = key;
      cueEl.hidden = !showCue;
      if (showCue) {
        cueEl.dataset.sev = sev;
        if (seeker) cueEl.dataset.seeker = seeker;
        else if (cueEl.removeAttribute) cueEl.removeAttribute('data-seeker');
        else cueEl.dataset.seeker = '';
        cueEl.textContent = txt;
      } else {
        if (cueEl.removeAttribute) { cueEl.removeAttribute('data-sev'); cueEl.removeAttribute('data-seeker'); }
        else { cueEl.dataset.sev = ''; cueEl.dataset.seeker = ''; }
        cueEl.textContent = '';
      }
    }
  }
}

function _tickTacticalHud() {
  const el = UI('tactical-hud');
  const m = S._mission, tact = m && m._tact;
  const show = !!(el && tact && !m.frozen && m.phase === 'active');
  if (!el) return;
  if (!show) {
    if (!el.hidden) el.hidden = true;
    return;
  }
  const st = tact.state();
  let title = '战术任务', main = '', sub = '', sev = '';
  if (st.variant === 'convoy_escort') {
    const c = st.convoy;
    title = '车队护航';
    main = '完好度 ' + c.pct + '% · 行进 ' + Math.round(c.progress * 100) + '%';
    sub = !c.started ? '车队等待接应 · 接近至 250 米内后出发'
      : c.underFire ? '⚠ 车队遭受攻击 · 优先清除伏兵' : (c.arrived ? '车队已抵达终点' : '沿补给线护送车队');
    sev = c.underFire ? 'warn' : '';
  } else if (st.variant === 'multi_rescue') {
    const current = st.delivered + 1;
    title = '多人质撤离';
    main = '人质 ' + Math.min(current, st.hostages.length) + ' / ' + st.hostages.length + ' · 已送抵 ' + st.delivered;
    sub = st.delivered >= st.hostages.length ? '全部人质已送抵' : (rescue && rescue.state === 'aboard' ? '返航送抵停机坪' : '寻找第 ' + current + ' 名人质');
  } else if (st.variant === 'low_radar_run') {
    const r = st.lowRadar;
    title = '低空盲区突防';
    main = '暴露 ' + r.exposure.toFixed(2) + ' / 1.00 · 最高 ' + r.maxExposure.toFixed(2);
    sub = r.inZone ? (r.exposure > 0.65 ? '⚠ 立即下降至安全高度：离地 ≤ 18 米' : '保持离地 ≤ 18 米（安全高度）') : '接近雷达覆盖圈';
    if (r.checkpointTotal) sub += ' · 航点 ' + r.checkpoint + '/' + r.checkpointTotal;
    sev = r.exposure > 0.65 ? 'warn' : '';
  }
  const mainEl = UI('tactical-hud-main'), subEl = UI('tactical-hud-sub'), titleEl = UI('tactical-hud-title');
  if (titleEl && titleEl.textContent !== title) titleEl.textContent = title;
  if (mainEl && mainEl.textContent !== main) mainEl.textContent = main;
  if (subEl && subEl.textContent !== sub) subEl.textContent = sub;
  if (el.dataset.sev !== sev) el.dataset.sev = sev;
  el.hidden = false;
}

function _tickBattlefieldHud() {
  const el = UI('battlefield-hud');
  const m = S._mission;
  const bf = typeof battlefield !== 'undefined' ? battlefield : null;
  const focus = bf && bf.state ? bf.state().focus : null;
  const show = !!(el && m && !m.frozen && m.phase === 'active' && focus);
  if (!el) return;
  if (!show) {
    if (!el.hidden) el.hidden = true;
    return;
  }
  const status = focus.status === 'warned' ? 'warned' : 'triggered';
  const title = status === 'warned' ? '战场预警' : '战场事件进行中';
  const main = (status === 'warned' ? '预告 · ' : '进行中 · ') + focus.text;
  const seconds = Math.ceil(Math.max(0, Number(focus.remaining) || 0));
  const sub = status === 'warned' ? ('预计 ' + seconds + ' 秒后发生') : ('处置窗口剩余 ' + seconds + ' 秒');
  const key = status + '|' + main + '|' + sub;
  if (el.dataset.k !== key) {
    el.dataset.k = key;
    const titleEl = UI('battlefield-hud-title'), mainEl = UI('battlefield-hud-main'), subEl = UI('battlefield-hud-sub');
    if (titleEl && titleEl.textContent !== title) titleEl.textContent = title;
    if (mainEl && mainEl.textContent !== main) mainEl.textContent = main;
    if (subEl && subEl.textContent !== sub) subEl.textContent = sub;
    el.dataset.status = status;
  }
  el.hidden = false;
}

function _tickHud(dt, s, rpm) {
  // CSS 只消费任务阶段，不复制任务规则；正式 active 阶段使用精简战斗布局。
  const hudPhase = S.app + '|' + (S._mission ? S._mission.phase : 'none') + '|' + !!(S._mission && S._mission.frozen);
  if (hudPhase !== S._hudPhase) {
    S._hudPhase = hudPhase;
    const active = S.app === 'play' && S._mission && S._mission.phase === 'active' && !S._mission.frozen;
    if (document.body && document.body.classList) document.body.classList.toggle('mission-active', !!active);
    // B9：任务 active 时 V 装填被任务规则禁止（70-mission.requestWeaponReload 拒绝并提示返场），
    // FPV 顶部常驻提示同步改口为「返场补给」，不再显示无效的「V 装填」。
    const rl = UI('fp-tip-reload-label');
    if (rl) rl.textContent = active ? ' 返场补给' : ' 装填';
  }
  _tickWeaponFeedback();
  _tickComboMeter();
  const damageFxNow = damageSys ? damageSys.fx() : null;
  _syncThreatHud(!!(damageFxNow && (damageFxNow.hudFail || damageFxNow.hudDead)));
  // HUD：RPM 变化超过 1 才刷 DOM
  const ri = Math.round(rpm);
  if (ri !== S._rpmShown) {
    S._rpmShown = ri;
    UI('hud-rpm').textContent = String(ri);
    UI('rpm').textContent = String(ri);
    UI('rotor-pct').textContent = (s * 100).toFixed(0);
    UI('rotor-fill').style.width = (s * 100).toFixed(1) + '%';
  }
  // 武器弹药读数（变化才刷 DOM）
  if (rig) {
    if (rig.gunAmmo !== S._ga) { S._ga = rig.gunAmmo; UI('v-gun').textContent = String(rig.gunAmmo); }
    if (rig.rocketAmmo !== S._rk) { S._rk = rig.rocketAmmo; UI('v-rk').textContent = String(rig.rocketAmmo); }
    if (rig.hfAmmo !== S._ha) { S._ha = rig.hfAmmo; UI('v-hf').textContent = String(rig.hfAmmo); }
  }
  S._hudTime = (S._hudTime || 0) + dt;
  if (S._hudTime >= 0.5) {
    UI('hud-draw').textContent = String(composer.drawCalls || 0);
    // 航电失效先参与最终显示值，再统一写入缓存。若事后只覆盖 textContent，
    // 恢复时不变的威胁/RWR 会命中旧缓存，导致占位符永远留在屏幕上。
    const damageFx = damageSys ? damageSys.fx() : null;
    const hudUnavailable = !!(damageFx && (damageFx.hudFail || damageFx.hudDead));
    UI('hud-alt').textContent = hudUnavailable ? '---' : (FLY.alt * U2M).toFixed(0);   // U2M（审核 2026-10-25：原为字面量 2.27）
      const contextEl = UI('hud-context');
    if (contextEl) {
      const envPreset = typeof ENV_PRESETS !== 'undefined' ? ENV_PRESETS[S.env] : null;
      const envFallback = { dawn: '清晨', day: '正午', afternoon: '午后', dusk: '黄昏', night: '夜间', studio: '棚拍' };
      const envLabel = envPreset && envPreset.label ? envPreset.label : (envFallback[S.env] || S.env);
      const weatherLabel = _HUD_WEATHER_LABELS[S.weather] || '';
      const landmark = HOST.theater && typeof HOST.theater.landmark === 'function' ? HOST.theater.landmark() : '';
      const contextText = [landmark, envLabel, weatherLabel].filter(Boolean).join(' · ');
      if (contextEl.dataset.v !== contextText) {
        contextEl.dataset.v = contextText;
        contextEl.textContent = contextText;
      }
    }
    // P8：威胁 HUD（节流随 0.5s 刷新块）——等级文字 + 最近受击闪红
    if (targets) {
      const t = targets._threat || 0;
      const tEl = UI('hud-threat');
      const tTxt = hudUnavailable ? '---' : ['无', '低', '中', '高'][Math.min(3, t)];
      if (tEl.dataset.v !== tTxt || tEl.dataset.flash !== String(t === 3)) {
        tEl.dataset.v = tTxt; tEl.dataset.flash = String(t === 3);
        tEl.textContent = tTxt;
        tEl.style.color = t === 3 ? 'var(--warn)' : t === 0 ? '' : 'var(--accent2)';
      }
    }
    // Phase 18：分数/连击 HUD（同 0.5s 节流块；dataset 缓存只写变化）
    if (arcade) {
      const sEl = UI('hud-score');
      const scoreTxt = String(arcade.score);   // dataset 总是字符串，保持同类型比较才会命中缓存
      if (sEl && sEl.dataset.v !== scoreTxt) { sEl.dataset.v = scoreTxt; sEl.textContent = scoreTxt; }
      const cEl = UI('hud-combo');
      if (cEl) {
        const on = arcade.combo > 1;
        if (cEl.dataset.v !== String(on ? arcade.combo : '')) {
          cEl.dataset.v = on ? String(arcade.combo) : '';
          cEl.textContent = String(arcade.combo);
          const wrap = cEl.parentElement;
          if (wrap) wrap.style.display = on ? '' : 'none';
        }
      }
    }
    // Phase 19：RWR / 热焰弹 / 箔条 HUD 已随 _syncThreatHud 零分配脏检查实时同步（无 0.5s 滞后）
    // Phase 19：机务告警 HUD（四系统最高级缩写）+ 航电失效窗口守卫
    if (damageSys) {
      // 本地优化 2026-10-30：原每帧调 damageSys.state()——每次新建 sys/levels/
      // events 等 5+ 个对象（~60 组/s 进新生代）。HUD 只需等级与失效窗口两个
      // 标量源：fx()（recompute 每帧字段级复写）与 levels()（持久缓存引用）。
      const st = damageFx;
      const mxEl = UI('hud-mx');
      if (mxEl) {
        const L = damageSys.levels();
        const AB = { rotor: 'ROT', engine: 'ENG', weapons: 'WPN', avionics: 'AVN' };
        let bk = null, bl = 0;
        for (const k of ['rotor', 'engine', 'weapons', 'avionics']) if (L[k] > bl) { bl = L[k]; bk = k; }
        const mxTxt = (st.hudFail || st.hudDead) ? '---' : bk ? AB[bk] + ' ' + bl : 'OK';
        if (mxEl.dataset.v !== mxTxt) {
          mxEl.dataset.v = mxTxt;
          mxEl.textContent = mxTxt;
          mxEl.style.color = bl >= 3 ? 'var(--warn)' : bl >= 1 ? 'var(--accent2)' : '';
        }
      }
    }
    // Phase 20：燃油 HUD（任务局显示；补给窗口内改显进度——dataset 缓存只写变化）
    if (resources) {
      const fw = UI('hud-fuel-wrap'), fb = UI('hud-fuel');
      const inMission = !!(S._mission && !S._mission.frozen);
      const rs = resources.fast ? resources.fast() : resources.state();   // 本地优化：每帧零分配通道
      const show = inMission ? '' : 'none';
      if (fw && fw.style.display !== show) fw.style.display = show;
      if (fb && inMission) {
        // 百分号由外层HUD模板统一提供，补给进度也只显示一个。
        const txt = rs.rtbOn ? '补给' + Math.round(rs.rtbP * 100) : String(Math.round(rs.fuel));
        if (fb.dataset.v !== txt) {
          fb.dataset.v = txt;
          fb.textContent = txt;
          fb.style.color = rs.out ? 'var(--warn)' : rs.warn2 ? 'var(--warn)' : rs.warn1 ? 'var(--accent2)' : '';
        }
      }
    }
    const rotorKey = _hudKey('rotor', '空格');
    const takeoffKey = _hudKey('takeoff', 'T'), fpvKey = _hudKey('fpv', 'C');
    // 重绑后即使飞行状态不变，按钮和提示也应在下一次 HUD 刷新时同步。
    if (FLY.state !== S._fs || S._hudTakeoffKey !== takeoffKey || S._hudFpvKey !== fpvKey) { S._fs = FLY.state; syncFlyText(); }
    const tip = _hudContextTip(rotorKey, takeoffKey, fpvKey);
    const service = (typeof HOST !== 'undefined' && HOST.serviceActions) ? HOST.serviceActions.sync() : null;
    if (service && service.jammed && !service.jamBusy) {
      const serviceTip = service.jamCool > 0 ? '武器卡壳 · 机务处置将在冷却后开放' : '武器卡壳 · 展开「机务」重新上膛';
      const gEl = UI('guide');
      if (gEl.dataset.tip !== serviceTip) { gEl.dataset.tip = serviceTip; gEl.textContent = serviceTip; gEl.style.opacity = 1; }
    } else if (service && service.hudFail && !service.hudDead) {
      const serviceTip = service.rebootCool > 0 ? '航电失效 · 机务重启冷却中' : '航电失效 · 展开「机务」重启';
      const gEl = UI('guide');
      if (gEl.dataset.tip !== serviceTip) { gEl.dataset.tip = serviceTip; gEl.textContent = serviceTip; gEl.style.opacity = 1; }
    } else if (service && service.overheat >= 1 && !service.mitigate) {
      const serviceTip = '引擎超温 · 展开「机务」降功率冷却';
      const gEl = UI('guide');
      if (gEl.dataset.tip !== serviceTip) { gEl.dataset.tip = serviceTip; gEl.textContent = serviceTip; gEl.style.opacity = 1; }
    } else {
      const gEl = UI('guide');
      if (gEl.dataset.tip !== tip) { gEl.dataset.tip = tip; gEl.textContent = tip; gEl.style.opacity = tip ? 1 : 0; }
    }
    if (typeof _tickTacticalHud === 'function') _tickTacticalHud();
    if (typeof _tickBattlefieldHud === 'function') _tickBattlefieldHud();
    S._hudTime = 0;
  }
}

// ============================================================
// 战术升级特性：长弓 AN/APG-78 360° 全向雷达与 FARP 战地补给导航
// ============================================================
let _radarCv = null, _radarCtx = null;
let _radarTimer = 0;
// 2026-12-15：TSD 战术雷达三档量程（180m / 270m 默认 / 500m），M 键或点击量程标签切换
const RADAR_RANGES = [80, 120, 220];
let _radarRangeIdx = 1;
if (typeof HOST !== 'undefined') HOST.cycleRadarRange = () => {
  _radarRangeIdx = (_radarRangeIdx + 1) % RADAR_RANGES.length;
  const r = RADAR_RANGES[_radarRangeIdx];
  const m = Math.round(r * U2M);
  const btn = UI('tac-radar-range');
  if (btn) btn.textContent = m + 'm';
  _radarTimer = 1;
  toast(`战术雷达量程：${m}m`);
  return r;
};
// 2026-11-07：雷达每 0.08s 刷新一次。标绘点全是"用完即弃"，复用同一 scratch
// 对象（每目标不再新建对象）；文本/颜色读数只在值变化时写 DOM，与 _tickHud
// 的 dataset 缓存同纪律，零视觉变化。
const _radarPt = { px: 0, py: 0, d: 0, rx: 0, rz: 0 };
const _radarDom = { cnt: '', info: '', color: '' };

function updateTacticalRadar(dt) {
  const rEl = UI('tac-radar');
  if (!rEl) return;
  // 仅在任务模式、训练模式或开启了靶标战斗时显示；在展示/航线/全屏图鉴中隐藏
  const inCombat = !!(apache && (S.mode === 'mission' || S.mode === 'train' || (targets && targets.enabled && !targets.passive)));
  const cutOn = !!(HOST.cutsceneState && HOST.cutsceneState.isOn && HOST.cutsceneState.isOn());
  const cinOn = !!(HOST.cinemaState && HOST.cinemaState.on);
  const show = inCombat && !cutOn && !cinOn && !S.armoryOpen;
  
  if (!show) {
    if (rEl.style.display !== 'none') rEl.style.display = 'none';
    return;
  }
  if (rEl.style.display !== 'block') rEl.style.display = 'block';

  _radarTimer += dt;
  if (_radarTimer < 0.08) return; // ~12fps 刷新率，保证极致性能与 0 GC
  _radarTimer = 0;

  if (!_radarCv) {
    _radarCv = UI('tac-radar-cv');
    if (_radarCv && _radarCv.getContext) _radarCtx = _radarCv.getContext('2d');
  }
  if (!_radarCtx) return;

  const ctx = _radarCtx;
  const W = 136, H = 136;
  const cx = W / 2, cy = H / 2, cr = 58;
  const maxR = RADAR_RANGES[_radarRangeIdx] || 120; // 动态量程 80u / 120u / 220u
  const hp = apache.root.position;
  const yaw = FLY.yaw || 0;
  const cosY = Math.cos(yaw), sinY = Math.sin(yaw);

  ctx.clearRect(0, 0, W, H);

  // 雷达底盘背景圆
  ctx.fillStyle = 'rgba(7, 18, 14, 0.72)';
  ctx.beginPath();
  ctx.arc(cx, cy, cr, 0, Math.PI * 2);
  ctx.fill();

  // 同心距离圈 (40u, 80u, 120u)：每次圆弧起笔 moveTo 避免连接出右侧水平射线伪影
  ctx.strokeStyle = 'rgba(142, 212, 189, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const rRing of [cr * (40 / maxR), cr * (80 / maxR), cr]) {
    ctx.moveTo(cx + rRing, cy);
    ctx.arc(cx, cy, rRing, 0, Math.PI * 2);
  }
  ctx.stroke();

  // 十字十字基线（Heading-up：上方为机头方向）
  ctx.strokeStyle = 'rgba(142, 212, 189, 0.15)';
  ctx.beginPath();
  ctx.moveTo(cx, cy - cr); ctx.lineTo(cx, cy + cr);
  ctx.moveTo(cx - cr, cy); ctx.lineTo(cx + cr, cy);
  ctx.stroke();

  // 雷达扫描线扇区：同步 3D 长弓桅杆 ±150° 往复扫描角（上方 -PI/2 为机头前方）
  if (S.running) {
    const swAng = -Math.PI / 2 + Math.sin(S.radarPhase || 0) * (150 * Math.PI / 180);
    ctx.strokeStyle = 'rgba(142, 212, 189, 0.45)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(swAng) * cr, cy + Math.sin(swAng) * cr);
    ctx.stroke();
  }

  // 标绘本机（中心绿色三角）
  ctx.fillStyle = '#8ed4bd';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 5);
  ctx.lineTo(cx - 3.5, cy + 3.5);
  ctx.lineTo(cx + 3.5, cy + 3.5);
  ctx.closePath();
  ctx.fill();

  let threatCount = 0;
  let nearestDist = 1e9, nearestClock = 12;

  // 辅助坐标转换 (世界坐标 -> 相对机体 Heading-Up 屏幕像素)
  function toRadar(wx, wz) {
    const dx = wx - hp.x;
    const dz = wz - hp.z;
    // 相对机体坐标系（yaw=0 时 +Z 为机头）
    const rx = dx * cosY - dz * sinY;
    const rz = dx * sinY + dz * cosY;
    const d = Math.hypot(rx, rz);
    const o = _radarPt;
    o.px = cx + (rx / maxR) * cr;
    o.py = cy - (rz / maxR) * cr;
    o.d = d; o.rx = rx; o.rz = rz;
    return o;
  }

  // Sprint 9：低空突防的雷达覆盖圈与终点只画在既有 TSD 画布，零新增 WebGL 对象。
  const tactical = S._mission && S._mission._tact;
  if (tactical && tactical.variant === 'low_radar_run') {
    const ts = tactical.state(), lc = ts.lowRadar;
    const center = tactical.lowRadar && tactical.lowRadar.center;
    const goal = tactical.lowRadar && tactical.lowRadar.goal;
    if (center) {
      const p = toRadar(center.x, center.z), rr = (55 / maxR) * cr;
      ctx.save();
      ctx.fillStyle = lc.inZone ? 'rgba(255,77,79,.12)' : 'rgba(255,193,7,.06)';
      ctx.strokeStyle = lc.exposure > 0.65 ? 'rgba(255,77,79,.85)' : 'rgba(255,193,7,.55)';
      ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.arc(p.px, p.py, Math.min(cr, rr), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    if (goal) {
      const g = toRadar(goal.x, goal.z);
      if (g.d <= maxR * 1.4) {
        const gx = clamp(g.px, cx - cr + 4, cx + cr - 4), gy = clamp(g.py, cy - cr + 4, cy + cr - 4);
        ctx.strokeStyle = '#8ed4bd'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(gx, gy - 5); ctx.lineTo(gx + 5, gy); ctx.lineTo(gx, gy + 5); ctx.lineTo(gx - 5, gy); ctx.closePath(); ctx.stroke();
      }
    }
  }

  // P2：护航任务在既有 TSD 上显示车队路线、实时位置和终点，不只靠侧栏百分比。
  if (tactical && tactical.variant === 'convoy_escort' && tactical.convoy) {
    const convoy = tactical.convoy;
    // toRadar 复用 scratch，先取数值再请求下一点，不能保存三个同址引用。
    const start = toRadar(convoy.start.x, convoy.start.z), sx = start.px, sy = start.py;
    const end = toRadar(convoy.end.x, convoy.end.z), endX = end.px, endY = end.py;
    const pos = toRadar(convoy.x, convoy.z), posX = pos.px, posY = pos.py;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, cr - 1, 0, Math.PI * 2); ctx.clip();
    ctx.strokeStyle = 'rgba(255,184,77,.72)'; ctx.lineWidth = 1.2; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(endX, endY); ctx.stroke();
    ctx.setLineDash([]);
    const ex = clamp(endX, cx - cr + 3, cx + cr - 3);
    const ey = clamp(endY, cy - cr + 3, cy + cr - 3);
    ctx.strokeStyle = '#ffe0a3'; ctx.lineWidth = 1;
    ctx.strokeRect(ex - 2, ey - 2, 4, 4);
    const px = clamp(posX, cx - cr + 4, cx + cr - 4);
    const py = clamp(posY, cy - cr + 4, cy + cr - 4);
    ctx.fillStyle = '#ffb84d';
    ctx.strokeStyle = convoy.underFire ? '#ff4d4f' : '#fff4d6'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(px, py - 4); ctx.lineTo(px + 4, py + 3);
    ctx.lineTo(px - 4, py + 3); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // 1. 标绘 FARP 真实前线停机坪（取当前部署 home，不再写死原点）
  const farpHome = (S._mission && S._mission.deployment && S._mission.deployment.home) || { x: 0, z: 0 };
  const farp = toRadar(farpHome.x, farpHome.z);
  if (farp.d <= maxR * 1.5) {
    const cpx = clamp(farp.px, cx - cr + 4, cx + cr - 4);
    const cpy = clamp(farp.py, cy - cr + 4, cy + cr - 4);
    ctx.strokeStyle = '#4fc3f7';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(cpx - 3, cpy - 3, 6, 6);
    ctx.fillStyle = '#4fc3f7';
    ctx.font = '8px monospace';
    ctx.fillText('H', cpx - 2.5, cpy + 2.5);
  }

  // 2. 标绘地面目标
  if (targets && targets.targets) {
    for (const t of targets.targets) {
      if (!t.alive) continue;
      threatCount++;
      const pos = t.pos || (t.group && t.group.position);
      if (!pos) continue;
      const r = toRadar(pos.x, pos.z);
      if (r.d < nearestDist) {
        nearestDist = r.d;
        // 计算时钟方位（1~12点钟）：以 rz 为前向，rx 为右向
        let deg = Math.atan2(r.rx, r.rz) * 180 / Math.PI;
        if (deg < 0) deg += 360;
        nearestClock = Math.round(deg / 30) || 12;
      }
      if (r.d > maxR) {
        // 屏外边缘圆弧点指示
        const ang = Math.atan2(r.py - cy, r.px - cx);
        const ex = cx + Math.cos(ang) * (cr - 2);
        const ey = cy + Math.sin(ang) * (cr - 2);
        ctx.fillStyle = 'rgba(255, 100, 100, 0.65)';
        ctx.beginPath();
        ctx.arc(ex, ey, 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const isSam = t.type === 'sam' || t.type === 'radar';
        if (isSam) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 77, 79, 0.34)';
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.arc(r.px, r.py, Math.min(cr * 0.9, (48 / maxR) * cr), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        ctx.fillStyle = isSam ? '#ff4d4f' : '#ff9800';
        ctx.fillRect(r.px - 2, r.py - 2, 4, 4);
      }
    }
  }

  // 3. 标绘敌方空中战机、靶机与神风无人机（兼容 air.list / air.targets）
  const airList = air && (air.list || air.targets);
  if (air && air.enabled && airList) {
    for (const at of airList) {
      if (!at.alive || at.off || (at.group && !at.group.visible) || (at.g && !at.g.visible)) continue;
      const ap = at.pos || (at.g && at.g.position);
      if (!ap) continue;
      threatCount++;
      const r = toRadar(ap.x, ap.z);
      if (r.d < nearestDist) {
        nearestDist = r.d;
        let deg = Math.atan2(r.rx, r.rz) * 180 / Math.PI;
        if (deg < 0) deg += 360;
        nearestClock = Math.round(deg / 30) || 12;
      }
      const cpx = clamp(r.px, cx - cr + 3, cx + cr - 3);
      const cpy = clamp(r.py, cy - cr + 3, cy + cr - 3);
      ctx.fillStyle = '#ff3366';
      ctx.beginPath();
      ctx.moveTo(cpx, cpy - 3);
      ctx.lineTo(cpx - 3, cpy + 3);
      ctx.lineTo(cpx + 3, cpy + 3);
      ctx.closePath();
      ctx.fill();
    }
  }
  if (enemyAir && enemyAir.enabled && enemyAir.units) {
    for (const u of enemyAir.units) {
      if (!u.on || u.phase === 'down') continue;
      threatCount++;
      const r = toRadar(u.x, u.z);
      if (r.d < nearestDist) {
        nearestDist = r.d;
        let deg = Math.atan2(r.rx, r.rz) * 180 / Math.PI;
        if (deg < 0) deg += 360;
        nearestClock = Math.round(deg / 30) || 12;
      }
      const cpx = clamp(r.px, cx - cr + 3, cx + cr - 3);
      const cpy = clamp(r.py, cy - cr + 3, cy + cr - 3);
      ctx.fillStyle = '#ff1744';
      ctx.beginPath();
      ctx.arc(cpx, cpy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 3.5 标绘环境侦察/巡逻无人机与 SEAD 雷达/SAM 设施
  if (narrative && narrative.enabled && narrative.patrol) {
    for (const p of narrative.patrol) {
      if (!p.alive || p.crashed) continue;
      threatCount++;
      const r = toRadar(p.pos.x, p.pos.z);
      if (r.d < nearestDist) {
        nearestDist = r.d;
        let deg = Math.atan2(r.rx, r.rz) * 180 / Math.PI;
        if (deg < 0) deg += 360;
        nearestClock = Math.round(deg / 30) || 12;
      }
      const cpx = clamp(r.px, cx - cr + 3, cx + cr - 3);
      const cpy = clamp(r.py, cy - cr + 3, cy + cr - 3);
      ctx.fillStyle = '#ff7043';
      ctx.beginPath();
      ctx.moveTo(cpx, cpy - 3.5);
      ctx.lineTo(cpx - 3, cpy + 3.5);
      ctx.lineTo(cpx + 3, cpy + 3.5);
      ctx.closePath();
      ctx.fill();
    }
  }
  if (narrative && narrative.enabled && narrative.strikeTargets) {
    for (const st of narrative.strikeTargets()) {
      const sp = st.pos || (st.group && st.group.position);
      if (!sp) continue;
      threatCount++;
      const r = toRadar(sp.x, sp.z);
      if (r.d < nearestDist) {
        nearestDist = r.d;
        let deg = Math.atan2(r.rx, r.rz) * 180 / Math.PI;
        if (deg < 0) deg += 360;
        nearestClock = Math.round(deg / 30) || 12;
      }
      const cpx = clamp(r.px, cx - cr + 3, cx + cr - 3);
      const cpy = clamp(r.py, cy - cr + 3, cy + cr - 3);
      if (r.d <= maxR) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 77, 79, 0.34)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(r.px, r.py, Math.min(cr * 0.9, (48 / maxR) * cr), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = '#ff4d4f';
      ctx.fillRect(cpx - 2.5, cpy - 2.5, 5, 5);
    }
  }

  // 3.8 标绘在空来袭防空导弹（SAM）实时预警与轨迹线
  // WP4-C4：优先直读 84-samwar 导弹池（与 state().activeList 同口径：on && !decoyed && !lost），
  // 省掉每 0.08s 一次的 state() 数组/对象分配；旧桩无 missiles 字段时退回 state()。
  if (samwar && (Array.isArray(samwar.missiles) || samwar.state)) {
    const _pool = Array.isArray(samwar.missiles) ? samwar.missiles : null;
    let _actMiss = null;
    if (!_pool) {
      const sw = samwar.state();
      _actMiss = sw && (Array.isArray(sw.activeMissiles) ? sw.activeMissiles : sw.activeList);
    }
    const _n = _pool ? _pool.length : (_actMiss ? _actMiss.length : 0);
    if (_n) {
      for (let _i = 0; _i < _n; _i++) {
        const ms = _pool ? _pool[_i] : _actMiss[_i];
        if (!ms) continue;
        if (_pool && (!ms.on || ms.decoyed || ms.lost)) continue;
        const mr = toRadar(ms.x || 0, ms.z || 0);
        threatCount++;
        if (mr.d < nearestDist) {
          nearestDist = mr.d;
          let deg = Math.atan2(mr.rx, mr.rz) * 180 / Math.PI;
          if (deg < 0) deg += 360;
          nearestClock = Math.round(deg / 30) || 12;
        }
        const mpx = clamp(mr.px, cx - cr + 3, cx + cr - 3);
        const mpy = clamp(mr.py, cy - cr + 3, cy + cr - 3);
        ctx.strokeStyle = 'rgba(255, 64, 129, 0.72)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(mpx, mpy);
        ctx.lineTo(cx, cy);
        ctx.stroke();
        ctx.fillStyle = '#ff2a6d';
        ctx.beginPath();
        ctx.arc(mpx, mpy, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 3.9 标绘当前火控锁定 / 手动指定目标高亮菱形外框
  const lockedT = fp && (fp.lockedTarget || fp._manualLock);
  if (lockedT) {
    const lp = lockedT.pos || (lockedT.group && lockedT.group.position) || (lockedT.g && lockedT.g.position)
      || (Number.isFinite(lockedT.x) ? lockedT : null);
    if (lp && Number.isFinite(lp.x) && Number.isFinite(lp.z)) {
      const lr = toRadar(lp.x, lp.z);
      const lpx = clamp(lr.px, cx - cr + 4, cx + cr - 4);
      const lpy = clamp(lr.py, cy - cr + 4, cy + cr - 4);
      ctx.strokeStyle = '#7dffb3';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(lpx, lpy - 5.5);
      ctx.lineTo(lpx + 5.5, lpy);
      ctx.lineTo(lpx, lpy + 5.5);
      ctx.lineTo(lpx - 5.5, lpy);
      ctx.closePath();
      ctx.stroke();
    }
  }

  // 4. 标绘绞车救援幸存者（兼容 rescue._home 与 rescue.targetPos）
  const rescuePos = rescue && rescue.ok && rescue.state !== 'delivered' ? (rescue.targetPos || rescue._home) : null;
  if (rescuePos) {
    const rp = toRadar(rescuePos.x, rescuePos.z);
    if (rp.d <= maxR * 1.5) {
      const cpx = clamp(rp.px, cx - cr + 3, cx + cr - 3);
      const cpy = clamp(rp.py, cy - cr + 3, cy + cr - 3);
      ctx.strokeStyle = '#ffd700';
      ctx.beginPath();
      ctx.arc(cpx, cpy, 3, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // 更新文本读数（只在值变化时写 DOM）
  const cntTxt = threatCount > 0 ? `${threatCount} 威胁` : '空域净空';
  if (_radarDom.cnt !== cntTxt) {
    const cntEl = UI('tac-radar-cnt');
    if (cntEl) cntEl.textContent = cntTxt;
    _radarDom.cnt = cntTxt;
  }
  let infoTxt, infoColor;
  if (threatCount === 0) {
    infoTxt = '空域清空 · 可返航停机坪';
    infoColor = '#8ed4bd';
  } else {
    const dMeters = Math.round(nearestDist * U2M);
    infoTxt = `最近威胁: ${nearestClock}点钟 · ${dMeters}m`;
    infoColor = nearestDist < 35 ? '#ff4d4f' : '#ffc107';
  }
  const infoEl = UI('tac-radar-info');
  if (infoEl) {
    if (_radarDom.info !== infoTxt) { infoEl.textContent = infoTxt; _radarDom.info = infoTxt; }
    if (_radarDom.color !== infoColor) { infoEl.style.color = infoColor; _radarDom.color = infoColor; }
  }
}

// 2026-11-07：本函数由 _frame 每帧调用，原先无条件写 textContent 与布局属性
// style.width（每次都触发样式重算）。改为值变化才写，零视觉变化。
const _farpCache = { txt: '', pct: -1, rtb: null };
const _farpAmmoBase = { gun: 0, rk: 0, hf: 0 };
function farpLowAmmo(rig, mission) {
  if (!rig) return false;
  const base = fpAmmoBase(mission, _farpAmmoBase);
  return !!(fpAmmoLowColor(rig.gunAmmo, base.gun)
    || fpAmmoLowColor(rig.rocketAmmo, base.rk)
    || fpAmmoLowColor(rig.hfAmmo, base.hf));
}
function _farpWrite(txt, pct) {
  if (_farpCache.txt !== txt) {
    const el = UI('farp-hud-txt');
    if (el) el.textContent = txt;
    _farpCache.txt = txt;
  }
  if (_farpCache.pct !== pct) {
    const el = UI('farp-hud-fill');
    if (el) el.style.width = pct + '%';
    _farpCache.pct = pct;
  }
}

function updateFarpHud() {
  const fEl = UI('farp-hud');
  if (!fEl) return;
  const inMission = !!(S._mission && !S._mission.frozen && S.mode === 'mission');
  const cutOn = !!(HOST.cutsceneState && HOST.cutsceneState.isOn && HOST.cutsceneState.isOn());
  if (!inMission || cutOn || !resources || S._mission._careerMods?.forbidRtb || S._mission.variant === 'limited_ammo') {
    if (fEl.style.display !== 'none') fEl.style.display = 'none';
    return;
  }

  const rs = resources.fast ? resources.fast() : resources.state();
  const heliDmg = targets ? (targets._heliDmg || 0) : 0;
  const lowFuel = rs.fuel < 35;
  const lowAmmo = farpLowAmmo(rig, S._mission);
  const damaged = heliDmg >= 4;
  const needSupply = lowFuel || lowAmmo || damaged;

  // 离当前部署真实前线停机坪的距离与方位
  const farpHome = (S._mission && S._mission.deployment && S._mission.deployment.home) || { x: 0, z: 0 };
  const dx = farpHome.x - (FLY.x || 0), dz = farpHome.z - (FLY.z || 0);
  const distToPad = Math.hypot(dx, dz);

  // v6-g3（F7）：rtb 态变化才切 class——classList.add 已有 token 仍会重写 class 属性
  //（DOM 规范 update steps，排 MutationRecord），旧实现任务局每帧一次。
  const rtbOn = !!rs.rtbOn;
  if (_farpCache.rtb !== rtbOn) {
    _farpCache.rtb = rtbOn;
    if (rtbOn) fEl.classList.add('rtb-active'); else fEl.classList.remove('rtb-active');
  }
  if (rs.rtbOn) {
    if (fEl.style.display !== 'block') fEl.style.display = 'block';
    const pct = Math.round(rs.rtbP * 100);
    _farpWrite(`FARP 战地抢修与弹药再装填... ${pct}%`, pct);
    return;
  }

  if (needSupply || distToPad < 14) {
    if (fEl.style.display !== 'block') fEl.style.display = 'block';
    const distM = Math.round(distToPad * U2M);
    let txt;
    if (distToPad < 6) {
      const duration = Math.round(30 * (S._mission._careerMods?.rtbTimeMul || 1)) / 10;
      // v7-final：补给完成锁存（离开补给窗口才解除）期间不再提示「悬停 3 秒完成补给」
      txt = rs.rtbLatch ? '补给完成 · 油弹已满，可起飞'
        : FLY.state === 'hover' ? `已抵达 FARP · 降落或悬停 ${duration} 秒完成补给` : 'FARP 准备补给中';
    } else {
      const yaw = FLY.yaw || 0;
      const rx = dx * Math.cos(yaw) - dz * Math.sin(yaw);
      const rz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
      let deg = Math.atan2(rx, rz) * 180 / Math.PI;
      if (deg < 0) deg += 360;
      const clock = Math.round(deg / 30) || 12;
      txt = `返航指引: 前线停机坪 (FARP) ${clock}点钟 · ${distM}m`;
    }
    _farpWrite(txt, 0);
  } else {
    if (fEl.style.display !== 'none') fEl.style.display = 'none';
  }
}

// ---------- 实时连击动量条（战斗爽感支柱） ----------
const _comboHud = { el: null, txt: null, fill: null, badge: null, combo: null, mul: null, keep: '', pct: '' };
function _tickComboMeter() {
  if (typeof document === 'undefined' || !arcade || !arcade.comboStatus) return;
  const st = arcade.comboStatus();
  const m = S._mission;
  const show = !!(st.active && m && m.phase === 'active' && !m.frozen && S.app !== 'menu'
    && !(HOST.uiSession && HOST.uiSession.paused));
  if (!show && !_comboHud.el) return;
  if (!_comboHud.el) {
    const el = document.createElement('div');
    el.id = 'hud-combo-meter';
    el.hidden = true;
    el.setAttribute('aria-live', 'off');
    el.innerHTML = '<div class="cm-row"><b class="cm-cnt"></b><span class="cm-badge"></span></div>'
      + '<div class="cm-bar"><i class="cm-fill"></i></div>';
    document.body.appendChild(el);
    _comboHud.el = el;
    _comboHud.txt = el.querySelector('.cm-cnt');
    _comboHud.badge = el.querySelector('.cm-badge');
    _comboHud.fill = el.querySelector('.cm-fill');
  }
  const el = _comboHud.el;
  if (!show) {
    if (!el.hidden) el.hidden = true;
    return;
  }
  if (el.hidden) el.hidden = false;
  const keep = st.comboMax >= 5 ? '1' : '0';
  if (_comboHud.keep !== keep) {
    _comboHud.keep = keep;
    el.dataset.keep = keep;
  }
  if (_comboHud.combo !== st.combo || _comboHud.mul !== st.mul) {
    _comboHud.combo = st.combo;
    _comboHud.mul = st.mul;
    _comboHud.txt.textContent = '×' + st.combo + ' 连击 · 得分 ×' + st.mul.toFixed(2);
  }
  const badge = keep === '1' ? '保档已激活' : (st.remain.toFixed(1) + ' 秒');
  if (_comboHud.badge.textContent !== badge) _comboHud.badge.textContent = badge;
  const frac = Math.max(0, Math.min(1, st.remain / Math.max(0.1, st.dur)));
  const pct = frac.toFixed(3);
  if (_comboHud.pct !== pct) {
    _comboHud.pct = pct;
    _comboHud.fill.style.transform = 'scaleX(' + pct + ')';
  }
}

// ---------- 无尽生存波次战术空投三选一（非阻塞 HUD 决策条） ----------
const _dropHud = { el: null, activeWave: 0 };
function hideEndlessDrop() {
  _dropHud.activeWave = 0;
  if (_dropHud.el) _dropHud.el.hidden = true;
}
function pickEndlessDrop(dropId, wave = _dropHud.activeWave) {
  const m = S._mission;
  if (!m || m.variant !== 'endless' || m.phase !== 'active' || m.frozen) return false;
  if (!wave || m.wave !== wave || m._pendingDropWave !== wave || _dropHud.activeWave !== wave) return false;
  if (!['rearm_fuel', 'field_repair', 'overdrive'].includes(dropId)) return false;
  m._pendingDropWave = 0;
  const cm = m._careerMods;
  if (dropId === 'rearm_fuel') {
    m._ammoHint = false;
    if (typeof applyVariantAmmo === 'function') applyVariantAmmo();
    if (resources && resources.refillFuel) resources.refillFuel();
    if (samwar && samwar.refillFlares) samwar.refillFlares();
    if (samwar && samwar.refillChaff) samwar.refillChaff();
    toast('【战术空投】弹药满载 · 燃油 100% · 热焰弹/箔条补满！');
  } else if (dropId === 'field_repair') {
    if (targets) targets._heliDmg = Math.max(0, (targets._heliDmg || 0) - 6);
    if (damageSys) {
      damageSys.reset(); S._crack = 0; S._redStrobe = 0; S._emi = 0;   // Sprint3：重置座舱损伤视觉
      if (damageSys.setCareerMods && cm) damageSys.setCareerMods(cm);
    }
    const spreadMul = (cm && cm.spreadMul > 0) ? cm.spreadMul : 1;
    if (rig) rig._dmgPenalty = (Math.min(0.5, (targets ? (targets._heliDmg || 0) : 0) * 0.06)
      + (damageSys ? damageSys.fx().spreadAdd : 0)) * spreadMul;
    toast('【野战抢修】子系统故障全清 · 结构耐久恢复！');
  } else if (dropId === 'overdrive') {
    m._endlessWaveMul = Math.round(((m._endlessWaveMul || 1) * 1.30) * 1000) / 1000;
    m._endlessComboWinAdd = 4;
    if (samwar && samwar.refillFlares) samwar.refillFlares();
    if (samwar && samwar.refillChaff) samwar.refillChaff();
    toast('【火控超频】本波得分 +30% · 连击窗口 +4s · 热焰弹/箔条补满！');
  }
  if (music && music.brass) music.brass();
  if (betty && betty.speak) betty.speak('REARM COMPLETE');
  hideEndlessDrop();
  return true;
}
function showEndlessDrop(wave, theme) {
  if (typeof document === 'undefined' || !HOST.career) return;
  const m = S._mission;
  if (!m || m.frozen || m.variant !== 'endless' || m.wave !== wave || m._pendingDropWave !== wave) return;
  const cat = HOST.career.catalog();
  if (!cat || !Array.isArray(cat.drops)) return;
  if (!_dropHud.el) {
    const el = document.createElement('section');
    el.id = 'endless-drop-bar';
    el.hidden = true;
    el.setAttribute('aria-label', '战区战术空投');
    for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click']) {
      el.addEventListener(ev, e => e.stopPropagation());
    }
    document.body.appendChild(el);
    _dropHud.el = el;
  }
  _dropHud.activeWave = wave;
  const box = _dropHud.el;
  box.replaceChildren();
  const head = document.createElement('div');
  head.className = 'ed-head';
  const title = document.createElement('b');
  title.textContent = '第 ' + wave + ' 波战术空投 · ' + (theme ? theme.name : '战区支援') + '（三选一）';
  const skip = document.createElement('button');
  skip.type = 'button'; skip.className = 'ed-close';
  head.append(title, skip);
  box.appendChild(head);
  const grid = document.createElement('div');
  grid.className = 'ed-grid';
  const expand = open => {
    grid.hidden = !open;
    box.classList.toggle('collapsed', !open);
    skip.setAttribute('aria-expanded', String(open));
    skip.textContent = open ? '稍后决定' : '展开空投';
  };
  skip.onclick = () => expand(grid.hidden);
  expand(true);
  for (const d of cat.drops) {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'ed-btn'; btn.dataset.drop = d.id;
    const n = document.createElement('strong'); n.textContent = d.name;
    const desc = document.createElement('span'); desc.textContent = d.desc;
    btn.append(n, desc);
    btn.onclick = () => { if (S._mission === m) pickEndlessDrop(d.id, wave); };
    grid.appendChild(btn);
  }
  box.appendChild(grid);
  box.hidden = false;
}
if (typeof HOST !== 'undefined') {
  HOST.showEndlessDrop = showEndlessDrop;
  HOST.hideEndlessDrop = hideEndlessDrop;
  HOST.pickEndlessDrop = pickEndlessDrop;
}

