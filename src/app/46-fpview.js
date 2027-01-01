// ============================================================
// 46-fpview.js — 第一人称座舱视角 + 方向控制
// ============================================================
// 体验者从副驾驶/射手位驾驶直升机打击目标：
//   C 键进出（须先起飞至悬停）；鼠标 = 机头姿态（指针锁定，所见即所瞄，
//   十字线即机炮方向）；W/S 前进后退、A/D 转向、R/F 升降；
//   左键机炮 / 右键火箭（70-app 里接扳机），F 地狱火沿用原键。
// 与 FLY 状态机的关系：FP 只在 hover 态接管——直接改写 FLY.alt / FLY.yaw /
// FLY.pitch / FLY.roll，loop() 原有的姿态写法不变（新增 yaw/roll 两个通道，
// 非 FP 时恒为 0，观感零变化）。降落(T)自动退出 FP。
// 机炮/火箭/地狱火全部沿用 65-weapons 现有逻辑（机头朝向即弹道基准，
// 炮塔自动追踪辅助保留——体验者只需把十字线放到目标附近即可命中）。
// ============================================================

// 键位状态表（FP 移动输入用；仅记录，不拦截——FP 激活时 70-app 会
// 屏蔽 W/R 等键在环绕模式下的旧功能，防止误触线框/自动旋转）
HOST.flightInput = HOST.makeHeldInputs(['w', 's', 'a', 'd', 'z', 'e', 'r', 'q',
  'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'g', 'x']);
const keys = HOST.flightInput.state;
const FP_KEY_ACTIONS = { forward: 'w', backward: 's', turnLeft: 'a', turnRight: 'd',
  strafeLeft: 'z', strafeRight: 'e', climb: 'r', descend: 'q' };
function fpKeyForEvent(e) {
  if (HOST.keyBindings && HOST.keyBindings.isCapturing()) return null;
  const action = HOST.keyBindings && HOST.keyBindings.actionForCode(e.code);
  if (action) return FP_KEY_ACTIONS[action] || null;
  if (HOST.keyBindings && HOST.keyBindings.isInterceptedCode(e.code)) return null;
  return e.key ? e.key.toLowerCase() : null;
}
HOST.clearFPKeys = () => HOST.flightInput.clear();
HOST.isGameplayInputBlocked = () => !!((HOST.S && HOST.S.armoryOpen)
  || (HOST.uiSession && HOST.uiSession.paused)
  || (HOST.appMode && HOST.appMode.mode === 'menu')
  || (HOST.appMode && HOST.appMode.mapOpen)
  || (HOST.keyBindings && HOST.keyBindings.isCapturing()));
HOST.isKeyboardInputBlocked = e => !!(e.isComposing || e.ctrlKey || e.altKey || e.metaKey
  || HOST.isGameplayInputBlocked()
  || (e.target && (e.target.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName))));
addEventListener('keydown', e => {
  if (HOST.isKeyboardInputBlocked(e)) return;
  const k = fpKeyForEvent(e); if (k) HOST.flightInput.set('keyboard', k, true);
});
addEventListener('keyup', e => { const k = fpKeyForEvent(e); if (k) HOST.flightInput.set('keyboard', k, false); });
addEventListener('blur', () => HOST.clearFPKeys());
// P14-A(R3)：切后台/隐藏页签时若只有 visibilitychange 而未触发 blur（移动端
// 常见——应用切后台不派发窗口 blur），按键残留会在回前台后让 FPV 自加速。
// 与 blur 同语义：文档隐藏时清空 keys 表（刹车语义，避免"幽灵输入"）。
document.addEventListener('visibilitychange', () => {
  if (document.hidden) HOST.clearFPKeys();
});

// 最短角差：把目标角与当前角折到 (-π, π]，避免绕远路转向
function shortestAngle(cur, target) {
  let d = (target - cur) % (PI * 2);
  if (d > PI) d -= PI * 2;
  if (d < -PI) d += PI * 2;
  return d;
}

// 进入 FPV 时敌方基地相对机头的方位文案（rightC/fwd 为基地方向在机体右向/前向的投影）。
// v6-g2：夹角 90°~155° 旧文案仍写"右/左前方"，实为后方，玩家会转错方向。
function fpBaseBearingText(rightC, fwd) {
  const deg = Math.round(Math.abs(Math.atan2(rightC, fwd)) * 180 / Math.PI);
  if (deg < 25) return '正前方';
  if (deg > 155) return '正后方（掉头）';
  const side = rightC > 0 ? '右' : '左';
  return `${side}${deg <= 90 ? '前' : '后'}方 ${deg}°`;
}

// v8-g2：FPV 弹药面板的低弹基数。任务激活后 70-mission 写入本局出动量 gun0/rk0/hf0
//（已含准备型挂载、受限弹药减半、无制导加挂）；无任务或尚未激活时回落满载。写入 out，零分配。
function fpAmmoBase(m, out) {
  const ok = m && Number.isFinite(m.gun0);
  out.gun = ok ? Math.max(0, m.gun0) : 1200;
  out.rk = ok && Number.isFinite(m.rk0) ? Math.max(0, m.rk0) : 38;
  out.hf = ok && Number.isFinite(m.hf0) ? Math.max(0, m.hf0) : 8;
  return out;
}
// 低于基数 20% 标红；基数为 0（本局未挂载该武器）不标红
function fpAmmoLowColor(v, full) {
  return full > 0 && v < full * 0.2 ? 'var(--warn)' : '';
}

function fpHeadingTapeLayout(w, h, navRect) {
  const cx = w * 0.5;
  let tapeW = Math.min(340, w * 0.42);
  let tapeY = 74;
  if (navRect && navRect.width > 0 && navRect.height > 0 && h < 500) {
    const overlaps = cx - tapeW * 0.5 < navRect.right
      && cx + tapeW * 0.5 > navRect.left
      && tapeY - 36 < navRect.bottom && tapeY + 10 > navRect.top;
    if (overlaps) {
      const sideGap = navRect.left >= cx ? (navRect.left - cx - 8) * 2
        : navRect.right <= cx ? (cx - navRect.right - 8) * 2 : 0;
      if (sideGap > 0) tapeW = Math.min(tapeW, sideGap);
      else tapeY = navRect.top >= 84 ? navRect.top - 48 : navRect.bottom + 46;
    }
  }
  return { tapeW, tapeY };
}

class FPView {
  // v6-g2：帧率无关的指数收敛系数。rate 沿用旧 Math.min(1, dt*rate) 的每秒速率：
  // 60fps 时与旧式等价（1-(1-rate/60)^1 = rate/60），其他帧率按同一指数衰减，
  // 不再出现"帧率越低响应越冲"（20fps 时旧式比指数等效多约 13%）。
  _dk(rate, dt) {
    if (!(dt > 0)) return 0;
    return 1 - Math.pow(Math.max(0, 1 - rate / 60), dt * 60);
  }

  constructor(opts) {
    this.apache = opts.apache; this.W = opts.W; this.orbit = opts.orbit;
    this.canvas = opts.canvas;
    this.rig = opts.rig;                  // 弹药面板读数 + 机炮锥辅助
    this.targets = opts.targets;          // 地面靶标（锁定框来源）
    this.airTargets = opts.airTargets;    // 空中目标（锁定框来源）
    this.enemyAir = opts.enemyAir || null;   // Phase 20-A：A2A 敌机（锁定框候选）
    this.narrative = opts.narrative || null; // 环境察打巡逻机（锁定框候选）
    this.active = false; this.locked = false;
    // 鼠标灵敏度（rad/px，用户反馈：原 0.0022 过慢难以追踪目标——默认提高
    // 到 0.004，面板滑块可 0.5x~2x 调节，enter 时按 S.fpSens 应用）
    this.sens = 0.004;
    // 视线角（鼠标累积）与机体姿态（缓追视线）
    this.vYaw = 0; this.vPitch = 0;
    this.spd = 0; this.vy = 0; this.vSide = 0;            // 前向速度 / 垂直速度
    this.SPD_MAX = 16; this.SPD_REV = 6;  // u/s（1u≈2m）
    this.eye = new THREE.Vector3();       // 眼位（root 局部坐标）
    this._hide = [];                      // FP 时隐藏的座舱网格
    this._v = new THREE.Vector3();        // 投影复用
    // 每帧相机姿态计算用的暂存向量（逐帧 new Vector3 会给 GC 添无谓压力）
    this._eyeW = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._look = new THREE.Vector3();
    this._nose = new THREE.Vector3();
    this._lockTo = new THREE.Vector3();
    this.aimDir = new THREE.Vector3(0, 0, 1);
    this.lockedTarget = null;
    this.lockProg = 0;
    this._manualLock = null;
    this._ihadssCtx = null;
    this._ihadssW = 0;
    this._ihadssH = 0;
    this._hudValues = {};
    // 锁定框/方位箭头的 DOM 写入缓存：这段代码每帧执行，逐帧写同值的
    // style.left/top 也会触发样式重算与合成，悬停不动时纯属浪费。
    // 只记上次真正写进 DOM 的整数像素与显隐态，变化才写。
    this._lk = { mode: '', x: -1e9, y: -1e9, d: -1, ang: 1e9, lt: '', lx: -1e9, ly: -1e9 };
    this.onSfx = null;              // 音效回调（锁定变化时由 app 注入）
    this._lastLockKey = '';         // 锁定变化检测（兼容缓存）
    this._lastLockTarget = null;    // 锁定目标对象引用（防同名目标切换丢失提示音）
    // 最终闭环修复（首帧异常隔离·acquisition generation）：
    // 每次 requestPointerLock() 创建一个 acquisition 对象 {gen, state}——
    //   state === 'armed'    guard 生效中，等待/可消费本 acquisition 的首条 mousemove
    //   state === 'consumed' 本 acquisition 的首条 mousemove 已处理（无论巨幅
    //                        丢弃还是小幅放行），guard 使命完成
    //   _plAcq === null       锁定已释放/取消/从未请求，无 guard
    // 异常首帧最多被消费一次：mouse() 只在 state==='armed' 时消费一次并立即
    // 置 consumed；pointerlockchange 派发时若 acq 已 consumed 则必须保持不变
    // （不得重新 arm——否则"mousemove 先于 pointerlockchange 到达"的场景会把
    // 紧随其后的合法 >120px 快速输入误当第二个首帧丢弃）。锁定释放/取消或
    // 下一次 request 才建立新 guard（gen 递增）。
    this._plAcq = null;
    this._plGen = 0;
    this._onPL = () => {
      const locked = document.pointerLockElement === this.canvas;
      this.locked = locked;
      if (locked) {
        // 获得锁定：若尚无 acquisition（例如重新捕获按钮路径）则新建 armed；
        // 若已存在且被首帧消费（consumed）则保持 consumed，绝不复活 guard。
        if (!this._plAcq) this._plAcq = { gen: ++this._plGen, state: 'armed' };
      } else {
        // 锁定释放/取消：清除 acquisition，下次 request 重建新 guard
        this._plAcq = null;
      }
    };
    document.addEventListener('pointerlockchange', this._onPL);
    this._bindTouch();
  }

  // 预 arm 一个新 acquisition（每次请求锁定的入口统一走这里）：
  // 必须在 requestPointerLock() 之前调用——浏览器可能在锁定生效后、
  // pointerlockchange 事件派发前就先派发锁定后的首条 mousemove（实测
  // movementX≈+640px 巨幅逃逸污染 vYaw，机体转向 -147°，X/Z 侧移方向反；
  // test_hover_translation 复现）。预 arm 使这条事件无论何时到达都必被
  // 本 acquisition 隔离；mouse() 只在 pointerLockElement 非空时才被转发
  // 调用，请求被拒（无锁定）时 acq 残留无害。
  _armPlAcq() {
    const acq = { gen: ++this._plGen, state: 'armed' };
    this._plAcq = acq;
    return acq;                               // 返回本次 acquisition token（调用方据此做 gen 匹配清理）
  }

  // —— 指针锁定提示条 + 触屏方向键 ——
  // 指针锁定随时可能被浏览器收回（Esc、切标签、iframe 预览策略），
  // 旧实现只弹一次 toast 就没了后续出口，用户只能靠猜"点画面"。
  // 这里把状态显式化：未锁定时常驻提示条 + 一键重新捕获。
  // 触屏设备根本没有指针锁定，方向键直接写 keys 表，与键盘走同一条通路。
  _bindTouch() {
    const rec = UI('fp-recapture');
    if (rec) {
      rec.onclick = e => {
        e.preventDefault();
        e.stopPropagation();
        const acq = this._armPlAcq();        // 重新获取也是新 acquisition（保存本次 token）
        const lock = this.canvas.requestPointerLock();
        if (lock && lock.catch) lock.catch(() => {
          // 与 enter() 同规则（gen 匹配清理）：仅当本次 acquisition 仍是最新
          //（未被更新的请求/pointerlockchange 取代）时才清除；旧请求的迟到
          // rejection 不得删除更新的 acquisition
          if (this._plAcq === acq) this._plAcq = null;
          toast(HOST.keyBindings ? HOST.keyBindings.formatHint('当前环境不支持指针锁定，可用触屏方向键或按 C 退出') : '当前环境不支持指针锁定，可用触屏方向键或按 C 退出');
        });
      };
    }
    const bind = (id, key) => {
      const el = UI(id);
      if (!el) return;
      const set = v => e => {
        e.preventDefault();
        if (v && HOST.isGameplayInputBlocked()) return;
        HOST.flightInput.set('fp-touch', key, v);
      };
      el.addEventListener('pointerdown', set(true));
      el.addEventListener('pointerup', set(false));
      el.addEventListener('pointerleave', set(false));
      el.addEventListener('pointercancel', set(false));
    };
    bind('fp-touch-w', 'w'); bind('fp-touch-a', 'a');
    bind('fp-touch-s', 's'); bind('fp-touch-d', 'd');
    bind('fp-touch-r', 'r'); bind('fp-touch-q', 'q');
    // B1：触屏俯仰（抬头/低头）与侧飞（z/e）——template 未含这些键，动态补按钮；
    // 样式沿用 #fp-touch button 既有规则（不新增 CSS）。格子取三套布局（默认 3×3、
    // 横屏 fp-mode 3 列、竖屏 2×2）都空着的 (3,1) 与第 3 行，避免与 w/a/s/d 重格。
    const touch = UI('fp-touch');
    if (touch && typeof document !== 'undefined') {
      const mk = (id, label, text, col, row) => {
        let el = UI(id);
        if (el) return null;                  // 已建过（重复构造）不重复绑监听
        el = document.createElement('button');
        el.type = 'button';
        el.id = id;
        el.textContent = text;
        el.setAttribute('aria-label', label);
        el.style.gridColumn = String(col);
        el.style.gridRow = String(row);
        touch.appendChild(el);
        return el;
      };
      const pitchBind = (el, v) => {
        if (!el) return;
        const set = on => e => {
          e.preventDefault();
          if (on && (!this.active || HOST.isGameplayInputBlocked())) return;
          if (on) this.pitchKeys = v;
          else if (this.pitchKeys === v) this.pitchKeys = 0;
        };
        el.addEventListener('pointerdown', set(true));
        el.addEventListener('pointerup', set(false));
        el.addEventListener('pointerleave', set(false));
        el.addEventListener('pointercancel', set(false));
      };
      // pitchKeys：-1 = 抬头（同 ArrowUp），+1 = 低头（同 ArrowDown）
      pitchBind(mk('fp-touch-pu', '抬头（俯仰上）', '抬', 3, 1), -1);
      pitchBind(mk('fp-touch-pd', '低头（俯仰下）', '低', 3, 3), 1);
      const bz = mk('fp-touch-z', '左侧飞', '左飞', 1, 3);
      const be = mk('fp-touch-e', '右侧飞', '右飞', 2, 3);
      if (bz) bind('fp-touch-z', 'z');
      if (be) bind('fp-touch-e', 'e');
    }
    // B1：触屏自由瞄准——在画布上单指拖动写 vYaw/vPitch（与鼠标同符号、同 S.fpSens 缩放）。
    // 触屏没有指针锁定，原先只能靠固定 1.5 rad/s 的光标偏移或俯仰键，近处目标无法瞄准。
    // 只认触摸/触控笔（鼠标交给指针锁定与备用瞄准），单指独占，松手/取消即释放。
    const cv = this.canvas;
    if (cv && cv.addEventListener && !this._dragBound) {
      this._dragBound = true;
      let dragId = null, lx = 0, ly = 0;
      cv.addEventListener('pointerdown', e => {
        if (!this.active || dragId !== null) return;
        if (e.pointerType === 'mouse') return;
        if (HOST.isGameplayInputBlocked()) return;
        dragId = e.pointerId; lx = e.clientX; ly = e.clientY;
        try { cv.setPointerCapture(e.pointerId); } catch (_) { /* 合成事件无捕获 */ }
      });
      cv.addEventListener('pointermove', e => {
        if (dragId !== e.pointerId || !this.active) return;
        const dx = e.clientX - lx, dy = e.clientY - ly;
        lx = e.clientX; ly = e.clientY;
        if (!dx && !dy) return;
        const s = 0.004 * ((HOST.S && HOST.S.fpSens) || 1);
        this.vYaw -= dx * s;
        this.vPitch = clamp(this.vPitch + dy * s, -1.05, 1.82);
      });
      const endDrag = e => { if (dragId === e.pointerId) dragId = null; };
      cv.addEventListener('pointerup', endDrag);
      cv.addEventListener('pointercancel', endDrag);
      cv.addEventListener('lostpointercapture', endDrag);
    }
  }

  // 提示条只在"FP 激活且指针未锁定"时出现；锁定后立即收起不挡视野。
  // 每帧调用，所以只在状态翻转时写 DOM（逐帧写同值也会触发样式重算）。
  _syncCapture() {
    const box = UI('fp-capture');
    if (!box) return;
    const need = this.active && !document.pointerLockElement;
    if (need === this._capShown) return;
    this._capShown = need;
    box.style.display = need ? 'inline-flex' : 'none';
    if (need) {
      const st = UI('fp-status');
      if (st) st.textContent = '指针未锁定 · 鼠标瞄准暂不可用';
    }
  }

  // 眼位：主驾（飞行员）后座——实测驾驶舱 bbox y 1.70~2.52 / z 1.72~3.18，
  // 眼位取舱顶下沿 0.14（y 2.38）+ 后座 z 2.10：视线从舱盖上沿越过机鼻，
  // 旧版比例偏移算出的 y≈2.20 埋在仪表舱高度，前方视野全被机身挡死
  _calmEye() {
    const a = this.apache, box = new THREE.Box3(), c = new THREE.Vector3();
    const node = a.get('Cube001_2');
    if (node) {
      a.root.updateMatrixWorld(true);
      box.setFromObject(node); box.getCenter(c);
      // 绝对定标（局部坐标）：x 中轴偏右 0.05 / y 舱顶(2.52)−0.14 / z 后座
      this.eye.set(c.x + 0.05, box.max.y - 0.14, c.z - 0.05);
      // Box3 坐标是世界坐标；转换到 root 局部坐标，不能调用 node.worldToLocal，
      // 否则会丢掉驾驶舱节点相对机体根的平移，root.localToWorld() 会二次偏移。
      this.apache.root.worldToLocal(this.eye);
    } else {
      this.eye.set(0.05, 2.38, 2.10);    // 兜底：同定标（模型无 Cube001_2 时）
    }
    // —— 透明机体：FP 时隐藏整机网格，只保留武器挂架（地狱火/火箭巢/机炮）
    // 眼位埋在机鼻壳体内，四周双面机身内壁把视野围死（用户实测"看啥都看不到"）；
    // 真机视野靠透明舱盖，模型玻璃是不透明深色材质，只能用透明机体方案
    this._hide = [];
    const keep = new Set();
    for (const root of [...a.hellfire, ...a.rocketPods, ...a.gunParts]) {
      root.traverse(o => keep.add(o.uuid));
    }
    a.src.traverse(o => {
      if (o.isMesh && !keep.has(o.uuid)) this._hide.push(o);
    });
  }

  // 只读键位快照（测试/调试出口）：返回模块级 keys 表的拷贝——供自动化验证
  // exit/exitNormalized 确实清除了所有残留按键（不依赖重进 FPV 的行为推断）
  keyState() {
    const out = {};
    for (const k in keys) out[k] = keys[k];
    return out;
  }

  toggle() {
    this.active ? this.exit() : this.enter();
  }

  enter() {
    if (HOST.camSeq && HOST.camSeq.owner) return;
    if (HOST.cutsceneState && HOST.cutsceneState.isOn && HOST.cutsceneState.isOn()) return;
    if (HOST.cinemaState && HOST.cinemaState.on) return;
    if (FLY.state !== 'hover') { toast(HOST.keyBindings ? HOST.keyBindings.formatHint('先起飞到悬停 (T) 再进入第一人称') : '先起飞到悬停 (T) 再进入第一人称'); return; }
    if (HOST.sortie) HOST.sortie.stop();
    this._calmEye();
    this.vYaw = FLY.yaw; this.vPitch = 0;
    this.spd = 0; this.vy = 0; this.vSide = 0;
    this._manualLock = null;
    this.lockedTarget = null;
    this.lockProg = 0;
    if (!this.aimDir) {
      this.aimDir = typeof THREE !== 'undefined'
        ? new THREE.Vector3(0, 0, 1)
        : { x: 0, y: 0, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }, copy(v) { return this.set(v.x, v.y, v.z); }, normalize() { const l = Math.hypot(this.x, this.y, this.z) || 1; this.x /= l; this.y /= l; this.z /= l; return this; } };
    }
    this.aimDir.set(Math.sin(FLY.yaw), 0, Math.cos(FLY.yaw)).normalize();
    // 锁定框缓存复位：上次退出时的整数像素/显隐态对本次进入无效
    this._lk.mode = ''; this._lk.x = -1e9; this._lk.y = -1e9; this._lk.d = -1; this._lk.ang = 1e9;
    this._lk.lt = ''; this._lk.lx = -1e9; this._lk.ly = -1e9;
    FLY.fp = true;
    this.active = true;
    this.orbit.enabled = false;
    // 只隐藏/恢复进入时可见的网格：另一套涂装的贴花本来就是隐藏的，
    // 退出时不能一律置 true（否则 Army/USMC 两套贴花叠在一起）
    this._wasVis = this._hide.filter(o => o.visible);
    for (const o of this._wasVis) o.visible = false;
    UI('fp-hud').style.display = 'block';
    // 最终闭环修复（首帧异常隔离·预 arm）：见 _armPlAcq 注释——必须在此
    // 提前创建 acquisition，使锁定后、pointerlockchange 派发前到达的首条
    // mousemove 也必被隔离；若先被首帧消费，随后同一次 pointerlockchange
    // 不会重新 arm（_onPL 对 consumed 保持原样）。
    const acq = this._armPlAcq();            // 保存本次 acquisition token
    // 浏览器或浏览器策略可能拒绝指针锁定；这是可选能力，不能冒泡成全局错误。
    const lock = this.canvas.requestPointerLock();
    if (lock && lock.catch) lock.catch(() => {
      this._relockHint = false;
      // 竞态修复：rejection 只在本次 token 仍等于当前 _plAcq 时清理——若期间
      // 已建立更新的 acquisition（重新捕获/再次 enter），旧请求的迟到 rejection
      // 不得删除它
      if (this._plAcq === acq) this._plAcq = null;
      toast(HOST.keyBindings ? HOST.keyBindings.formatHint('当前环境不支持指针锁定，可用触屏方向键或按 C 退出第一人称') : '当前环境不支持指针锁定，可用触屏方向键或按 C 退出第一人称');
    });
    this._syncCapture();
    // 进入时应用面板灵敏度设置（S.fpSens = 用户滑块倍率，默认 1）
    this.sens = 0.004 * ((HOST.S && HOST.S.fpSens) || 1);
    toast(HOST.keyBindings ? HOST.keyBindings.formatHint('第一人称：鼠标瞄准 · W/S 前后 · A/D 转向 · Z/E 侧飞 · R/Q 升降 · 左键机炮 · 右键/X 火箭 · F 地狱火 · C 退出') : '第一人称：鼠标瞄准 · W/S 前后 · A/D 转向 · Z/E 侧飞 · R/Q 升降 · 左键机炮 · 右键/X 火箭 · F 地狱火 · C 退出');
    // #6 方向提示：一进 FPV 就播报敌方基地相对机头的方位 + 距离——解决"不知东南
    // 西北、找不到目标"。方位角 = 基地方向与机头夹角（左/右/前/后），供玩家判断
    // 该往哪转。基地中心由 16-targets build() 写入 baseCenter（起飞前必已建好）。
    const bc = this.targets && this.targets.baseCenter;
    if (bc) {
      const dx = bc.x - FLY.x, dz = bc.z - FLY.z;
      const dist = Math.round(Math.hypot(dx, dz) * U2M);        // u→m（U2M：1u≈2.27m，见 05-config）
      // 方位判定用机体前向/右向量投影（与 update 位移用的同一套约定，符号不会反）：
      //   前向 fwd=(sin yaw, cos yaw)；右向 right=(-cos yaw, sin yaw)。
      // toBase 在 fwd 上的投影>0=前方，在 right 上的投影>0=右侧。
      const len = Math.hypot(dx, dz) || 1;
      const ux = dx / len, uz = dz / len;
      const sy = Math.sin(FLY.yaw), cy = Math.cos(FLY.yaw);
      const fwd = ux * sy + uz * cy;                 // 前向分量
      const rightC = ux * (-cy) + uz * sy;           // 右向分量
      const face = fpBaseBearingText(rightC, fwd);
      if (this._baseToastTimer) { clearTimeout(this._baseToastTimer); this._baseToastTimer = 0; }
      this._baseToastTimer = setTimeout(() => {
        this._baseToastTimer = 0;
        if (this.active) toast(`敌方基地：${face} · 约 ${dist}m`);
      }, 2600);
    }
  }

  // 批 E：峡谷地形读数（离地高度 / 崖顶余量 / 前方净空告警）。只在峡谷激活时显示；
  // 其余场地 #fp-gpws 保持隐藏，FPV 观感零变化。读数单位与 fp-alt 一致（1u = 2m）。
  _gpws() {
    const el = UI('fp-gpws');
    if (!el) return;
    const cy = this.targets && this.targets.canyon;
    const on = !!(cy && cy.active);
    if (el._on !== on) { el._on = on; el.classList.toggle('show', on); }
    if (!on) return;
    const p = cy.probe(FLY, this._gp || (this._gp = {}));
    const rim = Math.round(p.rimGap * U2M);
    const txt = '离地 ' + Math.max(0, Math.round(p.agl * U2M)) + 'm · ' +
      (rim >= 0 ? '崖顶下 ' + rim + 'm' : '已露头 ' + (-rim) + 'm') +
      (p.warn === 2 ? ' · ⚠ 拉起' : p.warn === 1 ? ' · 前方贴壁' : '');
    if (el._t !== txt) { el._t = txt; el.textContent = txt; }
    if (el._w !== p.warn) { el._w = p.warn; el.classList.toggle('warn', p.warn === 2); el.classList.toggle('caution', p.warn === 1); }
    if (el._x !== (rim < 0)) { el._x = rim < 0; el.classList.toggle('exposed', rim < 0); }
  }

  exit() {
    FLY.fp = false;
    this.active = false;
    if (HOST.releaseGameplayInput) HOST.releaseGameplayInput();
    // 无指针锁定时不会派发解锁事件，退出也必须同步释放真实武器扳机。
    if (this._baseToastTimer) { clearTimeout(this._baseToastTimer); this._baseToastTimer = 0; }
    if (this.rig) { this.rig.gunOn = false; this.rig.rocketOn = false; }
    if (document.pointerLockElement) document.exitPointerLock();
    this._plAcq = null;                       // 退出即释放：下次 enter 重建新 guard
    this.orbit.enabled = true;
    for (const o of (this._wasVis || [])) o.visible = true;
    this._wasVis = null;
    UI('fp-hud').style.display = 'none';
    this._syncCapture();
    // 退出时清掉驾驶键：触屏按住不放或退出瞬间的 keydown 没有配对 keyup，
    // 残留的 true 会在下次进入 FP 时立刻自行加速。g/x（扳机键）一并清除——
    // 与 exitNormalized() 清键集对齐（P15-A 探针实证：普通 exit 漏清 g/x，
    // 与任务接管路径行为不一致）。
    HOST.clearFPKeys();
    // B5：FPV 退出后复位侧倾（45-flight 只在触地清 roll，悬停态会永久残留坡度）。
    FLY.vrs = false; FLY.vrsBuffet = 0; FLY.ige = 1.0; FLY.roll = 0;
    this.lockD = 0; this._lastLockTarget = null; this._lastLockKey = ''; this.pitchKeys = 0;
    this._manualLock = null; this.lockedTarget = null; this.lockProg = 0;
    this._lk.mode = 'off';
    const _lkEl = UI('fp-lock'), _arEl = UI('fp-arr'), _lbEl = UI('fp-arr-label');
    if (_lkEl) { _lkEl.style.display = 'none'; _lkEl.classList.remove('locked', 'seeking'); }
    if (_arEl) _arEl.style.display = 'none';
    if (_lbEl) _lbEl.style.display = 'none';
    // 环绕机位拉回直升机当前位置：目标高度随悬停高度抬升（否则相机会对着
    // 地面拍、机体出画——用户实测"退出后视角定位乱"的根因），并同步高度缓存
    this.orbit.tTarget.set(FLY.x, 1.1 + FLY.alt * 0.92, FLY.z);
    // P14-C+R1：FPV→Orbit 构图平滑——经 flyTo 缓动回到环绕位。
    // Orbit.update() 重建相机公式：camera = target + dist·spherical(theta,phi)。
    // 因此首帧连续的充要条件是：
    //   camera₀ = t2 + spherical(eye−t2) = eye
    // 即「起始 target = 最终锚点 t2」+「起始球坐标 = 眼位相对 t2 的 dx/dy/dz」。
    // 若像旧实现把 target 设成眼位、球坐标又是 eye−t2，则首帧 =
    // eye + (eye−t2) = 2·eye−t2（评审抓出的阻断级跳变）。
    // flyTo 快照 f.f = {tgt,theta,phi,dist} 取自当前 state——故必须在调用
    // flyTo 前同步 target/tTarget、theta/tTheta、phi/tPhi、dist/tDist，保证
    // f 自洽（tgt=t2、球坐标=eye−t2 → 首帧重建 camera=t2+(eye−t2)=eye）。
    const cam = this.W.camera;
    const v0 = (HOST.VIEWS && HOST.VIEWS[0])
      ? HOST.VIEWS[0]
      : { target: [0, 1.25, 0.2], theta: 0.78, phi: 1.19, dist: 12.6, fov: 34 };
    const yaw = FLY.yaw || 0, cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const ox = v0.target[0], oz = v0.target[2];
    const t2 = [FLY.x + ox * cosY + oz * sinY, v0.target[1] + FLY.alt,
                FLY.z - ox * sinY + oz * cosY];
    const dx = cam.position.x - t2[0], dy = cam.position.y - t2[1], dz = cam.position.z - t2[2];
    const d0 = Math.max(2.4, Math.hypot(dx, dy, dz));
    // 起始 target = 最终锚点 t2（非眼位）；球坐标 = 眼位相对 t2
    this.orbit.target.set(t2[0], t2[1], t2[2]);
    this.orbit.tTarget.copy(this.orbit.target);
    this.orbit.dist = d0; this.orbit.tDist = d0;
    this.orbit.theta = Math.atan2(dx, dz); this.orbit.tTheta = this.orbit.theta;
    this.orbit.phi = Math.acos(clamp(dy / d0, -1, 1)); this.orbit.tPhi = this.orbit.phi;
    // 终点 = 同一锚点 t2 + v0 环绕参数（theta 随航向；phi/dist 缓动到 v0 值）
    this.orbit.flyTo({
      ...v0,
      target: t2,
      theta: v0.theta + yaw,
    }, 1.0);
    HOST.S._alt = FLY.alt;   // Phase 1-A：经宿主取用（01-host.js）
    // P4-A：FPV 退出后环绕悬停 adopt 当前高度——否则摇杆先前设定的 userAlt
    // 已过时，退出瞬间整机会跳回旧高度（高度唯一真源在 FLY，此处同步即可）
    FLY.userAlt = FLY.alt;
  }

  // 最终闭环修复（FPV→任务/Orbit 唯一交接规范化）：startMission/retry 等
  // 进入任务路径必须走这里（而非裸 exit()）——完整清除 FPV 可能残留的
  // 相机 up、驾驶速度、输入累积、userAlt/S._alt 高度缓存与机体姿态，
  // 使相机真正交还 Orbit/任务过场，避免下一帧 FPV 改写高度/相机与过场竞争。
  exitNormalized() {
    this.exit();
    // 相机 up 恢复标准朝上（FPV 机动可能旋转 camera.up，残留会导致 Orbit 翻滚）
    this.W.camera.up.set(0, 1, 0);
    // 清除驾驶速度与视线累积（vYaw/vPitch 残留会在下次 enter 时污染）
    this.spd = 0; this.vy = 0; this.vSide = 0;
    this.vYaw = 0; this.vPitch = 0;
    this._plAcq = null;                       // 释放 acquisition（exit 已置，明确语义）
    // 机体状态规范化：地面停放、高度归零、姿态归零、航向/位置用调用方
    //（startMission）随后按任务规定初值设置；这里只保证无残留
    FLY.state = 'ground'; FLY.alt = 0;
    FLY.vrs = false; FLY.vrsBuffet = 0; FLY.ige = 1.0;
    this.lockD = 0; this._lastLockTarget = null; this._lastLockKey = ''; this.pitchKeys = 0;
    FLY.userAlt = null;                   // 解除高度接管（P4-A userAlt 通道，防下次爬升砸地）
    FLY.pitch = 0; FLY.roll = 0;
    if (HOST.S) HOST.S._alt = 0;          // 高度缓存同步（防 orbit tTarget 残留抬升）
    // 驾驶键与输入累积全清（触屏/键盘按住不放的残留）
    HOST.clearFPKeys();
    FLY.vrs = false; FLY.vrsBuffet = 0; FLY.ige = 1.0;
    this.lockD = 0; this._lastLockTarget = null; this._lastLockKey = ''; this.pitchKeys = 0;
    this._manualLock = null; this.lockedTarget = null; this.lockProg = 0;
    this._lk.mode = 'off';
    const _lkEl = UI('fp-lock'), _arEl = UI('fp-arr'), _lbEl = UI('fp-arr-label');
    if (_lkEl) { _lkEl.style.display = 'none'; _lkEl.classList.remove('locked', 'seeking'); }
    if (_arEl) _arEl.style.display = 'none';
    if (_lbEl) _lbEl.style.display = 'none';
    // Orbit 目标拉回停放位（相机交还环绕；x/z 由调用方随后按任务起点设置）
    this.orbit.tTarget.set(FLY.x || 0, 1.1, FLY.z || 0);
    this.orbit.target.copy(this.orbit.tTarget);
    // P14-C：任务接管路径取消 exit() 的平滑过渡动画（fly 起点=FPV 眼位，
    // 会被 startMission/过场重写；此处直接让 orbit 阻尼收敛到停放位）
    this.orbit.fly = null;
  }

  // 兼容独立调用；主循环分阶段调度，碰撞和机体同步在运动与相机之间执行。
  update(dt) {
    this.updateFlight(dt);
    this.updateCamera(dt);
  }

  // 每帧只积分一次：输入 → 姿态/速度 → FLY。
  updateFlight(dt) {
    if (!this.active) return;
    // 指针锁定状态每帧对齐提示条（toast 只弹一次，提示条常驻直到恢复锁定）
    this._syncCapture();
    if (!document.pointerLockElement) {
      if (!this._relockHint) {
        this._relockHint = true;
        toast(HOST.keyBindings ? HOST.keyBindings.formatHint('点击画面或"重新捕获"继续瞄准，触屏可用方向键，按 C 退出') : '点击画面或"重新捕获"继续瞄准，触屏可用方向键，按 C 退出');
      }
    } else {
      this._relockHint = false;
    }
    // 2026-10-14：方向键 ↑/↓ 俯仰（↓ = 机头下俯），不依赖鼠标
    const pk = this.pitchKeys || 0;
    if (pk) this.vPitch = clamp(this.vPitch + pk * 1.6 * dt, -1.05, 1.82);
    // 无指针锁定的备用瞄准：光标偏离画面中心 → 转向速率 / 俯仰目标（中心 12% 死区）
    if (!document.pointerLockElement && this.cursor && this.cursor.on) {
      const dz = (v) => Math.abs(v) < 0.12 ? 0 : (v - Math.sign(v) * 0.12) / 0.88;
      this.vYaw -= dz(this.cursor.x) * 1.5 * dt;
      const pT = clamp(dz(this.cursor.y) * 1.82, -1.05, 1.82);
      this.vPitch += (pT - this.vPitch) * this._dk(2.5, dt);
    }
    const k = keys;
    // 转向：A/D 直接改视线方位（机体缓追）
    const yawRate = (k['a'] ? 1 : 0) - (k['d'] ? 1 : 0);
    // Sprint 4：陀螺仪微调瞄准（仅用户显式授权后 S.gyroAim=true 且 HOST.gyroState 有增量的帧生效，
    // 幅度上限由 72-uibind 的 requestGyroAim 写入 _gyroDX/_gyroDY，单帧限幅防抖）
    if (HOST.S && HOST.S.gyroAim && HOST.gyroState && HOST.gyroState.take) {
      const g0 = HOST.gyroState.take();
      if (g0) { this.vYaw -= clamp(g0.yaw || 0, -0.06, 0.06); this.vPitch = clamp(this.vPitch + clamp(g0.pitch || 0, -0.06, 0.06), -1.05, 1.82); }
    }
    // Phase 19：战损操控惩罚（S._pen 由 70-app 从 SAM_PENALTY_TABLE 写入；
    // 无损伤是全 1 表条目，行为与旧版逐位一致。fallback 字面量只在 samwar
    // 未建时的前几帧可能触发，稳态零分配）
    const assist = !!(HOST.S && HOST.S.flightAssist);
    const _pen = (HOST.S && HOST.S._pen) || { speedMul: 1, yawMul: 1 };
    const _wind = HOST.S && HOST.S._airflow;
    const _windRaw = _wind ? (Math.hypot(_wind.x, _wind.z) * 0.055 + (_wind.gust || 0) * 0.12) : 0;
    const _windControl = 1 / (1 + _windRaw * (assist ? 0.25 : 1));
    this.vYaw += yawRate * 1.1 * _pen.yawMul * _windControl * dt;
    // 拟真微气动：地面效应（IGE）与涡环状态（VRS）
    // 1. 地面效应：距地 < 4.5u 时形成气垫，阻挡旋翼下洗外泄，提供额外缓冲，悬停更平稳
    const terrainOn = !FLY.auto && !(HOST.routeState && HOST.routeState.on)
      && !(HOST.cutsceneState && HOST.cutsceneState.isOn && HOST.cutsceneState.isOn());
    const ground = terrainOn && HOST.groundHeightAt ? HOST.groundHeightAt(FLY.x, FLY.z) : 0;
    const agl = Math.max(0, FLY.alt - ground);
    const ige = agl < 4.5 ? 1.0 + Math.max(0, (4.5 - agl) / 4.5) * 0.35 : 1.0;
    FLY.ige = ige;

    // 升降：R 升 / Q 降（F 保留给地狱火，与环绕模式键位一致）
    const vyT = (k['r'] ? 1 : 0) - (k['q'] ? 1 : 0);
    const dmfx = HOST.S && HOST.S._dmgFx;
    const lift = vyT > 0 && dmfx ? dmfx.liftMul * dmfx.powerCap : 1;
    this.vy += (vyT * 6 * lift - this.vy) * this._dk(assist ? 4.8 : 3.2, dt);
    if (assist && this.vy < -2.3) this.vy = -2.3;   // 稳飞辅助：限制下沉率，防止误入涡环失速

    // 2. 涡环状态（VRS）：低水平空速 + 大下沉率（直升机坠入自身下洗乱流导致升力骤降与振颤）
    const hSpd = Math.hypot(this.spd, this.vSide);
    const isVRS = !assist && agl > 3.5 && this.vy < -2.6 && hSpd < 4.5;
    FLY.vrs = isVRS;
    if (isVRS) {
      this.vy -= dt * 2.2;   // 升力恶化
      const dtScale = Math.min(1, Math.max(0.15, dt * 60));
      FLY.vrsBuffet = (Math.sin(performance.now() * 0.045) * 0.018 + (rnd() - 0.5) * 0.012) * dtScale;   // 旋翼失速振颤（帧率无关）
    } else {
      FLY.vrsBuffet = 0;
    }
    // 前向速度：W/S；俯冲加速：机头显著下俯 + W 推杆 → 重力势能转化（温和瞄准角保持平飞）
    const spdT = (k['w'] ? this.SPD_MAX : k['s'] ? -this.SPD_REV : 0) * _pen.speedMul;
    const diveK = k['w'] ? clamp(FLY.pitch - 0.12, 0, 0.9) : 0;
    // phys2 惯性：加速时间常数 0.6→1.0 秒，松杆减速更慢（1.4 秒，机体有冲劲往前滑），不再"一松就停"；稳飞辅助提供快刹停悬停
    const _spd0 = this.spd, _vs0 = this.vSide;
    const _spdTT = spdT * (1 + diveK * 0.9);
    const _slow = Math.abs(_spdTT) < Math.abs(this.spd);
    const _spdDamp = assist ? (_slow ? 2.8 : 1.6) : (_slow ? 0.7 : 1.0);
    this.spd += (_spdTT - this.spd) * this._dk(_spdDamp, dt);
    // 侧飞速度：Z 左 / X 右（悬停侧飞，速度为前向的 60%——侧飞比前飞慢）
    // 本地修补 2026-10-30：右串原本是 X，与 X=火箭冲突，改用 E（E 换涂装已让位 FPV）
    const sT = (k['e'] ? 1 : 0) - (k['z'] ? 1 : 0);
    this.vSide += (sT * this.SPD_MAX * 0.6 * _pen.speedMul - this.vSide) * this._dk(assist ? 3.2 : 1.5, dt);
    // phys2 姿态跟加速度：真直升机靠倾斜旋翼盘加速——向前加速低头、刹车抬头（"拉头减速"），
    // 侧向加速往那边压坡度。最多约 7°，写进与环绕模式同一组"倾斜"槽（70-loop 叠加到机体姿态）。
    // 审核 2026-10-25（BUG-1）：本槽位的归属判据是 fp.active，本文件只在活跃时写入；
    // 退出后由 70-loop 无条件收敛回 0（本文件不负责清零，避免两处互相打架）。
    if (HOST.S && dt > 0) {
      const aF = (this.spd - _spd0) / dt, aS = (this.vSide - _vs0) / dt;
      const S_ = HOST.S, kL = this._dk(4, dt);
      S_._leanP = (S_._leanP || 0) + (clamp(aF * 0.012, -0.12, 0.12) - (S_._leanP || 0)) * kL;
      S_._leanR = (S_._leanR || 0) + (clamp(-aS * 0.012, -0.12, 0.12) - (S_._leanR || 0)) * kL;
    }

    // 机体缓追视线（指数趋近，手感稳）；侧倾跟转向输入+侧飞输入，压坡度感
    const kk = this._dk(7, dt);
    FLY.yaw += shortestAngle(FLY.yaw, this.vYaw) * kk;
    // 俯仰极限：下俯扩到 -49°（俯冲攻击机动），上仰 +0.35 保持
    // 2026-10-14：下俯极限 0.85→1.0（≈57°），便于俯冲对地攻击
    FLY.pitch += (clamp(this.vPitch * 0.55, -0.6, 1.0) - FLY.pitch) * kk + (FLY.vrsBuffet || 0);
    // phys2 协调转弯：悬停原地蹬舵几乎不压坡度，速度越快转弯坡度越大（真机转弯靠压坡度）
    const _bankK = 0.06 + 0.16 * Math.min(1, Math.abs(this.spd) / this.SPD_MAX);
    FLY.roll += (clamp(-yawRate * _bankK - this.vSide * 0.03, -0.35, 0.22) - FLY.roll) * kk + (FLY.vrsBuffet || 0) * 0.6;

    // 位移：机体前向 × 前向速度 + 右向 × 侧飞速度 + 垂直（写入 FLY.x/z——
    // loop 每帧用它们重建 root.position，直接写 root.position 会被下一帧的
    // 振动重置冲掉）。右向量 = 前向绕 Y 转 -90°：(-cos yaw, sin yaw)。
    // 俯冲/爬升：机头俯角把前向速度分解出垂直分量（-sin(pitch)·spd——
    // 渲染约定 rotation.x 正=机头下俯，故取负号：下俯时高度掉、拉起爬升）
    const fx = Math.sin(FLY.yaw), fz = Math.cos(FLY.yaw);
    const bounds = HOST.S && HOST.S._mission && HOST.S._mission.deployment && HOST.S._mission.deployment.bounds;
    const windDrift = assist ? 0.09 : 0.35;
    FLY.x = clamp(FLY.x + (fx * this.spd - Math.cos(FLY.yaw) * this.vSide) * dt
      + (_wind ? _wind.x * dt * windDrift : 0), bounds ? bounds.minX : -FLY_BOUND, bounds ? bounds.maxX : FLY_BOUND);
    FLY.z = clamp(FLY.z + (fz * this.spd + Math.sin(FLY.yaw) * this.vSide) * dt
      + (_wind ? _wind.z * dt * windDrift : 0), bounds ? bounds.minZ : -FLY_BOUND, bounds ? bounds.maxZ : FLY_BOUND);
    const vyEff = this.vy < 0 ? this.vy / ige : this.vy * ige;
    // 位移后的脚下高度决定净空，避免穿过沙丘/台地；轻微低头瞄准（≤0.15rad，稳飞辅助放宽至 0.26rad）保持悬停高度平飞不误砸地。
    const pitchDead = assist ? 0.26 : 0.15;
    const divePitch = Math.abs(FLY.pitch) <= pitchDead ? 0 : (FLY.pitch - Math.sign(FLY.pitch) * pitchDead);
    const nextGround = terrainOn && HOST.groundHeightAt ? HOST.groundHeightAt(FLY.x, FLY.z) : 0;
    FLY.alt = clamp(FLY.alt + (vyEff - Math.sin(divePitch) * this.spd) * dt, nextGround + 1.2, Math.max(40, nextGround + 40));
  }

  // 消费碰撞处理后已同步的机体；HUD、锁定框与镜头使用同一帧状态。
  _writeReadout(id, text, color = null) {
    const old = this._hudValues[id] || (this._hudValues[id] = { text: null, color: null });
    if (old.text === text && (color === null || old.color === color)) return;
    const el = UI(id);
    if (old.text !== text) { el.textContent = text; old.text = text; }
    if (color !== null && old.color !== color) { el.style.color = color; old.color = color; }
  }

  updateCamera(dt) {
    if (!this.active) return;
    // 相机：眼位 + 机体姿态（不加额外偏角——所见即机头）。
    // matrixWorld 要在本帧手动刷新（渲染器在 render 时才更新，直接用会滞后一帧）
    this.apache.root.updateMatrixWorld(true);
    const cam = this.W.camera;
    // 眼位是 root 局部坐标，必须每帧转换到世界坐标；只更新朝向会让
    // 进入 FPV 后相机仍停留在上一环绕机位，表现为“第一人称”名不副实。
    // 这里全部走构造期分配的暂存向量：本函数每帧执行，clone()/new Vector3()
    // 会稳定产出 4 个短命对象/帧（60fps ≈ 240 个/秒）给 GC 添无谓压力。
    const eye = this._eyeW.copy(this.eye);
    // G 值微动态惯性晃动（大过载下沉/后坐/横移反馈）
    const gSwayX = (-this.vSide * 0.006 + (HOST.S && HOST.S._reducedMotion ? 0 : (rnd() - 0.5) * (HOST.S ? (HOST.S._shake || 0) * 0.06 : 0)));
    const gSwayY = (-this.spd * 0.003 + (FLY.vrsBuffet || 0) * 0.04);
    eye.x += gSwayX;
    eye.y += gSwayY;
    eye.applyMatrix4(this.apache.root.matrixWorld);
    cam.position.copy(eye);
    // 相机沿机头 +Z 看；Three 相机自身视线是 -Z，不能直接复制机体四元数。
    // 用机体前向与机体上向构造姿态，同时保留转向/俯仰/侧倾。
    const forward = this._fwd.set(0, 0, 1).applyQuaternion(this.apache.root.quaternion);
    const up = this._up.set(0, 1, 0).applyQuaternion(this.apache.root.quaternion);
    // 2026-10-14：俯冲时视线额外下压（机头下俯超过 0.3 后追加 50%，满俯 ≈ +0.27 rad）
    const extra = Math.max(0, FLY.pitch - 0.3) * 0.5;
    if (extra > 0) {
      const right = this._right || (this._right = new THREE.Vector3());
      right.crossVectors(up, forward).normalize();
      forward.applyAxisAngle(right, extra);
      up.applyAxisAngle(right, extra);
    }
    const target = this._look.copy(cam.position).add(forward);
    if (!this.aimDir) {
      this.aimDir = typeof THREE !== 'undefined'
        ? new THREE.Vector3(0, 0, 1)
        : { x: 0, y: 0, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }, copy(v) { return this.set(v.x, v.y, v.z); }, normalize() { const l = Math.hypot(this.x, this.y, this.z) || 1; this.x /= l; this.y /= l; this.z /= l; return this; } };
    }
    this.aimDir.copy(forward).normalize();
    cam.up.copy(up);
    cam.lookAt(target);

    // HUD 读数（低频刷新）
    this._hudT = (this._hudT || 0) + dt;
    if (this._hudT > 0.15) {
      this._hudT = 0;
      this._writeReadout('fp-spd', (this.spd * U2M * 3.6).toFixed(0));
      this._writeReadout('fp-alt', (FLY.alt * U2M).toFixed(0));
      this._writeReadout('fp-hdg', (((FLY.yaw * 180 / Math.PI) % 360 + 360) % 360).toFixed(0).padStart(3, '0'));
      // P7：稳定度读数（由 70-app loop 派生写入 S._stability；悬停=100%，机动中下降）
      const stab = (HOST.S && HOST.S._stability != null) ? Math.round(HOST.S._stability * 100) : 100;
      this._writeReadout('fp-stab', String(stab));
      this._gpws();
      // 弹药面板：低于本局出动基数 20% 标红闪（v8-g2：基数取任务 gun0/rk0/hf0，
      // 无任务回落满载 1200/38/8；受限弹药/无制导挂载不再按满载误标红）
      if (this.rig) {
        const B = fpAmmoBase(HOST.S && HOST.S._mission, this._ammoB || (this._ammoB = { gun: 0, rk: 0, hf: 0 }));
        this._writeReadout('fp-am', String(this.rig.gunAmmo), fpAmmoLowColor(this.rig.gunAmmo, B.gun));
        this._writeReadout('fp-ar', String(this.rig.rocketAmmo), fpAmmoLowColor(this.rig.rocketAmmo, B.rk));
        this._writeReadout('fp-ah', String(this.rig.hfAmmo), fpAmmoLowColor(this.rig.hfAmmo, B.hf));
      }
    }

    // —— 目标指示：火控锥内目标（地面+空中智能优选）投影跟随 ——
    this.updateLockHud(dt, true);
    this._drawIhadss(dt);
  }

  // v6-g2：锁定候选零分配。本函数每帧调用（FPV 与第三人称火控共用），旧实现每帧
  // 新建数组 + 每候选 1 对象 + 3 个闭包。改为模块内对象池：返回的数组与候选
  // 对象只在本帧有效（调用方 updateLockHud / cycleTarget 均同帧消费、只保留 c.t）。
  _collectLockCandidates(hp, nose) {
    const P = this._candPool || (this._candPool = { list: [], objs: [], n: 0 });
    const prevN = P.n;
    P.list.length = 0; P.n = 0;
    this._ccHp = hp; this._ccNose = nose;
    this._ccNv = HOST.nightVision ? HOST.nightVision.getMode() : 'off';
    if (this.airTargets && this.airTargets.enabled && this.airTargets.list) {
      for (const a of this.airTargets.list) this._pushLockCand(a, true);
    }
    const nr = typeof this.narrative === 'function' ? this.narrative() : this.narrative;
    if (nr && nr.enabled) {
      if (nr.patrol) for (const p of nr.patrol) this._pushLockCand(p, true);
      if (nr.strikeTargets) for (const s of nr.strikeTargets()) this._pushLockCand(s, false);
    }
    if (this.enemyAir && this.enemyAir.enabled && this.enemyAir.units) {
      for (const u of this.enemyAir.units) if (u.on && u.phase !== 'down') this._pushLockCand(u, true);
    }
    if (this.targets && this.targets.enabled && this.targets.targets) {
      for (const g of this.targets.targets) this._pushLockCand(g, false);
    }
    // 候选变少时释放池尾对目标的引用（已销毁目标不被池子钉住）
    for (let i = P.n; i < prevN; i++) { const o = P.objs[i]; o.t = null; o.pos = null; }
    this._ccHp = null; this._ccNose = null;
    return P.list;
  }

  _pushLockCand(t, isAir) {
    if (!t || !t.alive || t.hidden || t.benched || t.crashed || t.off) return;
    if (t.group && !t.group.visible) return;
    const tp = t.pos || (t.group && t.group.position);
    if (!tp) return;
    if (this._ccNv !== 'off' && !(HOST.nightVisionScore(t) > 0.08)) return;
    const hp = this._ccHp;
    if (isAir && HOST.theater && HOST.theater.occluded(hp.x, hp.y, hp.z, tp.x, tp.y || 0, tp.z)) return;
    const ty = isAir ? tp.y : (tp.y || 0) + 0.9;
    const to = this._lockTo.set(tp.x - hp.x, ty - hp.y, tp.z - hp.z);
    const d = to.length();
    if (d < 1e-4) return;
    to.divideScalar(d);
    const ang = Math.acos(clamp(to.dot(this._ccNose), -1, 1)) * RAD2DEG;
    const P = this._candPool;
    let c = P.objs[P.n];
    if (!c) c = P.objs[P.n] = { t: null, isAir: false, d: 0, ang: 0, pos: null };
    P.n++;
    c.t = t; c.isAir = isAir; c.d = d; c.ang = ang; c.pos = tp;
    P.list.push(c);
  }

  cycleTarget() {
    this.apache.root.updateMatrixWorld(true);
    const nose = this._nose.copy(this.active && this.aimDir ? this.aimDir : this._nose.set(0, 0, 1).applyQuaternion(this.apache.root.quaternion));
    const hp = this.apache.root.position;
    const cands = this._collectLockCandidates(hp, nose);
    if (!cands.length) {
      this._manualLock = null;
      toast('当前战场暂无可切换目标');
      return null;
    }
    cands.sort((a, b) => (a.ang - b.ang) * 4 + (a.d - b.d) * 0.05);
    const idx = cands.findIndex(c => c.t === this._manualLock);
    const next = cands[(idx + 1) % cands.length];
    this._manualLock = next.t;
    toast(`锁定目标：${next.t.label || next.t.type || '目标'} (${Math.round(next.d * U2M)}m)`);
    return next.t;
  }

  // 目标锁定框与屏外方位箭头更新（FPV 与第三人称火控通用）
  updateLockHud(dt, matrixReady = false) {
    // 发现/锁定分级规范：
    // 全向取视野内或手动指定目标；超出火控锥（空 32°/地 30°）显示虚线框，进入火控锥转实线绿框并累积照射锁定。
    let lock = null, lockD = 1e9, lockAngDeg = 180;
    if (!matrixReady) this.apache.root.updateMatrixWorld(true);
    const nose = this._nose.copy(this.active && this.aimDir
      ? this.aimDir
      : this._nose.set(0, 0, 1).applyQuaternion(this.apache.root.quaternion));
    const hp = this.apache.root.position;
    const lookingUp = nose.y > -0.05;

    const cands = this._collectLockCandidates(hp, nose);
    if (this._manualLock) {
      let m = null;
      for (let i = 0; i < cands.length; i++) if (cands[i].t === this._manualLock) { m = cands[i]; break; }
      if (m) {
        lock = m.t; lockD = m.d; lockAngDeg = m.ang;
      } else {
        this._manualLock = null;
      }
    }
    if (!lock && cands.length) {
      let airCand = null, gndCand = null;
      for (const c of cands) {
        if (c.isAir) {
          if (!airCand || c.ang < airCand.ang || (Math.abs(c.ang - airCand.ang) < 3 && c.d < airCand.d)) airCand = c;
        } else {
          if (!gndCand || c.ang < gndCand.ang || (Math.abs(c.ang - gndCand.ang) < 3 && c.d < gndCand.d)) gndCand = c;
        }
      }
      const airInCone = airCand && airCand.ang <= 32;
      const gndInCone = gndCand && gndCand.ang <= 30;
      const pick = (airInCone && gndInCone)
        ? ((lookingUp || airCand.ang <= gndCand.ang) ? airCand : gndCand)
        : airInCone ? airCand
        : gndInCone ? gndCand
        : (airCand && (!gndCand || airCand.ang < gndCand.ang)) ? airCand : gndCand;
      if (pick) { lock = pick.t; lockD = pick.d; lockAngDeg = pick.ang; }
    }

    // M2 景深聚焦数据与火控统一锁定目标
    this.lockD = lock ? lockD : 0;
    const lockEl = UI('fp-lock'), arrEl = UI('fp-arr');
    const C = this._lk;
    if (!lock || !lockEl) {
      this._lastLockTarget = null;
      this._lastLockKey = '';
      this.lockedTarget = null;
      this.lockProg = 0;
      if (C.mode !== 'off') {
        C.mode = 'off';
        if (lockEl) { lockEl.style.display = 'none'; lockEl.classList.remove('locked', 'seeking'); }
        if (arrEl) arrEl.style.display = 'none';
        const lEl0 = UI('fp-arr-label');
        if (lEl0) lEl0.style.display = 'none';
      }
      return;
    }

    const tp0 = lock.type || lock.key || '';
    const isAirTarget = tp0 === 'drone' || tp0 === 'balloon' || tp0 === 'plane' || tp0 === 'enemy';
    const lockCone = isAirTarget ? 32 : 30;
    const isLocked = lockAngDeg <= lockCone;
    this.lockedTarget = isLocked ? lock : null;
    if (isLocked) this.lockProg = Math.min(1, (this.lockProg || 0) + (dt || 0.016) * 2.5);
    else this.lockProg = 0;

    // 建议武器（按目标类型给出快捷键提示）
    const wTip = (tp0 === 'tank' || tp0 === 'sam' || tp0 === 'radar') ? '建议：F 地狱火'
      : (tp0 === 'enemy' || tp0 === 'plane') ? '建议：G 机炮 · F 地狱火'
      : (tp0 === 'drone' || tp0 === 'balloon') ? '建议：G 机炮'
      : '建议：G 机炮 · X 火箭';

    // 锁定变化检测：新目标进入有效火控锥时触发确认音（对象级比对防同名丢失）
    const lockKey = lock.label || lock.type || '';
    if (isLocked && (lock !== this._lastLockTarget || lockKey !== this._lastLockKey)) {
      this._lastLockTarget = lock;
      this._lastLockKey = lockKey;
      this.lockProg = 0.25;
      if (this.onSfx) this.onSfx('lock');
    } else if (!isLocked && lock === this._lastLockTarget) {
      this._lastLockTarget = null;
      this._lastLockKey = '';
      this.lockProg = 0;
    }

    const v = this._v.copy(lock.pos || lock.group.position).project(this.W.camera);
    const onScr = v.z < 1 && Math.abs(v.x) < 0.92 && Math.abs(v.y) < 0.88;
    if (onScr) {
      // 屏内：方框贴目标 + 距离数字；箭头/标签隐藏
      if (C.mode !== 'box') {
        C.mode = 'box';
        lockEl.style.display = 'block';
        arrEl.style.display = 'none';
        const lEl1 = UI('fp-arr-label');
        if (lEl1) lEl1.style.display = 'none';
      }
      if (isLocked) {
        if (!lockEl.classList.contains('locked')) {
          lockEl.classList.add('locked');
          lockEl.classList.remove('seeking');
        }
        const wEl = UI('fp-lock-w');
        if (wEl && wEl.textContent !== wTip) wEl.textContent = wTip;
      } else {
        if (!lockEl.classList.contains('seeking')) {
          lockEl.classList.add('seeking');
          lockEl.classList.remove('locked');
        }
        const wEl = UI('fp-lock-w');
        const sTip = '转向捕获 / 未锁定';
        if (wEl && wEl.textContent !== sTip) wEl.textContent = sTip;
      }
      // 亚像素抖动不写 DOM
      const px = Math.round((v.x * 0.5 + 0.5) * innerWidth);
      const py = Math.round((-v.y * 0.5 + 0.5) * innerHeight);
      if (px !== C.x) { C.x = px; lockEl.style.left = px + 'px'; }
      if (py !== C.y) { C.y = py; lockEl.style.top = py + 'px'; }
      const dm = Math.round(lockD * U2M);
      if (dm !== C.d) { C.d = dm; UI('fp-lock-d').textContent = dm + ' m'; }
    } else {
      // 屏外：边缘方位箭头；当 v.z > 1（目标在相机背后）必须反转 NDC 坐标符号，否则反向 180°。
      const lEl = UI('fp-arr-label');
      if (C.mode !== 'arrow') {
        C.mode = 'arrow';
        lockEl.style.display = 'none';
        arrEl.style.display = 'block';
        if (lEl) lEl.style.display = 'block';
      }
      const sx = v.z > 1 ? -v.x : v.x, sy = v.z > 1 ? -v.y : v.y;
      const ang = Math.atan2(sy, sx);
      const px = Math.round(innerWidth / 2 + Math.cos(ang) * 170);
      const py = Math.round(innerHeight / 2 - Math.sin(ang) * 170);
      if (px !== C.x) { C.x = px; arrEl.style.left = px + 'px'; }
      if (py !== C.y) { C.y = py; arrEl.style.top = py + 'px'; }
      if (lEl) {
        const lt = (lock.label || lock.type || '目标') + ' · ' + (isLocked ? wTip : '转向捕获 / 未锁定');
        if (C.lt !== lt) { C.lt = lt; lEl.textContent = lt; }
        const ly = py + 18;
        if (ly !== C.ly) { C.ly = ly; lEl.style.top = ly + 'px'; }
        if (px !== C.lx) { C.lx = px; lEl.style.left = px + 'px'; }
      }
      // 旋转量按 0.5° 量化
      if (Math.abs(ang - C.ang) > 0.0087) {
        C.ang = ang;
        arrEl.style.transform = `translate(-50%,-50%) rotate(${-ang}rad)`;
      }
    }
  }

  // v6-g2：IHADSS 布局读数节流。旧实现每帧对 #sortie-nav 调 getBoundingClientRect，
  // 短横屏再加 getComputedStyle(brand)——同帧 updateLockHud 刚写过锁定框
  // style.left/top，读布局会强制同步重排。导航条/标题格只在界面切换时移动，
  // 0.25s 刷新一次即可；视口尺寸变化立即失效。
  _ihadssLayout(w, h) {
    const C = this._ihLay || (this._ihLay = { t: -1e9, w: -1, h: -1, navRect: null, slot: null });
    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    if (C.w === w && C.h === h && now - C.t < 250 && now >= C.t) return C;
    C.t = now; C.w = w; C.h = h;
    const body = document.body;
    const navEl = UI('sortie-nav');
    const navVis = !!(navEl && !navEl.hidden && body && body.classList.contains('sortie-visible'));
    C.navRect = navVis && navEl.getBoundingClientRect ? navEl.getBoundingClientRect() : null;
    const brand = h <= 480 && w > 600 && w <= 900 && body && body.classList.contains('app-play') ? UI('brand') : null;
    C.slot = brand && getComputedStyle(brand).visibility === 'hidden' ? brand.getBoundingClientRect() : null;
    return C;
  }

  // AH-64E IHADSS 真实航电平显绘制：航向带 / 人工地平线与俯仰梯 / 左侧空速扭矩 / 右侧雷达高度与 VSI / 提前量
  _drawIhadss() {
    if (typeof innerWidth === 'undefined' || typeof innerHeight === 'undefined' || typeof window === 'undefined') return;
    const cv = UI('fp-ihadss');
    if (!cv || !this.active || typeof cv.getContext !== 'function') return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(innerWidth)), h = Math.max(1, Math.floor(innerHeight));
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (this._ihadssW !== pw || this._ihadssH !== ph) {
      cv.width = pw; cv.height = ph;
      this._ihadssW = pw; this._ihadssH = ph;
      this._ihadssCtx = cv.getContext('2d');
    }
    const ctx = this._ihadssCtx;
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const nv = HOST.nightVision && HOST.nightVision.getMode ? HOST.nightVision.getMode() : 'off';
    const col = nv === 'whitehot' ? 'rgba(220,255,235,0.88)' : nv === 'blackhot' ? 'rgba(30,220,120,0.92)' : 'rgba(105,255,155,0.82)';
    const dim = nv === 'blackhot' ? 'rgba(20,140,80,0.52)' : 'rgba(105,255,155,0.34)';
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 1.25;
    ctx.font = '11px monospace';

    const cx = w * 0.5, cy = h * 0.5;
    // 1. 轻量座舱顶梁与斜撑剪影（低透明度，提供空间包围感而不遮挡战斗视野）
    ctx.save();
    ctx.strokeStyle = 'rgba(10,16,14,0.42)';
    ctx.lineWidth = Math.max(6, Math.min(14, w * 0.01));
    ctx.beginPath();
    ctx.moveTo(w * 0.08, 0); ctx.lineTo(w * 0.02, h * 0.42);
    ctx.moveTo(w * 0.92, 0); ctx.lineTo(w * 0.98, h * 0.42);
    ctx.moveTo(0, h * 0.05); ctx.lineTo(w, h * 0.05);
    ctx.stroke();
    ctx.restore();

    // 2. 顶部航向罗盘带（Heading Tape）
    const hdgDeg = (((FLY.yaw * 180 / PI) % 360) + 360) % 360;
    const lay = this._ihadssLayout(w, h);
    const navRect = lay.navRect;
    const tapeLayout = fpHeadingTapeLayout(w, h, navRect);
    // 短横屏触控布局把标题格让给航向带，避免顶部遥测覆盖刻度。
    const slot = lay.slot;
    const tapeW = slot ? Math.min(tapeLayout.tapeW, slot.width) : tapeLayout.tapeW;
    const tapeY = slot ? slot.top + 31 : tapeLayout.tapeY;
    ctx.save();
    if (slot) {
      ctx.translate(slot.left + slot.width / 2 - cx, 0);
      ctx.fillStyle = 'rgba(3,12,15,0.88)';
      ctx.fillRect(cx - tapeW / 2 - 5, tapeY - 39, tapeW + 10, 52);
      ctx.fillStyle = col;
    }
    const pxPerDeg = tapeW / 90;
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - tapeW * 0.5, tapeY - 22, tapeW, 34);
    ctx.clip();
    const startDeg = Math.floor((hdgDeg - 48) / 5) * 5;
    for (let deg = startDeg; deg <= hdgDeg + 48; deg += 5) {
      const dx = (deg - hdgDeg) * pxPerDeg;
      const x = cx + dx;
      const dNorm = ((deg % 360) + 360) % 360;
      const major = dNorm % 15 === 0;
      ctx.beginPath();
      ctx.moveTo(x, tapeY);
      ctx.lineTo(x, tapeY - (major ? 7 : 4));
      ctx.stroke();
      if (dNorm % 30 === 0) {
        const lbl = dNorm === 0 ? 'N' : dNorm === 90 ? 'E' : dNorm === 180 ? 'S' : dNorm === 270 ? 'W' : String(dNorm / 10).padStart(2, '0');
        ctx.textAlign = 'center';
        ctx.fillText(lbl, x, tapeY - 10);
      }
    }
    // FARP 基地方位菱形游标 + 当前目标方位三角游标
    const m = HOST.S && HOST.S._mission;
    const home = (m && m.deployment && m.deployment.home) || { x: 0, z: 0 };
    const hAng = (((Math.atan2(home.x - FLY.x, home.z - FLY.z) * 180 / PI) - hdgDeg + 540) % 360) - 180;
    if (Math.abs(hAng) <= 45) {
      const hx = cx + hAng * pxPerDeg;
      ctx.beginPath();
      ctx.moveTo(hx, tapeY + 2); ctx.lineTo(hx + 4, tapeY + 6);
      ctx.lineTo(hx, tapeY + 10); ctx.lineTo(hx - 4, tapeY + 6);
      ctx.closePath(); ctx.stroke();
    }
    if (this.lockedTarget && (this.lockedTarget.pos || this.lockedTarget.group)) {
      const tp = this.lockedTarget.pos || this.lockedTarget.group.position;
      const tAng = (((Math.atan2(tp.x - FLY.x, tp.z - FLY.z) * 180 / PI) - hdgDeg + 540) % 360) - 180;
      if (Math.abs(tAng) <= 45) {
        const tx = cx + tAng * pxPerDeg;
        ctx.beginPath();
        ctx.moveTo(tx, tapeY + 2); ctx.lineTo(tx - 4, tapeY + 9); ctx.lineTo(tx + 4, tapeY + 9);
        ctx.closePath(); ctx.fill();
      }
    }
    ctx.restore();
    // 航向中央指示线与数字框
    ctx.beginPath();
    ctx.moveTo(cx, tapeY + 1); ctx.lineTo(cx - 4, tapeY + 7); ctx.lineTo(cx + 4, tapeY + 7); ctx.closePath(); ctx.stroke();
    ctx.strokeRect(cx - 20, tapeY - 36, 40, 15);
    ctx.textAlign = 'center';
    ctx.fillText(String(Math.round(hdgDeg) % 360).padStart(3, '0'), cx, tapeY - 25);
    ctx.restore();

    // 3. 中央人工地平线与俯仰梯（Pitch Ladder）
    const pitchDeg = -(FLY.pitch || 0) * (180 / PI);
    const pxPerPitch = Math.min(3.4, h * 0.0045);
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - 140, cy - 135, 280, 270);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(FLY.roll || 0);
    for (let p = -60; p <= 40; p += 10) {
      const y = (pitchDeg - p) * pxPerPitch;
      if (Math.abs(y) > 130) continue;
      if (p === 0) {
        ctx.strokeStyle = dim;
        ctx.beginPath();
        ctx.moveTo(-110, y); ctx.lineTo(-34, y);
        ctx.moveTo(34, y); ctx.lineTo(110, y);
        ctx.stroke();
        ctx.strokeStyle = col;
      } else {
        if (p < 0) ctx.setLineDash([4, 3]); else ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(-58, y); ctx.lineTo(-26, y); ctx.lineTo(-26, y + (p > 0 ? 5 : -5));
        ctx.moveTo(58, y); ctx.lineTo(26, y); ctx.lineTo(26, y + (p > 0 ? 5 : -5));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.textAlign = 'right'; ctx.fillText(String(p), -62, y + 4);
        ctx.textAlign = 'left'; ctx.fillText(String(p), 62, y + 4);
      }
    }
    ctx.restore();

    // 4. 左侧：速度与发动机扭矩（TRQ%）/ 气动状态（IGE / VRS）
    if (w >= 540) {
      const lx = Math.max(24, cx - Math.min(240, w * 0.28));
      const trq = Math.round(clamp(28 + Math.abs(this.spd) * 2.8 + Math.max(0, this.vy) * 6 + (FLY.ige > 1.05 ? -6 : 0), 18, 108));
      ctx.textAlign = 'right';
      ctx.strokeRect(lx - 58, cy - 12, 58, 22);
      ctx.fillText(String(Math.round(this.spd * U2M * 3.6)).padStart(3, ' ') + ' KM', lx - 4, cy + 3);
      ctx.fillText('TRQ ' + trq + '%', lx, cy - 26);
      if (FLY.vrs) {
        ctx.save(); ctx.strokeStyle = '#ff5a4a'; ctx.fillStyle = '#ff5a4a';
        ctx.strokeRect(lx - 78, cy + 20, 78, 18);
        ctx.fillText('VRS PULL UP', lx - 4, cy + 33);
        ctx.restore();
      } else if (FLY.ige > 1.04) {
        ctx.fillText('IGE', lx, cy + 30);
      }

      // 5. 右侧：雷达高度 AGL + 垂直速度 VSI
      const rx = Math.min(w - 24, cx + Math.min(240, w * 0.28));
      const ground = HOST.groundHeightAt ? HOST.groundHeightAt(FLY.x, FLY.z) : 0;
      const aglM = Math.max(0, Math.round((FLY.alt - ground) * U2M));
      ctx.textAlign = 'left';
      ctx.strokeRect(rx, cy - 12, 60, 22);
      ctx.fillText(String(aglM).padStart(3, ' ') + ' M', rx + 5, cy + 3);
      const vsi = Math.round(this.vy * U2M);
      ctx.fillText('VSI ' + (vsi >= 0 ? '+' : '') + vsi, rx, cy - 26);
      if (this.lockD > 0) {
        ctx.fillText((this.lockProg >= 0.95 ? 'LASER ON ' : 'ACQ ') + Math.round(this.lockD * U2M) + 'M', rx, cy + 30);
      }
    }

    // 6. 空中锁定目标提前量引导环（Lead Pip）
    if (this.lockedTarget && this.lockedTarget.vel && (this.lockedTarget.pos || this.lockedTarget.group)) {
      const tp = this.lockedTarget.pos || this.lockedTarget.group.position;
      const tv = this.lockedTarget.vel;
      // v6-g2：弹速与曳光同源（rig.gunVel=355u/s）；旧写死 260 使提前量放大约 1.37 倍
      const gunVel = (this.rig && this.rig.gunVel) || 355;
      const tHit = this.lockD / gunVel;
      const lead = this._v.set(tp.x + (tv.x || 0) * tHit, tp.y + (tv.y || 0) * tHit, tp.z + (tv.z || 0) * tHit).project(this.W.camera);
      if (lead.z < 1 && Math.abs(lead.x) < 0.95 && Math.abs(lead.y) < 0.95) {
        const lpx = (lead.x * 0.5 + 0.5) * w, lpy = (-lead.y * 0.5 + 0.5) * h;
        ctx.beginPath(); ctx.arc(lpx, lpy, 7, 0, PI * 2); ctx.stroke();
      }
    }

    // 7. 威胁与交战状态平显指示（与 97-threatfeedback 单一事实源同源）
    const tf = HOST.threatFeedback ? (HOST.threatFeedback.peek ? HOST.threatFeedback.peek() : HOST.threatFeedback.state()) : null;
    if (tf && !tf.hudUnavailable && tf.top && tf.top.tier >= 2 && tf.displayIhadss) {
      const tCol = tf.top.tier >= 4 ? '#ff5a4a' : tf.top.severity === 'caution' ? '#8ed4bd' : tf.top.tier === 3 ? '#ffb347' : '#ffe066';
      const ty = h - Math.max(82, h * 0.14);
      ctx.save();
      ctx.strokeStyle = tCol; ctx.fillStyle = tCol;
      ctx.textAlign = 'center';
      ctx.strokeRect(cx - 72, ty - 14, 144, 20);
      ctx.fillText(tf.displayIhadss, cx, ty);
      ctx.restore();
    }
  }

  // 鼠标（指针锁定期间由 70-app 转发）。水平 yaw 只累加一次——
  // 重复两行会让同一 movementX 产生双倍转向（Phase 0 已确认缺陷）
  // 灵敏度用 this.sens（enter 时按面板滑块设置，默认 0.004）
  // 最终闭环修复（首帧异常隔离·一次性消费）：仅当存在 acquisition 且其
  // state==='armed' 时，本事件被当作该 acquisition 的首条 mousemove：
  //   - 巨幅（|dx|>120 或 |dy|>120——锁定伪影特征）→ 只做 vPitch 钳制并丢弃
  //   - 小幅（合法快速瞄准）→ 正常处理
  // 无论哪种都立即置 consumed（一次性）。acq 已 consumed / 不存在时，
  // 后续任何大小的输入均正常生效——确保"mousemove 先于 pointerlockchange
  // 消费首帧"后，随之而来的合法 >120px 快速输入不会被当第二个首帧丢弃。
  // 不再用永久阈值过滤（会吞合法快速甩鼠）。
  mouse(dx, dy) {
    const acq = this._plAcq;
    if (acq && acq.state === 'armed') {
      acq.state = 'consumed';                  // 一次性：本 acquisition 首条后立即解除
      if (Math.abs(dx) > 120 || Math.abs(dy) > 120) {
        this.vPitch = clamp(this.vPitch, -1.05, 1.82);   // 巨幅锁定伪影：丢弃
        return;
      }
      // 小幅首帧（合法快速瞄准）：正常处理
    }
    this.vYaw -= dx * this.sens;
    // 2026-10-14：鼠标下移 = 机头下俯（与 FPS 瞄准习惯一致，原为反向，用户反馈难以俯冲）
    // 俯仰输入范围 -1.05..1.82（pitch 上限 1.0 ≈ 57°，相机再追加下视 ≈ 总 72°）
    this.vPitch = clamp(this.vPitch + dy * this.sens, -1.05, 1.82);
  }
}
