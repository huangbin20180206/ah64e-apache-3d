// ============================================================
// 70-combat.js — 作战子系统帧逻辑（SAM / 机务损伤 / A2A 敌机 / 资源）+ 命中方位换算
// ============================================================
// 2026-10-12 自 70-app.js 拆出（纯搬移 + 帧逻辑提成具名函数，行为不变）。
// 同前缀 70-* 文件在拓扑检查里同级（互引不算反向引用），拼接顺序按文件名。

// Phase 19 scratch：SAM 威胁环境（每帧复用同一对象改写——零每帧分配纪律）
const _swEnv = { dt: 0, aaOn: false, heading: 0, heli: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 },
  sites: [], siteN: 0, aaRate: 1, aaDmg: 1 };
for (let i = 0; i < 10; i++) _swEnv.sites.push({ x: 0, y: 0.8, z: 0, id: null, seeker: 'radar' });
const _swPrev = { x: 0, y: 0, z: 0, has: false };                  // 上帧机体位（速度差分）
// Phase 20 scratch：A2A 敌机环境（87 update 喂入）+ 资源环境（89 喂入）——
// 同一对象逐帧改写（零每帧分配纪律；_eaF 是机头向量的 THREE scratch）
const _eaEnv = { dt: 0, heli: { x: 0, y: 0, z: 0 }, stability: 1,
  aim: { x: 0, y: 0, z: 1 }, aaRate: 1, aaDmg: 1, res: 1, occluded: null };
const _eaF = new THREE.Vector3();
// v5-drone scratch：自杀无人机环境（87 KamikazeModule.update 喂入，逐帧改写零分配）
const _kzEnv = { dt: 0, heli: { x: 0, y: 0, z: 0 }, safe: true, aaRate: 1, aaDmg: 1, occluded: null };
// 2026-11-09：干扰弹坐标适配 scratch。84-samwar 的 _flare 是普通对象字面量
// {on,x,y,z,vx,vy,vz,t}（每帧改写 x/y/z 自由落体），而 16-targets.js:581 的
// activeFlarePos 契约是 THREE.Vector3（要 .clone()）。接线层在此转成 Vector3，
// 每帧 set() 跟随下落，避免「一枚干扰弹同时诱骗 SAM 与地面 RPG」的玩法因类型
// 不符抛 pageerror。零每帧分配纪律不变。
const _swFlareV = new THREE.Vector3();
const _rsAmmo = { gun: 0, rocket: 0, hellfire: 0 };   // v6-g3：补给判定弹药基准 scratch
const _rsEnv = { dt: 0, active: false, strength: 0, homeDist: 0, alt: 0, stability: 1, variant: 'standard' };

// v6-g3（F3）：SAM/敌机/无人机共用的视线遮挡与阵位收集——提为模块级函数，
// 旧实现在 _tickSamwar 内每帧新建两个闭包（E.occluded / addSite）。
function _swFlatGround() { return 0; }
function _swOccluded(ax, ay, az, bx, by, bz) {
  return !!((HOST.theater && HOST.theater.occluded(ax, ay, az, bx, by, bz))
    || (targets && targets.town && targets.town.active && targets.town.occluded(ax, ay, az, bx, by, bz))
    || (targets && targets.canyon && targets.canyon.active && targets.canyon.occluded(ax, ay, az, bx, by, bz)));
}
function _swAddSite(E, hp, t) {
  if (!t.alive || t.hidden || t.benched || (t.group && !t.group.visible) || E.siteN >= E.sites.length) return;
  const p = t.pos || (t.group && t.group.position);
  if (!p) return;
  const y = Math.max(Number.isFinite(p.y) ? p.y : 0, E.groundHeightAt(p.x, p.z)) + 0.8;
  const d = Math.hypot(hp.x - p.x, hp.z - p.z);
  if (d <= 8 || d >= 55 || E.occluded(p.x, y, p.z, hp.x, hp.y, hp.z)) return;
  const s = E.sites[E.siteN++]; s.id = t; s.x = p.x; s.y = y; s.z = p.z;
  s.seeker = t.seeker === 'ir' ? 'ir' : 'radar';
}
// 机务演化与威胁评估的入参 scratch（86-damage.update / 97 evaluate 均只读不持有，已核对源码）
const _dmgCtx = { dt: 0, airborne: false, alt: 0, firing: false };
const _tfIn = { time: 0, sam: null, air: null, drone: null, radarSuppressed: false,
  hudUnavailable: false, paused: false, frozen: false };

// Phase 19：命中方位换算到机体系并喂给 86-damage（确定性扇区分配）。
// 世界向量 → 机体系：绕 Y 反旋 yaw（机头 +Z 为前）；无命中位（测试直调
// onHeliHit 传 null）时用 front 缺省扇区——不炸不猜。dir 字面量是事件级
// 分配（命中频率 ≤1/s），不违"零每帧分配"纪律（与爆炸 _puff opts 同款）。
function _dmgApply(delta, wx, wy, wz) {
  if (!damageSys || !(delta > 0)) return;
  let dx = 0, dy = 0, dz = 1;
  if (apache && wx !== null && wx !== undefined && Number.isFinite(wx)) {
    const hp = apache.root.position;
    const ox = wx - hp.x, oy = wy - hp.y, oz = wz - hp.z;
    const cy = Math.cos(FLY.yaw), sy = Math.sin(FLY.yaw);
    dx = ox * cy - oz * sy;
    dz = ox * sy + oz * cy;
    dy = oy;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l; dy /= l; dz /= l;
  }
  damageSys.applyHit({ dmg: delta, dir: { x: dx, y: dy, z: dz } });
}

// ---- P5-G1 受击反馈（2026-10-16）----
// 被打中时：屏幕四周红色暗角闪一下 + 指向火力来向的红色弧形标记（绕屏幕中心，
// 上=正前方）+ 机身溅几点火花。全部挂在 onHeliHit 一个入口（防空炮/导弹/敌机共用）。
// DOM 由脚本动态建（不进模板，不占 DOM ID 契约）；CSS 动画自己淡出，无每帧开销。
let _hitEl = null, _hitArc = null;
const _hfV = new THREE.Vector3(), _hfF = new THREE.Vector3();
function _hitFeedback(src, isHeavy = false) {
  radioSay('hit');   // E2 无线电
  if (!_hitEl) {
    const st = document.createElement('style');
    st.textContent = '#p5-hitvig{position:fixed;inset:0;pointer-events:none;z-index:40;opacity:0;' +
      'background:radial-gradient(ellipse at center,rgba(0,0,0,0) 55%,rgba(170,0,0,.55) 100%)}' +
      '#p5-hitvig.on{animation:p5hv .9s ease-out}' +
      '#p5-hitvig.heavy{background:radial-gradient(ellipse at center,rgba(180,0,0,.15) 30%,rgba(230,20,10,.85) 100%);animation:p5hv 1.4s ease-out}' +
      '#p5-hitarc{position:fixed;left:50%;top:50%;width:0;height:0;pointer-events:none;z-index:41;opacity:0}' +
      '#p5-hitarc i{position:absolute;left:-90px;top:-200px;width:180px;height:50px;border-top:8px solid rgba(255,40,30,.9);' +
      'border-radius:50% 50% 0 0/100% 100% 0 0;filter:drop-shadow(0 0 6px rgba(255,0,0,.8))}' +
      '#p5-hitarc.heavy i{left:-110px;top:-210px;width:220px;height:65px;border-top:12px solid rgba(255,30,20,1);filter:drop-shadow(0 0 10px rgba(255,0,0,1))}' +
      '#p5-hitarc.on{animation:p5ha 1.6s ease-out}' +
      '@keyframes p5hv{0%{opacity:1}100%{opacity:0}}@keyframes p5ha{0%,40%{opacity:1}100%{opacity:0}}';
    document.head.appendChild(st);
    _hitEl = document.createElement('div'); _hitEl.id = 'p5-hitvig';
    _hitArc = document.createElement('div'); _hitArc.id = 'p5-hitarc'; _hitArc.appendChild(document.createElement('i'));
    document.body.appendChild(_hitEl); document.body.appendChild(_hitArc);
  }
  const restart = (el, cls) => { el.className = ''; void el.offsetWidth; el.className = 'on' + (cls ? ' ' + cls : ''); };
  restart(_hitEl, isHeavy ? 'heavy' : '');
  if (apache && src && Number.isFinite(src.x)) {
    const hp = apache.root.position;
    _hfV.set(src.x - hp.x, 0, src.z - hp.z);
    W.camera.getWorldDirection(_hfF); _hfF.y = 0;
    if (_hfV.lengthSq() > 1e-4 && _hfF.lengthSq() > 1e-6) {
      _hfV.normalize(); _hfF.normalize();
      // 屏幕顺时针角：右侧为正（相机右向量 = forward × up 的反向）
      // 屏幕顺时针角：右侧为正（CSS rotate 顺时针，3点钟=正右，9点钟=正左）
      const right = _hfF.z * _hfV.x - _hfF.x * _hfV.z;
      const dot = _hfF.x * _hfV.x + _hfF.z * _hfV.z;
      const ang = Math.atan2(right, dot);
      _hitArc.style.transform = 'rotate(' + ang.toFixed(3) + 'rad)';
      restart(_hitArc, isHeavy ? 'heavy' : '');
    }
  }
  if (rig && apache) {
    const hp = apache.root.position;
    const count = isHeavy ? 9 : 4;
    for (let i = 0; i < count; i++) {
      rig._puff(hp.x + (rnd() - 0.5) * 1.8, hp.y + 0.6 + rnd() * 0.9, hp.z + (rnd() - 0.5) * 1.8,
        { color: isHeavy ? 0xffaa44 : 0xffd27a, s0: 0.08, s1: isHeavy ? 0.6 : 0.35, life: 0.22, base: 0.95, add: true });
    }
  }
}

// 以下 _tick* 由 70-loop.js 的 loop() 在 if (apache) 段内按原顺序逐帧调用。

// ---- 死因分析（2026-11-02）----
// 每次机体受击记一条 {src, dmg, t, clock}，任务因损伤失败时在结算面板给出：
// 主要威胁排行（次数/伤害/占比）、致命一击来源与时钟方位、针对性战术建议。
// src 由各伤害入口在调 onHeliHit 前写 targets._hitSrc（消费后清空）。
const _DMG_SRC = {
  aa:       { n: '地面高炮', tip: '高炮有效射程约 115 米：在射程外先用地狱火拔点，进入射程后保持横向机动，不要悬停。' },
  rpg:      { n: '步兵 RPG / 便携防空导弹', tip: '低空（离地 64 米以下）贴近基地时最容易遭遇；听到升空警报立刻按 J 投放热焰弹并大幅转向。' },
  infantry: { n: '步兵火力', tip: '先用机炮扫掉掩体后的步兵再压低高度，步兵对高空目标基本无效。' },
  sam:      { n: '防空导弹（SAM）', tip: '先摧毁雷达站可让防空导弹致盲；雷达弹来袭时按 ; 撒箔条，红外弹按 J 投热焰弹。' },
  enemyair: { n: '敌方武装直升机', tip: '敌机会追着你的机尾打：正面迎敌，用地狱火锁定或机炮短点射，别长时间背对它。' },
  shahed:   { n: '自杀无人机撞击', tip: '无人机俯冲前会有告警，机炮能自动对空；提前拉高或侧移即可躲开。' },
  radar:    { n: '峡谷雷达锁定打击', tip: '压低高度贴着峡谷壁飞，缩短在雷达视线里的暴露时间。' },
  collision:{ n: '地形/岩壁碰撞', tip: '低空机动时留意两翼旋翼间隙与下沉气流，避免擦碰岩壁。' },
  other:    { n: '其他火力', tip: '多利用雷达（左下角）提前判断威胁方位。' },
};
const _dlF = new THREE.Vector3();
function _dmgLogPush(src, dmg, from) {
  const m = S._mission;
  if (!m || m.done || !(dmg > 0)) return;
  const log = m._dmgLog || (m._dmgLog = []);
  let clock = 0;
  if (apache && from && Number.isFinite(from.x)) {
    const hp = apache.root.position;
    const vx = from.x - hp.x, vz = from.z - hp.z;
    _dlF.set(0, 0, 1).applyQuaternion(apache.root.quaternion);
    const fx = _dlF.x, fz = _dlF.z;
    if (Math.hypot(vx, vz) > 1e-3 && Math.hypot(fx, fz) > 1e-3) {
      // 机体坐标系顺时针角：右向量 = (fz, 0, -fx)；12 点 = 正前方，3 点 = 正右方
      const right = vx * fz - vz * fx;
      const fwd = vx * fx + vz * fz;
      const ang = Math.atan2(right, fwd);
      clock = ((Math.round(ang / (Math.PI / 6)) % 12) + 12) % 12 || 12;
    }
  }
  if (log.length < 200) log.push({ src: _DMG_SRC[src] ? src : 'other', dmg, t: S.time, clock });
  if (apache) m._deathSnapshot = { alt: FLY.alt,
    speed: fp && fp.active ? Math.hypot(fp.spd, fp.vSide) : 0,
    stability: S._stability || 0, clock, x: apache.root.position.x, z: apache.root.position.z };
}
function _deathAnalysisHtml(m) {
  const log = (m && m._dmgLog) || [];
  if (!log.length) return '';
  const agg = {};
  let tot = 0;
  for (const e of log) {
    const a = agg[e.src] || (agg[e.src] = { n: 0, d: 0 });
    a.n++; a.d += e.dmg; tot += e.dmg;
  }
  const rank = Object.entries(agg).sort((a, b) => b[1].d - a[1].d);
  const last = log[log.length - 1];
  const span = Math.max(0.5, last.t - log[0].t);
  const rows = rank.slice(0, 4).map(([k, a]) => {
    const s = _DMG_SRC[k] || _DMG_SRC.other;
    return '<i>' + s.n + '　' + a.n + ' 次 · ' + Math.round(a.d * 10) / 10 + ' 伤害（' +
      Math.round(a.d / Math.max(1e-6, tot) * 100) + '%）</i>';
  }).join('');
  const top = rank[0] ? rank[0][0] : 'other';
  const tipKeys = [top];
  if (last.src !== top && !tipKeys.includes(last.src)) tipKeys.push(last.src);
  const tips = tipKeys.map(k => {
    const s = _DMG_SRC[k] || _DMG_SRC.other;
    return '<i>· ' + s.tip + '</i>';
  }).join('');

  // 阵亡前受损节奏智能识别（2026-11-02）：
  // ① 临终爆发判定：最后 2.5 秒内连续承受 ≥3 次命中 → 短时连击爆发
  // ② 频次密集判定：累计 ≥5 次 或 平均受击间隔 < 2.0 秒 → 密集弹雨压制
  // ③ 毁灭性重创：总受击 ≤2 次 且 单发伤害占比 ≥50% 或 ≥6.0 → 一击致命瘫痪
  // ④ 其它常规消耗 → 持续火力对耗
  let recentHits = 0;
  for (let i = log.length - 1; i >= 0; i--) {
    if (last.t - log[i].t <= 2.5) recentHits++;
    else break;
  }
  let rhythmTag = '', rhythmCls = '';
  if (log.length >= 3 && recentHits >= 3) {
    rhythmTag = '短时连击爆发（BURST VOLLEY）';
    rhythmCls = 'color:#ff5a4a';
  } else if (log.length >= 5 || (log.length > 1 && span / (log.length - 1) < 2.0)) {
    rhythmTag = '密集弹雨压制（SATURATION FIRE）';
    rhythmCls = 'color:#ff9838';
  } else if (log.length <= 2 && (last.dmg >= tot * 0.48 || last.dmg >= 6.0)) {
    rhythmTag = '一击致命瘫痪（CATASTROPHIC KILL）';
    rhythmCls = 'color:#ff3333';
  } else {
    rhythmTag = '持续火力对耗（SUSTAINED ATTRITION）';
    rhythmCls = 'color:#ffd044';
  }

  const lastSrcInfo = _DMG_SRC[last.src] || _DMG_SRC.other;
  const lastPct = Math.round(last.dmg / Math.max(1e-6, tot) * 100);
  const lethalTxt = lastSrcInfo.n + ' · ' + (Math.round(last.dmg * 10) / 10) + ' 伤害（' + lastPct + '%）' +
    (last.clock ? '（来自 ' + last.clock + ' 点钟方向）' : '');

  return '<div class="p5-deb p5-death"><div class="p5-deb-h">死因分析</div>' +
    '<div class="mrow"><span>致命一击</span><b style="color:#ff8a70">' + lethalTxt + '</b></div>' +
    '<div class="mrow"><span>伤害来源</span><b class="p5-w">' + rows + '</b></div>' +
    '<div class="mrow"><span>受击节奏</span><b><span style="' + rhythmCls + '">' + rhythmTag + '</span><br>' +
    '<span style="font-size:11px;opacity:.8;font-weight:normal">' + log.length + ' 次 / ' + Math.round(span) + ' 秒' +
    (log.length > 1 ? '（平均 ' + (span / (log.length - 1)).toFixed(1) + ' 秒一次）' : '') + '</span></b></div>' +
    '<div class="mrow"><span>建议</span><b class="p5-w p5-tip">' + tips + '</b></div>' +
    _deathFlightHtml(m, last) + '</div>';
}

// 死亡/失败复盘：飞行快照在每次受击时更新，结算冻结展示，不依赖当前坠毁姿态。
function _deathFlightHtml(m, last) {
  const s = (m && m._deathSnapshot) || null;
  if (!s) return '';
  const alt = Number.isFinite(s.alt) ? Math.round(s.alt * U2M) : 0;
  const speed = Number.isFinite(s.speed) ? Math.round(s.speed * U2M * 3.6) : 0;
  const stab = Number.isFinite(s.stability) ? Math.round(s.stability * 100) : 0;
  const clock = s.clock || (last && last.clock) || 0;
  const tips = [];
  if (alt < 8) tips.push('低空暴露：先拉开距离再爬升，利用地形遮蔽接近目标。');
  else if (stab < 75) tips.push('受击时正在机动：稳定悬停或减速后再射击，避免同时承受多个方向火力。');
  else tips.push('保持路线变化：不要连续沿同一航迹反复进入敌方射程。');
  return '<div class="p5-flight"><div class="p5-deb-h">死亡复盘</div>' +
    '<div class="mrow"><span>高度 / 速度</span><b>' + alt + ' m · ' + speed + ' km/h</b></div>' +
    '<div class="mrow"><span>稳定度 / 来向</span><b>' + stab + '% · ' + (clock ? clock + ' 点钟' : '未知') + '</b></div>' +
    '<div class="mrow"><span>最后接触</span><b>(' + Math.round(s.x || 0) + ', ' + Math.round(s.z || 0) + ')</b></div>' +
    '<div class="mrow"><span>建议</span><b class="p5-w p5-tip"><i>· ' + tips.join('</i><i>· ') + '</i></b></div></div>';
}
function _tickSamwar(dt) {
  // Phase 19：SAM 威胁（纯逻辑）。组装 scratch 环境 → update → 消费事件；
  // 交战按合法发射器自身的射程、可见性及真实离地高度门控。
  if (samwar) {
    const E = _swEnv, hp = apache.root.position;
    E.dt = dt;
    const inCut = !!(HOST.cutsceneState && HOST.cutsceneState.isOn && HOST.cutsceneState.isOn());
    E.groundHeightAt = HOST.groundHeightAt || _swFlatGround;
    E.occluded = _swOccluded;   // v6-g3：模块级函数（旧实现每帧新建闭包，敌机/无人机共用同一引用）
    E.requireSiteValidation = true;
    // v5-g2：任务已结算（done/failed 冻结）后防空停火——旧实现失败/超时结算后
    // 残存 SAM 仍持续建锁发射，结算面板与精彩回放期间反复「MISSILE LAUNCH」
    // 告警并继续累计机体损伤。在飞导弹仍按 84 的物理轨迹飞完（不悬空）。
    const settled = !!(S._mission && S._mission.frozen);
    E.aaOn = !inCut && !settled && targets && targets.enabled && !targets.passive
      && hp.y - E.groundHeightAt(hp.x, hp.z) > 2;
    E.heli.x = hp.x; E.heli.y = hp.y; E.heli.z = hp.z;
    E.heading = FLY.yaw;
    if (_swPrev.has && dt > 1e-5) {
      E.heli.vx = (hp.x - _swPrev.x) / dt; E.heli.vy = (hp.y - _swPrev.y) / dt; E.heli.vz = (hp.z - _swPrev.z) / dt;
    } else { E.heli.vx = 0; E.heli.vy = 0; E.heli.vz = 0; }
    _swPrev.x = hp.x; _swPrev.y = hp.y; _swPrev.z = hp.z; _swPrev.has = true;
    E.siteN = 0;
    if (targets) for (const t of targets.targets) if (t.samCapable || t.weapon === 'sam') _swAddSite(E, hp, t);
    if (narrative && narrative.enabled && narrative.strikes) {
      for (const t of narrative.strikes) if (t.key === 'sam') _swAddSite(E, hp, t);
    }
    // Phase 21 SEAD：雷达 = 防空搜索/发射机。摧毁雷达 → 致盲防空 → siteN 置 0
    // → samwar 交战门（84:134 engage=aaOn&&siteN>0）断开，转 idle（RWR 静默、
    // 停止发射）；在飞导弹仍按物理轨迹飞行并检查真实地形。
    if (narrative && !narrative.radarAlive()) E.siteN = 0;
    const swd = arcade ? arcade.coeffs(S._mission) : null;
    E.aaRate = swd ? swd.aaRate : 1; E.aaDmg = swd ? swd.aaDmg : 1;
    // Sprint 5：供电站被毁 → SAM 响应速率削弱（连锁状态）
    if (typeof chainFx !== 'undefined' && chainFx && typeof chainFx.samPowerMul === 'function') E.aaRate *= chainFx.samPowerMul();
    if (targets && samwar._flare && samwar._flare.on) {
      const f = samwar._flare;
      targets.activeFlarePos = _swFlareV.set(f.x, f.y, f.z);
    } else if (targets) {
      targets.activeFlarePos = null;
    }
    samwar.update(E);
    // 发射事件 → toast + Betty 播报（RWR 告警链的听觉端）
    if (samwar.launchN !== S._swSeen) {
      S._swSeen = samwar.launchN;
      if (!settled) {
        const irThreat = samwar.lastLaunchSeeker === 'ir';
        const counter = irThreat
          ? (HOST.keyBindings && HOST.keyBindings.display ? HOST.keyBindings.display('chaff') : 'J') + ' 热焰弹'
          : (HOST.keyBindings && HOST.keyBindings.display ? HOST.keyBindings.display('radarChaff') : ';') + ' 箔条';
        toast('导弹来袭（' + (irThreat ? '红外' : '雷达') + '）——转向规避或投放' + counter);
        if (betty) betty.warn('MISSILE LAUNCH', 4);
      }
    }
    // 命中事件 → 走 P8 既有损伤链（_heliDmg 累计 / onHeliHit 散布惩罚 /
    // 受损烟 / ≥12 强制返航全部复用，不建第二套状态）
    // 结算后的余弹命中只消费不入账（战报已冻结，不再闪屏/震屏/累计损伤）
    if (settled && samwar.hitPending) samwar.hitPending = null;
    if (targets && samwar.hitPending) {
      const h = samwar.hitPending;
      samwar.hitPending = null;
      targets._heliDmg += h.dmg;
      targets._threatHitFlash = 3;
      // 来向用发射阵位（弹体命中点紧贴机身，方向不可靠）
      if (Number.isFinite(h.sx)) targets._lastHitFrom = new THREE.Vector3(h.sx, 0.8, h.sz);
      targets._hitSrc = 'sam';
      if (targets.onHeliHit) targets.onHeliHit(targets._heliDmg, h, h.dmg);
      S._flash = Math.max(S._flash, 0.5); S._shake = 1.0;
    }
    // 战损→操控惩罚。**必须复制值，不能替换引用**：penaltyFor 返回的是
    // SAM_PENALTY_TABLE 的共享条目（84-samwar.js:304），若把 S._pen 指向它，
    // 下面 damageSys 段的 `S._pen.speedMul = _swp.speedMul * fx.respMul` 就会
    // **写回表里**——respMul 常 < 1（旋翼任一等级受伤即 (1-rL*0.08)），于是每帧
    // 把表条目自乘一遍、惩罚逐帧复利。实测（注入 rotor=30）：speedMul 每 120ms
    // 从 0.659 → 0.311 → 0.160 → … → 0.022，0.7 秒内玩家前进/侧飞/转向全部归零，
    // 直升机变得不可操控。整套 76 项测试都覆盖不到（纯测试只测模块本体，
    // 浏览器测试未断言该值随帧的收敛性）。
    {
      const _swp0 = samwar.penaltyFor(targets ? targets._heliDmg : 0);
      S._pen.speedMul = _swp0.speedMul; S._pen.yawMul = _swp0.yawMul;
    }
  }
}

function _tickDamage(dt) {
  // Phase 19：机务损伤演化 + 事件消费 + 派生量下发（86-damage 纯逻辑）。
  // 注意：_dmgPenalty 不在此处重算（事件驱动在 onHeliHit——保 D2 断言）。
  if (damageSys) {
    // Phase 19-补二：firing = 本帧确在开火（机炮/火箭扳机按住——弹药耗尽
    // 自清；或地狱火在飞）——86-damage 按持续开火时长掷卡壳风险
    const C = _dmgCtx;   // v6-g3：复用入参对象（旧实现每帧字面量）
    C.dt = dt; C.airborne = FLY.state !== 'ground'; C.alt = FLY.alt;
    C.firing = !!(rig && (rig.gunOn || rig.rocketOn || rig.flying.length > 0));
    damageSys.update(C);
    const fx = damageSys.fx();
    S._dmgFx = fx;
    if (rig) { rig._jam = fx.jammed; rig._hfOff = !fx.hfOnline; }
    // 配平漂移（旋翼中重损的持续左偏——空中才漂）
    if (fx.trimDrift && FLY.state !== 'ground') FLY.yaw += fx.trimDrift * dt;
    // 操控惩罚合成：SAM 表 × 机务响应系数（持久对象写值，零分配）
    const _swp = samwar ? samwar.penaltyFor(targets ? targets._heliDmg : 0) : null;
    S._pen.speedMul = (_swp ? _swp.speedMul : 1) * fx.respMul;
    S._pen.yawMul = (_swp ? _swp.yawMul : 1) * fx.respMul;
    // 阈值跨级/处置结果/特情播报事件 → Betty 语音 + toast（复用既有链）。
    // 可发现性（Phase 19-补）：U/N/I 此前只在玩家按下后才提示——不知道的人
    // 永远不知道；这里在特情发生瞬间把处置键带进告警（just-in-time）。
    if (damageSys.events.length) {
      const EN = { rotor: '旋翼', engine: '引擎', weapons: '武器', avionics: '航电' };
      const EW = { rotor: 'ROTOR', engine: 'ENGINE', weapons: 'GUNS', avionics: 'AVIONICS' };
      for (const ev of damageSys.events) {
        if (ev.type === 'dmg') {
          if (betty) betty.warn(ev.level >= 4 ? EW[ev.sys] + ' FAILURE'
            : ev.level >= 3 ? EW[ev.sys] + ' DAMAGE' : 'CHECK ' + EW[ev.sys], 6);
          // 航电 Lv.2 起进入取模失效窗口（hudFail）——告警附带处置键。toast
          // 不属信息战黑名单（hudFail 只隐藏 HUD 读数元素：姿态/威胁/RWR/机务）
          const tip = (ev.sys === 'avionics' && ev.level >= 2)
            ? '——读数将间歇失效，按 I 重启（2 秒全黑）' : '';
          toast('机务告警：' + EN[ev.sys] + '损伤 Lv.' + ev.level + tip);
        } else if (ev.type === 'jamStart') {
          // 卡壳发生瞬间（86-damage 翻转检测；处置期自身的锁不算新卡壳）
          if (betty) betty.warn('GUNS JAMMED', 6);
          toast('武器卡壳——按 N 重新上膛');
        } else if (ev.type === 'overheat') {
          // 引擎超温瞬间（overheat 穿越沸腾点 1.0；U 降温回落后复燃会再报）
          if (betty) betty.warn('ENGINE OVERHEAT', 6);
          toast('引擎超温——按 U 降功率（持续降温，功率上限 -15%）');
        } else if (ev.type === 'jam') {
          if (betty) betty.warn(ev.ok ? 'GUNS ARMED' : 'GUNS JAMMED', 6);
          toast(ev.ok ? '重新上膛成功——武器恢复' : '上膛失败——武器仍卡壳（N 可再试）');
        } else if (ev.type === 'reboot') {
          if (betty) betty.warn(ev.ok ? 'AVIONICS RESTORED' : 'REBOOT FAILED', 6);
          toast(ev.ok ? '航电重启成功——读数恢复' : '重启失败——读数仍失效');
        }
      }
      damageSys.events.length = 0;
    }
  }
}

function _tickEnemyAir(dt) {
  // Phase 20：A2A 敌机（87 纯逻辑 + 88 视觉镜像）。env 组装同 SAM scratch
  // 模式；aim=机体机头单位向量（+Z 经 quaternion）——敌机"被持续瞄准"
  // 规避判定的输入。难度系数与 SAM 同源（arcade.coeffs 任务快照）。
  // 门控保护：若非任务 active、或处于过场动画、或直升机在地面停放，敌机保持巡逻警戒，不主动索敌/开火。
  if (enemyAir) {
    const isCombatReady = !!(S._mission && S._mission.phase === 'active'
      && !(HOST.cutsceneState && HOST.cutsceneState.isOn && HOST.cutsceneState.isOn())
      && FLY.state !== 'ground');
    const E = _eaEnv, hp = apache.root.position;
    E.dt = dt;
    E.heli.x = hp.x; E.heli.y = hp.y; E.heli.z = hp.z;
    E.stability = S._stability;
    _eaF.set(0, 0, 1).applyQuaternion(apache.root.quaternion);
    E.aim.x = _eaF.x; E.aim.y = _eaF.y; E.aim.z = _eaF.z;
    const cd = arcade ? arcade.coeffs(S._mission) : null;
    E.aaRate = cd ? cd.aaRate : 1; E.aaDmg = cd ? cd.aaDmg : 1;
    E.res = cd ? cd.res : 1;
    E.safe = !isCombatReady;
    E.occluded = _swEnv.occluded;
    enemyAir.update(E);
    if (enemyAir.withdrawEvent) {
      const we = enemyAir.withdrawEvent;
      enemyAir.withdrawEvent = null;
      toast(`⚠ ${we.label || '敌机'} 重创撤离中——立即追击拦截！`);
      if (typeof radioSay === 'function') radioSay('air');
    }
    // B5 敌机开火有声：偷看单槽 fireEvent（真实发射坐标），走现有距离衰减
    // 接口发声；事件本体留给 enemyVis.update 消费做曳光——本函数先于它执行，
    // 同帧先声后光，恰好一次，不双消费。
    const _fe = enemyAir.fireEvent;
    if (_fe && Number.isFinite(_fe.x) && Number.isFinite(_fe.y) && Number.isFinite(_fe.z)) {
      if (audio) audio.playSfx(_fe.big ? 'flak' : 'gun', _fe.big ? 0.9 : 0.8,
        { x: _fe.x, y: _fe.y, z: _fe.z });
    }
    if (enemyVis) enemyVis.update(dt);
    // 敌机火力命中 → 走 P8 既有损伤链（与 SAM hitPending 同款单槽消费，仅战斗状态下消费）
    if (targets && enemyAir.hitPending) {
      const h = enemyAir.hitPending;
      enemyAir.hitPending = null;
      if (isCombatReady) {
        targets._heliDmg += h.dmg;
        targets._threatHitFlash = 3;
        // 来向用开火敌机位置（旧实现用机身周围随机抖动点，来向弧方向是随机的）
        if (Number.isFinite(h.sx)) targets._lastHitFrom = new THREE.Vector3(h.sx, h.sy, h.sz);
        targets._hitSrc = 'enemyair';
        if (targets.onHeliHit) targets.onHeliHit(targets._heliDmg, h, h.dmg);
        S._flash = Math.max(S._flash, 0.5); S._shake = 1.0;
      }
    }
    // 玩家击落敌机 → 计分（83-arcade enemy 分+ace 成就）+ 信息流 + 电影三件套
    // 同帧双机被击落时须全部入账，避免下一帧续波 spawn 清掉尚未消费的战果。
    while (enemyAir.killEvent) {
      const k = enemyAir.killEvent;
      enemyAir.killEvent = null;
      _kills++;
      // C005：制空作战——敌机击落数记到 mission 字段（loop 的续波/胜利判定读它）。
      // 与计分同门控（仅 active 局计数），简报期击落不计入战果。
      if (S._mission && S._mission.variant === 'air_superiority'
        && S._mission.phase === 'active') {
        S._mission._airKills = (S._mission._airKills || 0) + 1;
      }
      // P2：全变体击落计数（关卡附加目标 shoot_down 读它；与计分同门控）
      if (S._mission && S._mission.phase === 'active') S._mission._airDowns = (S._mission._airDowns || 0) + 1;
      // B7：仅"制空作战最后一击"（达到 AIRSUP_KILLS）给 0.55s 收尾慢动作；
      // 普通击落降至 0.15s 轻慢动作，不再每架敌机都强制长时间慢放。
      const _airFinal = !!(S._mission && S._mission.variant === 'air_superiority'
        && (S._mission._airKills || 0) >= AIRSUP_KILLS);
      S._slowmo = _airFinal ? 0.55 : 0.15; S._flash = 0.5; S._shake = 1.0;
      killFeed(k.label);
      toast(`已击落：${k.label}`);
      if (music) music.brass();
      if (arcade && S._mission && S._mission.phase === 'active') arcade.onKill('enemy', S._mission);
      if (typeof replayRecord === 'function') replayRecord({ pos: { x: k.x, y: k.y, z: k.z }, type: 'enemy', label: k.label, radius: 2.4 },
        { streak: 1, air: true, w: targets ? targets._hitPow : 0 });
      updateTargetHUD(null);
    }
  }
  _tickKamikaze(dt);
  _tickThreatFeedback();
}

// v5-drone：沙赫德-136 自杀无人机（87 KamikazeModule 纯逻辑 + 88 视觉）。
// 停火门控与敌机同口径并额外覆盖 g2 结算冻结：任务非 active、过场、地面停放、
// 已结算（frozen）时 safe=true——不锁定、不俯冲、不起爆，已在攻击的放弃回巡航；
// 结算后若仍有余留起爆事件也只消费不计伤。视线遮挡复用 SAM/敌机同一判定（_swEnv.occluded）。
function _tickKamikaze(dt) {
  if (typeof kamikaze === 'undefined' || !kamikaze || !kamikaze.active || !apache) return;
  const m = S._mission;
  const settled = !!(m && m.frozen);
  const ready = !!(m && m.phase === 'active' && !settled
    && !(HOST.cutsceneState && HOST.cutsceneState.isOn && HOST.cutsceneState.isOn())
    && FLY.state !== 'ground');
  const E = _kzEnv, hp = apache.root.position;
  E.dt = dt;
  E.heli.x = hp.x; E.heli.y = hp.y; E.heli.z = hp.z;
  const cd = arcade ? arcade.coeffs(m) : null;
  E.aaRate = cd ? cd.aaRate : 1; E.aaDmg = cd ? cd.aaDmg : 1;
  E.safe = !ready;
  E.occluded = _swEnv.occluded;
  kamikaze.update(E);
  // 预警/俯冲音效挂点（告警文案与 Betty 走 97 威胁反馈 cue，避免重复播报）
  while (kamikaze.noticeEvent) {
    const n = kamikaze.noticeEvent;
    kamikaze.noticeEvent = null;
    if (!ready || !audio) continue;
    if (n.kind === 'lock') audio.playSfx('lock', 1, null);
    else audio.playSfx('flyby', 1.1, { x: n.x, y: n.y, z: n.z });
  }
  // 起爆：视觉 + 音效；伤害经 onHeliHit 既有损伤链（带来源坐标），结算后只消费不入账
  while (kamikaze.blastEvent) {
    const b = kamikaze.blastEvent;
    kamikaze.blastEvent = null;
    if (enemyVis && enemyVis.kamikazeBoom) enemyVis.kamikazeBoom(b.x, b.y, b.z);
    if (audio) audio.playSfx('explo', 1.2, { x: b.x, y: b.y, z: b.z });
    if (!ready || !targets || !(b.dmg > 0)) continue;
    targets._heliDmg += b.dmg;
    targets._threatHitFlash = 3;
    targets._lastHitFrom = new THREE.Vector3(b.x, b.y, b.z);   // 事件级分配（每架至多一次）
    targets._hitSrc = 'shahed';   // 死因分析：自杀无人机撞击
    if (targets.onHeliHit) targets.onHeliHit(targets._heliDmg, b, b.dmg);
    S._flash = Math.max(S._flash || 0, 0.7);
    S._shake = 1.25;
    toast('⚠ 自杀无人机在近处起爆——机体受损！');
  }
  // 击落：计分（83-arcade drone）+ 信息流 + 精彩回放记录（与敌机击落同路径）
  while (kamikaze.killEvent) {
    const k = kamikaze.killEvent;
    kamikaze.killEvent = null;
    if (!m || m.phase !== 'active') continue;   // 与计分同门控：结算后/简报期不入账
    _kills++;
    m._airDowns = (m._airDowns || 0) + 1;
    // B7：同敌机口径——普通拦截 0.15s 轻慢动作，仅制空作战达标最后一击保留 0.55s。
    const _kzFinal = m.variant === 'air_superiority' && (m._airKills || 0) >= AIRSUP_KILLS;
    S._slowmo = _kzFinal ? 0.55 : 0.15; S._flash = Math.max(S._flash || 0, 0.4); S._shake = 0.8;
    killFeed(k.label);
    toast(`已拦截：${k.label}`);
    if (arcade) arcade.onKill('drone', m);
    if (typeof replayRecord === 'function') replayRecord({ pos: { x: k.x, y: k.y, z: k.z }, type: 'drone', label: k.label, radius: 1.3 },
      { streak: 1, air: true, w: targets ? targets._hitPow : 0 });
    updateTargetHUD(null);
  }
}

function _tickThreatFeedback() {
  if (!HOST.threatFeedback) return;
  const I = _tfIn;   // v6-g3：入参 scratch（旧实现每帧 8 字段字面量）
  I.time = S.time;
  // v5-polish：每帧只取轻量视图（复用对象、无 toFixed/新数组），旧模块无 threatView 时退回 state()
  I.sam = samwar ? (samwar.threatView ? samwar.threatView() : samwar.state()) : null;
  I.air = enemyAir ? (enemyAir.threatView ? enemyAir.threatView() : enemyAir.state()) : null;
  I.drone = typeof kamikaze !== 'undefined' && kamikaze ? kamikaze.threatView() : null;
  I.radarSuppressed = !!(narrative && !narrative.radarAlive());
  I.hudUnavailable = !!(S._dmgFx && (S._dmgFx.hudFail || S._dmgFx.hudDead));
  I.paused = !!(HOST.uiSession && HOST.uiSession.paused);
  I.frozen = !!(S._mission && S._mission.frozen);
  const tf = HOST.threatFeedback.evaluate(I);
  // B8：逐条消费本帧 cue 队列（同帧 sam_incoming + sam_lock 等并发威胁都能播报，不再只取一条）。
  let cue;
  while ((cue = HOST.threatFeedback.consumeCue())) {
    if (cue.cue === 'sam_launch') {
      // 导弹来袭（与 _tickSamwar 的直接告警同词同冷却表：同帧重复调用被 Betty 冷却去重）
      if (betty) betty.warn('MISSILE LAUNCH', 4);
    } else if (cue.cue === 'sam_lock') {
      if (betty) betty.warn('SAM LOCK', 5);
    } else if (cue.cue === 'sam_decoyed') {
      toast('防御诱骗成功——导弹偏航');
    } else if (cue.cue === 'sam_lost') {
      toast('机动摆脱成功——导弹失锁');
    } else if (cue.cue === 'air_attack') {
      if (betty) betty.warn('BANDIT ENGAGING', 6);
    } else if (cue.cue === 'drone_lock') {
      // v5-drone：自杀无人机锁定预警——给出反应窗口
      toast('⚠ 警告：自杀无人机已锁定你——准备急转规避或机炮拦截！');
      if (betty) betty.warn('WARNING', 2);
    } else if (cue.cue === 'drone_dive') {
      toast('⚠ 自杀无人机正高速俯冲！急转、爬升或下降甩开它！');
      if (betty) betty.warn('BREAK', 2);
    }
  }
  return tf;
}

function _tickResources(dt, preview = false) {
  // Phase 20：资源压力（89 燃油/补给窗）。strength 由飞行状态派生——
  // FPV 用速度合成（前向+侧飞/10+垂直/4，0~1 封顶），环绕模式方向键
  // 平移=满机动、悬停=0；任务 active 局才消耗（show/train 不耗油）。
  if (resources) {
    const R = _rsEnv, hp = apache.root.position;
    R.dt = dt;
    R.active = !!(S._mission && S._mission.phase === 'active' && !S._mission.frozen);
    R.strength = (fp && fp.active)
      ? Math.min(1, (Math.abs(fp.spd) + Math.abs(fp.vSide)) / 10 + Math.abs(fp.vy) / 4)
      : (keys['arrowup'] || keys['arrowdown'] || keys['arrowleft'] || keys['arrowright'] ? 1 : 0);
    const deployment = S._mission && S._mission.deployment;
    // 长航程的机动油耗按实际速度归一，巡航和手动驾驶消费同一预算。
    if (deployment && !deployment.training) R.strength = .35 * Math.min(1,
      sortie.motion / deployment.cruiseSpeed + (fp && fp.active ? Math.abs(fp.vy) / 8 : FLY.state === 'up' ? .5 : 0));
    const home = S._mission && S._mission.deployment && S._mission.deployment.home;
    R.homeDist = Math.hypot(hp.x - (home ? home.x : 0), hp.z - (home ? home.z : 0));
    const MP = HOST.missionPreparation;   // v6-g3：写入 scratch，不再每帧展开新对象
    const ammo = MP ? (MP.ammoInto ? MP.ammoInto(S._mission, _rsAmmo) : MP.ammo(S._mission)) : null;
    const needRtb = resources.fuel < 99.5 || (targets && targets._heliDmg > 0)
      || (rig && (rig.gunAmmo < (ammo ? ammo.gun : 1200) || rig.rocketAmmo < (ammo ? ammo.rocket : 38)
        || rig.hfAmmo < (ammo ? ammo.hellfire : 8)));
    // 补给只认真实离地高度，所有相机模式共用同一个地形基准。
    if (FLY.state === 'ground' && !needRtb) {
      R.alt = 99;
    } else {
      R.alt = Math.max(0, hp.y - (HOST.groundHeightAt ? HOST.groundHeightAt(hp.x, hp.z) : 0));
    }
    R.stability = S._stability;
    R.variant = S._mission ? S._mission.variant : 'standard';
    const cm = S._mission && S._mission._careerMods;
    R.fuelRateMul = (cm && cm.fuelRateMul > 0) ? cm.fuelRateMul : 1;
    R.rtbTimeMul = (cm && cm.rtbTimeMul > 0) ? cm.rtbTimeMul : 1;
    R.forbidRtb = !!(cm && cm.forbidRtb);
    // 只有无尽清波需在结算前预判耗尽，不触发资源事件或修改燃油。
    if (preview) return resources.willFuelOut(R);
    resources.update(R);
    // 事件消费：低油告警（Betty+toast）/ 耗尽→迫降失败 / 补给完成→恢复满弹
    for (const ev of resources.events) {
      if (ev.type === 'warn1') { if (betty) betty.warn('LOW FUEL', 6); toast(R.forbidRtb || R.variant === 'limited_ammo' ? '燃油告急，本局禁止返场补给' : '燃油告急——规划返场补给'); }
      else if (ev.type === 'warn2') { if (betty) betty.warn('FUEL CRITICAL', 6); toast(R.forbidRtb || R.variant === 'limited_ammo' ? '燃油严重不足，尽快结束行动' : '燃油严重不足——立即返场！'); }
      else if (ev.type === 'fuelOut') { toast('燃油耗尽——迫降'); if (S._mission && !S._mission.frozen && S._mission.phase === 'active') failMission('fuel'); }
      else if (ev.type === 'resupplied') {
        if (S._mission) S._mission._ammoHint = false;
        const g0 = rig ? rig.gunAmmo : 0, r0 = rig ? rig.rocketAmmo : 0, h0 = rig ? rig.hfAmmo : 0;
        applyVariantAmmo();
        if (rig && resources.noteRefill) resources.noteRefill(g0, r0, h0, rig.gunAmmo, rig.rocketAmmo, rig.hfAmmo);
        const healAmt = 6 + ((cm && cm.farpHealBonus) || 0);
        if (targets) targets._heliDmg = Math.max(0, (targets._heliDmg || 0) - healAmt);
        if (damageSys) damageSys.reset();
        S._crack = 0; S._redStrobe = 0; S._emi = 0;   // Sprint3：补给后清座舱损伤视觉
        if (damageSys && damageSys.setCareerMods && cm) damageSys.setCareerMods(cm);
        const spreadMul = (cm && cm.spreadMul > 0) ? cm.spreadMul : 1;
        if (rig) rig._dmgPenalty = (Math.min(0.5, (targets ? (targets._heliDmg || 0) : 0) * 0.06)
          + (damageSys ? damageSys.fx().spreadAdd : 0)) * spreadMul;   // B3：补给后重算散布惩罚（同 70-start onHeliHit 公式，上限 0.5；不动 SAM 链）
        toast('【FARP 野战补给站】弹药满载 · 燃油注满 · 关键机务抢修完成！');
        if (betty) betty.speak('REARM COMPLETE');
      }
    }
    resources.events.length = 0;
  }
}
