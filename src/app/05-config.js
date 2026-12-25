// ============================================================
// 05-config.js — 模型实测常量与部件绑定表
// 所有数值来自 tools/exact_bounds.py 对 assets/apache_v2.glb 的实测
// ============================================================

// glTF 已转成 Y-up：X = 左右（+X 右），Y = 上，Z = 前后（+Z 机头方向）
// 原始包围盒 min(-3.2459, -1.2944, -4.5179) max(3.2125, 2.0409, 4.7848)
const MODEL_MIN_Y = -1.2944;      // 轮胎最低点
const MODEL_LIFT = -MODEL_MIN_Y;  // 整机上抬，让轮胎落在 y=0
const GROUND_Y = 0;

// 地面停放俯仰角：模型尾轮支柱偏短（尾轮最低点比主轮高 0.686u，相距 6.18u），
// 按 DVIDS 实照 AH-64 为后三点布局、停放时三点全部接地（机身近水平）。
// 绕主轮轴上仰 atan(0.686/6.18)=6.33° 使尾轮同时触地；起飞后姿态渐变回水平。
const GROUND_PITCH = -0.1107;     // rad（rotation.x 负值 = 机头上仰）
const GROUND_PITCH_COMP = -0.2444; // root 沿 y 补偿，保证主轮仍在 y=0

const AC = {
  length: 9.3027,     // Z 向总长（含旋翼投影）
  width: 6.4583,      // X 向总宽（旋翼直径）
  height: 3.3353,
  rotorRadius: 3.23,  // 主旋翼半径
  // 枢轴（已加 MODEL_LIFT 后的世界坐标）
  mainRotorPivot: [-0.0167, 0.9531 + MODEL_LIFT, 1.5556],
  tailRotorPivot: [0.3621, 1.1404 + MODEL_LIFT, -3.6174],
  radarPivot: [-0.0167, 1.1389 + MODEL_LIFT, 1.5556],
};

// 节点名 -> 逻辑部件。仅保留 60-model.js 实际消费的键（涂装标识/挂载武器/链炮）。
// 旋翼/雷达经 this.get('MainRotor_Pivot'/'TailRotor_Pivot'/'Radar_Pivot') 直绑；
// 轮组/短翼/尾梁/机身等其余部件不在分组表（爆炸视图遍历全部网格，标签走 LABELS）。
// 2026-09 维护：清理无消费者死键（mainRotor/tailRotor/radar/wheels/wing/
// tailWheel/tailBoom/body——经全仓搜索确认零引用）。
const PART_GROUPS = {
  // 美军（US Army 绿）标识
  armyDecals: ['Decal_Star_L', 'Decal_Star_R', 'Decal_Text_L', 'Decal_Text_R',
               'TailNum_L', 'TailNum_R'],
  // 陆战队（低可视灰）标识
  usmcDecals: ['USMC_Insignia_L', 'USMC_Insignia_R', 'USMC_MARINES_L', 'USMC_MARINES_R',
               'USMC_Serial_L', 'USMC_Serial_R'],
  // 挂架武器：AGM-114 地狱火 8 枚（模型实测，每侧 2×2 挂架）
  hellfire: ['Cylinder', 'Cylinder.001', 'Cylinder.002', 'Cylinder.003',
             'Cylinder.004', 'Cylinder.005', 'Cylinder.006', 'Cylinder.007'],
  // M261 火箭巢 ×2（左右各一）：烘焙在短翼 BODY.001 里的第二原语子网格，
  // 材质 USMC_LowVis_Gun，X ±1.15~1.556，Y -0.647~-0.356，Z 1.08~2.06
  rocketPod: ['Cube007_1'],
  // 机头腹部 M230 30mm 链炮：炮管 + 炮体 + 供弹/支架
  gun: ['Cylinder.014', 'Cylinder.019', 'BezierCurve'],
};

// M230 链炮实弹参数（AH-64A 型 625 发/分，备弹 1200 发）
const GUN = { RPM: 625, AMMO: 1200 };

// phys1（2026-10-23）统一重力：真实 9.8 米/秒² ÷ 1 单位 2.27 米 = 4.32 单位/秒²
const G_U = 4.32;

// 审核 2026-10-25：全库唯一的世界单位→米换算常量。
// 背景：基准取自 AC 旋翼直径 6.4583u = 14.63m ⇒ 1u ≈ 2.27m（见 16-targetmodels.js 的尺寸比例真实化）。
// 历史上存在 1u≈2m 的旧值残留，导致同一块 HUD 上"离地高度"（按 2.27）与"到目标距离"
// （按 2）用了两把尺子、差 12%。此后所有 u→m 显示/换算一律引用此常量，不得再写字面量。
const U2M = 2.27;
const U2M_INV = 1 / U2M;   // m→u：资产按真实米制建模时用它缩放（等价于 /2.27）

// Hydra 70 火箭参数（M261 火箭巢 ×2，每巢 19 管 = 38 发；
// 实弹出巢 45m/s、约 1.1 秒燃尽到 739m/s。phys1：出巢 20u/s（=45m/s，同实弹），
// 1.1 秒内加到 160u/s（≈360m/s，取实弹一半——再快肉眼看不清弹体和尾烟）。旧值 12→58u/s 太慢像"飘"）
const ROCKET = { AMMO: 38, RIPPLE_SEC: 0.14, V0: 20, VMAX: 160, ACC: 127 };

// 主旋翼额定转速（AH-64 为 289 RPM）
const RPM_NOMINAL = 289;
const SPIN_UP_SEC = 8.5;     // 0 -> 100% 用时
const SPIN_DOWN_SEC = 14.0;  // 100% -> 0 用时（惯性大，停得慢）
// 尾桨与主旋翼的转速比（AH-64 传动比约 4.9:1，反向）
const TAIL_RATIO = -4.9;

// 渲染质量统一配置：低档位同时降低像素、后处理和高密度特效成本。
// 高清档不直接把设备 DPR 再乘两倍，避免高分屏上出现平方级像素开销。
// P0 扩展：shadow=阴影贴图尺寸 / shadowRadius=PCF 半径 / reflect=倒影更新模式
//   （0=关 1=低频每3帧 2=实时每帧）
// 审核 2026-10-25 订正：
//   · effects = 高密度特效统一系数——经 applyQuality → washfx.setQualityEffects →
//     各粒子系统的 setQuality 真实收口「活跃粒子上限」（涡环/草地/水花/碎屑/沙尘）。
//     低档降粒子量走的就是这个字段，不要另立一个重复的系数。
//   · aniso 于 2026-10-25 起**真正下发**：applyQuality 调 applySceneAniso() 遍历场景
//     统一设置各贴图各向异性。此前该字段无消费（各贴图硬编码 8），是死配置。
const QUALITY_PRESETS = {
  '0.75': { scale: 0.75, levels: 2, effects: 0.55, shadow: 1024, shadowRadius: 1.0, shadowFar: 0,    csm: false, reflect: 0, aniso: 4, ssao: false },
  '1':    { scale: 1.00, levels: 4, effects: 1.00, shadow: 2048, shadowRadius: 1.4, shadowFar: 1024, csm: true,  reflect: 1, aniso: 6, ssao: false },
  '1.5':  { scale: 1.25, levels: 4, effects: 1.00, shadow: 4096, shadowRadius: 1.6, shadowFar: 2048, csm: true,  reflect: 2, aniso: 8, ssao: true },
  '2':    { scale: 1.50, levels: 4, effects: 1.00, shadow: 4096, shadowRadius: 1.6, shadowFar: 2048, csm: true,  reflect: 2, aniso: 16, ssao: true },
};
function qualityPreset(q) {
  return QUALITY_PRESETS[String(q)] || QUALITY_PRESETS['1'];
}

// 审核 2026-10-25：把画质档的 aniso 真正下发到场景贴图（此前该字段无消费）。
// 遍历场景与常用资源，给所有带 map 的材质贴图设置各向异性；受 GPU 上限钳制。
// 幂等：可重复调用（切档时再走一遍即可）。不重建材质，只改 texture.anisotropy。
function applySceneAniso(renderer, scene, aniso) {
  if (!renderer || !scene || !aniso) return 0;
  const maxA = renderer.capabilities ? renderer.capabilities.getMaxAnisotropy() : aniso;
  const a = Math.max(1, Math.min(aniso, maxA));
  const seen = new Set();
  let n = 0;
  const once = t => {
    if (!t || seen.has(t)) return;
    seen.add(t);
    if (t.anisotropy !== a) { t.anisotropy = a; t.needsUpdate = true; n++; }
  };
  scene.traverse(o => {
    const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : null);
    if (!mats) return;
    for (const m of mats) {
      if (!m) continue;
      once(m.map); once(m.normalMap); once(m.roughnessMap);
      once(m.metalnessMap); once(m.emissiveMap); once(m.alphaMap); once(m.aoMap);
    }
  });
  return n;
}

// ---------- P3-⑦ 湖面倒影 ----------
// 水面相对地平面的下沉量：与浮筒平台台面（y=0）错层避免共面闪烁，
// 同时也是倒影镜像平面高度（19-reflect.js / 30-world.js 引用）
const WATER_Y = -0.5;   // 湖面比浮台甲板低 0.5u（干舷），2026-10-19

// ---------- P3-⑧ 环境风 ----------
// 展示页用一条缓变的定向风：风向缓慢摆动、风速低频起伏（纯正弦，可复现）。
// 下洗云团/贴花/草浪/水沫整体被吹向下风向，悬停越高偏移越大。
const WIND = {
  dir: 2.30,        // 平均风向（XZ 平面弧度）
  speed: 1.15,      // 平均风速 u/s（1u≈2m → 约 2.3 m/s，二级微风）
  sway: 0.22,       // 风向摆动幅度（弧度）
  swayT: 21,        // 风向摆动周期 s
  gustT: 13,        // 阵风起伏周期 s
};
// 返回 t 时刻风向量 [x, z]（u/s）。
// v7-fix：每帧多处调用，不再每次新建数组——默认写入并返回共享暂存 windVec._out，
// 调用方须当场解构/读取、不得持有引用；需要长期保存时传入自己的 out（[x, z] 两元数组）。
// 现有调用方（28-washfx、70-loop、79-weather）全部当场解构，语义不变。
function windVec(t, out) {
  const o = out || windVec._out;
  const a = WIND.dir + Math.sin(t / WIND.swayT) * WIND.sway;
  const s = WIND.speed * (0.72 + 0.28 * Math.sin(t * TAU / WIND.gustT + 1.7));
  o[0] = Math.sin(a) * s; o[1] = Math.cos(a) * s;
  return o;
}
windVec._out = [0, 0];

// ---------- 敌方基地位置（2026-10-15 用户反馈"基地离机场太近、贴脸"）----------
// 唯一真源：16-targets / 16-targetscenery / 16-town / 81-narrative / 82-cutscene /
// 70-mission 全部从这里取。1u≈2.27m：z=75 ≈ 170m（旧值 42 ≈ 95m）。
// 位置在远景沙丘环（r 31.5~48u）之外的平地上，从停机坪看要越过沙丘走廊才到基地。
// FLY_BOUND = 飞行边界（旧 ±58u 只够到旧基地北墙，现放宽到能飞过基地和北侧小镇）。
const BASE_C = { x: 0, z: 75 };
const FLY_BOUND = 110;
