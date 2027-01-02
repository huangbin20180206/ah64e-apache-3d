// ============================================================
// 70-app.js — 入口核心：渲染器 / 世界 / 状态源 S / 子系统槽 / 靶场 HUD / 画质
// ============================================================
// 2026-10-12 拆分：载入装配 → 70-start.js；帧循环 → 70-loop.js；任务系统 →
// 70-mission.js；作战子系统帧逻辑 → 70-combat.js；HUD/后处理帧逻辑 → 70-hud.js；
// 部件标签 → 70-labels.js；机位/截图 → 70-camera.js。boot() 在 70-start.js 末尾调用。

// UI / toast 已前移至 01-host.js（Phase 1-A：宿主层，低编号模块正向引用）
const canvas = UI('gl');

const renderer = new THREE.WebGLRenderer({
  canvas, antialias: false, alpha: false, stencil: false,
  powerPreference: 'high-performance', preserveDrawingBuffer: false,
});
// 后处理链末端手动做 sRGB 编码，渲染器这里保持线性输出，避免转换两次
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setClearColor(0x07090c, 1);

// WebGL 上下文丢失（切换显卡/驱动重置/长时间后台）默认表现是画面永久冻结、
// 控制台一句警告——用户只看到"卡死"。这里显式接住：阻止默认行为让浏览器
// 有机会恢复。旧目标在丢失事件中释放，避免恢复后用新上下文删除旧句柄。
let _ctxLost = false;
const _ctxError = '显卡上下文丢失，正在尝试恢复（若长时间无响应请刷新页面）';
let _ctxTitle = '';
canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault();
  _ctxLost = true;
  if (typeof W !== 'undefined') W?.releaseContextTargets?.();
  if (typeof composer !== 'undefined') composer?.releaseContextTargets?.();
  // 撤销旧淡出并废弃旧帧回调，每次恢复都只接受本次恢复后的两帧。
  invalidateStartupPaint();
  // 保留先前独立故障；只有自己写出的恢复提示才能在恢复事件中清除。
  const l = UI('loading');
  if (l && !l.dataset.error) {
    _ctxTitle = document.title;
    window.__showErr(_ctxError, true);
  }
}, false);
canvas.addEventListener('webglcontextrestored', () => {
  _ctxLost = false;
  // 丢失期间也可能完成装配并排入首帧；恢复边界必须再次废弃这些回调。
  invalidateStartupPaint();
  if (typeof W !== 'undefined' && W && W.bakeEnv) W.bakeEnv();
  if (typeof composer !== 'undefined' && composer && composer.rebuildOnContextRestore) composer.rebuildOnContextRestore();
  resize();
  const l = UI('loading');
  if (!l || l.dataset.error !== _ctxError) return;
  delete l.dataset.error;
  const t = UI('load-txt');
  if (t) {
    t.style.color = '';
    t.textContent = '恢复画面…';
    t.removeAttribute('role');
    t.setAttribute('aria-live', 'polite');
  }
  document.title = _ctxTitle;
  const reload = UI('load-reload');
  if (reload) reload.remove();
  // 装配尚未完成时保留加载层；已经排首帧时等恢复后的真实帧再淡出。
  if (_startupStarted) queueStartupPaint();
}, false);

const W = buildWorld(renderer);
// 飞行、近地气动和弹道共享当前地面；峡谷隐藏沙丘后由自身地形接管。
HOST.groundHeightAt = (x, z) => {
  const cy = targets && targets.canyon;
  const base = W.groundHeightAt(x, z);
  const theater = HOST.theater ? HOST.theater.groundHeightAt(x, z) : 0;
  return Math.max(base, theater, cy && cy.active ? cy.heightAt(x, z) : 0);
};
const scenery = buildWorldScenery(W);   // P4c 远山/树线/湖岸/停机坪设施（31-scenery）
HOST.theater = HOST.makeTheater(W);
const composer = new Composer(renderer, W);
const orbit = new Orbit(W.camera, canvas);
const airflow = new AirflowModel({ intensity: 0 });   // 展示/训练零影响，实战任务按场景开启
const _afWind = { x: 0, y: 0, z: 0, gust: 0 };
const _afOpt = { bx: 0, bz: 0 };

// WP4-C6：触屏/粗指针设备默认用低画质档（减半像素与特效），桌面默认保持正常档。
const _startQuality = (typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches) ? 0.75 : 1;
const S = {
  quality: _startQuality,
  running: false,      // 旋翼开关
  spin: 0,             // 0..1 转速比
  angle: 0,            // 主旋翼累积角
  tailAngle: 0,
  radarPhase: 0,
  disc: true, vib: true, scan: true,
  labels: false,
  env: 'day', scheme: 'lowvis',
  time: 0, view: 0,
  _fa: 0, _ft: 0, _rpmShown: -1,
  _slow: 0, _qManual: false, _qAuto: false, _qCool: 0, _qAutoOff: false, _drsScale: 1,   // 自动降档 / DRS 缩放 [0.65..1]
  _alt: 0, _ga: -1, _ha: -1, _rk: -1, _fs: '', _guide: 0, _autoTO: false,   // 首访引导步骤（0=关）
  _slowmo: 0, _hitstop: 0, _flash: 0, _shake: 0,   // 电影镜头包 S3：击毁慢动作/受控顿帧/白闪/震屏
  flightAssist: false,         // 2026-12-15：稳飞辅助开关（默认关闭保持标准拟真手感）
  arcadeFly: false,            // Sprint 4：街机快飞（热机一键起飞 + 准星智能吸附；默认关闭，持久化 ah64_arcade_fly）
  padRumble: true,             // Sprint 4：手柄 Dual-Rumble 总开关（设置里可关）
  gyroAim: false,              // Sprint 4：陀螺仪微调瞄准（仅用户显式授权后为 true）
  weaponSel: 'gun',            // Sprint 4：径向轮盘选中的主武器（gun|rk|hf；默认 gun，与原左键机炮语义一致）
  _train: 0, _trainFp: false, _trainOrbit: false, _trainRescue: false, _trainGun0: 0,
  // Phase 11 训练引导步骤（1..5，0=关）：与首访引导 S._guide 同属 S 状态源但互不混用
  // （首访任意模式触发，训练仅 train 模式触发）；判定复用 __dbg 既有状态源，
  // 不另起独立步骤管理器。_trainFp/_trainOrbit/_trainRescue 为"进入过"的一次性标记，
  // _trainGun0 是第 ④ 步弹药基准快照（该步进入时记录，弹药减少即算开过火）。
  mode: 'show',                // P6：展示|训练|任务（show=自由演示零污染；train=提示条；mission=统一任务）
  weather: 'none',             // Phase 13-M4：天气 none|sand（沙暴）|storm（夜雷暴）——chip 驱动
  _swSeen: 0,                  // Phase 19：已播报的 SAM 发射计数（增量跟踪）
  _pen: { speedMul: 1, yawMul: 1 },   // Phase 19：操控惩罚合成（持久对象逐帧写值，零分配；SAM 表 × 机务 respMul）
  _dmgFx: null,                // Phase 19：机务派生量引用（86-damage fx() 复用对象）
};

// Phase 1-A：宿主注册（01-host.js）——低编号消费者（30-world / 45-flight /
// 46-fpview / 47-betty）经 HOST 取用，不再依赖"恰好此处先声明了同名 const"
HOST.renderer = renderer; HOST.orbit = orbit; HOST.S = S; HOST.composer = composer;

let apache = null, disc = null, discMat = null, shotPending = false, rig = null, targets = null, washfx = null, audio = null, refl = null, air = null, nlights = null, fp = null, rescue = null, dp = null, weather = null, music = null, narrative = null, arcade = null, samwar = null, samvis = null, damageSys = null, enemyAir = null, enemyVis = null, kamikaze = null, resources = null, campaign = null, progress = null, course = null, infantry = null, life = null, treeForest = null;
let battlefield = null, nightVision = null, gamepad = null, chainFx = null, tactFx = null;

// 靶场 HUD：存活/击毁计数
let _kills = 0;
// 玩法批 B3：多杀播报——2.2s 窗口内连续击毁累计（真实时钟：慢动作期间的
// 连锁殉爆不会因为模拟变慢而被拆成两段）
let _streak = 0, _streakAt = -1e9;
const STREAK_NAMES = ['', '', '双杀', '三杀', '四杀', '暴风扫荡'];
function updateTargetHUD(hit) {
  if (hit) {
    _kills++;
    const now = performance.now();
    _streak = (now - _streakAt < 2200) ? _streak + 1 : 1;
    _streakAt = now;
    // 电影镜头包 S3：击毁慢动作 + 白闪 + 震屏（连续击毁不叠加，取峰值语义）
    S._slowmo = 0.55; S._flash = 0.5; S._shake = 1.0;
    // B3 终结镜头：任务局清掉最后一个地面目标 → 慢动作拉长到 1.3s、震屏加重
    const _final = !!(targets && targets.aliveCount === 0 && S._mission && S._mission.phase === 'active');
    if (_final) {
      S._slowmo = 1.3; S._flash = 0.7; S._shake = 1.4;
    }
    // E1 击毁特写：切侧面低机位慢镜头（条件/频率见 70-killcam.js）
    killcamTry(hit, _final);
    // v4 结算精彩回放：记一条轻量快照（仅 active 任务局；上限/评分见 70-replay.js）
    if (typeof replayRecord === 'function') replayRecord(hit, { streak: _streak, final: _final, w: targets ? targets._hitPow : 0 });
    if (!_final) radioSay(_streak >= 2 ? 'multi' : 'kill');   // E2 无线电（最后一个由任务完成台词接）
    toast(`已击毁：${hit.label}（第 ${_kills} 个）`);
    killFeed(hit.label, hit._chain);
    if (_streak >= 2) streakBanner(STREAK_NAMES[Math.min(_streak, STREAK_NAMES.length - 1)]);
    // Phase 13-S4：击毁铜管 cue（战斗配乐的打击反馈）
    if (music) music.brass();
    // Phase 18：击毁计分（类型基础分 × 难度系数 × 连击系数；仅进行中任务局计入，
    // done/frozen 后的击毁不计——旧局已结算，下局 startMission 清零重计）
    if (arcade && S._mission && S._mission.phase === 'active') { arcade.onKill(hit.type, S._mission); }
  }
  if (!targets) return;
  UI('v-targets').textContent = String(targets.aliveCount);
  UI('v-kills').textContent = String(_kills);
  UI('chk-targets').nextSibling.textContent = `显示攻击靶标 ×${targets.totalCount}`;
}
HOST.refreshTargetHud = () => updateTargetHUD(null);   // v8-g3：供 70-loop 设施击毁刷新计数

// 击杀信息流：右侧滑入条目，3s 后淡出移除（FPV/环绕模式都可见）
function killFeed(label, chain = false) {
  const box = UI('killfeed');
  if (!box) return;
  const el = document.createElement('div');
  el.className = chain ? 'kf kf-chain' : 'kf';
  el.textContent = (chain ? '✹ 连锁殉爆 ' : '✓ 已击毁 ') + label;
  box.prepend(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    el.classList.add('out');
    setTimeout(() => el.remove(), 400);
  }, 3000);
  while (box.children.length > 4) box.lastChild.remove();   // 最多保留 4 条
}

// B3 多杀横幅：屏幕上方居中弹出（1.4s 后淡出；连续触发重启动画，不堆叠）
function streakBanner(text) {
  const el = UI('streak');
  if (!el) return;
  el.textContent = text;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  clearTimeout(streakBanner._t);
  streakBanner._t = setTimeout(() => el.classList.remove('show'), 1400);
}

// 有效命中为白色/红色叉号；跳弹用六条放射火花线，穿透用短竖线，形状不只靠颜色。
function hitMark(isKill = false, kind = '') {
  if (typeof isKill === 'string') { kind = isKill; isKill = false; }
  const cls = kind === 'ricochet' ? 'ricochet' : kind === 'penetration' ? 'penetration' : isKill ? 'kill' : 'hit';
  const hm = UI('hud-hitmarker');
  if (hm) {
    // 跳弹只需补齐到 6 根辐射火花，额外节点通过 .ric-extra 仅在 ricochet 态显示，不污染普通叉号。
    if (kind === 'ricochet' && !hm._ricLines) {
      while (hm.querySelectorAll('i').length < 6) {
        const extra = document.createElement('i');
        extra.className = 'ric-extra';
        hm.appendChild(extra);
      }
      hm._ricLines = true;
    }
    if (hm._raf) cancelAnimationFrame(hm._raf);
    hm.style.animation = 'none';
    hm.className = cls;
    hm._raf = requestAnimationFrame(() => {
      hm._raf = 0;
      if (hm.className === cls) hm.style.animation = '';
    });
  }
  const r = UI('fp-reticle');
  if (r) {
    r.classList.remove('hit', 'kill', 'ricochet', 'penetration');
    r.classList.add(cls);
    clearTimeout(hitMark._t);
    hitMark._t = setTimeout(() => r.classList.remove('hit', 'kill', 'ricochet', 'penetration'), isKill ? 260 : 180);
  }
}

function resize() {
  const w = innerWidth, h = innerHeight;
  // 画质档位统一走 QUALITY_PRESETS.scale：低档位不只是降分辨率，
  // 还要同步降 bloom 级数与特效粒子上限，否则"性能档"只减了像素、
  // CPU 侧粒子更新和 draw call 一点没省（这是旧实现的空档）。
  const rawDrs = Number.isFinite(S._drsScale) ? S._drsScale : 1;
  const drsScale = Math.max(0.65, Math.min(1, rawDrs));
  // WP4-C1：先把「设备 DPR × 画质档倍率」钳到 2 再叠 DRS，避免 DPR=2 屏上高档再乘 1.5
  // 变成 3× 像素（9 倍开销）；DRS 在钳制之后仍能继续降分辨率。
  const dpr = Math.min(2, Math.min(devicePixelRatio || 1, 2) * qualityPreset(S.quality).scale) * drsScale;
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  W.camera.aspect = w / h;
  // polish3c：竖屏（宽<高）时相机只按竖向视角取景，左右太窄——直升机被切掉一半。
  // 竖屏把镜头拉广，让横向看到的范围约等于方屏（横屏/桌面 zoom 恒为 1，不受影响）
  W.camera.zoom = w < h ? Math.max(0.4, w / h) : 1;
  W.camera.updateProjectionMatrix();
  composer.setSize(Math.max(1, Math.floor(w * dpr)), Math.max(1, Math.floor(h * dpr)));
}
addEventListener('resize', resize);
HOST.resize = resize;

// 画质档位唯一入口：分辨率 + bloom 级数 + 特效密度三处联动。
// UI 下拉、启动初始化、以及未来的自动降档都必须走这里。
function applyQuality(q) {
  S.quality = q;
  // WP4-C2：不清 S._drsScale，避免自动降档↔DRS 振荡；DRS 仅在显式 reset 时归 1
  if (S._qSync) S._qSync();
  const P = qualityPreset(q);
  // 先让 setQuality 原子重建档位专属目标，再按新尺寸分配。若先 resize，
  // WebGLRenderTarget.setSize 会释放旧对象，随后 setQuality 再次 dispose，
  // 造成重复释放并让资源审计误判泄漏。
  composer.setQuality(q);
  resize();
  if (washfx) washfx.setQualityEffects(P.effects);
  if (weather) weather.setQuality(q);
  // P0-② 阴影/2-Split CSM/倒影/各向异性按质量档统一下发
  if (W.setShadowQuality) W.setShadowQuality(P.shadow, P.shadowRadius, P.csm, P.shadowFar);
  if (refl) refl.setUpdateRate(P.reflect);
  // 审核 2026-10-25 修复 P1-3：aniso 此前是死配置（定义了但全库无消费，各贴图硬编码 8）。
  // 现在真正下发到场景各贴图；W.scene 未就绪时静默跳过（finish 阶段会再走一次 applyQuality）。
  if (W && W.scene) applySceneAniso(renderer, W.scene, P.aniso);
  // P10：重点部件细节件跟随质量档（低档加载路径降级——不加载；切档联动显隐）
  if (dp) dp.setQuality(q);
  return P;
}
