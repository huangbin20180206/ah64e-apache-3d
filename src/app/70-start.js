// ============================================================
// 70-start.js — 载入与装配：进度条 / boot 载 GLB / finish 装配子系统；文件末尾启动
// ============================================================
// 2026-10-12 自 70-app.js 拆出（纯搬移 + 帧逻辑提成具名函数，行为不变）。
// 同前缀 70-* 文件在拓扑检查里同级（互引不算反向引用），拼接顺序按文件名。

// ---------- 载入 ----------
const loadFill = UI('load-fill'), loadTxt = UI('load-txt'), loading = UI('loading');
let _startupStarted = false, _startupFadeTimer = 0;
let _startupPaintEpoch = 0;
let _startupCompileCancel = null, _startupWarmupTimer = 0;
const _STARTUP_MAIN_GLB_BYTES = Number('__MAIN_GLB_BYTES__') || 0;
function _startupModelProgress(loaded, total, expectedBytes) {
  const n = Number(loaded), t = Number(total), expected = Number(expectedBytes);
  if (!Number.isFinite(n) || n <= 0) return null;
  const denominator = Number.isFinite(t) && t > 0 ? t : expected;
  if (!Number.isFinite(denominator) || denominator <= 0) return null;
  return 0.18 + 0.62 * Math.max(0, Math.min(1, n / denominator));
}
function _yieldStartupStep(percent, label) {
  return new Promise(resolve => {
    const advance = () => {
      if (loading.dataset.error && loading.dataset.error !== _ctxError) { resolve(false); return; }
      // 丢失期间暂停装配，恢复后从当前阶段继续，避免重复创建子系统。
      if (_ctxLost) { canvas.addEventListener('webglcontextrestored', advance, { once: true }); return; }
      prog(percent, label);
      const epoch = _startupPaintEpoch;
      let frame = 0, pending = true;
      const resume = () => {
        if (!pending) return;
        pending = false;
        clearTimeout(fallback);
        cancelAnimationFrame(frame);
        if (epoch !== _startupPaintEpoch || _ctxLost) advance();
        else resolve(!loading.dataset.error);
      };
      // 前台先绘制进度再继续，后台标签页 rAF 暂停时仍能完成装配。
      const fallback = setTimeout(resume, 120);
      frame = requestAnimationFrame(() => { frame = requestAnimationFrame(resume); });
    };
    advance();
  });
}
function invalidateStartupPaint() {
  _startupPaintEpoch++;
  clearTimeout(_startupFadeTimer);
  _startupFadeTimer = 0;
  clearTimeout(_startupWarmupTimer);
  _startupWarmupTimer = 0;
  if (_startupCompileCancel) { _startupCompileCancel(); _startupCompileCancel = null; }
}
// 持有本次编译的程序引用；异步树贴图替换会 dispose 旧材质，不能再查其空属性。
function _beginStartupCompile(renderer, scene, camera, onReady) {
  const pending = new Map();
  let cancelled = false, timer = 0, failure = null;
  const remove = material => {
    const entry = pending.get(material);
    if (!entry) return;
    material.removeEventListener('dispose', entry.retire);
    pending.delete(material);
  };
  const cancel = () => {
    if (cancelled) return;
    cancelled = true;
    clearTimeout(timer); timer = 0;
    for (const material of pending.keys()) remove(material);
  };
  try {
    const materials = renderer.compile(scene, camera);
    for (const material of materials) {
      const properties = renderer.properties.get(material);
      // 透明双面材质可拥有多个变体；只在此处取快照，退休后不再读取材质属性。
      const programs = new Set(properties.programs ? properties.programs.values() : []);
      if (properties.currentProgram) programs.add(properties.currentProgram);
      if (!programs.size) throw new Error('预编译材质缺少显卡程序');
      for (const program of programs) {
        if (!program || typeof program.isReady !== 'function') throw new Error('预编译材质缺少显卡程序');
      }
      const retire = () => remove(material);
      pending.set(material, { programs, retire });
      material.addEventListener('dispose', retire);
    }
  } catch (error) { failure = error; }
  const poll = () => {
    timer = 0;
    if (cancelled) return;
    try {
      if (failure) throw failure;
      for (const [material, entry] of pending) {
        let ready = true;
        for (const program of entry.programs) {
          if (pending.get(material) !== entry) break;
          if (!program.isReady()) { ready = false; break; }
        }
        if (ready) remove(material);
      }
      if (pending.size) { timer = setTimeout(poll, 10); return; }
    } catch (error) {
      // 与原首帧补编译回退一致，同时保留诊断并终止本次轮询。
      console.warn('启动预编译回退至首帧编译：', error);
    }
    cancel();
    onReady();
  };
  // 先返回取消句柄，再允许就绪／失败回调触发 _start。
  timer = setTimeout(poll, 0);
  return cancel;
}
async function _warmupHiddenShaders(renderer, scene, camera, comp, yieldStep) {
  const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : 0;
  const hiddenCandidates = new Set();
  let compiledMaterials = 0, postPasses = 0;
  const jobs = [];
  const pushHidden = obj => {
    if (obj) hiddenCandidates.add(obj);
  };
  try {
    if (typeof W !== 'undefined' && W) {
      pushHidden(W.duneFar);
      pushHidden(W.water);
      pushHidden(W.far);
    }
    if (typeof scenery !== 'undefined' && scenery) {
      pushHidden(scenery.trees);
      pushHidden(scenery.shore);
      pushHidden(scenery.meadow);
      pushHidden(scenery.padGrass);
    }
    if (typeof rig !== 'undefined' && rig) {
      if (rig.puffs && rig.puffs[0]) pushHidden(rig.puffs[0].m);
      if (rig.shocks && rig.shocks[0]) pushHidden(rig.shocks[0].m);
      if (rig.muzzle) pushHidden(rig.muzzle);
      if (rig.hellfires && rig.hellfires[0]) pushHidden(rig.hellfires[0].g);
      if (rig.rockets && rig.rockets[0]) pushHidden(rig.rockets[0].g);
      if (rig.tracers && rig.tracers[0]) pushHidden(rig.tracers[0].m);
      if (rig._craters && rig._craters[0]) pushHidden(rig._craters[0]);
      if (rig._craterEmbers && rig._craterEmbers[0]) pushHidden(rig._craterEmbers[0]);
    }
    if (typeof weather !== 'undefined' && weather) {
      pushHidden(weather.dust);
      pushHidden(weather.rain);
    }
    if (renderer && typeof renderer.compile === 'function' && scene && camera) jobs.push({ scene, camera, main: true });
    if (comp && renderer && typeof renderer.compile === 'function') {
      for (const k of ['bright', 'blur', 'copy', 'godRays', 'dofPass', 'final']) {
        const pass = comp[k];
        if (pass && pass.scene && pass.cam) jobs.push({ scene: pass.scene, camera: pass.cam, main: false });
      }
    }
    // 每次编译之间把主线程交回浏览器，加载进度与上下文丢失事件都能及时处理。
    for (let i = 0; i < jobs.length; i++) {
      if (yieldStep && !await yieldStep(i, jobs.length)) break;
      const job = jobs[i];
      const restoreHidden = [];
      if (job.main) {
        // 只在同步 compile 调用内临时展开隐藏对象。跨帧等待期间不改场景状态，
        // 运行时切换地形、天气或特效不会被预热收尾覆盖。
        for (const obj of hiddenCandidates) {
          if (obj.visible === false) { obj.visible = true; restoreHidden.push(obj); }
        }
      }
      let compiled;
      try { compiled = renderer.compile(job.scene, job.camera); }
      finally {
        for (let j = restoreHidden.length - 1; j >= 0; j--) restoreHidden[j].visible = false;
      }
      if (job.main && compiled && typeof compiled.size === 'number') compiledMaterials += compiled.size;
      if (!job.main) postPasses++;
    }
  } catch (e) {
    console.warn('[warmup] 扩展着色器预热跳过（不影响首帧回退）：', e);
  }
  const dtMs = typeof performance !== 'undefined' && performance.now ? +(performance.now() - t0).toFixed(1) : 0;
  const info = {
    ran: true,
    compiledMaterials,
    postPasses,
    elapsedMs: dtMs,
    theaterWarmups: (typeof HOST !== 'undefined' && HOST.shaderWarmup && HOST.shaderWarmup.theaterWarmups) || 0,
  };
  if (typeof HOST !== 'undefined') HOST.shaderWarmup = info;
  return info;
}
function queueStartupPaint() {
  const epoch = _startupPaintEpoch;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (epoch === _startupPaintEpoch) finishStartupPaint();
  }));
}
function prog(p, msg) {
  // 下载、编译与双 rAF 回调都可能晚于故障到达，错误提示必须保持可见。
  if (_ctxLost || loading.dataset.error) return;
  loadFill.style.width = (clamp(p, 0, 1) * 100).toFixed(1) + '%';
  loading.setAttribute('aria-valuenow', (clamp(p, 0, 1) * 100).toFixed(0));   // Phase 2-A6：读屏进度
  if (msg) loadTxt.textContent = msg;
}
function finishStartupPaint() {
  if (!_startupStarted || _ctxLost || loading.dataset.error) return;
  prog(1, '就绪');
  clearTimeout(_startupFadeTimer);
  const epoch = _startupPaintEpoch;
  _startupFadeTimer = setTimeout(() => {
    if (epoch !== _startupPaintEpoch) return;
    _startupFadeTimer = 0;
    if (!_ctxLost && !loading.dataset.error) {
      loading.dataset.startupReady = 'true';
      loading.classList.add('done');
      // C5：首屏就绪后的空闲时段预热其余地形贴图，避免首次切换场景时同步生成造成卡顿。
      // 只在真实世界对象带 prewarmTerrains 时调度（纯测试桩 W 无此能力时不挂任何计时器）。
      if (typeof W !== 'undefined' && W && typeof W.prewarmTerrains === 'function') {
        if (typeof requestIdleCallback === 'function') requestIdleCallback(() => W.prewarmTerrains(), { timeout: 6000 });
        else setTimeout(() => W.prewarmTerrains(), 2500);
      }
    }
  }, 260);
}

function boot() {
  // file:// 模式：浏览器禁止 fetch 本地相对资源（GLB 请求必然失败）。早期脚本
  // 已给出"运行 start-demo.bat / 本地 HTTP 服务"指引，这里不再发起注定失败的
  // 请求（避免 console.error 与提示被覆盖，P15-B）。
  if (location.protocol === 'file:') return;
  prog(0.05, '构建停机坪贴图…');
  applyPreset(W, renderer, 'day');
  applyQuality(S.quality);          // washfx 尚未创建，特效档位在 finish() 里补齐
  prog(0.18, '载入机体模型…');

  const loader = new THREE.GLTFLoader();
  loader.load('assets/apache_v2.glb',
    async gltf => {
      prog(0.82, '绑定动画部件…');
      apache = new Apache().bind(gltf);
      W.scene.add(apache.root);

      // 桨盘残影：挂在主旋翼枢轴上，随枢轴一起转（残影本身靠着色器动）
      disc = makeRotorDisc(AC.rotorRadius);
      discMat = disc.material;
      // 桨盘不是黑色光盘：真实高速旋翼的明暗取决于天空与地面反射，
      // 近黑 tint 在灰天空下会读成实心黑洞。改为中性偏亮的环境色，透明度仍由
      // 70-loop 的转速曲线控制，不改变 FPV 隐藏/倒影隐藏逻辑。
      discMat.uniforms.uTint.value.setRGB(0.085, 0.10, 0.115);
      disc.userData.noRefl = true;        // 湖面倒影克隆体中隐藏（实心盘会穿帮）
      if (apache.mainRotor) apache.mainRotor.add(disc);

      countScene(apache.root);
      UI('hud-tri').textContent = fmtK(STATS.tris);
      UI('hud-mesh').textContent = String(STATS.meshes);

      prog(0.9, '准备渲染管线…');
      finish().catch(error => window.__showErr('启动装配失败：' + (error && error.message || error)));
    },
    e => {
      const p = e && _startupModelProgress(e.loaded, e.total, _STARTUP_MAIN_GLB_BYTES);
      if (p != null) prog(p, '载入机体模型…');
    },
    err => window.__showErr('GLB 载入失败：' + (err && err.message || err))
  );
}

async function finish() {
  if (!await _yieldStartupStep(0.9, '装配任务系统…')) return;
  rig = new WeaponRig(W.scene, apache);
  HOST.rig = rig;                       // Phase 1-A：47-betty 弹药告警经 HOST 取用
  rig.onToast = toast;
  targets = new TargetRange(W.scene);
  targets.onHit = updateTargetHUD;
  // 玩法批 B2：基地警报 → 播报 + 敌方反击提速一档（AA 冷却立即缩短，"捅了马蜂窝"）
  targets.onAlert = n => {
    toast(n > 0 ? `⚠ 敌方基地拉响警报：${n} 辆卡车正在疏散` : '⚠ 敌方基地拉响警报');
    targets._aaCool = Math.min(targets._aaCool, 0.6);
  };
  // 玩法批 C：城镇地图（仅 urban_strike 变体激活——loop 每帧派生 setActive）
  targets.town = new TownDistrict(W.scene, targets);
  targets.town.onCollapse = b => {
    toast('🏚 ' + b.label + '被炸塌');
    S._shake = Math.max(S._shake || 0, 0.8);
  };
  // 玩法批 D：峡谷地图（仅 canyon_run 变体激活——loop 每帧派生 setActive）
  targets.canyon = new CanyonRun(W.scene, targets);
  // trial/ez-tree 阶段 2：EZ-Tree 离线烘焙低模树的实例化植被层（峡谷 + 城镇，3 级 LOD，DRS 联动）
  if (HOST.makeTreeForest) { treeForest = HOST.makeTreeForest(W.scene); HOST.treeForest = treeForest; }
  // P3：1-1 首飞航线（航点圈/悬停区/降落标；仅 train_flight 局激活）
  course = new FlightCourse(W.scene);
  course.onStage = st => {
    const msg = ['', '航点 1 通过——飞向航点 2', '航点 2 通过——飞向最后一个航点',
      '三个航点全部通过——飞进绿色悬停区，稳住 10 秒', '悬停完成——回停机坪，按 T 降落', '降落完成'][st];
    if (msg) toast(msg);
    if (music && st < 5) music.brass();
  };
  targets.canyon.onRadarDown = (r, n) => {
    toast(n > 0 ? '📡 崖顶雷达站被摧毁（还剩 ' + n + ' 座）' : '📡 雷达网已致盲——可以拉高飞了');
    S._shake = Math.max(S._shake || 0, 0.5);
  };
  targets.canyon.onLock = () => {
    toast('⚠ 被雷达锁定——压低到崖顶以下！');
    radioSay('lock');
    if (betty) betty.warn('MISSILE LAUNCH', 4);
  };
  rig.targets = targets;
  window.__rigFx = rig;   // 靶标爆炸特效借用武器烟尘池
  washfx = new WashFX(W.scene, W);
  audio = new RotorAudio();
  HOST.audio = audio;
  HOST.tacticalVisuals = HOST.makeTacticalVisuals(W.scene);
  audio.setListener(W.camera.position, W.camera.quaternion, true);   // 空间音效随真实机位/朝向投影（标记相机 -Z 前向）
  // Phase 13-M4：动态天气（沙暴/夜雷暴）——先建 audio（雷声/风声走样本层）。
  // 构造器经 HOST 工厂取用（79 高编号不得被 70 反向引用，拓扑硬规则）
  weather = HOST.makeWeather(renderer, W, audio, S.quality);
  // Phase 13-S4：电影配乐（战斗鼓点/击毁铜管/胜利旋律/氛围垫乐）——共享音频上下文与样本
  music = HOST.makeMusic(audio);
  // Phase 13-M5：环境叙事（基地旋转雷达/防空车/探照灯/弹药堆/巡逻编队/远烟柱）
  narrative = HOST.makeNarrative(W.scene, W);
  // Phase 18：轻街机层（难度/分数/成就）——纯逻辑模块，经 HOST 工厂注册
  // （83 高编号，70 经槽位取用，拓扑同 79/80/81 先例）
  arcade = HOST.makeArcade();
  HOST.arcade = arcade;   // P18: 注册_arcade，供 16-targets 等槽位访问
  // Phase 19：敌方反击与生存（SAM/RWR/干扰弹/战损操控）——84 纯逻辑 +
  // 85 渲染薄层，经宿主工厂取用（拓扑同 79/80/81/83 先例）
  samwar = HOST.makeSamWar();
  samvis = HOST.makeSamVis(W.scene, samwar);
  // Phase 19：机务损伤与特情处置（86-damage 纯逻辑）——AA/SAM 命中经
  // _dmgApply 按方位分配到四子系统，派生量（振动/漂移/卡壳/散布/HUD 失效）
  // 逐帧下发既有通道
  damageSys = HOST.makeDamage();
  // Phase 20：可玩纵切片——A2A 敌机（87 纯逻辑 + 88 渲染薄层：敌机只做
  // 视觉镜像与武器链桥接，fx 复用 rig 爆炸/烟尘池）；资源压力（89 燃油/
  // 补给窗）；战役存档与评级（90）。全部经 HOST 工厂取用（拓扑同款）。
  enemyAir = HOST.makeEnemyAir();
  enemyVis = HOST.makeEnemyVis(W.scene, enemyAir, rig);
  rig.enemyAir = enemyVis;            // 65-weapons 5 处对空链经此桥接敌机
  // v5-drone：沙赫德-136 自杀无人机（87 纯逻辑 + 88 视觉/命中桥接，同一 enemyVis 出口）
  kamikaze = HOST.makeKamikaze ? HOST.makeKamikaze() : null;
  if (kamikaze && enemyVis.attachKamikaze) enemyVis.attachKamikaze(kamikaze);
  rig.narrative = narrative;          // Phase 21：65-weapons 命中链桥接基地设施打击层（运行时注入，拓扑安全）
  resources = HOST.makeResources();
  campaign = HOST.makeCampaign();
  progress = HOST.makeProgress();   // P2/P3：游戏模式存档 v3（星级/解锁/战役情报；兼容 v2 与 v1 迁移）
  HOST.career = HOST.makeCareer ? HOST.makeCareer() : null;   // 飞行员生涯/战区改装/战术协议（2026-12-13）
  // 空中打击目标（P4）：无人机/热气球/靶机，机炮可对空射击
  air = new AirTargets(W.scene, W);
  air.fx = rig;
  air.onToast = toast;
  rig.airTargets = air;
  // 打击反馈闭环：音效回调 + 命中标记 + 击杀确认（统一计数+信息流）
  rig.onSfx = (t, p, pos) => audio.playSfx(t, p, pos);
  audio.ear = () => W.camera.position;   // sfx3 声音距离感的"耳朵"
  // P5-G2 敌方步兵小队（27-infantry）：机炮逐弹检测 + 爆炸波及 + 击毙计分
  infantry = new Infantry(W.scene);
  infantry.range = targets; infantry.fx = rig; infantry.onToast = toast;
  infantry.onKill = (label) => {
    killFeed(label);
    if (arcade && S._mission && S._mission.phase === 'active') arcade.onKill('infantry', S._mission);
  };
  // 2026-10-18 ASSETS4 战场活物（27-life）：城镇平民（误伤扣分）+ 摩托侦察兵（计分）
  life = new BattleLife(W.scene);
  if (HOST.mergeStatics) life.mergeStatics = HOST.mergeStatics;
  life.fx = rig; life.range = targets;   // v5-g1：平民/摩托跟随战区部署偏移（27-life _syncOffset 只读）
  life.onKill = (label, key) => {
    killFeed(label);
    if (arcade && S._mission && S._mission.phase === 'active') arcade.onKill(key, S._mission);
  };
  life.onCivilian = (what) => {
    const m = S._mission;
    if (arcade && m && m.phase === 'active') { arcade.addBonus(-CIV_PENALTY); m.civKills = (m.civKills || 0) + 1; }
    toast('误伤' + (what || '平民') + '！−' + CIV_PENALTY + ' 分');
    radioSay('civ');
  };
  if (!await _yieldStartupStep(0.93, '接入飞行与战术系统…')) return;
  rig.onInfantryHit = (p) => {
    const h = infantry.bulletHit(p) || life.bulletHit(p);
    const m = S._mission;
    if (h && m && m.phase === 'active' && !m.frozen) { const hb = m.hitsBy || (m.hitsBy = { 1: 0, 2: 0, 3: 0 }); hb[1]++; m.infHits = (m.infHits || 0) + 1; }   // 步兵保留既有口径：只进分武器统计，不改命中率；爆炸波及不走此入口
    return h;
  };
  rig.onBlast = (x, y, z, t) => { scenery.blast(x, y, z, t); infantry.blast(x, y, z, t); life.blast(x, y, z, t); if (typeof chainFx !== 'undefined' && chainFx && typeof chainFx.hitTest === 'function') chainFx.hitTest({ x, y, z }, t || 1); };   // 爆炸波及远景树（31-scenery）+ 步兵 + Sprint5 连锁设施
  HOST.nvSources = { infantry, air, enemyVis, narrative };
  HOST.updateSceneLOD = camPos => {
    const p = camPos || (W && W.camera && W.camera.position);
    if (!p) return;
    if (targets && targets.updateLOD) targets.updateLOD(p);
    if (targets && targets.town && targets.town.active && targets.town.updateLOD) targets.town.updateLOD(p);
    if (HOST.theater && HOST.theater.updateLOD) HOST.theater.updateLOD(p);
    if (treeForest && treeForest.updateLOD) treeForest.updateLOD(p);
  };
  HOST.warmupScene = root => {
    if (!renderer || typeof renderer.compile !== 'function' || !W || !W.camera) return;
    const target = root || W.scene;
    setTimeout(() => {
      try {
        renderer.compile(target, W.camera);
        if (HOST.shaderWarmup) HOST.shaderWarmup.theaterWarmups = (HOST.shaderWarmup.theaterWarmups || 0) + 1;
      } catch (e) { console.warn('[warmup] 增量预编译跳过：', e); }
    }, 0);
  };
  if (!await _yieldStartupStep(0.94, '挂载机体与驾驶视角…')) return;
  // 2026-12-15：分级爆炸打击震屏 / 近爆气浪 / 极短受控顿帧（自动化与降低动态偏好自动让位）
  rig.onExplosionImpact = (x, y, z, tier) => {
    if (S.mode !== 'play' && S.mode !== 'mission' && S.mode !== 'train') return;
    if (!apache) return;
    const hp = apache.root.position;
    const d = Math.hypot(x - hp.x, y - hp.y, z - hp.z);
    const motionScale = S._reducedMotion ? 0.25 : 1;
    let shake = tier >= 3 ? 0.55 : tier >= 2 ? 0.24 : 0.08;
    if (d < 45) shake += 0.35 * (1 - d / 45) * Math.min(1.2, tier * 0.45);
    S._shake = Math.max(S._shake || 0, shake * motionScale);
    if (!S._reducedMotion && tier >= 3) {
      S._flash = Math.max(S._flash || 0, 0.22);
      const kc = HOST.killcam;
      if (kc && kc.allow && !kc.on) S._hitstop = Math.max(S._hitstop || 0, 0.045);
    }
  };
  // Sprint 4 Dual-Rumble：经 gamepad.rumble 统一出口，按事件类型分强弱频（S.padRumble 设置里可关）
  rig.onBattlefieldRumble = (strength, ms, profile) => {
    if (S.padRumble === false || !gamepad) return;
    gamepad.rumble(strength, ms, profile || null);
  };
  rig.onTreeHit = (p, d) => scenery.bulletHit(p, d);         // 机炮打树：飞叶/打断
  rig.onShot = weapon => { recordMissionShot(weapon); stopSortieCruise(); if (typeof _recoilKick === 'function') _recoilKick(weapon); if (typeof gamepad !== 'undefined' && gamepad && HOST.S && HOST.S.padRumble !== false) gamepad.rumble(weapon === 'gun' ? 0.5 : 0.8, weapon === 'gun' ? 45 : weapon === 'rk' ? 90 : 160, weapon === 'gun' ? 'gun' : weapon === 'rk' ? 'rocket' : 'hf'); };
  rig.onShotOutcome = event => HOST.weaponFeedback.outcome(event);
  rig.onEffectiveHit = power => recordMissionHit(power);
  // B6：命中确认音 80ms 限频（时间戳挂在 rig 上，随函数体切片可独立运行）；
  // 击杀确认不丢：命中音仍响但普通命中连发不叠响
  rig.onHitMark = (isKill, kind) => {
    hitMark(isKill, kind);
    const now = typeof performance !== 'undefined' && performance.now ? performance.now() : (S.time || 0) * 1000;
    if (!isKill && now - (rig._hitSfxT == null ? -1e9 : rig._hitSfxT) < 80) return;
    rig._hitSfxT = now;
    if (audio) audio.playSfx('hit', isKill ? 1.5 : 1.0);
  };
  rig.onRicochet = pos => {
    hitMark(false, 'ricochet');
    if (audio) audio.playSfx('ricochet', 1.0, pos);
    S._shake = Math.max(S._shake || 0, 0.12);
  };
  targets.onRicochet = (hit, pos, dir) => rig.ricochet(pos, dir ? { x: -dir.x, y: -dir.y, z: -dir.z } : null);
  targets.onSfx = rig.onSfx;
  targets.onHitFx = (isKill, kind) => {
    rig.onHitMark(isKill, kind);
    rig._lastHitKind = kind || (isKill ? 'kill' : 'impact');
    recordMissionHit(targets._hitPow);
  };
  function damageSystemDelta(hitDelta, deltaDmg, hitSrc) {
    return deltaDmg !== undefined && deltaDmg !== null && hitSrc !== 'collision'
      ? hitDelta * 6.5 : hitDelta;
  }

  // P8：机体受击反馈——损伤分级 toast + 受损后果（散布惩罚/武器卡壳）在此派生
  targets.onHeliHit = (dmg, hitPos, deltaDmg) => {
    const rawDelta = deltaDmg !== undefined ? deltaDmg : dmg;
    const hitSrc = targets._hitSrc || 'other';
    const cm = S._mission && S._mission._careerMods;
    const dmgMul = (hitSrc !== 'collision' && deltaDmg !== undefined && deltaDmg !== null && cm && cm.dmgTakenMul > 0)
      ? cm.dmgTakenMul : 1;
    const hitDelta = dmgMul !== 1 ? Math.round(rawDelta * dmgMul * 100) / 100 : rawDelta;
    if (dmgMul !== 1) {
      targets._heliDmg = Math.max(0, Math.round(((targets._heliDmg || 0) - rawDelta + hitDelta) * 100) / 100);
    }
    const effDmg = dmgMul !== 1 ? targets._heliDmg : dmg;
    const isHeavy = hitDelta >= 2.0 || effDmg >= 8.0;
    toast(`机体受损（Lv.${Math.min(3, Math.ceil(effDmg / 4))}）——注意规避反击`);
    const spreadMul = (cm && cm.spreadMul > 0) ? cm.spreadMul : 1;
    if (rig) {
      rig._dmgPenalty = Math.min(0.5, dmg * 0.06)   // 散布惩罚：每伤 0.06，上限 +50%
        + (damageSys ? damageSys.fx().spreadAdd : 0);   // Phase 19：武器系统散布追加（事件驱动，保 D2 断言语义）
      if (dmgMul !== 1 || spreadMul !== 1) {
        rig._dmgPenalty = (Math.min(0.5, effDmg * 0.06) + (damageSys ? damageSys.fx().spreadAdd : 0)) * spreadMul;
      }
    }
    if (audio) {
      // B6：受击改用独立音色——轻击 'flak'（低频三角波冲击+弹片撕裂）、重创
      // 'explo'+'flak' 叠加；不再占用命中确认音 'hit'（18-audio 现有音效名，零新增）。
      if (isHeavy) {
        audio.playSfx('explo', 0.55);
        audio.playSfx('flak', 1.2);
      } else {
        audio.playSfx('flak', 0.8);
      }
    }
    // 受击闪光与震屏（轻击震颤、重创剧烈震颤与红白闪光）
    S._shake = Math.max(S._shake || 0, isHeavy ? 1.25 : 0.6);
    S._flash = Math.max(S._flash || 0, isHeavy ? 0.75 : 0.4);
    if (typeof _cockpitHit === 'function') _cockpitHit(isHeavy);   // Sprint3 风挡裂纹 / 红灯频闪 / 电子干扰
    if (typeof gamepad !== 'undefined' && gamepad && HOST.S && HOST.S.padRumble !== false) gamepad.rumble(isHeavy ? 1.0 : 0.6, isHeavy ? 220 : 110, 'hit');   // Sprint4 Dual-Rumble：中弹强低频
    if (isHeavy && betty) betty.warn('WARNING', 2);
    // P5-G1 受击反馈：红色暗角 + 来向弧标 + 火花（来向优先用真实发射阵位反推）
    _hitFeedback(targets._lastHitFrom || hitPos, isHeavy);
    if (S._mission && !S._mission.done) S._mission.hitsTaken = (S._mission.hitsTaken || 0) + 1;   // P5-G4 战报：中弹次数
    // 死因分析：记录来源/增量/时钟方位（来源标签由各伤害入口写入，消费即清）
    _dmgLogPush(hitSrc, hitDelta, targets._lastHitFrom || hitPos);
    targets._hitSrc = null;
    targets._lastHitFrom = null;
    // Phase 19：命中方位 → 四子系统确定性分配（传入原始增量，86-damage 内部统一乘 _dmgMul，防双重缩放）
    const sysDelta = damageSystemDelta(rawDelta, deltaDmg, hitSrc);
    _dmgApply(sysDelta, hitPos ? hitPos.x : null, hitPos ? hitPos.y : null, hitPos ? hitPos.z : null);
  };
  // 敌方防空高炮近失弹呼啸与微震
  targets.onFlyby = (pos) => {
    if (audio) { audio.playSfx('flyby', 1.0, pos); audio.playSfx('doppler', 0.7, pos); }
    S._shake = Math.max(S._shake || 0, 0.28);
  };
  // 高炮高空 Flak 空爆
  targets.onFlak = (pos) => {
    if (audio) audio.playSfx('flak', 0.85, pos);
    if (rig) rig._puff(pos.x, pos.y, pos.z, { color: 0x242424, s0: 0.8, s1: 2.6, life: 0.9, base: 0.75 });
  };
  // 步兵掩体 RPG / 便携防空发射
  targets.onRpg = (pos) => {
    if (audio) audio.playSfx('rpg', 1.1, pos);
    toast('⚠ 警报：地面便携导弹/RPG 升空！大机动或按 J 投放热焰弹！');
    if (betty) betty.warn('WARNING', 2);
  };
  targets.onRpgSmoke = (x, y, z) => {
    if (rig) rig._puff(x, y, z, { color: 0xd8d8d8, s0: 0.22, s1: 0.95, life: 0.65, base: 0.6 });
  };
  targets.onRpgExplode = (pos) => {
    if (rig) rig.explosion(pos.x, pos.y, pos.z, 2);
  };

  // 沙赫德自杀无人机的预警/俯冲/起爆已迁到 87 KamikazeModule（70-combat _tickKamikaze 消费），
  // 训练靶机（26）不再承担自杀攻击；旧 onNotice/onRam 接线随死代码一并移除（v5-drone）。
  // B7：击落空中目标不再一律 0.55s 慢动作——仅"制空作战最后一击"（达到 AIRSUP_KILLS）
  // 给 0.55s 收尾慢动作；普通击落降至 0.15s 轻慢动作（与仿制空"最终一击"口径一致）。
  air.onKill = (label, type, t) => { if (typeof replayRecord === 'function' && t) replayRecord(t, { streak: 1, air: true, w: 0 }); _kills++; const m = S._mission; const airFinal = !!(m && m.variant === 'air_superiority' && (m._airKills || 0) >= AIRSUP_KILLS); S._slowmo = airFinal ? 0.55 : 0.15; S._flash = 0.5; S._shake = 1.0; killFeed(label); updateTargetHUD(null); radioSay('air'); if (arcade && m && m.phase === 'active') { arcade.onKill(type, m); } };
  // 机体夜间指示灯（航行灯/信标/频闪）：先建灯再绑倒影，灯珠才能进镜像
  nlights = new NightLights(apache);
  nlights.syncEnv(S.env);
  // P5-A(C)：机体环境反射强度按当前环境预设初始化（boot 的 applyPreset 时
  // apache 尚未建成触达不到；此后切换由 setEnv 事件驱动）
  apache.setEnvIntensity(ENV_PRESETS[S.env]);
  // 湖面倒影（P3-⑦）：镜像克隆整机，仅湖面场地启用
  refl = new WaterReflection(W.scene, WATER_Y);
  // PERF-AUDIT C1：夜航灯组/搜索灯/仪表光斑必须进动态名单——24-navlights
  // 的 bindMirror 靠 _pairs 找灯珠镜像恢复自发光材质，静态烘焙会吞掉它们
  refl.bind(apache, nlights ? [nlights.g, nlights.search, nlights.dash] : null);
  nlights.bindMirror(refl);              // 灯珠镜像恢复自发光（夜水倒影可见闪烁）
  // 批 E：机体阴影代理（静态 mesh 合并投影；须在 refl.bind 深拷贝之后）
  apache.buildShadowProxy(nlights ? [nlights.g, nlights.search, nlights.dash] : null);
  refl.syncLighting(ENV_PRESETS[S.env]);
  // 特效密度按当前画质档位补齐（washfx 在 boot 的 applyQuality 之后才存在）
  washfx.setQualityEffects(qualityPreset(S.quality).effects);
  // 第一人称驾驶 + 瞄准（悬停时按 C 进入）
  fp = new FPView({ apache, W, orbit, canvas, rig, targets, airTargets: air, enemyAir: enemyVis, narrative: () => narrative });
  fp.onSfx = t => audio.playSfx(t);
  HOST.fp = fp;                       // Phase 14-A：FPV 实例注册（01-host modeState 取用）
  battlefield = HOST.makeBattlefield();
  nightVision = HOST.makeNightVision();
  gamepad = HOST.makeGamepad();
  // Sprint 5：环境可破坏与战术连锁（供电站/油库/桥梁），与靶场基地同源坐标
  chainFx = typeof HOST.makeChain === 'function' ? HOST.makeChain({ baseCenter: BASE_C, offset: S._mission && S._mission.deployment ? S._mission.deployment.offset : null }) : null;
  HOST.chain = chainFx;
  HOST.keyBindings = HOST.makeKeyBindings();
  HOST.battlefield = battlefield; HOST.nightVision = nightVision; HOST.gamepad = gamepad;
  // 浏览器自动播放策略：首次任意手势后启动音频上下文。
  // 两个入口都要在成功后摘掉——旧实现只摘了 pointerdown，keydown 会一直挂着，
  // 之后每次按键都白跑一次 ensureStarted + setMedium（驾驶时按键极密集）。
  const audioKick = () => {
    audio.ensureStarted();
    audio.setMedium(W.terrainKey === 'pad' ? 'dust' : W.terrainKey === 'grass' ? 'grass'
      : W.terrainKey === 'water' ? 'spray' : 'sand');
    // Phase 13-S4：配乐随音频上下文启动（幂等），默认展示氛围垫乐
    if (music) { music.start(); if (music.mode === 'idle') music.setMode('ambient'); }
    // 最终闭环修复（挂起恢复）：仅确认上下文 running 后才移除重量级首次启动
    // 监听器；并永久保留轻量恢复路径（resumeKick 只做 resume，不重建节点——
    // 浏览器切后台/设备切换致 suspended/interrupted 后，手势即可恢复）
    if (audio.ctx && audio.ctx.state === 'running') {
      removeEventListener('pointerdown', audioKick);
      removeEventListener('keydown', audioKick);
      const resumeKick = () => audio.ensureStarted();   // ctx 已有：running 时零开销
      addEventListener('pointerdown', resumeKick);
      addEventListener('keydown', resumeKick);
    }
  };
  buildViewBar();
  HOST.bindUI();   // Phase 1-A：经宿主调用（72-uibind 注册，消除反向引用）
  // 先注册驾驶键路由，避免首次音频初始化耗尽指针锁定所需的用户激活。
  addEventListener('pointerdown', audioKick);
  addEventListener('keydown', audioKick);
  appModeInit();   // P1：主菜单 / 展示 / 游戏（须在 bindUI 之后：依赖 HOST.setPlayMode）
  // P10：重点部件细节件（受控低模增量）。低压档下 setQuality(<1) 不加载；
  // 异步加载失败自动回退（fallback 报告），不影响场景。
  dp = new DetailParts(apache);
  dp.setQuality(S.quality);
  rescue = new Rescue(W.scene);
  rescue.onToast = toast;
  rescue.setTerrain(W.terrainKey);
  orbit.flyTo(VIEWS[0], 0.01);
  // roundA2（2026-10-23）：第一帧之前先把场景里看得见的材质"预编译"成显卡程序。
  // 以前第一帧当场编译，整页卡住十几秒（软渲染实测 15 秒）且画面已露出，看着像死机；
  // 现在编译期间加载条停在"准备画面…"，支持并行编译的显卡（多数 Windows 版 Chrome/Edge）
  // 会在后台编译、页面不卡。
  //
  // three r160 的 compileAsync 在定时器里重读材质 currentProgram；图集异步替换
  // 并释放旧树材质后会读到空属性。应用层持有程序并监听材质退休，统一管理轮询。
  // 保留 3 秒探测／12 秒硬兜底：到期转首帧补编译，同时清理旧轮询和监听器。
  if (!await _yieldStartupStep(0.95, '预热渲染管线…')) return;
  let _go = false;
  let _probeTimer = 0, _hardTimer = 0;   // 先声明再被 _start 引用（避免 TDZ）
  const _start = () => {
    if (_go) return; _go = true;
    clearTimeout(_probeTimer);
    clearTimeout(_hardTimer);
    if (_startupCompileCancel) { _startupCompileCancel(); _startupCompileCancel = null; }
    _startupStarted = true;
    requestAnimationFrame(loop);
    // 第一帧画完（可能还要补编译、上传贴图）后才写"就绪"并淡出加载层，免得停在"就绪"却半天不动
    queueStartupPaint();
  };
  _hardTimer = setTimeout(_start, 12000);   // 硬兜底：无论如何都要开画
  _probeTimer = setTimeout(_start, 3000);   // 软探测：编译迟迟不就绪就别干等
  // 让浏览器先绘制 95% 与“预热渲染管线…”状态，再开始可能阻塞的着色器预热。
  _startupWarmupTimer = setTimeout(async () => {
    _startupWarmupTimer = 0;
    if (_go || _ctxLost || loading.dataset.error) return;
    if (typeof _warmupHiddenShaders === 'function' && typeof HOST !== 'undefined' && HOST.composer) {
      try {
        await _warmupHiddenShaders(renderer, W.scene, W.camera, HOST.composer,
          async (index, total) => !_go && await _yieldStartupStep(
            0.95 + 0.035 * index / Math.max(1, total),
            '预热渲染管线… ' + (index + 1) + '/' + total));
      } catch (error) { console.warn('启动着色器预热回退至首帧编译：', error); }
    }
    if (_go || _ctxLost || loading.dataset.error) return;
    try {
      _startupCompileCancel = _beginStartupCompile(renderer, W.scene, W.camera, _start);
    } catch (error) { console.warn('启动预编译回退至首帧编译：', error); _start(); }
  }, 0);
}

// ---------- UI 绑定 ----------

// bindUI 及全部事件绑定见 72-uibind.js（P0 拆分）

// 启动必须位于全部 70-* 文件之后（拼接顺序按文件名，70-start.js 为该组最后一个）：
// boot() 同步段会调 applyQuality 等，要求 70-* 顶层 const 均已初始化。
boot();
