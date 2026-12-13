// ============================================================
// 94-nightvision.js — 专业夜视传感器（纯逻辑，无 DOM/THREE/随机源）
// ============================================================
// 定位：现有 70-nightops 的 FLIR 只是"全画面单色着色 + 材质自发光"，
// 本模块补上真正的传感器数值层——按目标热信号调节可发现性。
// 三档热成像（flir/whitehot/blackhot）共用同一套探测物理，区别只在
// 显示极性（由 Composer final shader 的 uThermal/uPolarity 消费），
// 因此 visibility 与模式无关、只与 off 有关；update 产出的热目标
// 强度列表（对象引用 + heat）供材质高亮 / FPV 锁定 / 发现提示消费。
//
//   模式：off → flir → whitehot → blackhot → off（cycle 循环，
//         setMode 非法值钳制为 off；切换/reset 清热表，无残留）
//   可发现性 visibility(desc)：0..1，off 恒 0
//     desc = { temp(℃), dist(u), ambient(0..1 微光),
//              rain(0..1), fog(0..1), cover(0..1), facing(0..1) }
//     也兼容 visibility(pos)：{x,y,z} 按距原点距离折算 dist
//     非有限输入一律按"最不利"兜底（temp→0, dist→极大, rain/fog→1,
//     cover→1, facing→0），永不抛异常、恒返回 0..1。
//   update(dt, ctx)：ctx = { targets:[...], ambient/rain/fog（共享环境，
//     单目标字段优先）}，heat > 0.02 才入表（过滤不可见），按 heat 降序。
//     返回全新数组 + 全新条目（改返回不污染内部）；条目 ref 保持
//     调用方对象引用（材质/锁定层凭引用找原目标）。
//   getMode()：模式标量（HUD 热路径零分配）；state() 返回完整隔离快照。
//
// 确定性：全篇无 Math.random/Date/performance/clock/THREE/DOM，
// 同输入必同输出（纯 pytest 可测；见 tools/tests_pure/test_nightvision.py）。
// 拓扑：94 高编号，仅经 HOST.makeNightVision 对外提供工厂，不读低编号符号。
// ============================================================

const NIGHTVISION_MODES = ['off', 'flir', 'whitehot', 'blackhot'];

// 探测参数表（唯一数值源；纯 pytest 关系断言与此表同源）
const NIGHTVISION_CFG = {
  TEMP_BASE: 10,    // 环境基底温度 ℃（≤此温度对比度为 0，如冷机体/地面）
  TEMP_SPAN: 60,    // 满对比温升 ℃（70℃ 发动机 = 1，人体 37℃ ≈ 0.45）
  RANGE: 60,        // 特征探测距离 u（平方反比拐点：RANGE 处衰减到一半）
  HOT_MIN: 0.02,    // 入表门限（过滤不可见目标，热表只留"值得显示"的）
  DARK_GAIN: 0.55,  // 黑夜保底增益（热成像不依赖微光，黑夜仍可用）
  WET_K: 0.6,       // 雨/雾单项最大衰减系数（暴雨×0.4，浓雾×0.4，可叠乘）
  BACK_K: 0.35,     // 冷背保底（发动机尾焰被挡仍有漏热，不会全 0）
};

function _clamp01(x) {
  if (!Number.isFinite(x)) return 0;
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

class NightVisionModel {
  constructor(opts = {}) {
    this.cfg = Object.assign({}, NIGHTVISION_CFG, opts.cfg || {});  // 参数可注入（纯 pytest 可测）
    this.mode = 'off';
    this._hot = [];   // 当前热目标强度表 [{ ref, heat }]
    this._hotPool = [];
    this._desc = {};
    this._heatOrder = (a, b) => b.heat - a.heat;
    this._t = 0;      // 累计驱动时长（确定性累加，非时钟）
  }

  // ---------- 模式 ----------
  cycle() {
    const i = NIGHTVISION_MODES.indexOf(this.mode);
    return this.setMode(NIGHTVISION_MODES[(i + 1) % NIGHTVISION_MODES.length]);
  }

  setMode(m) {
    this.mode = NIGHTVISION_MODES.includes(m) ? m : 'off';
    this._hot.length = 0;   // 模式切换无残留：热表清零
    this._hotPool.length = 0;
    return this.mode;
  }

  reset() {
    this.mode = 'off';
    this._hot.length = 0;
    this._hotPool.length = 0;
    this._t = 0;
  }

  // HUD 只关心当前模式，避免为读一个字段复制整个热目标表。
  getMode() { return this.mode; }

  // ---------- 可发现性（纯函数，无副作用） ----------
  // desc 字段缺失/NaN/Infinity 一律按最不利兜底；off 恒返回 0。
  visibility(desc) {
    if (this.mode === 'off') return 0;
    const C = this.cfg;
    const d = (desc && typeof desc === 'object') ? desc : {};
    // 兼容 visibility(pos)：{x,y,z} 或 {pos:{x,y,z}} 按距原点距离折算 dist
    let dist = d.dist;
    const pp = (d.pos && typeof d.pos === 'object') ? d.pos : d;
    if (!Number.isFinite(dist) && Number.isFinite(pp.x) && Number.isFinite(pp.z)) {
      const y = Number.isFinite(pp.y) ? pp.y : 0;
      dist = Math.sqrt(pp.x * pp.x + y * y + pp.z * pp.z);
    }
    if (!Number.isFinite(dist) || dist < 0) dist = 1e9;   // 非法距离按极远计
    const temp = Number.isFinite(d.temp) ? d.temp : C.TEMP_BASE - 1;  // 非法温度按无对比计
    const contrast = _clamp01((temp - C.TEMP_BASE) / C.TEMP_SPAN);
    const range = 1 / (1 + (dist / C.RANGE) * (dist / C.RANGE));
    const ambientF = C.DARK_GAIN + (1 - C.DARK_GAIN) * _clamp01(d.ambient);
    const rain = Number.isFinite(d.rain) ? _clamp01(d.rain) : 1;      // 非法天气按最恶劣计
    const fog = Number.isFinite(d.fog) ? _clamp01(d.fog) : 1;
    const weather = (1 - C.WET_K * rain) * (1 - C.WET_K * fog);
    const cover = Number.isFinite(d.cover) ? _clamp01(d.cover) : 1;   // 非法掩体按全遮挡计
    const facing = Number.isFinite(d.facing) ? _clamp01(d.facing) : 0;
    const aspect = (1 - cover) * (C.BACK_K + (1 - C.BACK_K) * facing);
    const v = contrast * range * ambientF * weather * aspect;
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  // ---------- 主更新：产出热目标强度列表 ----------
  // ctx = { targets: [...], ambient/rain/fog }（共享环境；单目标同名字段优先）
  update(dt, ctx) {
    return this.updateFast(dt, ctx).map(e => ({ ref: e.ref, heat: e.heat }));
  }

  // 内部逐帧通道：返回值仅供接线层同步消费，不作为公开隔离快照。
  updateFast(dt, ctx) {
    if (Number.isFinite(dt) && dt > 0) this._t += dt;
    this._hot.length = 0;
    if (this.mode === 'off') return this._hot;
    const c = (ctx && typeof ctx === 'object') ? ctx : {};
    const list = Array.isArray(c.targets) ? c.targets : [];
    for (const t of list) {
      if (!t || typeof t !== 'object') continue;
      const d = this._desc;
      d.temp = t.temp; d.dist = t.dist; d.x = t.x; d.y = t.y; d.z = t.z; d.pos = t.pos;
      d.ambient = t.ambient !== undefined ? t.ambient : c.ambient;
      d.rain = t.rain !== undefined ? t.rain : c.rain;
      d.fog = t.fog !== undefined ? t.fog : c.fog;
      d.cover = t.cover; d.facing = t.facing;
      const heat = this.visibility(d);
      if (heat > this.cfg.HOT_MIN) {
        const i = this._hot.length;
        const entry = this._hotPool[i] || (this._hotPool[i] = { ref: null, heat: 0 });
        entry.ref = t.ref !== undefined ? t.ref : t; entry.heat = heat;
        this._hot.push(entry);
      }
    }
    this._hot.sort(this._heatOrder);   // 确定性排序：强度降序
    return this._hot;
  }

  // ---------- 只读遥测（__dbg / 测试断言一律读此状态源） ----------
  state() {
    return {
      mode: this.mode,
      n: this._hot.length,
      hot: this._hot.map(e => ({ ref: e.ref, heat: e.heat })),  // 全新条目：外部篡改不污染内部
    };
  }
}

// 经 HOST 注册工厂——70-app/70-start 接线层经宿主槽位取用（84/86/87/89 同款模式）。
HOST.makeNightVision = (opts) => new NightVisionModel(opts);
