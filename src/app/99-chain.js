// ============================================================
// 99-chain.js — Sprint 5 环境可破坏与战术连锁（纯逻辑，零 THREE / 零 DOM）
// ============================================================
// 三个环境设施 + 连锁效果（全部状态可经 reset() 清零，任务重开/切地形/补给调用）：
//   1) 供电站 power：炸毁后 SAM 火力削弱（samPowerMul 0.45，84-samwar 经 rate 乘数消费）
//   2) 油库   oil  ：炸毁后 30 秒浓烟遮蔽带（smokeActive()，70-hud _smokeSunOcc 与烟柱消费）
//   3) 桥梁   bridge：炸毁后切断增援车队（convoyCut()，70-battlefield 拦截 targets.convoy / converge）
//
// 纯逻辑：输入 worldPos/power/dt，输出状态与 killEvent 队列；随机只走注入 rng（默认固定种子）。
// 拓扑：本文件（99）顶层符号 CHAIN_CFG / ChainModule 不得被低编号模块直接引用；
// 低编号经 HOST.makeChain() 工厂槽取用（与 84/93 同款模式）。
// ============================================================
const CHAIN_CFG = {
  OIL_SMOKE_SEC: 30,        // 油库浓烟持续时间（秒）——需求「30 秒浓烟遮蔽带」
  OIL_SMOKE_R: 4.2,         // 烟柱命中判定/遮蔽半径（u）
  OIL_SMOKE_H: 16,          // 烟柱高度（u）
  OIL_SMOKE_DENS: 0.65,     // 单柱遮蔽密度（与 70-hud _smokeSunOcc 同口径 0..0.8）
  SAM_POWER_MUL: 0.45,      // 供电站被毁后 SAM 响应速率乘数（削弱）
  HIT_SLOP: 0.9,            // 命中容差（u，与 81-narrative hitTest 同口径）
  DEFS: [
    { key: 'power',  label: '供电站', hp: 2, radius: 2.0, dx: -28, dz: -10 },
    { key: 'oil',    label: '油库',   hp: 1, radius: 1.8, dx: 26,  dz: 6 },
    { key: 'bridge', label: '桥梁',   hp: 2, radius: 2.6, dx: 8,   dz: 30 },
  ],
};

class ChainModule {
  constructor(opts = {}) {
    const ox = (opts.offset && opts.offset.x) || 0, oz = (opts.offset && opts.offset.z) || 0;
    const bcx = (opts.baseCenter && opts.baseCenter.x) || 0, bcz = (opts.baseCenter && opts.baseCenter.z) || 0;
    this.objects = CHAIN_CFG.DEFS.map(d => ({
      key: d.key, label: d.label, hp: d.hp, hp0: d.hp, radius: d.radius,
      x: bcx + d.dx + ox, z: bcz + d.dz + oz, alive: true, destroyedAt: -1,
    }));
    this._smokeT = 0;          // 油库浓烟剩余秒数
    this._queue = [];          // 摧毁事件队列（消费方每帧出队）
    this._t = 0;
    this._offX = ox; this._offZ = oz;
  }

  _obj(key) { return this.objects.find(o => o.key === key) || null; }
  aliveOf(key) { const o = this._obj(key); return !!(o && o.alive); }

  // 命中检测（武器世界坐标 + 威力）：命中存活设施扣血，归零则摧毁并产 killEvent
  hitTest(worldPos, power) {
    if (!worldPos || !Number.isFinite(worldPos.x) || !Number.isFinite(worldPos.z)) return null;
    let best = null, bestD = 1e9;
    for (const o of this.objects) {
      if (!o.alive) continue;
      const d = Math.hypot(worldPos.x - o.x, (worldPos.y - 1.0) * 0.6, worldPos.z - o.z);
      if (d < o.radius + CHAIN_CFG.HIT_SLOP && d < bestD) { best = o; bestD = d; }
    }
    if (!best) return null;
    const res = (HOST && HOST.arcade && typeof HOST.arcade.targetResMul === 'function')
      ? (HOST.arcade.targetResMul() || 1) : 1;
    best.hp -= (power || 1) / res;
    if (best.hp <= 0) { best.hp = 0; this._destroy(best); }
    return best;
  }

  _destroy(o) {
    if (!o.alive) return;
    o.alive = false;
    o.destroyedAt = this._t;
    if (o.key === 'oil') this._smokeT = CHAIN_CFG.OIL_SMOKE_SEC;
    const ev = { key: o.key, label: o.label, x: o.x, z: o.z };
    this._queue.push(ev);
  }

  _consume() { return this._queue.length ? this._queue.shift() : null; }

  // 每帧推进：浓烟倒计时
  update(dt) {
    const d = +dt || 0;
    if (d > 0) this._t += d;
    if (this._smokeT > 0) this._smokeT = Math.max(0, this._smokeT - d);
  }

  // —— 连锁派生量（消费方每帧读） ——
  samPowerMul() { return this.aliveOf('power') ? 1 : CHAIN_CFG.SAM_POWER_MUL; }
  smokeActive() { return this._smokeT > 0; }
  smokeLeft() { return +this._smokeT.toFixed(2); }
  convoyCut() { return !this.aliveOf('bridge'); }
  oilPos() { const o = this._obj('oil'); return o ? { x: o.x, z: o.z } : null; }

  // 镜头→太阳视线是否穿过油库浓烟（与 70-hud _smokeSunOcc 同口径贡献 0..0.8）
  smokeSunOcc(cam, sunDir) {
    if (!(this._smokeT > 0) || !cam || !sunDir) return 0;
    const o = this._obj('oil');
    if (!o) return 0;
    const hx = sunDir.x, hz = sunDir.z, h2 = hx * hx + hz * hz;
    if (h2 < 1e-4) return 0;
    const s = ((o.x - cam.x) * hx + (o.z - cam.z) * hz) / h2;
    if (s <= 0) return 0;
    const py = cam.y + s * sunDir.y;
    if (py < 0 || py > CHAIN_CFG.OIL_SMOKE_H) return 0;
    const dx = cam.x + s * hx - o.x, dz = cam.z + s * hz - o.z;
    const dh = Math.sqrt(dx * dx + dz * dz);
    if (dh > CHAIN_CFG.OIL_SMOKE_R) return 0;
    const fade = Math.min(1, this._smokeT / 5);   // 最后 5 秒逐渐变淡
    return Math.min(0.8, CHAIN_CFG.OIL_SMOKE_DENS * (1 - dh / CHAIN_CFG.OIL_SMOKE_R) * fade + CHAIN_CFG.OIL_SMOKE_DENS * 0.5 * fade);
  }

  // 复位全部连锁状态（任务重开 / 切地形 / 补给 / 重置靶场调用）
  reset(offset) {
    for (const o of this.objects) { o.alive = true; o.hp = o.hp0; o.destroyedAt = -1; }
    this._smokeT = 0;
    this._queue.length = 0;
    this._t = 0;
    if (offset) this.setOffset(offset);
  }

  setOffset(offset) {
    const x = offset ? offset.x : 0, z = offset ? offset.z : 0;
    if (this._offX === undefined) { this._offX = 0; this._offZ = 0; }
    const dx = x - this._offX, dz = z - this._offZ;
    if (!dx && !dz) return;
    for (const o of this.objects) { o.x += dx; o.z += dz; }
    this._offX = x; this._offZ = z;
  }

  // 只读遥测
  state() {
    const out = { objects: {}, smokeT: +this._smokeT.toFixed(2), smokeActive: this.smokeActive(),
      samPowerMul: this.samPowerMul(), convoyCut: this.convoyCut(), killQueued: this._queue.length };
    for (const o of this.objects) out.objects[o.key] = { alive: o.alive, hp: +o.hp.toFixed(2), hp0: o.hp0, x: +o.x.toFixed(1), z: +o.z.toFixed(1), radius: o.radius, label: o.label };
    return out;
  }
}

if (typeof HOST !== 'undefined' && HOST) HOST.makeChain = opts => new ChainModule(opts);
