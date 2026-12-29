// ============================================================
// 70-killcam.js — 击毁特写镜头（2026-10-19 体验批 E1）
// ============================================================
// 游戏模式任务进行中击毁车辆（坦克/卡车类，不含油桶）时：镜头切到目标侧面
// 低机位，绕爆炸点缓慢环绕推近，整个世界放慢到 1/4，上下黑边 + 小字提示；
// 1.6s（最后一个目标 2.4s）后经约 0.35s 平滑过渡回原视角（v7-fix，旧为硬切）。任意键/点击可提前跳过。
// 频率：最后一个目标必触发；其余同一类击毁之间至少隔 14s 真实时间，
// 连锁殉爆（t._chain）不触发——避免频繁打断操作。
// 实现：不改 orbit/FPView 的状态，只在它们写完相机之后覆盖本帧相机位姿；
// 结束后 orbit/FPView 照常重写相机，回切过渡只在其后做插值覆盖（不改它们的状态）；
// 复位/重试/结算回放调用 killcamEnd() 立即结束，过渡不残留。
// 开关：localStorage ah64_killcam='0' 关闭；自动化测试（webdriver）不触发，
// 世界慢动作在 webdriver 下也不生效（保旧测试的时间推进不变）。
// ============================================================

const KC = {
  on: false, t: 0, dur: 1.6, last: -1e9,
  x: 0, gy: 0, z: 0, r: 2, a0: 0, d: 8, h: 2.5, fov0: 0,
  // v7-fix：特写结束后的短时回切过渡（旧实现硬切回原视角）。
  // blending=true 期间每帧在 orbit/FPView 写完相机后，从特写末帧位姿平滑插值到本帧原视角位姿。
  blending: false, bt: 0, bDur: 0.35,
  bars: null,
  allow: !(typeof navigator !== 'undefined' && navigator.webdriver),
};
HOST.killcam = KC;
const _kcLook = new THREE.Vector3();
const _kcFromPos = new THREE.Vector3();      // 过渡起点：特写末帧相机位置
const _kcFromQuat = new THREE.Quaternion();  // 过渡起点：特写末帧相机朝向
let _kcFromFov = 42;
const _kcToPos = new THREE.Vector3(), _kcToQuat = new THREE.Quaternion();

function _kcPrefOn() {
  try { return localStorage.getItem('ah64_killcam') !== '0'; } catch (e) { return true; }
}

function _kcGround(x, z) {
  return (rig && rig._groundH) ? rig._groundH(x, z) : 0;
}

function _kcBars(show) {
  if (!KC.bars) {
    const el = document.createElement('div');
    el.id = 'killcam-bars';
    if (typeof el.setAttribute === 'function') {
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      el.setAttribute('aria-label', '击毁特写');
    }
    el.innerHTML = '<i></i><i></i><span>击毁特写</span><button id="killcam-skip" type="button">跳过特写</button>';
    const st = document.createElement('style');
    st.textContent =
      '#killcam-bars{position:fixed;inset:0;pointer-events:none;z-index:30;opacity:0;transition:opacity .18s}' +
      '#killcam-bars.on{opacity:1}' +
      '#killcam-bars i{position:absolute;left:0;right:0;height:9vh;background:#000}' +
      '#killcam-bars i:first-child{top:0}#killcam-bars i:nth-child(2){bottom:0}' +
      '#killcam-bars span{position:absolute;right:3vw;bottom:3vh;color:#e9d7b0;font:13px/1 sans-serif;letter-spacing:.12em;opacity:.8}' +
      '#killcam-skip{position:absolute;right:3vw;bottom:7vh;min-width:44px;min-height:44px;padding:8px 12px;' +
      'border:1px solid rgba(233,215,176,.65);border-radius:4px;background:rgba(12,18,22,.86);color:#f5e7c8;' +
      'font:12px/1 sans-serif;cursor:pointer;pointer-events:auto}' +
      '#killcam-skip:focus-visible{outline:2px solid #edc38b;outline-offset:3px}' +
      'body.kc-on #fp-hud,body.kc-on #mission,body.kc-on #panel,body.kc-on #hud-top,body.kc-on #views,body.kc-on #guide,body.kc-on #labels{opacity:0;transition:opacity .15s}';
    document.head.appendChild(st);
    document.body.appendChild(el);
    const skip = typeof el.querySelector === 'function' ? el.querySelector('#killcam-skip') : null;
    if (skip) skip.onclick = e => { e.preventDefault(); e.stopPropagation(); _kcFinish(); };
    KC.bars = el;
  }
  KC.bars.classList.toggle('on', show);
  document.body.classList.toggle('kc-on', show);
}

// 击毁回调里调用：满足条件就开始特写，返回是否开始
function killcamTry(t, final) {
  if (!KC.allow || KC.on || !t || !t.pos || S._reducedMotion) return false;
  if (appState.mode !== 'play' || !S._mission || S._mission.phase !== 'active') return false;
  if (HOST.cutsceneState && HOST.cutsceneState.isOn && HOST.cutsceneState.isOn()) return false;
  if (HOST.camSeq && HOST.camSeq.owner) return false;
  if (!_kcPrefOn()) return false;
  const now = performance.now();
  if (!final) {
    // 常规战斗击毁默认不打断玩家驾驶连贯性，仅最终收官目标（或用户显式开启 all）触发特写。
    let allMode = false;
    try { allMode = localStorage.getItem('ah64_killcam') === 'all'; } catch (_) {}
    if (!allMode || t.type === 'barrel' || t._chain) return false;
    if (now - KC.last < 14000) return false;
  }
  KC.last = now;
  KC.on = true; KC.t = 0; KC.dur = final ? 2.4 : 1.6;
  KC.x = t.pos.x; KC.z = t.pos.z; KC.gy = _kcGround(KC.x, KC.z);
  KC.r = Math.max(1.2, t.radius || 2);
  const hp = apache.root.position;
  // 从目标看向直升机的水平方位，再侧转约 65°：既看得到爆炸正面，又不是座舱同一视线
  KC.a0 = Math.atan2(hp.x - KC.x, hp.z - KC.z) + (KC.last % 2 < 1 ? 1.15 : -1.15);
  KC.d = 4.5 + KC.r * 2.2;
  KC.h = 1.2 + KC.r * 0.55;
  // v7-fix：上一段回切过渡未完时又触发新特写——相机 fov 正处于插值中，沿用原视角 fov0
  const wasBlending = KC.blending;
  KC.blending = false; KC.bt = 0;
  if (!wasBlending) KC.fov0 = W.camera.fov;
  S._slowmo = Math.max(S._slowmo || 0, KC.dur);
  _kcBars(true);
  return true;
}

// 立即结束（复位/重试/结算回放/离开游戏）：特写与回切过渡一并收起，不留任何残留。
function killcamEnd() {
  const blending = KC.blending;
  KC.blending = false; KC.bt = 0;
  if (!KC.on && !blending) return;
  KC.on = false;
  S._slowmo = 0;
  if (Math.abs(W.camera.fov - KC.fov0) > 1e-4) { W.camera.fov = KC.fov0; W.camera.updateProjectionMatrix(); }
  _kcBars(false);
}
KC.end = killcamEnd;   // v6-g3：任务复位经 HOST.killcam.end() 收起残留特写（v7-fix：含回切过渡）

// v7-fix：自然到时 / 玩家按键跳过——收起慢动作与黑边，进入约 0.35s 的回切过渡
function _kcFinish() {
  if (!KC.on) return;
  const cam = W.camera;
  _kcFromPos.copy(cam.position);
  _kcFromQuat.copy(cam.quaternion);
  _kcFromFov = cam.fov;
  KC.on = false;
  S._slowmo = 0;
  _kcBars(false);
  KC.blending = true; KC.bt = 0;
}

// 回切过渡一帧：w=0 为特写末帧位姿，w=1 为本帧 orbit/FPView 写好的原视角位姿
function _kcBlend(rawDt) {
  KC.bt += rawDt;
  const cam = W.camera;
  const e = Math.min(1, KC.bt / KC.bDur);
  if (e >= 1) {
    KC.blending = false; KC.bt = 0;
    if (Math.abs(cam.fov - KC.fov0) > 1e-4) { cam.fov = KC.fov0; cam.updateProjectionMatrix(); }
    return;
  }
  const w = e * e * (3 - 2 * e);
  // 目标位姿先拷进暂存（three 的 slerpQuaternions 先 copy(qa)，与 this 同对象会丢目标）
  _kcToPos.copy(cam.position); _kcToQuat.copy(cam.quaternion);
  cam.position.copy(_kcFromPos).lerp(_kcToPos, w);
  cam.quaternion.copy(_kcFromQuat).slerp(_kcToQuat, w);
  const fov = _kcFromFov + (KC.fov0 - _kcFromFov) * w;
  if (Math.abs(cam.fov - fov) > 1e-4) { cam.fov = fov; cam.updateProjectionMatrix(); }
}

// 每帧在 orbit/FPView 写完相机之后调用（真实时钟 rawDt）
function killcamUpdate(rawDt) {
  if (!KC.on && !KC.blending) return;
  if (S._reducedMotion) { killcamEnd(); return; }
  if (appState.mode !== 'play' || !S._mission || S._mission.phase === 'idle') { killcamEnd(); return; }
  if (KC.blending) { _kcBlend(rawDt); return; }
  KC.t += rawDt;
  killcamPose(KC, Math.min(1, KC.t / KC.dur));
  if (KC.t >= KC.dur) _kcFinish();
}

// 击毁特写机位（v4 抽出，70-replay 结算回放复用同一套构图）：
// o={x,gy,z,r,a0,d,h} 目标中心/地面高/半径/起始方位/距离/高度；e=进度 0..1
function killcamPose(o, e) {
  const ee = e * e * (3 - 2 * e);
  const a = o.a0 + 0.5 * ee;            // 缓慢环绕约 29°
  const d = o.d * (1 - 0.15 * ee);      // 同时轻微推近
  const cx = o.x + Math.sin(a) * d, cz = o.z + Math.cos(a) * d;
  const cy = Math.max(o.gy + o.h + 0.6 * ee, _kcGround(cx, cz) + 0.9);
  const cam = W.camera;
  cam.position.set(cx, cy, cz);
  _kcLook.set(o.x, o.gy + o.r * 0.45 + 0.4, o.z);
  cam.lookAt(_kcLook);
  if (Math.abs(cam.fov - 42) > 1e-4) { cam.fov = 42; cam.updateProjectionMatrix(); }
}

// 任意键 / 点击提前跳过（消费事件防穿透触发机位/重置/引擎熄火）
// v7-fix：跳过同样走短时回切过渡（不再硬切）
addEventListener('keydown', e => { if (KC.on && KC.t > 0.25) { e.preventDefault(); e.stopImmediatePropagation(); _kcFinish(); } }, true);
addEventListener('pointerdown', e => { if (KC.on && KC.t > 0.25) { e.preventDefault(); e.stopImmediatePropagation(); _kcFinish(); } }, true);
