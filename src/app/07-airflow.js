// ============================================================
// 07-airflow.js — 确定性阵风/低空气流纯逻辑模型（0x 工具区）
// 零 THREE、零 DOM、零跨文件引用；缺省值与 05-config WIND 对齐，
// 与现有风场的关系：默认基向/基准风速取值与 05-config WIND 一致
// （dir 2.30 / speed 1.15），由高编号调用方把 windVec(t) 的
// [bx, bz] 注入 sample，模型只做高度整形与阵风叠加，不另起矛盾风场。
// 确定性：多频率正弦叠加，无 Math.random / 时钟；同输入逐位同输出。
// ============================================================

// 调谐常量（tuned constants）：含义见各行注释
const AIRFLOW = {
  dir: 2.30,        // 基向（弧度，XZ 平面，与 WIND.dir 一致）
  speed: 1.15,      // 基准风速 u/s（与 WIND.speed 一致，约二级微风）
  altFull: 15,      // 均值风达到全额的高度 u（近地按 35%→100% 线性恢复）
  groundKeep: 0.35, // 近地均值保留比（地面摩擦衰减）
  gustAlt: 3,       // 阵风高度包络起振高度 u（低于此阵风快速衰减）
  gustTop: 60,      // 阵风高度包络归零高度 u（高空阵风弱）
  gustAmp: 0.55,    // 阵风水平分量总权重（相对基准风速）
  vertAmp: 0.35,    // 阵风垂直分量总权重（相对基准风速，弱于水平）
  canyonMax: 3,     // 峡谷增强系数 amp 上限
};
// —— 本地小工具（加 af 前缀，防单 IIFE 拼接重名；不引用 00-utils）——
function _afNum(v, dflt) {
  return (typeof v === 'number' && Number.isFinite(v)) ? v : dflt;
}
function _afClamp(v, a, b) {
  return v < a ? a : (v > b ? b : v);
}
function _afPathMask(x, z, c) {
  const segs = c.segments;
  if (!Array.isArray(segs) || !segs.length) return 0;
  const hw = Math.max(0.5, _afNum(c.halfWidth, 5));
  let best = 1e9;
  for (let i = 0; i < segs.length; i++) {
    const g = segs[i];
    const ax = _afNum(g.ax, 0), az = _afNum(g.az, 0);
    const dx = _afNum(g.dx, _afNum(g.bx, ax) - ax);
    const dz = _afNum(g.dz, _afNum(g.bz, az) - az);
    const ll = dx * dx + dz * dz;
    let u = ll > 1e-8 ? ((x - ax) * dx + (z - az) * dz) / ll : 0;
    u = _afClamp(u, 0, 1);
    const px = ax + dx * u - x, pz = az + dz * u - z;
    const d = px * px + pz * pz;
    if (d < best) best = d;
  }
  const q = Math.sqrt(best) / hw;
  return Math.exp(-q * q);
}
// 峡谷遮罩：优先折线路径；否则沿 z/x 向直线峡谷
function _afCanyonMask(x, z, c) {
  if (c && Array.isArray(c.segments) && c.segments.length) return _afPathMask(x, z, c);
  const hw = _afNum(c.halfWidth, 0);
  if (!(hw > 0)) return 0;
  const d = (c.axis === 'x') ? Math.abs(z - _afNum(c.cz, 0)) : Math.abs(x - _afNum(c.cx, 0));
  const q = d / hw;
  return Math.exp(-q * q);
}
// 核心：纯计算，把结果写入 out（out 必为对象），返回 out
function _afCore(t, x, z, alt, intensity, dir, speed, canyon, bx, bz, out) {
  t = _afClamp(_afNum(t, 0), -1e6, 1e6);
  x = _afClamp(_afNum(x, 0), -500, 500);
  z = _afClamp(_afNum(z, 0), -500, 500);
  alt = _afClamp(_afNum(alt, 0), 0, 200);
  intensity = _afClamp(_afNum(intensity, 1), 0, 1);
  // 强度 0 完全关闭（训练/展示局语义）：直接归零
  if (intensity === 0) {
    out.x = 0; out.y = 0; out.z = 0; out.gust = 0;
    return out;
  }
  dir = _afNum(dir, AIRFLOW.dir);
  speed = Math.max(0, _afNum(speed, AIRFLOW.speed));
  // 均值风：注入优先（衔接 windVec），缺省按 dir/speed 合成；近地衰减
  const meanK = AIRFLOW.groundKeep + (1 - AIRFLOW.groundKeep) * _afClamp(alt / AIRFLOW.altFull, 0, 1);
  let mx, mz;
  if (Number.isFinite(bx) && Number.isFinite(bz)) {
    mx = bx * meanK; mz = bz * meanK;
  } else {
    mx = Math.sin(dir) * speed * meanK;
    mz = Math.cos(dir) * speed * meanK;
  }
  // 阵风高度包络：近地起振、高空衰减，中空最强
  const gustAlt = _afClamp(Math.min(alt / AIRFLOW.gustAlt, 1) * (1 - alt / AIRFLOW.gustTop), 0, 1);
  // 峡谷增强：只放大阵风 + 沿 canyon 轴向的裹挟推送
  const amp = _afClamp(_afNum(canyon && canyon.amp, 0), 0, AIRFLOW.canyonMax);
  const mask = amp > 0 ? _afCanyonMask(x, z, canyon) : 0;
  const boost = 1 + amp * mask;
  // 确定性多频率正弦（空间+时间相位，保证不同位置/时刻不完全同步）
  const gk = intensity * speed * gustAlt * boost;
  const gx = gk * AIRFLOW.gustAmp * (
    0.636 * Math.sin(t * 0.9 + x * 0.11 + z * 0.05) +
    0.364 * Math.sin(t * 1.7 + z * 0.13 - x * 0.07));
  const gz = gk * AIRFLOW.gustAmp * (
    0.636 * Math.sin(t * 0.83 + x * 0.06 - z * 0.09 + 1.3) +
    0.364 * Math.sin(t * 1.53 - x * 0.11 + z * 0.08 + 2.1));
  const gy = gk * AIRFLOW.vertAmp * (
    0.6 * Math.sin(t * 1.31 + x * 0.05 + z * 0.07 + 0.7) +
    0.4 * Math.sin(t * 2.17 - z * 0.06 + 2.9));
  out.x = mx + gx;
  out.y = gy;
  out.z = mz + gz;
  // 峡谷裹挟：沿轴向的定向推送（强度门控，随包络）
  if (mask > 0 && gk > 0) {
    const push = intensity * speed * gustAlt * amp * mask * 0.25;
    if (canyon && canyon.axis === 'x') out.x += push;
    else out.z += push;
  }
  // 阵风强度：阵风向量模相对基准风速（无量纲，供 FPV/飞行抖动取用）
  out.gust = _afClamp(Math.sqrt(gx * gx + gy * gy + gz * gz) / Math.max(speed, 0.2), 0, 2);
  return out;
}

class AirflowModel {
  // opts: { intensity, dir, speed, canyon:{cx,cz,halfWidth,amp,axis} }
  constructor(opts) {
    opts = opts || {};
    this._init = {
      intensity: _afClamp(_afNum(opts.intensity, 1), 0, 1),
      dir: _afNum(opts.dir, AIRFLOW.dir),
      speed: Math.max(0, _afNum(opts.speed, AIRFLOW.speed)),
      canyon: {
        cx: _afNum(opts.canyon && opts.canyon.cx, 0),
        cz: _afNum(opts.canyon && opts.canyon.cz, 0),
        halfWidth: Math.max(0, _afNum(opts.canyon && opts.canyon.halfWidth, 0)),
        amp: _afClamp(_afNum(opts.canyon && opts.canyon.amp, 0), 0, AIRFLOW.canyonMax),
        axis: (opts.canyon && opts.canyon.axis === 'x') ? 'x' : 'z',
        segments: opts.canyon && Array.isArray(opts.canyon.segments)
          ? opts.canyon.segments.map(g => ({ ax: _afNum(g.ax, 0), az: _afNum(g.az, 0),
            dx: _afNum(g.dx, _afNum(g.bx, g.ax) - _afNum(g.ax, 0)),
            dz: _afNum(g.dz, _afNum(g.bz, g.az) - _afNum(g.az, 0)) })) : null,
      },
    };
    this._cur = JSON.parse(JSON.stringify(this._init));
    this._out = { x: 0, y: 0, z: 0, gust: 0 }; // 内部复用输出（避免每帧分配）
  }
  setIntensity(v) { this._cur.intensity = _afClamp(_afNum(v, this._cur.intensity), 0, 1); }
  setBaseWind(dir, speed) {
    this._cur.dir = _afNum(dir, this._cur.dir);
    this._cur.speed = Math.max(0, _afNum(speed, this._cur.speed));
  }
  setCanyon(c) {
    c = c || {};
    if (c.cx !== undefined) this._cur.canyon.cx = _afNum(c.cx, this._cur.canyon.cx);
    if (c.cz !== undefined) this._cur.canyon.cz = _afNum(c.cz, this._cur.canyon.cz);
    if (c.halfWidth !== undefined) this._cur.canyon.halfWidth = Math.max(0, _afNum(c.halfWidth, this._cur.canyon.halfWidth));
    if (c.amp !== undefined) this._cur.canyon.amp = _afClamp(_afNum(c.amp, this._cur.canyon.amp), 0, AIRFLOW.canyonMax);
    if (c.axis === 'x' || c.axis === 'z') this._cur.canyon.axis = c.axis;
    if (c.segments !== undefined) this._cur.canyon.segments = Array.isArray(c.segments)
      ? c.segments.map(g => ({ ax: _afNum(g.ax, 0), az: _afNum(g.az, 0),
        dx: _afNum(g.dx, _afNum(g.bx, g.ax) - _afNum(g.ax, 0)),
        dz: _afNum(g.dz, _afNum(g.bz, g.az) - _afNum(g.az, 0)) })) : null;
  }
  // 采样：t 秒，x/z 位置 u，alt 离地高度 u；out 省略则复用内部对象（调用方需拷贝留存）
  // 第三方基风注入：opt { bx, bz } 为 windVec(t) 时直接衔接，不另起风场
  sample(t, x, z, alt, out, opt) {
    out = (out && typeof out === 'object') ? out : this._out;
    opt = opt || {};
    return _afCore(t, x, z, alt, this._cur.intensity, this._cur.dir, this._cur.speed,
      this._cur.canyon, opt.bx, opt.bz, out);
  }
  state() { return JSON.parse(JSON.stringify(this._cur)); } // 只读快照
  reset() { this._cur = JSON.parse(JSON.stringify(this._init)); } // 回构造初值
}

// 无状态纯函数：opt { intensity, dir, speed, canyon, bx, bz, out }
function airflowSample(t, x, z, alt, opt) {
  opt = opt || {};
  const out = (opt.out && typeof opt.out === 'object') ? opt.out : { x: 0, y: 0, z: 0, gust: 0 };
  return _afCore(t, x, z, alt, _afClamp(_afNum(opt.intensity, 1), 0, 1),
    _afNum(opt.dir, AIRFLOW.dir), Math.max(0, _afNum(opt.speed, AIRFLOW.speed)),
    opt.canyon || null, opt.bx, opt.bz, out);
}
