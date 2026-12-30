// ============================================================
// 91-levels.js — 游戏模式关卡表 + 目标/星级判定（P2，2026-10-13）
// ============================================================
// 纯数据 + 纯函数：零 THREE、零 DOM（tests_pure 直接 new Function 求值）。
// 设计见 docs/design/2026-10-13-showcase-game-split.md §5。
//   · 5 章 18 关，id '章-序'。ready:false = P3 制作中（地图上显示、不可进入）。
//   · variant：落到 70-mission 的既有玩法（MISSION_VARIANTS 键）；关卡只描述
//     挑战参数，真正开局仍走 startMission(variant)——不复制第二套任务状态机。
//   · objectives：任务内目标清单（显示 + 判定快照）；完成判定仍由各 variant 的
//     既有逻辑负责，二者语义一一对应（test_levels 守护）。
//   · scene.profile：独立空间场景；story：按ID派生的连续战役文案，不进入存档。
//   · sortie：布场保留局部坐标，任务入口统一平移；rally 为世界坐标且远离敌军运动范围。
//   · bonus：附加目标（结算时判定，决定是否能拿第三颗星）。
//   · stars：★ 通关；★★ 评级 ≥ stars.two；★★★ 评级 ≥ stars.three 且 bonus 全部完成。
// 拓扑：90+ 顶层符号不得被低编号引用——70 层经 HOST.levels 取用。
// ============================================================

const LEVEL_CHAPTERS = [
  { n: 1, name: '训练营', en: 'BOOT CAMP' },
  { n: 2, name: '基地防线', en: 'BASE DEFENSE' },
  { n: 3, name: '纵深打击', en: 'DEEP STRIKE' },
  { n: 4, name: '精英', en: 'ELITE' },
  { n: 5, name: '远征与决战', en: 'EXPEDITION' },
];

const LEVELS = [
  // —— 第一章 · 训练营（P3：每关只教一件事；靶场不还击，没有敌机） ——
  { id: '1-1', chapter: 1, name: '首飞', ready: true, variant: 'train_flight', mech: '飞行基础',
    scene: { env: 'day', weather: 'none', terrain: 'grass', profile: 'airfield' }, timeout: 600,
    intro: "通道中断，中队刚抵达南部机场。先完成检查飞行，依次穿过航点、稳住悬停，再回坪降落。",
    story: {
      operation: "晨星走廊",
      situation: "通道中断，中队刚抵达南部机场。先完成检查飞行，依次穿过航点、稳住悬停，再回坪降落。",
      outcome: "飞机状态正常，南部机场完成接收。",
      handoff: "前线急需支援，先完成武器校验。",
      location: "南部机场",
      time: "第一日·上午",
    },
    sortie: {
      offset: {"x": 0, "z": 0},
      rally: {"x": 0, "z": 0},
      returnRequired: false,
      cruiseSpeed: 36,
    },
    objectives: [{ type: 'rings', label: '依次穿过 3 个航点圈' },
                 { type: 'hover', label: '在悬停区稳住 10 秒' },
                 { type: 'land', label: '返回停机坪降落' }],
    bonus: [{ type: 'time_under', v: 120, label: '2 分钟内完成' }],
    stars: { two: 'A', three: 'S' } },
  { id: '1-2', chapter: 1, name: '机炮与火箭', ready: true, variant: 'train_weapons', mech: '两种武器',
    scene: { env: 'day', weather: 'none', terrain: 'desert', profile: 'quarry' }, timeout: 600,
    intro: "沿采石运输路进入封闭靶场。用机炮打卡车、火箭打油桶，熟悉石壁间的射击窗口。",
    story: {
      operation: "晨星走廊",
      situation: "沿采石运输路进入封闭靶场。用机炮打卡车、火箭打油桶，熟悉石壁间的射击窗口。",
      outcome: "机炮与火箭校验完成。",
      handoff: "敌方装甲正在机动，下一项训练检验锁定能力。",
      location: "机场东侧采石场",
      time: "第一日·午间",
    },
    sortie: {
      offset: {"x": 0, "z": 0},
      rally: {"x": 0, "z": 0},
      returnRequired: false,
      cruiseSpeed: 36,
    },
    objectives: [{ type: 'destroy_all', label: '摧毁 6 个静止靶' }],
    bonus: [{ type: 'min_acc', v: 0.35, label: '命中率不低于 35%' }],
    stars: { two: 'B', three: 'A' } },
  { id: '1-3', chapter: 1, name: '地狱火', ready: true, variant: 'train_hellfire', mech: '锁定 · 动目标',
    scene: { env: 'day', weather: 'none', terrain: 'desert', profile: 'riverbed' }, timeout: 300,
    intro: "三辆遥控坦克沿干河床来回机动。利用岸线稳住视野，锁定后用地狱火逐一点名。",
    story: {
      operation: "晨星走廊",
      situation: "三辆遥控坦克沿干河床来回机动。利用岸线稳住视野，锁定后用地狱火逐一点名。",
      outcome: "移动目标锁定通过。",
      handoff: "山口巡逻报告失联风险，救援组为出动提前演练。",
      location: "干河床靶道",
      time: "第一日·下午",
    },
    sortie: {
      offset: {"x": 0, "z": 0},
      rally: {"x": 0, "z": 0},
      returnRequired: false,
      cruiseSpeed: 36,
    },
    objectives: [{ type: 'destroy_all', label: '摧毁 3 辆移动坦克' }],
    bonus: [{ type: 'hellfire_only', label: '只用地狱火（不开机炮和火箭）' }],
    stars: { two: 'B', three: 'A' } },
  { id: '1-4', chapter: 1, name: '绞车救援', ready: true, variant: 'train_rescue', mech: '绞车 · 扬尘',
    scene: { env: 'dusk', weather: 'none', terrain: 'grass', profile: 'meadow' }, timeout: 300,
    intro: "救援组在机场外围演练。沿道路寻找烟柱，在草地上稳住悬停，把模拟伤员送回医疗坪。",
    story: {
      operation: "晨星走廊",
      situation: "救援组在机场外围演练。沿道路寻找烟柱，在草地上稳住悬停，把模拟伤员送回医疗坪。",
      outcome: "搜救组具备出动条件。",
      handoff: "敌方前哨正在截断机场外的补给公路。",
      location: "机场外围救援区",
      time: "第一日·黄昏",
    },
    sortie: {
      offset: {"x": 0, "z": 0},
      rally: {"x": 0, "z": 0},
      returnRequired: false,
      cruiseSpeed: 36,
    },
    objectives: [{ type: 'rescue', label: '救起幸存者并送抵停机坪' }],
    bonus: [{ type: 'time_under', v: 150, label: '2 分 30 秒内完成' }],
    stars: { two: 'A', three: 'S' } },

  // —— 第二章 · 基地防线 ——
  { id: '2-1', chapter: 2, name: '初次出击', ready: true, variant: 'standard', mech: '完整任务',
    unlockAfter: '1-1',   // 首飞通过即可进实战——其余训练关可跳过
    scene: { env: 'day', weather: 'none', terrain: 'desert', profile: 'outpost' }, timeout: 450,
    intro: "从友军后方起飞，经集结标识进入公路切口。清除前哨和补给车，为友军车队打开第一段道路，再返回基地。",
    story: {
      operation: "晨星走廊",
      situation: "从友军后方起飞，经集结标识进入公路切口。清除前哨和补给车，为友军车队打开第一段道路，再返回基地。",
      outcome: "机场外道路恢复通行。",
      handoff: "前哨记录出现友军飞行员的求救频率，立即转入搜索。",
      location: "南线公路切口",
      time: "第二日·上午",
    },
    sortie: {
      offset: {"x": -120, "z": 840},
      rally: {"x": -80.99, "z": 617.547},
      returnRequired: true,
      cruiseSpeed: 36,
    },
    objectives: [{ type: 'destroy_all', label: '摧毁前哨与补给车队' }],
    // P3c：独立布场——西侧前哨（坦克 2/卡车 2/油桶 2）+ 公路环线补给车 2；不出敌机
    layout: { noAir: true, brief: '前哨 6 个（坦克 2 · 卡车 2 · 油桶 2）+ 公路补给卡车 2', goal: '摧毁前哨与补给车队全部 8 个目标',
      hint: '先打公路上来回跑的补给车，免得它们跑远；前哨坦克会还击，保持 45 米以上距离用火箭和地狱火', units: [
      { type: 'tank', x: -24, z: 10 },
      { type: 'tank', x: -18, z: 16, mov: { kind: 'line', a: 0, half: 4, v: 1.3 } },
      { type: 'truck', x: -27, z: 15, ry: 2.2 },
      { type: 'truck', x: -21, z: 6, ry: 1.4 },
      { type: 'truck', x: -14, z: 22, mov: { kind: 'path', loop: [[-4, 29], [8, 27], [2, 14], [-14, 22]], vmax: 2.2 } },
      { type: 'truck', x: 2, z: 14, mov: { kind: 'path', loop: [[-14, 22], [-4, 29], [8, 27], [2, 14]], vmax: 2.2 } },
      { type: 'barrel', x: -26, z: 7 }, { type: 'barrel', x: -23, z: 19 },
    ] },
    bonus: [{ type: 'max_damage', v: 3, label: '机体损伤不超过 3' }],
    stars: { two: 'B', three: 'A' } },
  { id: '2-2', chapter: 2, name: '黄金时段', ready: true, variant: 'timed_rescue', mech: '双目标',
    scene: { env: 'dusk', weather: 'none', terrain: 'grass', profile: 'delta' }, timeout: 330,
    intro: "飞行员被困在三角洲断桥附近。经友军集结点沿河堤进入，清除搜捕部队，把他接回医疗坪。",
    story: {
      operation: "晨星走廊",
      situation: "飞行员被困在三角洲断桥附近。经友军集结点沿河堤进入，清除搜捕部队，把他接回医疗坪。",
      outcome: "飞行员获救，带回敌方油料集散地位置。",
      handoff: "友军补给尚未到齐，下一次出击必须节省弹药。",
      location: "三角洲断桥",
      time: "第二日·黄昏",
    },
    sortie: {
      offset: {"x": 160, "z": 900},
      rally: {"x": 111.419, "z": 678.96},
      returnRequired: true,
      cruiseSpeed: 36,
    },
    objectives: [{ type: 'destroy_all', label: '摧毁搜捕部队' },
                 { type: 'rescue', label: '救起幸存者并送抵停机坪' }],
    bonus: [{ type: 'time_under', v: 180, label: '3 分钟内完成' }],
    // P3c：幸存者改到 (22,8)；卡车 3 辆绕他搜捕（r7，相位错开），坦克 2 辆外围折返封锁；不出敌机
    layout: { noAir: true, brief: '搜捕卡车 3（绕着幸存者转）· 外围坦克 2 · 油桶 1', goal: '摧毁全部 6 个搜捕目标 + 救起幸存者送回停机坪',
      hint: '卡车绕着幸存者转圈，开火时别把炮口对着人；先清卡车再下去放绞车', rescueAt: { x: 22, z: 8 }, units: [
      { type: 'truck', x: 29, z: 8, mov: { kind: 'circle', cx: 22, cz: 8, r: 7, w: 0.32, ph: 0 } },
      { type: 'truck', x: 22, z: 15, mov: { kind: 'circle', cx: 22, cz: 8, r: 7, w: 0.32, ph: 2.1 } },
      { type: 'truck', x: 15, z: 8, mov: { kind: 'circle', cx: 22, cz: 8, r: 7, w: 0.32, ph: 4.2 } },
      { type: 'tank', x: 34, z: 3, mov: { kind: 'line', a: 0.3, half: 5, v: 1.2 } },   // game5：原 (10,2) 折返时离停机坪只剩 ~5u，移到幸存者外侧
      { type: 'tank', x: 14, z: 20, mov: { kind: 'line', a: 1.9, half: 4, v: 1.0 } },
      { type: 'barrel', x: 18, z: 15 },
    ] },
    stars: { two: 'B', three: 'A' } },
  { id: '2-3', threat: 0.9, chapter: 2, name: '精打细算', ready: true, variant: 'limited_ammo', mech: '弹药 · 燃油管理',
    scene: { env: 'day', weather: 'none', terrain: 'desert', profile: 'saltflat' }, timeout: 450,
    intro: "获救飞行员确认了盐池边的敌方油路。从后方坪出发，经堤道集结，用有限弹药摧毁加油点和守军，再返航。",
    story: {
      operation: "晨星走廊",
      situation: "获救飞行员确认了盐池边的敌方油路。从后方坪出发，经堤道集结，用有限弹药摧毁加油点和守军，再返航。",
      outcome: "南线敌军失去前沿油料补给。",
      handoff: "中部防空仍封住空中通路，下一步先拔雷达。",
      location: "盐碱洼地",
      time: "第三日·午间",
    },
    sortie: {
      offset: {"x": -210, "z": 880},
      rally: {"x": -145.571, "z": 662.0},
      returnRequired: true,
      cruiseSpeed: 36,
    },
    objectives: [{ type: 'destroy_all', label: '弹药减半下摧毁全部目标' }],
    bonus: [{ type: 'min_acc', v: 0.4, label: '命中率不低于 40%' }],
    // P3c：效率关——加油点 5 个目标挤在 2.5u 内（火箭溅射 2.8u + 油桶殉爆连锁），
    // 3 辆坦克分散在三个方向（逼你留地狱火），2 辆卡车往返巡逻（考验机炮点射）
    layout: { brief: '加油点（卡车 2 · 油桶 3，挤在一起）· 分散坦克 3 · 巡逻卡车 2', goal: '弹药减半下摧毁全部 10 个目标',
      hint: '先用一发火箭打加油点中心，溅射加油桶殉爆能一次清掉一片；地狱火留给三辆坦克', units: [
      { type: 'barrel', x: 17, z: 17 }, { type: 'barrel', x: 19, z: 18.2 }, { type: 'barrel', x: 17.8, z: 19.6 },
      { type: 'truck', x: 15.6, z: 19.2, ry: 0.9 }, { type: 'truck', x: 20.2, z: 16.2, ry: -2.3 },
      { type: 'tank', x: -20, z: 6 }, { type: 'tank', x: -6, z: 27 }, { type: 'tank', x: 26, z: 4 },
      { type: 'truck', x: -14, z: 18, mov: { kind: 'line', a: 1.2, half: 6, v: 1.6 } },
      { type: 'truck', x: 4, z: 22, mov: { kind: 'line', a: -0.4, half: 5, v: 1.3 } },
    ] },
    stars: { two: 'B', three: 'A' } },

  // —— 第三章 · 纵深打击 ——
  { id: '3-1', threat: 1.1, chapter: 3, name: '压制防空', ready: true, variant: 'sead_strike', mech: 'SAM · RWR · 热焰弹/箔条',
    scene: { env: 'day', weather: 'none', terrain: 'desert', profile: 'mesa' }, timeout: 450,
    intro: "经双脊入口集结，从侧翼接近台地阵地。先摧毁雷达和防空车，再清理护卫，为河谷打开空中走廊后返航。",
    story: {
      operation: "晨星走廊",
      situation: "经双脊入口集结，从侧翼接近台地阵地。先摧毁雷达和防空车，再清理护卫，为河谷打开空中走廊后返航。",
      outcome: "中部雷达网出现缺口。",
      handoff: "敌方直升机正在补位，必须先争取河谷上空。",
      location: "中部双脊台地",
      time: "第四日·上午",
    },
    sortie: {
      offset: {"x": 90, "z": 960},
      rally: {"x": 64.011, "z": 736.128},
      returnRequired: true,
      cruiseSpeed: 36,
    },
    // P3c：护卫坦克各守雷达/防空车 + 一辆中线折返；补给卡车 2 辆绕阵地环线、2 辆停在防空车旁；
    // 油桶围着弹药库（殉爆连锁）。2026-10-15 基地 z 42→75（05-config BASE_C），本关坐标同步 +33。radarFlak：雷达存活时 AA 频率 ×1.45，致盲后 ×0.6
    layout: { radarFlak: true, brief: '雷达站 · 防空车 · 弹药库 + 护卫坦克 3 · 补给卡车 4 · 油桶 3', goal: '摧毁雷达站与防空发射车，并清剿全部 10 个地面目标',
      hint: '雷达活着时地面火力更密，先从侧面打雷达；油桶围着弹药库，一发火箭能连锁殉爆', units: [
      { type: 'tank', x: 14, z: 65 }, { type: 'tank', x: -19, z: 76 },
      { type: 'tank', x: 0, z: 69, mov: { kind: 'line', a: Math.PI / 2, half: 8, v: 1.4 } },
      { type: 'truck', x: -12, z: 69, mov: { kind: 'path', loop: [[4, 63], [20, 63], [20, 77], [-8, 83], [-12, 69]], vmax: 2.0 } },
      { type: 'truck', x: 20, z: 77, mov: { kind: 'path', loop: [[-8, 83], [-12, 69], [4, 63], [20, 63], [20, 77]], vmax: 2.0 } },
      { type: 'truck', x: 16, z: 70 }, { type: 'truck', x: 8, z: 73 },
      { type: 'barrel', x: -8, z: 74 }, { type: 'barrel', x: -13, z: 70 }, { type: 'barrel', x: -9, z: 69 },
    ] },
    objectives: [{ type: 'sead', label: '摧毁雷达站与防空发射车' },
                 { type: 'destroy_all', label: '清剿全部地面目标' }],
    bonus: [{ type: 'max_damage', v: 3, label: '机体损伤不超过 3' }],
    stars: { two: 'B', three: 'A' } },
  { id: '3-2', chapter: 3, name: '制空作战', ready: true, variant: 'air_superiority', mech: '空战',
    scene: { env: 'dusk', weather: 'none', terrain: 'grass', profile: 'river' }, timeout: 390,
    intro: "从友军桥南坪出发，先在桥头集结，再进入河弯空域。击落三波共六架敌机，掩护车队通过后归队。",
    story: {
      operation: "晨星走廊",
      situation: "从友军桥南坪出发，先在桥头集结，再进入河弯空域。击落三波共六架敌机，掩护车队通过后归队。",
      outcome: "友军车队已进入中部河谷。",
      handoff: "残敌退入北岸镇，桥头仍遭伏兵袭击。",
      location: "中部河弯",
      time: "第四日·黄昏",
    },
    sortie: {
      offset: {"x": -180, "z": 920},
      rally: {"x": -126.595, "z": 699.792},
      returnRequired: true,
      cruiseSpeed: 36,
    },
    objectives: [{ type: 'shoot_down', v: 6, label: '击落来袭敌机 6 架' }],
    bonus: [{ type: 'max_damage', v: 2, label: '机体损伤不超过 2' }],
    // P3c：空战关——敌机巡逻锚点移出基地到 (-16,22)；地面只剩 2 辆防空卡车在锚点下方
    //（不计完成条件，可打可不打），其余目标下场
    layout: { airAnchor: { x: -16, z: 22 }, brief: '来袭敌机 6 架（3 波）· 地面防空车 2（可选）', goal: '击落 6 架来袭敌机',
      hint: '先俯冲拔掉两辆防空车再上去缠斗会轻松很多；敌机绕圈时从它外侧切进去', units: [
      { type: 'truck', x: -20, z: 18, ry: 0.6 },
      { type: 'truck', x: -11, z: 26, mov: { kind: 'circle', cx: -14, cz: 23, r: 4, w: 0.3, ph: 0.8 } },
    ] },
    stars: { two: 'B', three: 'A' } },
  { id: '3-3', threat: 0.9, chapter: 3, name: '城镇突击', ready: true, variant: 'urban_strike', mech: '遮挡 · 可摧毁建筑',
    scene: { env: 'day', weather: 'none', terrain: 'grass', profile: 'urban' }, timeout: 510,
    intro: "北岸镇伏兵威胁补给车队。经桥头集结，沿镇外环路进入，清理基地守军与楼间伏兵，打通山口方向后返航。",
    story: {
      operation: "晨星走廊",
      situation: "北岸镇伏兵威胁补给车队。经桥头集结，沿镇外环路进入，清理基地守军与楼间伏兵，打通山口方向后返航。",
      outcome: "镇区出口控制住，缴获敌方调动命令。",
      handoff: "命令指向西侧峡谷的隐蔽通道。",
      location: "北岸镇仓库区",
      time: "第五日·上午",
    },
    sortie: {
      offset: {"x": 200, "z": 1000},
      rally: {"x": 145.128, "z": 780.061},
      returnRequired: true,
      cruiseSpeed: 36,
    },
    objectives: [{ type: 'destroy_all', label: '摧毁基地 10 目标与城镇 5 辆伏兵' }],
    bonus: [{ type: 'max_damage', v: 3, label: '机体损伤不超过 3' }],
    stars: { two: 'B', three: 'A' } },

  // —— 第四章 · 精英 ——
  { id: '4-1', chapter: 4, name: '峡谷突防', ready: true, variant: 'canyon_run', mech: '贴地飞行 · 雷达暴露',
    scene: { env: 'dusk', weather: 'none', terrain: 'desert', profile: 'canyon' }, timeout: 570,
    intro: "从友军后方前往谷口集结。贴谷底进入敌后，避开崖顶雷达，清理峡谷伏兵和出口守军，再沿安全航路返航。",
    story: {
      operation: "晨星走廊",
      situation: "从友军后方前往谷口集结。贴谷底进入敌后，避开崖顶雷达，清理峡谷伏兵和出口守军，再沿安全航路返航。",
      outcome: "敌后入口打开。",
      handoff: "敌方装甲趁雷暴转移，必须赶在它们回防前出击。",
      location: "西侧峡谷",
      time: "第五日·黄昏",
    },
    sortie: {
      offset: {"x": -240, "z": 980},
      rally: {"x": -173.454, "z": 762.474},
      returnRequired: true,
      cruiseSpeed: 36,
    },
    objectives: [{ type: 'destroy_all', label: '摧毁峡谷 6 辆伏兵与基地 10 目标' }],
    bonus: [{ type: 'no_wall_strike', label: '旋翼零擦碰岩壁' }],
    stars: { two: 'A', three: 'S' } },
  { id: '4-2', threat: 1.6, chapter: 4, name: '雷暴低空突防', ready: true, variant: 'low_radar_run', mech: '夜战 · 雷达盲区',
    scene: { env: 'night', weather: 'storm', terrain: 'grass', profile: 'rail' }, timeout: 450,
    intro: "雷达覆盖废弃铁路编组场。先抵达战区航线入口，再利用夜色与雷暴贴地依次通过两个标记点；完成突防后沿友军灯列归队。",
    story: {
      operation: "晨星走廊",
      situation: "雷达覆盖废弃铁路编组场。先抵达战区航线入口，再利用夜色与雷暴贴地依次通过两个标记点；完成突防后沿友军灯列归队。",
      outcome: "绕过雷达覆盖，确认进入区域总部外围的低空航路。",
      handoff: "总部外围入口已确认；次日突入指挥区，压制防空并救出机组。",
      location: "废弃铁路编组场",
      time: "第五日·雷暴夜",
    },
    sortie: {
      offset: {"x": 120, "z": 940},
      rally: {"x": 84.777, "z": 717.075},
      returnRequired: true,
      cruiseSpeed: 36,
    },
    objectives: [{ type: 'low_radar', label: '保持离地高度不超过 18 米，穿越雷达区并抵达北侧标记点' }],
    layout: { noAir: true, brief: '航线入口 · 两段低空航路 · 北侧接力标记 · 夜间雷暴', goal: '先到战区航线入口，再依次通过两个低空航点并抵达终点',
      tactical: { routeStart: { x: 0, z: 0 }, routeStartRadius: 12,
        checkpoints: [{ x: 0, z: 34 }, { x: 14, z: 76 }] },
      hint: '先抵达 TSD 青色航线入口，再按琥珀色 1→2 航点和青色菱形终点飞行；PgDn 下降至离地 ≤ 18 米，暴露值满格会被发现', units: [] },
    bonus: [{ type: 'time_under', v: 180, label: '3 分钟内完成' }],
    stars: { two: 'A', three: 'S' } },
  { id: '4-3', threat: 1.6, chapter: 4, name: '区域总部突袭', ready: true, variant: 'finale', mech: '多阶段任务',
    scene: { env: 'dusk', weather: 'none', terrain: 'desert', profile: 'headquarters' }, timeout: 810,
    intro: "区域总部已失去增援。先在山口集结，依次压制防空、清理守军和拦截敌机，再救出被俘飞行员送回医疗坪。",
    story: {
      operation: "晨星走廊",
      situation: "区域总部已失去增援。先在山口集结，依次压制防空、清理守军和拦截敌机，再救出被俘飞行员送回医疗坪。",
      outcome: "区域总部失去指挥能力，机组获救；敌方主力仍在北撤。",
      handoff: "撤退部队正在封锁北部通道，立即向荒原推进。",
      location: "山麓区域总部",
      time: "第六日·黄昏",
    },
    sortie: {
      offset: {"x": -80, "z": 1050},
      rally: {"x": -58.72, "z": 825.756},
      returnRequired: true,
      cruiseSpeed: 36,
    },
    objectives: [{ type: 'phase', n: 1, label: '阶段一：摧毁雷达站和防空发射车' },
                 { type: 'phase', n: 2, label: '阶段二：清剿基地，击退拦截敌机' },
                 { type: 'phase', n: 3, label: '阶段三：救出被俘飞行员送回停机坪' }],
    bonus: [{ type: 'max_damage', v: 4, label: '机体损伤不超过 4' },
            { type: 'shoot_down', v: 2, label: '击落 2 架敌机' }],
    stars: { two: 'B', three: 'A' } },

  // —— 第五章 · 远征与决战（复用既有 variant/目标/bonus，不新增状态机与存档字段） ——
  { id: '5-1', threat: 0.9, chapter: 5, name: '荒原前哨', ready: true, variant: 'standard', mech: '火箭溅射 · 连锁',
    scene: { env: 'day', weather: 'none', terrain: 'desert', profile: 'badlands' }, timeout: 450,
    intro: "敌军在荒原鞍部设置补给前哨。经孤岩集结，从岩柱侧翼进入，清除前哨，让后勤建立接力点，再返回基地。",
    story: {
      operation: "晨星走廊",
      situation: "敌军在荒原鞍部设置补给前哨。经孤岩集结，从岩柱侧翼进入，清除前哨，让后勤建立接力点，再返回基地。",
      outcome: "荒原接力点投入使用。",
      handoff: "侦察机在北部被击落，机组掌握最后封锁线的位置。",
      location: "北部风蚀荒原",
      time: "第七日·上午",
    },
    sortie: {
      offset: {"x": 230, "z": 900},
      rally: {"x": 161.121, "z": 683.014},
      returnRequired: true,
      cruiseSpeed: 36,
    },
    objectives: [{ type: 'destroy_all', label: '拔除荒原前哨全部 7 个目标' }],
    // 荒原鞍部：入口/远端两辆坦克形成纵深，补给车沿岩柱间的不对称路线巡逻。
    layout: { noAir: true, brief: '荒原前哨 7 个（坦克 2 · 卡车 2 · 油桶 3）', goal: '拔除荒原前哨全部 7 个目标',
      hint: '先观察鞍部两端坦克，再从侧翼打油桶堆，最后清理沿岩柱巡逻的补给车', units: [
      {"type": "tank", "x": -35, "z": 6},
      {"type": "tank", "x": 30, "z": 46, "mov": {"kind": "line", "a": 0, "half": 7, "v": 1.3}},
      {"type": "truck", "x": -20, "z": 35},
      {"type": "truck", "x": 20, "z": 54, "mov": {"kind": "path", "loop": [[20, 54], [-5, 65], [-28, 46], [-14, 18]], "vmax": 2.2}},
      {"type": "barrel", "x": -17, "z": 34},
      {"type": "barrel", "x": -15.5, "z": 35.5},
      {"type": "barrel", "x": -17.5, "z": 36.5},
    ] },
    bonus: [{ type: 'max_damage', v: 3, label: '机体损伤不超过 3' }],
    stars: { two: 'B', three: 'A' } },
  { id: '5-2', threat: 1.0, chapter: 5, name: '黄昏接人', ready: true, variant: 'multi_rescue', mech: '三人接力 · 绞车救援',
    scene: { env: 'dusk', weather: 'none', terrain: 'grass', profile: 'reservoir' }, timeout: 330,
    intro: "三名侦察组员分散困在水库泵房周边。先在坝南集结，沿陆地堤路压制搜捕部队，再分批接回三人并送抵医疗坪。",
    story: {
      operation: "晨星走廊",
      situation: "三名侦察组员分散困在水库泵房周边。先在坝南集结，沿陆地堤路压制搜捕部队，再分批接回三人并送抵医疗坪。",
      outcome: "确认敌方依托北部高地组织撤退掩护。",
      handoff: "接力点弹药不足，先用有限补给切断高地守军油路。",
      location: "水库泵房半岛",
      time: "第七日·黄昏",
    },
    sortie: {
      offset: {"x": -150, "z": 1020},
      rally: {"x": -109.284, "z": 797.776},
      returnRequired: true,
      cruiseSpeed: 36,
    },
    objectives: [{ type: 'multi_rescue', n: 3, label: '分批接回 3 名侦察组员并送抵停机坪' }],
    bonus: [{ type: 'time_under', v: 240, label: '4 分钟内完成' }],
    // 泵房半岛：3 个接力救援点沿陆地堤路展开；三辆卡车沿岸搜索，坦克封锁两端。
    layout: { noAir: true, brief: '三段接力救援 · 沿岸搜捕卡车 3 · 外围坦克 2 · 油桶 1', goal: '三名侦察组员全部送抵停机坪',
      hint: '每次送抵一人后，TSD 会指向下一处烟柱；先压制沿岸搜捕车辆，再往返完成三次接力',
      tactical: { rescuePoints: [{ x: 0, z: 42 }, { x: -8, z: 34 }, { x: 8, z: 48 }] },
      rescueAt: {"x": 0, "z": 42}, units: [
      {"type": "truck", "x": 10, "z": 32, "mov": {"kind": "path", "loop": [[10, 32], [10, 50], [-9, 50], [-9, 32]], "vmax": 1.5}},
      {"type": "truck", "x": 10, "z": 50, "mov": {"kind": "path", "loop": [[10, 50], [-9, 50], [-9, 32], [10, 32]], "vmax": 1.5}},
      {"type": "truck", "x": -9, "z": 50, "mov": {"kind": "path", "loop": [[-9, 50], [-9, 32], [10, 32], [10, 50]], "vmax": 1.5}},
      {"type": "tank", "x": 0, "z": 8, "mov": {"kind": "line", "a": 0, "half": 6, "v": 1.0}},
      {"type": "tank", "x": 30, "z": 54, "mov": {"kind": "line", "a": 1.57, "half": 5, "v": 1.0}},
      {"type": "barrel", "x": 24, "z": 55},
    ] },
    stars: { two: 'B', three: 'A' } },
  { id: '5-3', threat: 1.1, chapter: 5, name: '断油远征', ready: true, variant: 'limited_ammo', mech: '分区打击 · 弹药管理',
    scene: { env: 'day', weather: 'none', terrain: 'desert', profile: 'mine' }, timeout: 450,
    intro: "敌军利用露天矿维修加油。经运输塔集结，从矿沿观察，用有限弹药摧毁维修坪和分散守军，切断油路后返航。",
    story: {
      operation: "晨星走廊",
      situation: "敌军利用露天矿维修加油。经运输塔集结，从矿沿观察，用有限弹药摧毁维修坪和分散守军，切断油路后返航。",
      outcome: "北部守军油料告急，退守固定阵地。",
      handoff: "最后一部雷达仍覆盖山口，要为最终出击致盲。",
      location: "北部露天矿",
      time: "第八日·午间",
    },
    sortie: {
      offset: {"x": 60, "z": 970},
      rally: {"x": 42.803, "z": 745.493},
      returnRequired: true,
      cruiseSpeed: 36,
    },
    objectives: [{ type: 'destroy_all', label: '弹药减半下摧毁全部目标' }],
    bonus: [{ type: 'min_acc', v: 0.4, label: '命中率不低于 40%' }],
    // 矿区维修坪保留连锁打击；三辆坦克分守矿沿，卡车沿纵长运输道路循环。
    // 与 2-3 同属受限弹药训练，但这里目标横跨维修坪、矿沿与运输线，要求规划转场。
    layout: { brief: '露天矿维修坪 5（卡车 2 · 油桶 3）· 矿沿坦克 3 · 运输线巡逻卡车 2', goal: '弹药减半下切断矿区油路并清除 10 个目标',
      hint: '维修坪 5 个目标可用火箭触发连锁；其余坦克分守矿区两侧，巡逻卡车沿东侧长环线移动。先判断距离和威胁，再留弹药完成跨区打击', units: [
      {"type": "barrel", "x": -27, "z": 37},
      {"type": "barrel", "x": -25.5, "z": 38},
      {"type": "barrel", "x": -27, "z": 39},
      {"type": "truck", "x": -29, "z": 38},
      {"type": "truck", "x": -24, "z": 36},
      {"type": "tank", "x": 35, "z": 5},
      {"type": "tank", "x": 28, "z": 70},
      {"type": "tank", "x": -40, "z": 5},
      {"type": "truck", "x": 5, "z": 20, "mov": {"kind": "path", "loop": [[5, 20], [40, 20], [40, 65], [5, 65]], "vmax": 1.6}},
      {"type": "truck", "x": 40, "z": 65, "mov": {"kind": "path", "loop": [[40, 65], [5, 65], [5, 20], [40, 20]], "vmax": 1.6}},
    ] },
    stars: { two: 'B', three: 'A' } },
  { id: '5-4', threat: 1.2, chapter: 5, name: '高原雷达', ready: true, variant: 'sead_strike', mech: 'SEAD · 雷达压制',
    scene: { env: 'dusk', weather: 'none', terrain: 'desert', profile: 'plateau' }, timeout: 450,
    intro: "从友军后方前往鞍口标塔集结，沿检修路接近高原雷达。摧毁雷达、防空车及护卫，打开最后的低空入口后返航。",
    story: {
      operation: "晨星走廊",
      situation: "从友军后方前往鞍口标塔集结，沿检修路接近高原雷达。摧毁雷达、防空车及护卫，打开最后的低空入口后返航。",
      outcome: "山口防空引导失效，友军撤离窗口开启。",
      handoff: "雷暴将至，敌方最后的封锁纵队已经出动。",
      location: "北部高原山鞍",
      time: "第八日·黄昏",
    },
    sortie: {
      offset: {"x": -220, "z": 1040},
      rally: {"x": -161.927, "z": 820.674},
      returnRequired: true,
      cruiseSpeed: 36,
    },
    // 护卫坦克各守雷达/防空车 + 一辆中线折返；补给卡车 2 辆绕阵地环线、2 辆停在防空车旁；
    // 油桶围着弹药库（殉爆连锁）。radarFlak：雷达存活时 AA 频率 ×1.45，致盲后 ×0.6
    layout: { radarFlak: true, brief: '雷达站 · 防空车 · 弹药库 + 护卫坦克 3 · 补给卡车 4 · 油桶 3', goal: '摧毁雷达站与防空发射车，并清剿全部 10 个地面目标',
      hint: '雷达活着时地面火力更密，先从侧面打雷达；油桶围着弹药库，一发火箭能连锁殉爆', units: [
      {"type": "tank", "x": -32, "z": 55},
      {"type": "tank", "x": 34, "z": 85},
      {"type": "tank", "x": 2, "z": 48, "mov": {"kind": "line", "a": 1.57, "half": 12, "v": 1.4}},
      {"type": "truck", "x": -25, "z": 45, "mov": {"kind": "path", "loop": [[-25, 45], [-35, 72], [-5, 94], [32, 86], [20, 48]], "vmax": 2.0}},
      {"type": "truck", "x": 32, "z": 86, "mov": {"kind": "path", "loop": [[32, 86], [20, 48], [-25, 45], [-35, 72], [-5, 94]], "vmax": 2.0}},
      {"type": "truck", "x": 21, "z": 70},
      {"type": "truck", "x": 25, "z": 76},
      {"type": "barrel", "x": -10, "z": 72},
      {"type": "barrel", "x": -12, "z": 74},
      {"type": "barrel", "x": -8, "z": 74},
    ] },
    objectives: [{ type: 'sead', label: '摧毁雷达站与防空发射车' },
                 { type: 'destroy_all', label: '清剿全部地面目标' }],
    bonus: [{ type: 'max_damage', v: 3, label: '机体损伤不超过 3' },
            { type: 'shoot_down', v: 1, label: '击落 1 架巡逻敌机' }],
    stars: { two: 'B', three: 'A' } },
  { id: '5-5', threat: 1.6, chapter: 5, name: '最后一条路', ready: true, variant: 'convoy_escort', mech: '夜战 · 雷暴护航',
    // 时限包含往返航程；任务入口读取本关配置。
    scene: { env: 'night', weather: 'storm', terrain: 'desert', profile: 'pass' }, timeout: 450,
    intro: "友军补给与撤离车队将在检查站等待接应。从后方起飞，经检查站集结后护送车队穿过山口；沿线近距伏兵会攻击车队，抵达北侧出口后返航。",
    story: {
      operation: "晨星走廊",
      situation: "友军补给与撤离车队将在检查站等待接应。从后方起飞，经检查站集结后护送车队穿过山口；沿线近距伏兵会攻击车队，抵达北侧出口后返航。",
      outcome: "敌方封锁解除，补给与撤离车队通过山口。晨星走廊行动结束。",
      handoff: "返回战役地图，复盘各段行动。",
      location: "终点山口交通枢纽",
      time: "第八日·雷暴夜",
    },
    sortie: {
      offset: {"x": 180, "z": 1000},
      rally: {"x": 130.457, "z": 779.119},
      returnRequired: true,
      cruiseSpeed: 36,
    },
    objectives: [{ type: 'escort', label: '护送补给与撤离车队通过山口' }],
    // 山口两条支路汇入车队路线；机动装甲与分散营地构成沿线伏兵。
    layout: { brief: '山口补给/撤离车队 · 机动装甲 3 · 宿营地卡车 4 · 油桶 3 · 巡逻敌机', goal: '接近车队接应，护送至终点后返航',
      tactical: { waitForEscort: true },
      hint: '车队会等你接应。接近 250 米内后出发；看 TSD 虚线路线，优先清除 68 米内的近距伏兵，抵达后返航', units: [
      {"type": "tank", "x": -45, "z": 10, "mov": {"kind": "path", "loop": [[-45, 10], [-12, 38], [0, 65], [-5, 22]], "vmax": 1.5}},
      {"type": "tank", "x": 45, "z": 10, "mov": {"kind": "path", "loop": [[45, 10], [12, 38], [0, 65], [5, 22]], "vmax": 1.5}},
      {"type": "tank", "x": 0, "z": 65, "mov": {"kind": "path", "loop": [[0, 65], [-5, 22], [-45, 10], [-12, 38]], "vmax": 1.5}},
      {"type": "truck", "x": -36, "z": 52},
      {"type": "truck", "x": -31, "z": 58},
      {"type": "truck", "x": 34, "z": 50},
      {"type": "truck", "x": 40, "z": 58},
      {"type": "barrel", "x": -34, "z": 55},
      {"type": "barrel", "x": 36, "z": 54},
      {"type": "barrel", "x": 38, "z": 55.5},
    ] },
    bonus: [{ type: 'shoot_down', v: 2, label: '击落 2 架巡逻敌机' }],
    stars: { two: 'A', three: 'S' } },
];

const GRADE_RANK = { S: 0, A: 1, B: 2, C: 3 };

function levelById(id) { return LEVELS.find(L => L.id === id) || null; }
function levelsReady() { return LEVELS.filter(L => L.ready); }
// 关卡在统一序列里的前一个可玩关（解锁链只沿 ready 关前进）
function levelPrevReady(id) {
  const self = levelById(id);
  if (self && self.unlockAfter) return levelById(self.unlockAfter);
  const R = levelsReady();
  const i = R.findIndex(L => L.id === id);
  return i > 0 ? R[i - 1] : null;
}

// 结算附加目标判定。ctx = { damage, acc(0..1), elapsed, fuelPct, airKills, wallStrikes }
function levelBonus(L, ctx) {
  const c = ctx || {};
  return (L && L.bonus ? L.bonus : []).map(b => {
    let ok = false;
    if (b.type === 'max_damage') ok = (c.damage || 0) <= b.v;
    else if (b.type === 'min_acc') ok = (c.acc || 0) >= b.v;
    else if (b.type === 'time_under') ok = (c.elapsed == null ? Infinity : c.elapsed) < b.v;
    else if (b.type === 'shoot_down') ok = (c.airKills || 0) >= b.v;
    else if (b.type === 'no_wall_strike') ok = (c.wallStrikes || 0) === 0;
    else if (b.type === 'hellfire_only') ok = (c.gunUsed || 0) === 0 && (c.rkUsed || 0) === 0;
    else if (b.type === 'min_fuel') ok = (c.fuelPct == null ? 100 : c.fuelPct) >= b.v;
    return { label: b.label, ok };
  });
}

// 星级：通关即 1 星；评级达门槛 2 星；评级达三星门槛且 bonus 全完成 3 星
function levelStars(L, grade, bonusAllOk) {
  if (!L || !(grade in GRADE_RANK)) return 0;
  const st = L.stars || { two: 'B', three: 'A' };
  let n = 1;
  if (GRADE_RANK[grade] <= GRADE_RANK[st.two]) n = 2;
  if (n === 2 && GRADE_RANK[grade] <= GRADE_RANK[st.three] && bonusAllOk) n = 3;
  return n;
}

// 任务内目标清单快照。snap = { alive, total, rescued, rescueDelivered, seadDone, airKills, convoyDone, convoyPct }
function levelObjectives(L, snap) {
  const s = snap || {};
  return (L && L.objectives ? L.objectives : []).map(o => {
    let ok = false, prog = '';
    if (o.type === 'destroy_all') { ok = s.total > 0 && s.alive === 0; prog = (s.total - s.alive) + '/' + s.total; }
    else if (o.type === 'rescue') ok = !!s.rescued;
    else if (o.type === 'sead') ok = !!s.seadDone;
    else if (o.type === 'phase') {
      const st = s.finStage || 0; ok = st > o.n;
      if (st === o.n && o.n === 2) prog = '地面 ' + (s.alive || 0) + ' · 敌机 ' + (s.finAir || 0);
      else if (st < o.n) prog = '未开始';
    }
    else if (o.type === 'rings') { const st = s.course ? s.course.stage : 0; ok = st >= 3; prog = Math.min(3, st) + '/3'; }
    else if (o.type === 'hover') { const st = s.course ? s.course.stage : 0; ok = st >= 4; if (st === 3) prog = s.course.hoverT.toFixed(0) + '/10s'; }
    else if (o.type === 'land') ok = !!(s.course && s.course.stage >= 5);
    else if (o.type === 'shoot_down') { ok = (s.airKills || 0) >= o.v; prog = Math.min(o.v, s.airKills || 0) + '/' + o.v; }
    else if (o.type === 'escort') {
      ok = !!s.convoyDone;
      prog = Math.round(Math.min(100, Math.max(0, Number(s.convoyPct) || 0))) + '%';
    }
    else if (o.type === 'multi_rescue') {
      const n = Math.max(1, Math.floor(Number(o.n) || 1));
      const delivered = Math.min(n, Math.max(0, Math.floor(Number(s.rescueDelivered) || 0)));
      ok = delivered >= n;
      prog = delivered + '/' + n;
    }
    else if (o.type === 'low_radar') {
      const exposure = Math.max(0, Number(s.lowRadarExposure) || 0);
      ok = !!s.lowRadarReached && !s.lowRadarFailed;
      prog = '暴露 ' + exposure.toFixed(2) + ' · ' + (s.lowRadarReached ? '已抵达' : '待抵达');
    }
    return { label: o.label, ok, prog };
  });
}

// 经 HOST 暴露（70 层低编号只能经宿主取用）
HOST.levels = { chapters: LEVEL_CHAPTERS, list: LEVELS, byId: levelById, ready: levelsReady,
  prevReady: levelPrevReady, bonus: levelBonus, stars: levelStars, objectives: levelObjectives };
