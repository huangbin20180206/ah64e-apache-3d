// ============================================================
// 70-replay.js — 任务结算「精彩回放」（v4 体验批 B，2026-12-01）
// ============================================================
// 任务进行中每次击毁记一条轻量快照（时间、目标类型/位置/半径、玩家位置与航向、
// 武器、连杀数、是否最后一击、射距），上限 RP_MAX 条（满了淘汰评分最低的非最后一击）。
// 结算（completeMission / failMission）时按评分挑 1~3 段（2.5s 内的相邻击毁只取
// 最高分那条，避免三段都是同一次连锁殉爆），按时间顺序逐段播放：
//   · 机位复用 70-killcam 的 killcamPose（同一套侧面低机位环绕推近构图）；
//   · 远距击杀（≥RP_FAR u）段首先给 0.9s「射手视角」：从当时玩家机位长焦看向目标；
//   · 段首在目标位置补一团火光/烟（场景里目标已是残骸——这不是物理回放）。
// 跳过：屏上「跳过回放」按钮 / 键盘 Esc / 手柄 Start 或 B（70-battlefield applyGamepad 在回放中
// 把 sensor/back 意图改为 HOST.replay.stop()；95-gamepad 并不合成 Esc——v5-g2 更正）。
// 新一局 / 重置靶场（resetScenarioState → replayClear）清空快照并停掉回放。
// 局限：不重放物理与敌方行为，只在当前场景状态下以目标残骸/原位置重新构图；
//      目标若已被清理（重置后）位置仍在但没有残骸；空中目标按击毁时高度构图。
// 自动播放与击毁特写同一开关（localStorage ah64_killcam='0' 关闭）；自动化
// （navigator.webdriver）下不自动播，按钮 / HOST.replay.play() 仍可手动触发。
// 纯逻辑（replayScore / replayRecordInto / replayPick / replayCaption）无 DOM 依赖，
// tools/tests_pure/test_v4_replay.py 用 node 直接仿真。
// ============================================================

const RP_MAX = 24;            // 本局快照上限（内存上限：每条 ~16 个数值字段）
const RP_PICK = 3;            // 结算最多回放段数
const RP_GAP = 2.5;           // 两段之间至少相隔（任务时钟 s）——同一波连杀只取一条
const RP_FAR = 50;            // 远距击杀阈值（世界单位；1u≈2.27m → 约 114 米）
const RP_WEAPON = ['', '机炮', '火箭', '地狱火'];
const RP_STREAK = ['', '', '双杀', '三杀', '四杀', '暴风扫荡'];

// 评分：基础 1；重目标 +0.5 / 油桶·连锁殉爆 −0.5；连杀每多一个 +1.5；
// 射距超过 25u 后每 20u +1（封顶 3）；最后一击 +3
function replayScore(s) {
  let v = 1;
  if (/^(tank|sam|radar|enemy|ammo)$/.test(s.type || '')) v += 0.5;
  if (s.type === 'barrel') v -= 0.5;
  if (s.chain) v -= 0.5;
  if ((s.streak || 1) >= 2) v += 1.5 * (s.streak - 1);
  v += Math.min(3, Math.max(0, ((s.dist || 0) - 25) / 20));
  if (s.final) v += 3;
  return Math.round(v * 100) / 100;
}

// 入表并执行上限：超出 max 时淘汰评分最低（同分取最早）的非最后一击；返回被淘汰条目或 null
function replayRecordInto(list, snap, max) {
  snap.score = replayScore(snap);
  list.push(snap);
  if (list.length <= max) return null;
  let wi = -1;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c.final) continue;
    if (wi < 0 || c.score < list[wi].score || (c.score === list[wi].score && c.t < list[wi].t)) wi = i;
  }
  if (wi < 0) wi = 0;
  return list.splice(wi, 1)[0];
}

// 选段：按评分降序贪心，与已选任一条任务时差 < gap 的跳过；最多 k 段；结果按时间升序
function replayPick(list, k, gap) {
  const sorted = list.slice().sort((a, b) => (b.score - a.score) || (a.t - b.t));
  const out = [];
  for (const s of sorted) {
    if (out.length >= k) break;
    if (out.some(o => Math.abs(o.t - s.t) < gap)) continue;
    out.push(s);
  }
  return out.sort((a, b) => a.t - b.t);
}

// 字幕：最后一击 / 连杀 / 远距 + 目标名 + 武器 + 射距（米）
function replayCaption(s) {
  const tags = [];
  if (s.final) tags.push('最后一击');
  if ((s.streak || 1) >= 2) tags.push(RP_STREAK[Math.min(s.streak, RP_STREAK.length - 1)]);
  if ((s.dist || 0) >= RP_FAR) tags.push('远距击杀');
  if (!tags.length) tags.push('击毁');
  const w = RP_WEAPON[s.w | 0] || '';
  return tags.join(' · ') + '　' + (s.label || '目标') + (w ? ' · ' + w : '') +
    ' · ' + Math.round((s.dist || 0) * U2M) + ' 米';
}

const RP = {
  list: [], n: 0,           // 快照表 / 本局累计记录数（含被淘汰的）
  on: false, dialogOpen: false, segs: [], i: 0, t: 0, dur: 0, fov0: 0,
  pose: { x: 0, gy: 0, z: 0, r: 2, a0: 0, d: 8, h: 2.5 },
  autoT: 0, css: false, bound: false, _retry: 0,
  allow: !(typeof navigator !== 'undefined' && navigator.webdriver),
};
HOST.replay = RP;
const _rpLook = new THREE.Vector3();

// 击毁时调用（70-app updateTargetHUD / 70-combat 敌机击落 / 70-start 空中靶）。
// t={pos,type,label,radius,_chain}；o={streak,final,w,air}
function replayRecord(t, o) {
  if (!t || !t.pos || !apache) return;
  const m = S._mission;
  if (appState.mode !== 'play' || !m || m.phase !== 'active') return;
  const hp = apache.root.position;
  const snap = {
    t: +(S.time - (m.t0 || 0)).toFixed(2), type: t.type || '', label: t.label || '',
    x: t.pos.x, y: t.pos.y || 0, z: t.pos.z, r: Math.max(1.2, t.radius || 2), air: !!(o && o.air),
    hx: hp.x, hy: hp.y, hz: hp.z, yaw: FLY.yaw,
    w: (o && o.w) | 0, streak: (o && o.streak) || 1, final: !!(o && o.final), chain: !!t._chain,
    dist: Math.hypot(t.pos.x - hp.x, (t.pos.y || 0) - hp.y, t.pos.z - hp.z),
  };
  RP.n++;
  replayRecordInto(RP.list, snap, RP_MAX);
}
HOST.replayRecord = replayRecord;   // v8-g3：供 70-loop 设施击毁入回放

// 遮幅样式在模块加载时就注入（v5-g2 修复）：#replay-ov 是模板里的静态节点，
// 旧实现到首次结算才惰性注入样式——此前它以 display:block / position:static
// 停在文档流里，「跳过回放」按钮可被 Tab 聚焦、读屏会读出空「精彩回放」对话框。
function _rpCss() {
  if (RP.css || typeof document === 'undefined' || !document.createElement) return;
  RP.css = true;
  const st = document.createElement('style');
  st.textContent =
    '#replay-ov{position:fixed;inset:0;z-index:60;pointer-events:none;display:none}' +
    '#replay-ov.on{display:block}' +
    '#replay-ov>i{position:absolute;left:0;right:0;height:10vh;background:#000}' +
    '#replay-ov>i:first-child{top:0}#replay-ov>i:nth-child(2){bottom:0}' +
    '#replay-cap{position:absolute;left:4vw;right:calc(3vw + 150px);bottom:calc(10vh + 14px);color:#f1e2bf;font:600 min(18px,3.6vmin)/1.3 sans-serif;' +
    'letter-spacing:.08em;text-shadow:0 1px 4px #000}' +
    '#replay-cap em{display:block;font-style:normal;font-size:.7em;letter-spacing:.3em;opacity:.75;margin-bottom:4px}' +
    '#btn-replay-skip{position:absolute;right:3vw;bottom:calc(10vh + 12px);pointer-events:auto;cursor:pointer;' +
    'background:rgba(0,0,0,.55);color:#f1e2bf;border:1px solid rgba(241,226,191,.5);border-radius:4px;' +
    'font:13px/1 sans-serif;padding:9px 14px;min-height:44px;touch-action:manipulation}' +
    'body.rp-on #fp-hud,body.rp-on #mission,body.rp-on #panel,body.rp-on #hud-top,body.rp-on #views,body.rp-on #guide,' +
    'body.rp-on #labels,body.rp-on #killfeed,body.rp-on #tac-radar,body.rp-on #farp-hud,body.rp-on #streak,body.rp-on #radio-sub,' +
    'body.rp-on #service-actions,body.rp-on #hud-rwr,body.rp-on #hud-threat-cue,body.rp-on #canyon-hud,' +
    'body.rp-on #sortie-feedback,body.rp-on #mobile-hud,body.rp-on #mobile-fire{opacity:0!important;pointer-events:none!important;transition:opacity .15s}' +
    '.rp-btn{margin-top:8px}';
  (document.head || document.body).appendChild(st);
  const ov = UI('replay-ov');
  if (ov && ov.setAttribute) ov.setAttribute('aria-hidden', 'true');
}

function _rpEnsure() {
  _rpCss();
  if (!RP.bound) {
    const b = UI('btn-replay-skip');
    if (b) { RP.bound = true; b.addEventListener('click', e => { if (e && e.stopPropagation) e.stopPropagation(); replayStop(); }); }
  }
  return !!UI('replay-ov');
}
_rpCss();

function _rpGround(x, z) {
  return (rig && rig._groundH) ? rig._groundH(x, z) : 0;
}

function _rpSeg(i) {
  const s = RP.segs[i], P = RP.pose;
  RP.i = i; RP.t = 0;
  RP.dur = (s.final ? 3.2 : 2.6) + (s.dist >= RP_FAR ? 0.9 : 0);
  P.x = s.x; P.z = s.z; P.r = s.r;
  P.gy = s.air ? s.y - s.r * 0.45 - 0.4 : _rpGround(s.x, s.z);
  // 与 killcamTry 同一构图：从目标看向当时玩家机位，再侧转约 65°（段间交替左右）
  P.a0 = Math.atan2(s.hx - s.x, s.hz - s.z) + (i % 2 ? -1.15 : 1.15);
  P.d = 4.5 + s.r * 2.2; P.h = 1.2 + s.r * 0.55;
  // 段首火光：目标已是残骸，补一团爆闪 + 烟示意击毁瞬间（_puff 走既有粒子池）
  if (rig && rig._puff) {
    for (let k = 0; k < 6; k++) {
      rig._puff(s.x + (rnd() - 0.5) * s.r, P.gy + 0.4 + rnd() * s.r * 0.6, s.z + (rnd() - 0.5) * s.r,
        { color: k < 3 ? 0xffa040 : 0x3a3530, s0: 0.4, s1: k < 3 ? 1.6 : 2.4, life: k < 3 ? 0.5 : 1.4, base: 0.85, add: k < 3 });
    }
  }
  const cap = UI('replay-cap');
  if (cap) cap.innerHTML = '<em>精彩回放 ' + (i + 1) + ' / ' + RP.segs.length + '</em>' + replayCaption(s);
}

// 开始回放：返回是否开播（无快照 / 相机被其他序列占用 / 未进入游戏 → false）
function replayStart() {
  if (RP.on || !apache || !RP.list.length) return false;
  // 只在游戏模式的结算态开播：菜单 / 展示模式 / 新一局里开播会被 replayUpdate
  // 下一帧立刻停掉，留下一帧遮幅闪烁与相机跳变（v5-g2）
  const m = S._mission;
  if (appState.mode !== 'play' || !m || (m.phase !== 'done' && m.phase !== 'failed')) return false;
  if (HOST.camSeq && !HOST.camSeq.request('replay')) return false;
  if (!_rpEnsure()) { if (HOST.camSeq) HOST.camSeq.release('replay'); return false; }
  killcamEnd();                                          // 结算瞬间可能还在最后一击特写里
  RP.segs = replayPick(RP.list, RP_PICK, RP_GAP);
  RP.on = true; RP.autoT = 0;
  RP.fov0 = W.camera.fov;
  const ov = UI('replay-ov');
  ov.classList.add('on'); if (ov.setAttribute) ov.setAttribute('aria-hidden', 'false');
  document.body.classList.add('rp-on');
  if (HOST.dialogs && HOST.dialogs.open) {
    HOST.dialogs.open(ov, { initialFocus: UI('btn-replay-skip'), onClose: replayStop });
    RP.dialogOpen = true;
  }
  _rpSeg(0);
  return true;
}

function replayStop() {
  RP.autoT = 0; RP._retry = 0;
  if (!RP.on) return;
  RP.on = false;
  const cam = W.camera;
  if (Math.abs(cam.fov - RP.fov0) > 1e-4) { cam.fov = RP.fov0; cam.updateProjectionMatrix(); }
  const ov = UI('replay-ov');
  if (ov && RP.dialogOpen && HOST.dialogs && HOST.dialogs.close) {
    RP.dialogOpen = false;
    HOST.dialogs.close(ov);
  }
  if (ov) { ov.classList.remove('on'); if (ov.setAttribute) ov.setAttribute('aria-hidden', 'true'); }
  document.body.classList.remove('rp-on');
  if (HOST.camSeq) HOST.camSeq.release('replay');
}

// 清空本局快照（新一局 / 重置靶场）
function replayClear() {
  replayStop();
  RP.list.length = 0; RP.n = 0; RP.segs = []; RP.i = 0; RP.t = 0;
}
RP.play = replayStart; RP.stop = replayStop; RP.clear = replayClear;

// 结算面板调用：追加「精彩回放」按钮；满足条件时 1.2s 后自动播一遍
function replayOffer() {
  const body = UI('mission-body');
  if (!body || !RP.list.length) return;
  _rpEnsure();
  const n = replayPick(RP.list, RP_PICK, RP_GAP).length;
  // 同一结算面板只放一个入口（防重复调用叠出多个按钮）
  const old = body.querySelector ? body.querySelector('.rp-btn') : null;
  if (old && old.remove) old.remove();
  // 与结算面板既有「保存/复制战绩图」同款 chip（.mhint 行内，可点）
  const row = document.createElement('div'); row.className = 'mhint rp-btn'; row.style.pointerEvents = 'auto';
  const b = document.createElement('span'); b.className = 'chip';
  b.setAttribute('role', 'button'); b.tabIndex = 0;
  b.style.cssText = 'cursor:pointer;pointer-events:auto';
  b.textContent = '▶ 精彩回放（' + n + ' 段）';
  b.addEventListener('click', () => replayStart());
  b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); replayStart(); } });
  row.appendChild(b);
  body.appendChild(row);
  let pref = true;
  try { pref = localStorage.getItem('ah64_killcam') !== '0'; } catch (e) { /* 默认开 */ }
  if (RP.allow && pref) RP.autoT = 1.2;
}

// 每帧（70-loop，killcamUpdate 之后；真实时钟）：自动开播倒计时 + 覆盖本帧相机
function replayUpdate(rawDt) {
  if (RP.autoT > 0 && !RP.on) {
    RP.autoT -= rawDt;
    if (RP.autoT <= 0) {
      const m = S._mission;
      // 仍停留在结算（未开新局）才播；相机被占用时每 0.5s 重试，最多约 6s
      if (appState.mode === 'play' && m && (m.phase === 'done' || m.phase === 'failed') && !replayStart()) {
        RP._retry = (RP._retry || 0) + 1;
        if (RP._retry < 12) RP.autoT = 0.5; else RP._retry = 0;
      } else RP._retry = 0;
    }
  }
  if (!RP.on) return;
  const m = S._mission;
  if (appState.mode !== 'play' || !m || m.phase === 'active' || m.phase === 'idle' || m.phase === 'briefing') { replayStop(); return; }
  // 战役地图 / 武器库 / 设键 / 暂停等模态接管时收起回放（v5-g2：旧实现在地图
  // 之下继续占用相机序列并隐藏 HUD，关掉地图后才看到遮幅还在播）
  if (HOST.isGameplayInputBlocked && HOST.isGameplayInputBlocked()) { replayStop(); return; }
  RP.t += rawDt;
  const s = RP.segs[RP.i];
  const far = s.dist >= RP_FAR ? 0.9 : 0;
  const cam = W.camera;
  if (RP.t < far) {
    // 射手视角：当时玩家机位后上方，长焦看向目标（20→16° 缓推）
    const k = RP.t / far;
    const dx = s.x - s.hx, dz = s.z - s.hz, l = Math.hypot(dx, dz) || 1;
    cam.position.set(s.hx - dx / l * 3, s.hy + 1.2, s.hz - dz / l * 3);
    _rpLook.set(s.x, RP.pose.gy + s.r * 0.45, s.z);
    cam.lookAt(_rpLook);
    const fv = 20 - 4 * k;
    if (Math.abs(cam.fov - fv) > 1e-3) { cam.fov = fv; cam.updateProjectionMatrix(); }
  } else {
    killcamPose(RP.pose, Math.min(1, (RP.t - far) / (RP.dur - far)));
  }
  if (RP.t >= RP.dur) {
    if (RP.i + 1 < RP.segs.length) _rpSeg(RP.i + 1);
    else replayStop();
  }
}

// Esc 跳过（手柄见文件头）：捕获阶段拦下，不让结算面板等其他 Esc 监听误触
addEventListener('keydown', e => {
  if (RP.on && (e.key === 'Escape' || e.code === 'Escape')) {
    e.preventDefault(); e.stopImmediatePropagation();
    replayStop();
  }
}, true);
