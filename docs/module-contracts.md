# 模块契约（module contracts）

2026-12-28 渐进模块化：`src/app/manifest.json` 是 100 个应用模块的唯一顺序来源，`tools/app_manifest.mjs` 同时校验漏项、磁盘缺失、重复与排序；构建、拓扑和 DOM 检查均调用该清单。`88-gradecore.js` 持有评级曲线与完整结算计算，`90-campaign.js` 保留 `HOST.makeCampaign/baseGrade`、战役存档和迁移；`94-gamepad-core.js` 持有手柄映射、输入归一化与径向死区，`95-gamepad.js` 保留 `HOST.makeGamepad`、边沿状态机和震动。两个外观的公开接口及全部存档键不变。拓扑检查新增真实仓库契约覆盖与过期条目检查，构建重复声明检查改用全部顶层符号。

2026-12-24 代码复核修复与公开构建加固：`65-weapons.js:launchHf()` 统一复用 `isFireBlocked()`（含 `typeof HOST !== 'undefined'` 保护并尊重 `_fireBlocked`）；`70-mission.js:resetScenarioState()` 与 `72-uibind.js:resetRange()` 同步清除 `rig._fireBlocked = false`；`72-uibind.js:notifyHfUnavailable()` 与 `77-mobilefire.js` 的 `mf-hf` 入口同步尊重 `isFireBlocked()`；`70-battlefield.js:_tickNightVision` 与 `70-nightops.js:_flirScan` 补齐自杀无人机（`enemyVis.kzUnits`）FLIR 热源；`01-host.js` 新增 `HOST.uiReady`、`HOST.mobileSticks`、`HOST.mobileFire` 显式槽位，`72-uibind.js` 置 `HOST.uiReady = true` 并通过 `HOST` getter 同步暴露诊断入口，`76-mobile.js`/`77-mobilefire.js`/`78-cinematic.js` 移除对 `window.__dbg` 的轮询依赖；`build.mjs` 支持 `APACHE_PUBLIC_BUILD=1` 写入 `__BUILD_ID.public_build = true` 以关闭 `window.__dbg`（默认预览构建保持两键不变以兼容 `package_web.py`）；`00-utils.js` 的 `noiseCanvas`/`fbmInto` 新增可选 `rand` 参数（默认 `_rnd`，保持既有调用零漂移），`06-paint.js` 新增确定性程序化 `makeArmySkin()` 并透传局部 `mulberry32` 给 `fbmInto`（消除 1360 次全局 `_rnd` 推进）以替代并移除未清权第三方 `assets/skin_army.jpg`（`60-model.js` 懒生成缓存）。

2026-12-13 单机可玩性总监升级（生涯军衔/战区改装/战术协议/无尽波次与空投）：`98-career.js` 注册 `HOST.makeCareer` 与 `HOST.career`，独立持久化键 `ah64_career_v1`（不修改 `ah64_progress` v3 或 `ah64_campaign` v1），所有未配置状态下默认倍率为 1（加法 0 / 布尔 false）保持零行为漂移；`83-arcade.js` 消费连击窗口/封顶与波次/协议倍率并提供零分配 `comboStatus()`；`84-samwar.js`、`86-damage.js`、`89-resources.js` 消费改装与协议参数并暴露无尽空投补满入口；`70-hud.js` 提供实时连击动量条与无尽战术空投条；`70-play.js` 提供战役飞行员战备整备栏；`70-mission.js`、`70-missiontick.js`、`70-combat.js`、`70-start.js` 完成生命周期快照、波次主题切换与三星差距战报。

2026-12-29 WP1 导引分型：`84-samwar.js` 的 `SAMCFG.SEEKER_SPLIT` 控制雷达/红外导引与箔条/热焰弹匹配，关闭时用固定种子逐帧对照 `27c9974`；`70-combat.js` 将 `FLY.yaw`、发射位 `seeker` 喂给 SAM，`81-narrative.js` 的防空车显式为 radar；`72-uibind.js` 保留历史 `HOST.dispenseChaff`=热焰弹入口并新增 `HOST.dispenseRadarChaff`=箔条入口；PC 默认 J / Semicolon，手柄 LB / R3，触屏各自调用同一动作；`97-threatfeedback.js` 事件加 seeker 与时钟方位，`70-hud.js` / `product.css` 文字和色条区分雷达、红外。MANPADS/RPG 仍走 `16-targets.js` / `27-infantry.js` 独立路径，不改其命中逻辑；其中 `activeFlarePos` 仍代表红外热焰弹诱骗。

2026-12-12 威胁状态与交战反馈（Phase 4）：`97-threatfeedback.js` 注册 `HOST.makeThreatFeedback` 与 `HOST.threatFeedback`（提供 `update/state/peek/reset`，`peek()` 零分配热路径读取，换算统一复用 `05-config` `U2M`）；`84-samwar.js:state()` 新增只读 `activeMissiles`；`70-combat.js` 每帧驱动并经去重防抖接入 Betty/toast；`70-hud.js` 在 0.5s 节流外以脏检查实时同步 `#hud-rwr`（向后兼容旧文案并写入 `data-threat-id`/`data-threat-tier`）与 `#hud-threat-cue`；`46-fpview.js` 叠加 IHADSS 威胁告警框；`70-mission.js` 与 `70-sessionui.js` 在开局/重试/清场/结算/切模式时清零。

2026-12-12 战役纵深扩展与 Stage 1 加固：`69-operations.js` 任务准备试点扩展至 `2-1`/`3-1`/`4-2`/`5-2`/`5-4`（`70-operationui.js` 通用化无地狱火补偿火箭规则）；`92-progress.js`/`70-mission.js`/`70-play.js`/`70-operationui.js` 战役连续性扩展至 `3-1→3-2` 与 `5-4→5-5`（`CAMPAIGN_INTEL_SOURCES`）；`70-mission.js` 向 `70-missiontick.js` 提供 `AIRSUP_KILLS` 契约以支持制空作战敌机撤离提前判负（`failedReason='escaped'`）。

2026-12-10 武器反馈：WeaponRig.weaponReadiness(weapon,out?) 只读返回 weapon/state/reason/action，weapon 为 gun/rk/hf；state 为 ready/unmounted/empty/jammed/offline，中文 reason/action 可展示。HF 的 visible 或 launched 记录区分耗尽与未挂载，无锁允许发射。onShotOutcome({weapon,kind:'terrain-blocked',at}) 只在原有真实地形终止分支发出，at 为模拟秒；机炮每秒最多两条且间隔至少0.5秒。70-hud 注册 HOST.weaponFeedback.clear()/outcome(event)，70-start 连接事件；clearTransient、任务清场和菜单退出清掉短提示及节流状态。HUD 缓存节点及派生对象，变化才写入，提示0.8模拟秒，不读布局，不改统计/伤害/随机序列。

2026-12-10 统一机务处置（Task 4）：72-uibind 注册 `HOST.serviceActions`；`action('cycle'|'reboot'|'power'|'reload')` 分别复用原 `damageSys.weaponsCycle()`、`avionicsReboot()`、`mitigate` 与 `HOST.requestWeaponReload()`，不另建计时器或冷却。`state()` 返回冻结只读快照（卡壳/航电/超温、进行中与冷却、装填可用性及中文提示）；N/I/U/V 键仍转入同一动作。机务入口默认收起，按钮均至少44px；Enter 与原生 click 共用一次 click 路由。暂停、菜单、失焦、隐藏页及过场会收起面板；HUD 仅同步建议与状态，不改变任务、伤害或飞行规则。

2026-12-10 任务间战役连续性（P3）：`HOST.makeProgress().campaignIntel('3-1')` 返回防御性副本或 `null`；只有 `record('3-1', ..., continuityResult)` 收到版本 1 且 `radarSuppressed === true` 的确认事实，才会与本次关卡记录通过同一次 `ah64_progress` 写入持久化。progress schema 3 兼容迁移 schema 2 与旧 campaign v1；无效/缺失数据保持未知。`70-mission` 仅在 3-1 SEAD 成功归队并从真实 narrative 状态同时确认雷达与 SAM 被摧毁时提交事实；`70-play` 与 `70-mission` 仅在 3-2 已解锁时读取，`70-operationui` 复用同一情报文案 helper 渲染预览和简报。

2026-12-10 任务准备界面（Task 5）：`HOST.operationUI.briefing(level,deployment,preparation,locked,onSelect,effectiveAmmo)` 的前两参数保持旧调用兼容；有效弹量由 `HOST.missionPreparation.ammo(m)` 在任务层读取后传入。`capturePreparationState()` / `restorePreparationState(state)` 在简报内容替换前后保留选项焦点与正文/面板滚动；`syncPreparationLock(locked)` 仅在状态变化时更新现有原生 radio 的 disabled 和锁定提示，不重建DOM。`updateMissionPanel` 在早退前同步锁定；一键起飞写入 `_autoTO` 或 `FLY.state='up'` 的同周期也同步同一锁。`82-cutscene.js` 的cutStart在request成功、on=true后，cutCancel在on=false、owner释放/view恢复后，cutEnd在owner释放、原spawn/beginMission后，三处guarded复用 `HOST.operationUI.syncPreparationLock(HOST.missionPreparation.locked())`；依据最终状态求锁，不强制传false，不改变过场节奏、owner生命周期、物理或任务规则。`result()` / `clear()` 移除准备控件，选择操作隔离游戏输入并保留 radio 默认键盘行为。

2026-12-10 任务准备接口（Task 2–3）：70-mission 注册 HOST.missionPreparation 的 locked()、update(routeId,loadoutId)、ammo(m)、syncWeapons()、restoreWeapons(oldMission=S._mission)。startMission(variant,levelIdx,levelId,choice) 为 2-1/3-1 建立独立 m.preparation，其余关卡为 null；省略 choice 的重试/切关恢复 direct+hellfire。改选仅允许未冻结、无过场或镜头占用、S._autoTO 未预约的 ground+briefing。同值成功且零副作用，非法选择返回 false；合法变化保留任务和 deployment 本体，复制替换 route，同步武备，仅挂载变化调用统一 applyVariantAmmo。ammo(m) 返回独立有效量，受限弹药仅将机炮/火箭减半；非试点返回 null，沿用旧装填规则。syncWeapons 首次捕获 checked/disabled，试点期间强制机炮/火箭挂载、HF 遵循快照并锁三开关，所有 wp 路径共用此规则且隐藏 launched 节点。试点重试/切试点迁移原偏好备份对象；切非试点及 resetRange 清除任务后恢复原 checked/disabled。70-combat 的返场缺弹判据使用相同有效上限，补给仍走 applyVariantAmmo，保留起始库存和累计射击/命中/时间。没有新增存档字段。69-operations.supportsPreparation 需要试点 ID 及具备有限 offset 坐标的 sortie；缺少部署结构返回 false/null。

2026-12-07 产品工作台接口：HOST.notifications 保存最多32条去重消息；HOST.dialogs 管理嵌套焦点；70-sessionui 注册 HOST.uiSession（paused/sync/open/resume/confirmLeave；confirmLeave(id,label,compact) 供 70-appmode 的 HUD ⌂ 做任务中离开二次确认），地图、存档和帮助与暂停窗口共同冻结模拟。70-play 提供推荐关卡，70-appmode 提供进度刷新；70-hud 提供实际渲染间隔采样和恢复重置。HOST.mobileSticks.update(dt) 在飞行积分前执行；sortie.homeGuidance 与 homeCheck 同源；夜视内部 updateFast 复用热表，公开 update/state 仍返回独立快照。

进入菜单时，70-appmode 依次调用 HOST.routeStop(true)、HOST.tourState.stop()、HOST.cinemaState.cancel() 和 HOST.cutsceneState.cancel()，经各序列自身出口取消 rAF 并交还飞行/相机，之后设置菜单机位。78-cinematic 注册的 HOST.cinemaState.cancel() 等价于静默跳过 cineEnd(true)，重复取消无副作用。主循环通过隐藏事件记录时钟阻塞，恢复第一帧仅重置时基；显式诊断 step 仍允许后台同步推进，会话 paused 时不推进。会话 Escape 为训练 S._train 的原跳过路径让位。

2026-12-04 物理/玩法接口：W.groundHeightAt(x,z) 对可见沙丘网格做单元定位与三角插值，70-app 注册 HOST.groundHeightAt 并在峡谷启用时转交其地形。45/46/65 共用世界Y基准；FLY.userAlt 为悬停保持的世界高度。FPView.updateFlight(dt) 在碰撞前只积分一次，updateCamera(dt) 在机体同步后、武器前执行；update(dt) 保留独立调用兼容。武器 hasPendingDamage() 与靶场同名方法供弹尽结算读取。onShot 与 onEffectiveHit 经70-start连接任务累计，地面仍由原onHitFx入口。requestWeaponReload / weaponReloadHint 是所有设备的装填规则入口；任务内只允许既有FARP补给。

2026-12-03 宿主接口补充：`updateLauncherProgress()` 经 `HOST.levels.chapters` / `ready()` 生成入口章节与关卡数；键位模型新增 `consumeCode()` / `releaseCode()` / `isConsumedCode()`，由输入捕获层隔离同一次设键长按，状态不写入持久化映射。

> Phase 1 产物。本文档是 `tools/check_topology.mjs` 的**输入**（不是摆设）：
> 构建时（`node build.mjs`）强制三项检查——
> ① 无反向引用（低编号文件不得读高编号文件的顶层符号）；
> ② 每个文件的跨文件依赖 ≤ 下述契约块中该文件 `depends` 声明的清单；
> ③ 被跨文件引用的顶层符号必须出现在提供方文件的 `provides` 里。
> **改依赖先改这张表**，否则构建直接失败。
>
> 机读契约块（```json-contracts）由分析器导出（符号级边 1001 条，
> 文件级 363 条，2026-12-28 抽离两个纯内核后重导）；人读段落说明每文件的
> 提供/依赖/调用时机。宿主注册（HOST.*）的语义见 01-host.js。

```json-contracts
{
 "00-utils.js": {
  "provides": [
   "DEG",
   "PI",
   "RAD2DEG",
   "STATS",
   "TAU",
   "_rnd",
   "canvas2d",
   "clamp",
   "countScene",
   "damp",
   "disposeMergeInputs",
   "disposeObject3D",
   "easeInOut",
   "easeOut",
   "fbmCanvas",
   "fbmInto",
   "fmtK",
   "heightToNormal",
   "invLerp",
   "lerp",
   "mergeBucketMeshes",
   "mergeGeos",
   "mulberry32",
   "noiseCanvas",
   "rnd",
   "rpick",
   "rrect",
   "rsign",
   "smin",
   "smoothstep",
   "tex",
   "vcKit",
   "vcMat"
  ],
  "depends": {}
 },
 "01-host.js": {
  "provides": [
   "HOST",
   "UI",
   "toast",
   "toastT"
  ],
  "depends": {}
 },
 "05-config.js": {
  "provides": [
   "AC",
   "BASE_C",
   "FLY_BOUND",
   "GROUND_PITCH",
   "GROUND_PITCH_COMP",
   "GROUND_Y",
   "GUN",
   "G_U",
   "MODEL_LIFT",
   "MODEL_MIN_Y",
   "PART_GROUPS",
   "QUALITY_PRESETS",
   "ROCKET",
   "RPM_NOMINAL",
   "SPIN_DOWN_SEC",
   "SPIN_UP_SEC",
   "TAIL_RATIO",
   "U2M",
   "U2M_INV",
   "WATER_Y",
   "WIND",
   "applySceneAniso",
   "qualityPreset",
   "windVec"
  ],
  "depends": {
   "00-utils.js": [
    "TAU"
   ]
  }
 },
 "06-paint.js": {
  "provides": [
   "ARMY_OVERRIDE",
   "applyDecalTex",
   "grabSource",
   "makeArmySkin",
   "makeDecalText",
   "makeExhaustCrust",
   "makeLensFace",
   "makeSkinDetail",
   "subduedFromTexture"
  ],
  "depends": {
   "00-utils.js": [
    "TAU",
    "canvas2d",
    "fbmInto",
    "mulberry32",
    "noiseCanvas",
    "rnd"
   ]
  }
 },
 "07-airflow.js": {
  "provides": [
   "AIRFLOW",
   "AirflowModel",
   "airflowSample"
  ],
  "depends": {}
 },
 "10-tactical.js": {
  "provides": [
   "TACTICAL_CFG",
   "TacticalMission",
   "makeTactical"
  ],
  "depends": {
   "01-host.js": [
    "HOST"
   ]
  }
 },
 "10-tex.js": {
  "provides": [
   "makeContactShadow",
   "makeFarGround",
   "makeHelipad"
  ],
  "depends": {
   "00-utils.js": [
    "TAU",
    "canvas2d",
    "clamp",
    "fbmCanvas",
    "fbmInto",
    "heightToNormal",
    "noiseCanvas",
    "rnd",
    "tex"
   ]
  }
 },
 "15-terrain.js": {
  "provides": [
   "DFAR_LAM",
   "DUNE_BASE",
   "DUNE_H",
   "DUNE_KC",
   "DUNE_LAM",
   "DUNE_R2",
   "DUNE_SR",
   "DUNE_STOSS",
   "DUNE_SW",
   "DUNE_T0",
   "DUNE_WX",
   "TERRAINS",
   "desertEnvDim",
   "duneFarH",
   "duneH",
   "makeDesertGround",
   "makeGrassGround",
   "makeWaterGround",
   "terrainFog"
  ],
  "depends": {
   "00-utils.js": [
    "TAU",
    "canvas2d",
    "clamp",
    "fbmCanvas",
    "fbmInto",
    "heightToNormal",
    "rnd",
    "smin",
    "smoothstep",
    "tex"
   ],
   "05-config.js": [
    "WIND"
   ]
  }
 },
 "16-course.js": {
  "provides": [
   "FlightCourse"
  ],
  "depends": {}
 },
 "16-targetmodels.js": {
  "provides": [
   "INSURGENT_VARIANTS",
   "ARMOR_TABLE",
   "TARGET_TYPES",
   "VARIANT_LABEL",
   "addBox",
   "aimTurret",
   "applyModelToTarget",
   "armorDamageFactor",
   "loadTargetModels",
   "makeDamageSmoke",
   "makeTargetRecord",
   "makeWreck",
   "mergeTargetStatics",
   "pickVariant",
   "scorchTexture",
   "targetMat",
   "targetModelKey",
   "wreckEmber",
   "wreckPop"
  ],
  "depends": {
   "00-utils.js": [
    "PI",
    "TAU",
    "mergeBucketMeshes",
    "rnd"
   ]
  }
 },
 "16-targetprops.js": {
  "provides": [
   "_loadPropModels",
   "placeRangeProps",
   "placeTownProps",
   "skinTownBuilding",
   "townSkinDamageTint"
  ],
  "depends": {
   "05-config.js": [
    "U2M_INV"
   ],
   "00-utils.js": [
    "PI",
    "TAU",
    "disposeMergeInputs",
    "mergeGeos"
   ],
   "16-targetmodels.js": [
    "mergeTargetStatics",
    "scorchTexture"
   ]
  }
 },
 "16-targets.js": {
  "provides": [
   "TargetRange",
   "_naTo"
  ],
  "depends": {
   "00-utils.js": [
    "DEG",
    "PI",
    "TAU",
    "disposeObject3D",
    "mergeGeos",
    "rnd"
   ],
   "01-host.js": [
    "HOST"
   ],
   "05-config.js": [
    "BASE_C"
   ],
   "16-targetmodels.js": [
    "ARMOR_TABLE",
    "TARGET_TYPES",
    "VARIANT_LABEL",
    "aimTurret",
    "applyModelToTarget",
    "armorDamageFactor",
    "loadTargetModels",
    "makeWreck",
    "makeDamageSmoke",
    "makeTargetRecord",
    "mergeTargetStatics",
    "pickVariant",
    "targetModelKey",
    "wreckEmber",
    "wreckPop"
   ],
   "16-targetscenery.js": [
    "buildRangeScenery"
   ],
   "31-scenery.js": [
    "buildScenery"
   ]
  }
 },
 "16-targetscenery.js": {
  "provides": [
   "buildRangeScenery"
  ],
  "depends": {
   "00-utils.js": [
    "PI",
    "disposeObject3D",
    "disposeMergeInputs",
    "mergeGeos",
    "vcKit",
    "vcMat"
   ],
   "16-targetmodels.js": [
    "targetMat"
   ],
   "16-targetprops.js": [
    "placeRangeProps"
   ]
  }
 },
 "16-town.js": {
  "provides": [
   "TOWN_AMBUSH",
   "TOWN_BDMG",
   "TOWN_BUILDINGS",
   "TOWN_CENTER",
   "TOWN_COLLAPSE_T",
   "TOWN_PEEK_R",
   "TownDistrict",
   "_townWallTex",
   "townBodyGeo",
   "townSegBox",
   "townWallTex"
  ],
  "depends": {
   "00-utils.js": [
    "PI",
    "TAU",
    "disposeObject3D",
    "disposeMergeInputs",
    "mergeGeos",
    "rnd"
   ],
   "05-config.js": [
    "BASE_C"
   ],
   "16-targetmodels.js": [
    "INSURGENT_VARIANTS",
    "TARGET_TYPES",
    "VARIANT_LABEL",
    "applyModelToTarget",
    "loadTargetModels",
    "makeDamageSmoke",
    "makeTargetRecord",
    "mergeTargetStatics",
    "pickVariant",
    "targetMat",
    "targetModelKey"
   ],
   "16-targetprops.js": [
    "placeTownProps",
    "skinTownBuilding",
    "townSkinDamageTint"
   ],
   "01-host.js": [
    "HOST"
   ]
  }
 },
 "16-valley.js": {
  "provides": [
   "CANYON_H",
   "CANYON_HOVER",
   "CANYON_PATH",
   "CANYON_RADARS",
   "CANYON_RDMG",
   "CANYON_RIM",
   "CANYON_ROCK",
   "CANYON_ROTOR_R",
   "CANYON_ROTOR_Y",
   "CANYON_UNITS",
   "CanyonRun",
   "_cvLen",
   "_cvOut",
   "_cvSeg",
   "canyonColor",
   "canyonHeight",
   "canyonMask",
   "canyonNearest",
   "canyonPointAt"
  ],
  "depends": {
   "00-utils.js": [
    "PI",
    "TAU",
    "disposeObject3D",
    "disposeMergeInputs",
    "mergeGeos",
    "rnd",
    "smoothstep"
   ],
   "16-targetmodels.js": [
    "INSURGENT_VARIANTS",
    "TARGET_TYPES",
    "VARIANT_LABEL",
    "applyModelToTarget",
    "loadTargetModels",
    "makeDamageSmoke",
    "makeTargetRecord",
    "mergeTargetStatics",
    "pickVariant",
    "targetMat",
    "targetModelKey"
   ]
  }
 },
 "17-washfx.js": {
  "provides": [
   "WASH",
   "WashParticles",
   "makeWashSprite"
  ],
  "depends": {
   "00-utils.js": [
    "TAU",
    "canvas2d",
    "clamp",
    "rnd",
    "tex"
   ]
  }
 },
 "18-audio.js": {
  "provides": [
   "RotorAudio"
  ],
  "depends": {
   "05-config.js": [
    "U2M"
   ],
   "00-utils.js": [
    "clamp",
    "mulberry32",
    "rnd"
   ]
  }
 },
 "19-reflect.js": {
  "provides": [
   "WaterReflection"
  ],
  "depends": {
   "00-utils.js": [
    "mergeBucketMeshes"
   ],
   "05-config.js": [
    "PART_GROUPS"
   ]
  }
 },
 "20-scene.js": {
  "provides": [
   "ENV_PRESETS",
   "FSQuad",
   "skyMaterial",
   "sunVector"
  ],
  "depends": {
   "00-utils.js": [
    "DEG"
   ]
  }
 },
 "21-washground.js": {
  "provides": [
   "DuneSandFX",
   "GrassDebrisFX",
   "GrassImprint",
   "WashTracks"
  ],
  "depends": {
   "00-utils.js": [
    "PI",
    "TAU",
    "canvas2d",
    "clamp",
    "rnd",
    "tex"
   ],
   "15-terrain.js": [
    "duneH"
   ]
  }
 },
 "22-washdecal.js": {
  "provides": [
   "WashDecal"
  ],
  "depends": {
   "00-utils.js": [
    "PI"
   ],
   "15-terrain.js": [
    "duneH"
   ]
  }
 },
 "23-washmedia.js": {
  "provides": [
   "GrassField",
   "SpraySurfaceFX",
   "WaterRipples"
  ],
  "depends": {
   "00-utils.js": [
    "PI",
    "TAU",
    "canvas2d",
    "clamp",
    "rnd",
    "smoothstep",
    "tex"
   ],
   "05-config.js": [
    "WATER_Y",
    "G_U"
   ]
  }
 },
 "24-navlights.js": {
  "provides": [
   "NightLights",
   "nlGlowTex",
   "nlPulse"
  ],
  "depends": {}
 },
 "26-airtargets.js": {
  "provides": [
   "AirTargets",
   "makeStripeTex"
  ],
  "depends": {
   "00-utils.js": [
    "DEG",
    "PI",
    "TAU",
    "canvas2d",
    "disposeObject3D",
    "disposeMergeInputs",
    "mergeGeos",
    "rnd",
    "tex"
   ],
   "01-host.js": [
    "HOST"
   ],
   "15-terrain.js": [
    "duneH"
   ],
   "16-targetmodels.js": [
    "addBox",
    "mergeTargetStatics"
   ],
   "05-config.js": [
    "G_U"
   ]
  }
 },
 "27-infantry.js": {
  "provides": [
   "INF_FRAMES",
   "INF_RUN_N",
   "INF_WALK_N",
   "Infantry",
   "bakeClipPoses"
  ],
  "depends": {
   "00-utils.js": [
    "PI",
    "TAU",
    "mergeGeos",
    "rnd"
   ],
   "05-config.js": [
    "BASE_C"
   ],
   "01-host.js": [
    "HOST"
   ]
  }
 },
 "27-life.js": {
  "provides": [
   "BattleLife",
   "CIV_PENALTY"
  ],
  "depends": {
   "00-utils.js": [
    "PI",
    "TAU",
    "rnd"
   ],
   "05-config.js": [
    "BASE_C",
    "U2M_INV"
   ],
   "16-town.js": [
    "TOWN_CENTER"
   ],
   "27-infantry.js": [
    "INF_FRAMES",
    "INF_RUN_N",
    "INF_WALK_N",
    "bakeClipPoses"
   ]
  }
 },
 "28-washfx.js": {
  "provides": [
   "WashFX"
  ],
  "depends": {
   "00-utils.js": [
    "clamp",
    "damp",
    "lerp",
    "rnd",
    "smoothstep"
   ],
   "05-config.js": [
    "windVec"
   ],
   "17-washfx.js": [
    "WASH",
    "WashParticles",
    "makeWashSprite"
   ],
   "20-scene.js": [
    "ENV_PRESETS"
   ],
   "21-washground.js": [
    "DuneSandFX",
    "GrassDebrisFX",
    "GrassImprint",
    "WashTracks"
   ],
   "22-washdecal.js": [
    "WashDecal"
   ],
   "23-washmedia.js": [
    "GrassField",
    "SpraySurfaceFX",
    "WaterRipples"
   ]
  }
 },
 "30-world.js": {
  "provides": [
   "buildWorld"
  ],
  "depends": {
   "00-utils.js": [
    "PI"
   ],
   "01-host.js": [
    "HOST"
   ],
   "05-config.js": [
    "GROUND_Y",
    "WATER_Y"
   ],
   "10-tex.js": [
    "makeContactShadow",
    "makeFarGround",
    "makeHelipad"
   ],
   "15-terrain.js": [
    "DUNE_BASE",
    "TERRAINS",
    "desertEnvDim",
    "duneFarH",
    "duneH",
    "terrainFog"
   ],
   "16-targetmodels.js": [
    "addBox"
   ],
   "20-scene.js": [
    "ENV_PRESETS",
    "skyMaterial"
   ]
  }
 },
 "31-scenery.js": {
  "provides": [
   "_scnWarm",
   "buildScenery",
   "buildWorldScenery"
  ],
  "depends": {
   "00-utils.js": [
    "clamp",
    "lerp"
   ],
   "05-config.js": [
    "GROUND_Y"
   ],
   "20-scene.js": [
    "ENV_PRESETS"
   ],
   "01-host.js": [
    "HOST"
   ]
  }
 },
 "31-theater.js": {
  "provides": [],
  "depends": {
   "16-targetprops.js": [
    "_loadPropModels"
   ],
   "00-utils.js": [
    "PI",
    "TAU",
    "clamp",
    "fbmInto",
    "heightToNormal",
    "mulberry32",
    "smoothstep"
   ],
   "01-host.js": [
    "HOST"
   ]
  }
 },
 "32-envpreset.js": {
  "provides": [
   "applyPreset",
   "scene_fog",
   "syncWorldLighting"
  ],
  "depends": {
   "00-utils.js": [
    "clamp",
    "smoothstep"
   ],
   "15-terrain.js": [
    "DUNE_BASE",
    "TERRAINS",
    "desertEnvDim",
    "terrainFog"
   ],
   "20-scene.js": [
    "ENV_PRESETS",
    "sunVector"
   ],
   "01-host.js": [
    "HOST"
   ]
  }
 },
 "33-knowcards.js": {
  "provides": [
   "KNOW_CARDS"
  ],
  "depends": {}
 },
 "34-routes.js": {
  "provides": [
   "ROUTES",
   "routeSample",
   "routeShot",
   "routeVel"
  ],
  "depends": {
   "16-valley.js": [
    "CANYON_PATH"
   ]
  }
 },
 "35-armorydata.js": {
  "provides": [
   "ARMORY_CATS",
   "ARMORY_ITEMS",
   "armoryNearest",
   "armoryRel",
   "armoryStep",
   "armoryTarget"
  ],
  "depends": {}
 },
 "36-tree-data.js": {
  "provides": [
   "TREE_PLANTING",
   "TREE_TYPES"
  ],
  "depends": {}
 },
 "36-trees.js": {
  "provides": [
   "TreeForest"
  ],
  "depends": {
   "01-host.js": [
    "HOST"
   ],
   "36-tree-data.js": [
    "TREE_PLANTING",
    "TREE_TYPES"
   ]
  }
 },
 "40-post.js": {
  "provides": [
   "BLUR_W",
   "Composer"
  ],
  "depends": {
   "00-utils.js": [
    "clamp"
   ],
   "05-config.js": [
    "qualityPreset"
   ],
   "20-scene.js": [
    "FSQuad"
   ]
  }
 },
 "45-flight.js": {
  "provides": [
   "FLY",
   "flyUpdate"
  ],
  "depends": {
   "00-utils.js": [
    "lerp"
   ],
   "01-host.js": [
    "HOST"
   ],
   "05-config.js": [
    "GROUND_PITCH",
    "GROUND_PITCH_COMP"
   ]
  }
 },
 "46-fpview.js": {
  "provides": [
   "FPView",
   "fpAmmoBase",
   "fpAmmoLowColor",
   "keys",
   "shortestAngle"
  ],
  "depends": {
   "00-utils.js": [
    "PI",
    "RAD2DEG",
    "clamp",
    "rnd"
   ],
   "01-host.js": [
    "HOST",
    "UI",
    "toast"
   ],
   "45-flight.js": [
    "FLY"
   ],
   "05-config.js": [
    "FLY_BOUND",
    "U2M"
   ]
  }
 },
 "47-betty.js": {
  "provides": [
   "Betty",
   "betty"
  ],
  "depends": {
   "01-host.js": [
    "HOST"
   ],
   "45-flight.js": [
    "FLY"
   ]
  }
 },
 "48-rescue.js": {
  "provides": [
   "Rescue"
  ],
  "depends": {
   "05-config.js": [
    "U2M_INV"
   ],
   "00-utils.js": [
    "disposeMergeInputs",
    "mergeGeos",
    "vcKit",
    "vcMat"
   ],
   "01-host.js": [
    "HOST"
   ]
  }
 },
 "49-assist.js": {
  "provides": [
   "ASSIST_CFG",
   "RADIAL_ITEMS",
   "_aaAngleDeg",
   "_aaLen",
   "aimAssist",
   "arcadeFlyDefaults",
   "radialPick"
  ],
  "depends": {}
 },
 "50-controls.js": {
  "provides": [
   "Orbit",
   "VIEWS"
  ],
  "depends": {
   "00-utils.js": [
    "PI",
    "TAU",
    "clamp",
    "damp",
    "easeInOut",
    "lerp"
   ],
   "01-host.js": [
    "HOST"
   ]
  }
 },
 "60-model.js": {
  "provides": [
   "Apache",
   "makeRotorDisc",
   "saneName"
  ],
  "depends": {
   "00-utils.js": [
    "PI",
    "clamp",
    "disposeMergeInputs",
    "mergeGeos"
   ],
   "05-config.js": [
    "MODEL_LIFT",
    "PART_GROUPS"
   ],
   "06-paint.js": [
    "ARMY_OVERRIDE",
    "applyDecalTex",
    "grabSource",
    "makeArmySkin",
    "makeDecalText",
    "makeExhaustCrust",
    "makeLensFace",
    "makeSkinDetail",
    "subduedFromTexture"
   ]
  }
 },
 "62-detailparts.js": {
  "provides": [
   "DETAIL_MANIFEST",
   "DetailParts"
  ],
  "depends": {
   "01-host.js": [
    "HOST"
   ],
   "20-scene.js": [
    "ENV_PRESETS"
   ]
  }
 },
 "64-weapontex.js": {
  "provides": [
   "HF_FWD",
   "SMOKE_TINT",
   "_HF_TO",
   "_SMOKE_C",
   "_W_AIM",
   "_W_DIR",
   "_W_MZL",
   "_W_SPREAD",
   "_W_TO",
   "_W_TUR",
   "_W_TUR2",
   "makeGlowTex",
   "makeSmokeTex"
  ],
  "depends": {
   "00-utils.js": [
    "TAU",
    "canvas2d",
    "mulberry32",
    "tex"
   ]
  }
 },
 "65-weapons.js": {
  "provides": [
   "WeaponRig"
  ],
  "depends": {
   "00-utils.js": [
    "PI",
    "RAD2DEG",
    "TAU",
    "canvas2d",
    "mulberry32",
    "rnd",
    "tex"
   ],
   "01-host.js": [
    "HOST"
   ],
   "05-config.js": [
    "GUN",
    "ROCKET",
    "G_U"
   ],
   "15-terrain.js": [
    "duneFarH"
   ],
   "16-targetmodels.js": [
    "scorchTexture"
   ],
   "64-weapontex.js": [
    "HF_FWD",
    "SMOKE_TINT",
    "_HF_TO",
    "_SMOKE_C",
    "_W_AIM",
    "_W_DIR",
    "_W_MZL",
    "_W_SPREAD",
    "_W_TO",
    "_W_TUR",
    "_W_TUR2",
    "makeGlowTex",
    "makeSmokeTex"
   ],
   "49-assist.js": [
    "aimAssist"
   ]
  }
 },
 "69-operations.js": {
  "provides": [],
  "depends": {
   "05-config.js": [
    "BASE_C"
   ],
   "01-host.js": [
    "HOST"
   ]
  }
 },
 "70-app.js": {
  "provides": [
   "S",
   "W",
   "_afOpt",
   "_afWind",
   "_ctxError",
   "_ctxLost",
   "_kills",
   "air",
   "airflow",
   "apache",
   "applyQuality",
   "arcade",
   "audio",
   "battlefield",
   "campaign",
   "canvas",
   "chainFx",
   "composer",
   "course",
   "damageSys",
   "disc",
   "discMat",
   "dp",
   "enemyAir",
   "enemyVis",
   "fp",
   "gamepad",
   "hitMark",
   "infantry",
   "kamikaze",
   "killFeed",
   "life",
   "music",
   "narrative",
   "nightVision",
   "nlights",
   "orbit",
   "progress",
   "refl",
   "renderer",
   "rescue",
   "resize",
   "resources",
   "rig",
   "samvis",
   "samwar",
   "scenery",
   "shotPending",
   "tactFx",
   "targets",
   "treeForest",
   "updateTargetHUD",
   "washfx",
   "weather"
  ],
  "depends": {
   "01-host.js": [
    "HOST",
    "UI",
    "toast"
   ],
   "05-config.js": [
    "qualityPreset",
    "applySceneAniso"
   ],
   "07-airflow.js": [
    "AirflowModel"
   ],
   "30-world.js": [
    "buildWorld"
   ],
   "31-scenery.js": [
    "buildScenery",
    "buildWorldScenery"
   ],
   "40-post.js": [
    "Composer"
   ],
   "50-controls.js": [
    "Orbit"
   ],
   "70-killcam.js": [
    "killcamTry"
   ],
   "70-radio.js": [
    "radioSay"
   ],
   "70-start.js": [
    "_startupStarted",
    "invalidateStartupPaint",
    "queueStartupPaint"
   ],
   "70-replay.js": [
    "replayRecord"
   ]
  }
 },
 "70-appmode.js": {
  "provides": [
   "appModeInit",
   "appState",
   "setShowTab",
   "updateLauncherProgress"
  ],
  "depends": {
   "01-host.js": [
    "HOST",
    "UI"
   ],
   "33-knowcards.js": [
    "KNOW_CARDS"
   ],
   "70-app.js": [
    "S",
    "apache",
    "campaign",
    "fp",
    "orbit",
    "progress"
   ],
   "70-labels.js": [
    "LABELS",
    "labelInfo"
   ],
   "70-play.js": [
    "bindPlayUI",
    "hideLevelMap",
    "playState",
    "showLevelMap",
    "startLevel",
    "recommendedLevel"
   ]
  }
 },
 "70-battlefield.js": {
  "provides": [
   "_tickBattlefield",
   "_tickGamepad",
   "_tickNightVision",
   "_tickPersistentBattlefield",
   "applyGamepad",
   "nightVisionTargetScore"
  ],
  "depends": {
   "00-utils.js": [
    "clamp",
    "rnd"
   ],
   "01-host.js": [
    "HOST",
    "UI",
    "toast"
   ],
   "16-targetmodels.js": [
    "wreckEmber",
    "wreckPop"
   ],
   "20-scene.js": [
    "ENV_PRESETS"
   ],
   "45-flight.js": [
    "FLY"
   ],
   "46-fpview.js": [
    "keys"
   ],
   "70-app.js": [
    "S",
    "apache",
    "battlefield",
    "chainFx",
    "composer",
    "fp",
    "gamepad",
    "narrative",
    "nightVision",
    "rig",
    "targets"
   ],
   "70-nightops.js": [
    "NIGHT",
    "_flirHeat",
    "_flirRestore"
   ]
  }
 },
 "70-camera.js": {
  "provides": [
   "buildViewBar",
   "saveShot",
   "setView"
  ],
  "depends": {
   "00-utils.js": [
    "PI"
   ],
   "01-host.js": [
    "HOST",
    "UI"
   ],
   "45-flight.js": [
    "FLY"
   ],
   "50-controls.js": [
    "VIEWS"
   ],
   "70-app.js": [
    "S",
    "apache",
    "canvas",
    "orbit"
   ],
   "70-start.js": [
    "loadFill",
    "loadTxt",
    "loading"
   ]
  }
 },
 "70-combat.js": {
  "provides": [
   "_deathAnalysisHtml",
   "_dmgApply",
   "_dmgLogPush",
   "_hitFeedback",
   "_tickDamage",
   "_tickEnemyAir",
   "_tickResources",
   "_tickSamwar"
  ],
  "depends": {
   "00-utils.js": [
    "rnd"
   ],
   "01-host.js": [
    "HOST",
    "toast"
   ],
   "05-config.js": [
    "U2M"
   ],
   "45-flight.js": [
    "FLY"
   ],
   "46-fpview.js": [
    "keys"
   ],
   "47-betty.js": [
    "betty"
   ],
   "70-app.js": [
    "S",
    "W",
    "_kills",
    "apache",
    "arcade",
    "audio",
    "chainFx",
    "damageSys",
    "enemyAir",
    "enemyVis",
    "fp",
    "kamikaze",
    "killFeed",
    "music",
    "narrative",
    "resources",
    "rig",
    "samwar",
    "targets",
    "updateTargetHUD"
   ],
   "70-mission.js": [
    "AIRSUP_KILLS",
    "applyVariantAmmo",
    "failMission"
   ],
   "70-radio.js": [
    "radioSay"
   ],
   "70-sortie.js": [
    "sortie"
   ],
   "70-replay.js": [
    "replayRecord"
   ]
  }
 },
 "70-hud.js": {
  "provides": [
   "_tickHud",
   "_tickModeChip",
   "_tickPostFx",
   "syncFlyText",
   "updateFarpHud",
   "updateTacticalRadar",
   "_resetRenderTiming",
   "_tickRenderFps",
   "_cockpitHit",
   "_recoilKick"
  ],
  "depends": {
   "05-config.js": [
    "U2M"
   ],
   "00-utils.js": [
    "clamp",
    "lerp"
   ],
   "01-host.js": [
    "HOST",
    "UI",
    "toast"
   ],
   "20-scene.js": [
    "ENV_PRESETS"
   ],
   "45-flight.js": [
    "FLY"
   ],
   "46-fpview.js": [
    "fpAmmoBase",
    "fpAmmoLowColor"
   ],
   "47-betty.js": [
    "betty"
   ],
   "70-app.js": [
    "S",
    "W",
    "air",
    "apache",
    "applyQuality",
    "arcade",
    "audio",
    "battlefield",
    "chainFx",
    "composer",
    "damageSys",
    "enemyAir",
    "fp",
    "music",
    "narrative",
    "nightVision",
    "rescue",
    "resources",
    "rig",
    "samwar",
    "targets"
   ],
   "70-appmode.js": [
    "appState"
   ],
   "70-killcam.js": [
    "KC"
   ],
   "70-labels.js": [
    "_v"
   ],
   "70-mission.js": [
    "TRAIN_NUM",
    "TRAIN_STEPS",
    "applyVariantAmmo"
   ]
  }
 },
 "70-killcam.js": {
  "provides": [
   "KC",
   "killcamTry",
   "killcamUpdate",
   "killcamEnd",
   "killcamPose"
  ],
  "depends": {
   "01-host.js": [
    "HOST"
   ],
   "70-app.js": [
    "S",
    "W",
    "apache",
    "rig"
   ],
   "70-appmode.js": [
    "appState"
   ]
  }
 },
 "70-labels.js": {
  "provides": [
   "LABELS",
   "_v",
   "buildLabels",
   "hideLabelInfo",
   "labelBox",
   "labelInfo",
   "labelNodes",
   "updateLabels"
  ],
  "depends": {
   "01-host.js": [
    "UI"
   ],
   "70-app.js": [
    "S",
    "W",
    "apache"
   ]
  }
 },
 "70-loop.js": {
  "provides": [
   "clock",
   "loop",
   "stepFrames"
  ],
  "depends": {
   "00-utils.js": [
    "DEG",
    "PI",
    "TAU",
    "clamp",
    "damp",
    "easeInOut",
    "lerp",
    "smoothstep"
   ],
   "01-host.js": [
    "HOST",
    "toast"
   ],
   "05-config.js": [
    "FLY_BOUND",
    "RPM_NOMINAL",
    "SPIN_DOWN_SEC",
    "SPIN_UP_SEC",
    "TAIL_RATIO",
    "windVec"
   ],
   "15-terrain.js": [
    "DUNE_BASE",
    "desertEnvDim"
   ],
   "20-scene.js": [
    "ENV_PRESETS"
   ],
   "31-scenery.js": [
    "_scnWarm"
   ],
   "16-valley.js": [
    "_cvSeg"
   ],
   "45-flight.js": [
    "FLY",
    "flyUpdate"
   ],
   "46-fpview.js": [
    "keys"
   ],
   "47-betty.js": [
    "betty"
   ],
   "70-app.js": [
    "S",
    "W",
    "_afOpt",
    "_afWind",
    "_ctxLost",
    "_kills",
    "air",
    "airflow",
    "apache",
    "arcade",
    "audio",
    "chainFx",
    "composer",
    "disc",
    "discMat",
    "fp",
    "infantry",
    "killFeed",
    "life",
    "music",
    "narrative",
    "nlights",
    "orbit",
    "refl",
    "renderer",
    "rescue",
    "rig",
    "samvis",
    "scenery",
    "shotPending",
    "targets",
    "washfx",
    "weather"
   ],
   "70-camera.js": [
    "saveShot",
    "setView"
   ],
   "70-battlefield.js": [
    "_tickBattlefield",
    "_tickGamepad",
    "_tickNightVision",
    "_tickPersistentBattlefield"
   ],
   "70-combat.js": [
    "_tickDamage",
    "_tickEnemyAir",
    "_tickResources",
    "_tickSamwar"
   ],
   "70-hud.js": [
    "_tickHud",
    "_tickModeChip",
    "_tickPostFx",
    "syncFlyText",
    "updateFarpHud",
    "updateTacticalRadar",
    "_resetRenderTiming",
    "_tickRenderFps"
   ],
   "70-killcam.js": [
    "KC",
    "killcamUpdate"
   ],
   "70-labels.js": [
    "updateLabels"
   ],
   "70-nightops.js": [
    "_tickNightOps"
   ],
   "70-radio.js": [
    "radioTick"
   ],
   "70-missiontick.js": [
    "_tickMission",
    "_tickMissionMaps"
   ],
   "70-sortie.js": [
    "sortie",
    "stopSortieCruise",
    "updateSortieCruise",
    "updateSortieNav"
   ],
   "32-envpreset.js": [
    "syncWorldLighting"
   ],
   "70-replay.js": [
    "replayUpdate"
   ]
  }
 },
 "70-mission.js": {
  "provides": [
   "AIRSUP_KILLS",
   "MISSION_VARIANTS",
   "TRAIN_NUM",
   "TRAIN_STEPS",
   "_airSupAnchor",
   "_airWaveCleared",
   "_applyMissionTheme",
   "_placeRescue",
   "_tickFinale",
   "_tickLevelThreat",
   "applyVariantAmmo",
   "beginMission",
   "completeMission",
   "failMission",
   "fmtMissionTime",
   "missionRating",
   "missionTimeout",
   "missionVariant",
   "recordMissionHit",
   "recordMissionShot",
   "renderBriefing",
   "renderCampaignChips",
   "renderDiffChips",
   "renderVariantChips",
   "requestWeaponReload",
   "retryMission",
   "setMissionDifficulty",
   "setMissionVariant",
   "showMissionBriefing",
   "startCampaign",
   "startMission",
   "trainAdvance",
   "trainFinish",
   "trainToastMs",
   "updateMissionPanel",
   "variantGoalMet",
   "weaponReloadHint"
  ],
  "depends": {
   "01-host.js": [
    "HOST",
    "UI",
    "toast"
   ],
   "05-config.js": [
    "BASE_C",
    "GUN",
    "ROCKET"
   ],
   "16-valley.js": [
    "CANYON_HOVER"
   ],
   "27-life.js": [
    "CIV_PENALTY"
   ],
   "45-flight.js": [
    "FLY"
   ],
   "47-betty.js": [
    "betty"
   ],
   "70-app.js": [
    "S",
    "W",
    "_kills",
    "air",
    "apache",
    "arcade",
    "audio",
    "battlefield",
    "campaign",
    "chainFx",
    "course",
    "damageSys",
    "enemyAir",
    "enemyVis",
    "fp",
    "infantry",
    "kamikaze",
    "life",
    "music",
    "narrative",
    "nightVision",
    "progress",
    "rescue",
    "resources",
    "rig",
    "samwar",
    "scenery",
    "tactFx",
    "targets",
    "updateTargetHUD",
    "washfx"
   ],
   "70-camera.js": [
    "setView"
   ],
   "70-combat.js": [
    "_deathAnalysisHtml"
   ],
   "70-nightops.js": [
    "resetNightOps"
   ],
   "70-radio.js": [
    "radioSay"
   ],
   "70-sortie.js": [
    "applyOperationSpace",
    "resetSortie",
    "sortieAwaitReturn",
    "stopSortieCruise"
   ],
   "70-replay.js": [
    "replayClear",
    "replayOffer"
   ]
  }
 },
 "70-missiontick.js": {
  "provides": [
   "_tickMission",
   "_tickMissionMaps"
  ],
  "depends": {
   "70-combat.js": [
    "_tickResources"
   ],
   "70-mission.js": [
    "AIRSUP_KILLS",
    "MISSION_VARIANTS",
    "_airSupAnchor",
    "_airWaveCleared",
    "_applyMissionTheme",
    "_placeRescue",
    "_tickFinale",
    "_tickLevelThreat",
    "beginMission",
    "completeMission",
    "failMission",
    "missionTimeout",
    "showMissionBriefing",
    "trainAdvance",
    "trainFinish",
    "updateMissionPanel",
    "variantGoalMet"
   ],
   "70-app.js": [
    "S",
    "W",
    "air",
    "apache",
    "arcade",
    "course",
    "enemyAir",
    "fp",
    "infantry",
    "narrative",
    "rescue",
    "resources",
    "rig",
    "targets",
    "updateTargetHUD",
    "treeForest"
   ],
   "47-betty.js": [
    "betty"
   ],
   "16-valley.js": [
    "CANYON_HOVER"
   ],
   "45-flight.js": [
    "FLY"
   ],
   "01-host.js": [
    "HOST",
    "UI",
    "toast"
   ],
   "70-radio.js": [
    "radioSay"
   ]
  }
 },
 "70-nightops.js": {
  "provides": [
   "NIGHT",
   "_flirHeat",
   "_flirRestore",
   "_tickNightOps",
   "cycleNightVision",
   "launchFlare",
   "resetNightOps",
   "setFlir"
  ],
  "depends": {
   "00-utils.js": [
    "PI",
    "TAU",
    "rnd"
   ],
   "01-host.js": [
    "HOST",
    "toast"
   ],
   "45-flight.js": [
    "FLY"
   ],
   "70-app.js": [
    "W",
    "air",
    "apache",
    "audio",
    "composer",
    "enemyVis",
    "infantry",
    "narrative",
    "rig",
    "targets"
   ],
   "05-config.js": [
    "G_U"
   ]
  }
 },
 "70-operationui.js": {
  "provides": [],
  "depends": {
   "01-host.js": [
    "HOST",
    "UI"
   ]
  }
 },
 "70-play.js": {
  "provides": [
   "bindPlayUI",
   "hideLevelMap",
   "playState",
   "showLevelMap",
   "startLevel",
   "recommendedLevel"
  ],
  "depends": {
   "01-host.js": [
    "HOST",
    "UI",
    "toast"
   ],
   "70-app.js": [
    "S",
    "arcade",
    "progress"
   ],
   "70-mission.js": [
    "fmtMissionTime",
    "startMission"
   ],
   "70-appmode.js": [
    "updateLauncherProgress"
   ]
  }
 },
 "70-radio.js": {
  "provides": [
   "radioSay",
   "radioTick"
  ],
  "depends": {
   "01-host.js": [
    "HOST"
   ],
   "70-app.js": [
    "S",
    "audio",
    "samwar"
   ],
   "70-appmode.js": [
    "appState"
   ]
  }
 },
 "70-sessionui.js": {
  "provides": [],
  "depends": {
   "01-host.js": [
    "HOST",
    "UI",
    "toast"
   ]
  }
 },
 "70-sortie.js": {
  "provides": [
   "applyOperationSpace",
   "resetSortie",
   "sortie",
   "sortieAwaitReturn",
   "stopSortieCruise",
   "updateSortieCruise",
   "updateSortieNav"
  ],
  "depends": {
   "70-mission.js": [
    "beginMission"
   ],
   "00-utils.js": [
    "clamp"
   ],
   "45-flight.js": [
    "FLY"
   ],
   "70-app.js": [
    "S",
    "W",
    "fp",
    "narrative",
    "rescue",
    "rig",
    "scenery",
    "targets",
    "treeForest"
   ],
   "01-host.js": [
    "HOST",
    "UI",
    "toast"
   ],
   "46-fpview.js": [
    "keys"
   ],
   "70-play.js": [
    "playState"
   ],
   "70-radio.js": [
    "radioSay"
   ],
   "05-config.js": [
    "U2M"
   ]
  }
 },
 "70-start.js": {
  "provides": [
   "_startupStarted",
   "boot",
   "finish",
   "finishStartupPaint",
   "invalidateStartupPaint",
   "loadFill",
   "loadTxt",
   "loading",
   "prog",
   "queueStartupPaint"
  ],
  "depends": {
   "70-hud.js": [
    "_cockpitHit",
    "_recoilKick"
   ],
   "00-utils.js": [
    "STATS",
    "clamp",
    "countScene",
    "fmtK"
   ],
   "01-host.js": [
    "HOST",
    "UI",
    "toast"
   ],
   "05-config.js": [
    "AC",
    "BASE_C",
    "WATER_Y",
    "qualityPreset"
   ],
   "16-course.js": [
    "FlightCourse"
   ],
   "16-targets.js": [
    "TargetRange"
   ],
   "16-town.js": [
    "TownDistrict"
   ],
   "16-valley.js": [
    "CanyonRun"
   ],
   "18-audio.js": [
    "RotorAudio"
   ],
   "19-reflect.js": [
    "WaterReflection"
   ],
   "20-scene.js": [
    "ENV_PRESETS"
   ],
   "24-navlights.js": [
    "NightLights"
   ],
   "26-airtargets.js": [
    "AirTargets"
   ],
   "27-infantry.js": [
    "Infantry"
   ],
   "27-life.js": [
    "BattleLife",
    "CIV_PENALTY"
   ],
   "28-washfx.js": [
    "WashFX"
   ],
   "32-envpreset.js": [
    "applyPreset"
   ],
   "46-fpview.js": [
    "FPView"
   ],
   "47-betty.js": [
    "betty"
   ],
   "48-rescue.js": [
    "Rescue"
   ],
   "50-controls.js": [
    "VIEWS"
   ],
   "60-model.js": [
    "Apache",
    "makeRotorDisc"
   ],
   "62-detailparts.js": [
    "DetailParts"
   ],
   "65-weapons.js": [
    "WeaponRig"
   ],
   "70-app.js": [
    "S",
    "W",
    "_ctxError",
    "_ctxLost",
    "_kills",
    "air",
    "apache",
    "applyQuality",
    "arcade",
    "audio",
    "battlefield",
    "campaign",
    "canvas",
    "chainFx",
    "course",
    "damageSys",
    "disc",
    "discMat",
    "dp",
    "enemyAir",
    "enemyVis",
    "fp",
    "gamepad",
    "hitMark",
    "infantry",
    "kamikaze",
    "killFeed",
    "life",
    "music",
    "narrative",
    "nightVision",
    "nlights",
    "orbit",
    "progress",
    "refl",
    "renderer",
    "rescue",
    "resources",
    "rig",
    "samvis",
    "samwar",
    "scenery",
    "targets",
    "updateTargetHUD",
    "washfx",
    "weather",
    "treeForest"
   ],
   "70-appmode.js": [
    "appModeInit"
   ],
   "70-camera.js": [
    "buildViewBar"
   ],
   "70-combat.js": [
    "_dmgApply",
    "_dmgLogPush",
    "_hitFeedback"
   ],
   "70-loop.js": [
    "loop"
   ],
   "70-radio.js": [
    "radioSay"
   ],
   "70-mission.js": [
    "AIRSUP_KILLS",
    "recordMissionHit",
    "recordMissionShot"
   ],
   "70-sortie.js": [
    "stopSortieCruise"
   ],
   "70-replay.js": [
    "replayRecord"
   ]
  }
 },
 "71-armory.js": {
  "provides": [],
  "depends": {
   "01-host.js": [
    "HOST"
   ],
   "35-armorydata.js": [
    "ARMORY_CATS",
    "ARMORY_ITEMS",
    "armoryNearest",
    "armoryRel",
    "armoryStep",
    "armoryTarget"
   ],
   "70-app.js": [
    "S"
   ]
  }
 },
 "72-uibind.js": {
  "provides": [
   "actChaff",
   "actHoist",
   "actRadarChaff",
   "bindUI",
   "enhanceA11y"
  ],
  "depends": {
   "01-host.js": [
    "HOST",
    "UI",
    "toast"
   ],
   "15-terrain.js": [
    "TERRAINS"
   ],
   "20-scene.js": [
    "ENV_PRESETS"
   ],
   "32-envpreset.js": [
    "applyPreset"
   ],
   "45-flight.js": [
    "FLY",
    "flyUpdate"
   ],
   "46-fpview.js": [
    "keys"
   ],
   "47-betty.js": [
    "betty"
   ],
   "50-controls.js": [
    "VIEWS"
   ],
   "70-app.js": [
    "S",
    "W",
    "_kills",
    "air",
    "airflow",
    "apache",
    "applyQuality",
    "arcade",
    "audio",
    "battlefield",
    "campaign",
    "canvas",
    "chainFx",
    "composer",
    "course",
    "damageSys",
    "dp",
    "enemyAir",
    "enemyVis",
    "fp",
    "gamepad",
    "hitMark",
    "infantry",
    "kamikaze",
    "life",
    "music",
    "narrative",
    "nightVision",
    "nlights",
    "orbit",
    "progress",
    "refl",
    "renderer",
    "rescue",
    "resources",
    "rig",
    "samvis",
    "samwar",
    "shotPending",
    "tactFx",
    "targets",
    "updateTargetHUD",
    "washfx",
    "weather"
   ],
   "70-appmode.js": [
    "appState"
   ],
   "70-battlefield.js": [
    "applyGamepad"
   ],
   "70-camera.js": [
    "setView"
   ],
   "70-hud.js": [
    "syncFlyText"
   ],
   "70-labels.js": [
    "LABELS",
    "buildLabels",
    "hideLabelInfo",
    "labelBox",
    "updateLabels"
   ],
   "70-loop.js": [
    "stepFrames"
   ],
   "70-mission.js": [
    "TRAIN_NUM",
    "TRAIN_STEPS",
    "beginMission",
    "failMission",
    "missionTimeout",
    "missionVariant",
    "renderDiffChips",
    "requestWeaponReload",
    "retryMission",
    "setMissionDifficulty",
    "setMissionVariant",
    "startCampaign",
    "startMission",
    "trainToastMs",
    "updateMissionPanel",
    "weaponReloadHint"
   ],
   "70-nightops.js": [
    "NIGHT",
    "cycleNightVision",
    "launchFlare",
    "resetNightOps",
    "setFlir"
   ],
   "70-play.js": [
    "startLevel"
   ],
   "49-assist.js": [
    "ASSIST_CFG"
   ]
  }
 },
 "73-coach.js": {
  "provides": [],
  "depends": {
   "01-host.js": [
    "HOST"
   ],
   "45-flight.js": [
    "FLY"
   ],
   "70-app.js": [
    "S",
    "course",
    "fp",
    "rescue",
    "targets"
   ]
  }
 },
 "73-keycard.js": {
  "provides": [
   "keycardGoal",
   "showKeycard"
  ],
  "depends": {
   "01-host.js": [
    "HOST"
   ]
  }
 },
 "73-wheel.js": {
  "provides": [],
  "depends": {
   "01-host.js": [
    "HOST"
   ],
   "49-assist.js": [
    "RADIAL_ITEMS",
    "radialPick"
   ],
   "50-controls.js": [
    "VIEWS"
   ],
   "70-camera.js": [
    "setView"
   ]
  }
 },
 "74-tour.js": {
  "provides": [
   "cineChrome",
   "clickEnv",
   "clickTerrain",
   "syncTourCtl",
   "tour",
   "tourCap",
   "tourGo",
   "tourKey",
   "tourNext",
   "tourStart",
   "tourSteps",
   "tourStop",
   "tourTick",
   "tourTogglePause"
  ],
  "depends": {
   "01-host.js": [
    "HOST"
   ],
   "45-flight.js": [
    "FLY"
   ],
   "70-app.js": [
    "S",
    "apache",
    "orbit"
   ]
  }
 },
 "75-routes.js": {
  "provides": [],
  "depends": {
   "00-utils.js": [
    "clamp",
    "lerp"
   ],
   "01-host.js": [
    "HOST",
    "toast"
   ],
   "34-routes.js": [
    "ROUTES",
    "routeSample",
    "routeShot",
    "routeVel"
   ],
   "45-flight.js": [
    "FLY"
   ],
   "46-fpview.js": [
    "shortestAngle"
   ],
   "70-app.js": [
    "S",
    "apache",
    "fp",
    "orbit",
    "targets"
   ],
   "70-appmode.js": [
    "setShowTab"
   ],
   "74-tour.js": [
    "clickEnv",
    "clickTerrain",
    "cineChrome",
    "tourCap",
    "tourKey",
    "tourStart",
    "tourStop"
   ]
  }
 },
 "76-mobile.js": {
  "provides": [
   "MobileSticks",
   "mobileSticks"
  ],
  "depends": {
   "00-utils.js": [
    "clamp"
   ],
   "01-host.js": [
    "HOST",
    "UI"
   ],
   "45-flight.js": [
    "FLY"
   ],
   "46-fpview.js": [
    "keys"
   ]
  }
 },
 "77-mobilefire.js": {
  "provides": [],
  "depends": {
   "01-host.js": [
    "HOST",
    "UI",
    "toast"
   ],
   "70-app.js": [
    "fp",
    "rig"
   ],
   "70-nightops.js": [
    "NIGHT",
    "cycleNightVision",
    "launchFlare"
   ],
   "72-uibind.js": [
    "actChaff",
    "actHoist",
    "actRadarChaff"
   ]
  }
 },
 "78-cinematic.js": {
  "provides": [
   "CINE_KF",
   "CINE_SUB",
   "cineEnd",
   "cineStart",
   "cineTick",
   "cinema"
  ],
  "depends": {
   "00-utils.js": [
    "clamp",
    "easeInOut"
   ],
   "01-host.js": [
    "HOST",
    "toast"
   ],
   "70-app.js": [
    "S",
    "orbit"
   ],
   "70-camera.js": [
    "setView"
   ]
  }
 },
 "79-weather.js": {
  "provides": [
   "WeatherFX"
  ],
  "depends": {
   "00-utils.js": [
    "TAU",
    "clamp",
    "damp",
    "lerp",
    "rnd"
   ],
   "01-host.js": [
    "HOST"
   ],
   "05-config.js": [
    "qualityPreset",
    "windVec"
   ]
  }
 },
 "80-music.js": {
  "provides": [
   "FilmMusic"
  ],
  "depends": {
   "01-host.js": [
    "HOST"
   ]
  }
 },
 "81-cutscene-tour.js": {
  "provides": [
   "buildMissionTour"
  ],
  "depends": {
   "01-host.js": [
    "HOST"
   ],
   "05-config.js": [
    "BASE_C"
   ],
   "70-app.js": [
    "S",
    "air",
    "enemyAir",
    "rescue",
    "targets"
   ]
  }
 },
 "81-narrative.js": {
  "provides": [
   "NarrativeFX"
  ],
  "depends": {
   "00-utils.js": [
    "DEG",
    "TAU",
    "rnd",
    "vcKit",
    "vcMat"
   ],
   "01-host.js": [
    "HOST"
   ],
   "05-config.js": [
    "BASE_C"
   ]
  }
 },
 "82-cutscene.js": {
  "provides": [
   "CUT_PRESETS",
   "cutscene"
  ],
  "depends": {
   "81-cutscene-tour.js": [
    "buildMissionTour"
   ],
   "00-utils.js": [
    "clamp",
    "easeInOut",
    "lerp",
    "smoothstep"
   ],
   "01-host.js": [
    "HOST",
    "UI",
    "toast"
   ],
   "05-config.js": [
    "BASE_C"
   ],
   "45-flight.js": [
    "FLY"
   ],
   "70-app.js": [
    "S",
    "air",
    "apache",
    "enemyAir",
    "orbit",
    "rescue",
    "targets",
    "washfx"
   ],
   "70-camera.js": [
    "setView"
   ],
   "70-mission.js": [
    "beginMission"
   ],
   "70-radio.js": [
    "radioSay"
   ]
  }
 },
 "83-arcade.js": {
  "provides": [
   "ACHIEVEMENTS",
   "ArcadeModule",
   "COMBO_CAP",
   "COMBO_STEP",
   "COMBO_WINDOW",
   "DIFFICULTIES",
   "MISSION_VARIANT_KEYS",
   "TARGET_SCORES"
  ],
  "depends": {
   "01-host.js": [
    "HOST",
    "toast"
   ]
  }
 },
 "84-samwar.js": {
  "provides": [
   "SAMCFG",
   "SAM_PENALTY_TABLE",
   "SamWarModule",
   "_swMissile",
   "_swMulberry32"
  ],
  "depends": {
   "01-host.js": [
    "HOST"
   ]
  }
 },
 "85-samvis.js": {
  "provides": [
   "SamVis",
   "_svDir",
   "_svFwd",
   "_svGlowTex",
   "_svQ"
  ],
  "depends": {
   "01-host.js": [
    "HOST"
   ]
  }
 },
 "86-damage.js": {
  "provides": [
   "DMGCFG",
   "DMG_SECTORS",
   "DMG_SYS_KEYS",
   "DamageSystem"
  ],
  "depends": {
   "01-host.js": [
    "HOST"
   ],
   "84-samwar.js": [
    "_swMulberry32"
   ]
  }
 },
 "87-enemyair.js": {
  "provides": [
   "ENEMYCFG",
   "EnemyAirModule",
   "KAMIKAZECFG",
   "KamikazeModule",
   "_enemyUnit",
   "_kzUnit"
  ],
  "depends": {
   "01-host.js": [
    "HOST"
   ],
   "84-samwar.js": [
    "_swMulberry32"
   ]
  }
 },
 "88-enemyvis.js": {
  "provides": [
   "EnemyVis",
   "_evF",
   "_evPartsBody",
   "_evPartsDrone",
   "_evPartsRotor",
   "_evV"
  ],
  "depends": {
   "00-utils.js": [
    "DEG",
    "PI",
    "mergeGeos",
    "rnd",
    "vcKit",
    "vcMat"
   ],
   "01-host.js": [
    "HOST"
   ],
   "05-config.js": [
    "G_U"
   ]
  }
 },
 "88-gradecore.js": {
  "provides": ["GRADECFG", "GRADE_BASE", "GRADE_ORDER", "_gradeIdx", "baseGrade", "gradeOutcome"],
  "depends": {}
 },
 "89-resources.js": {
  "provides": [
   "RESCFG",
   "ResourcesModule"
  ],
  "depends": {
   "01-host.js": [
    "HOST"
   ]
  }
 },
 "90-campaign.js": {
  "provides": [
   "CAMPAIGN_KEY",
   "CAMPAIGN_LEVELS",
   "CAMPAIGN_SCHEMA",
   "CampaignModule"
  ],
  "depends": {
   "01-host.js": [
    "HOST"
   ],
   "88-gradecore.js": [
    "GRADECFG",
    "GRADE_ORDER",
    "_gradeIdx",
    "baseGrade",
    "gradeOutcome"
   ]
  }
 },
 "91-levels.js": {
  "provides": [],
  "depends": {
   "01-host.js": [
    "HOST"
   ],
   "70-start.js": [
    "prog"
   ]
  }
 },
 "92-progress.js": {
  "provides": [],
  "depends": {
   "01-host.js": [
    "HOST"
   ]
  }
 },
 "93-battlefield.js": {
  "provides": [
   "BattlefieldModel"
  ],
  "depends": {
   "01-host.js": [
    "HOST"
   ]
  }
 },
 "94-gamepad-core.js": {
  "provides": ["GAMEPAD_MAP", "_gpAxis", "_gpBtn", "_gpClamp", "_gpNum", "_gpRound", "_gpShape", "_gpTrig"],
  "depends": {}
 },
 "94-nightvision.js": {
  "provides": [
   "NightVisionModel"
  ],
  "depends": {
   "01-host.js": [
    "HOST"
   ]
  }
 },
 "95-gamepad.js": {
  "provides": [
   "GamepadModel"
  ],
  "depends": {
   "01-host.js": [
    "HOST"
   ],
   "94-gamepad-core.js": [
    "GAMEPAD_MAP",
    "_gpAxis",
    "_gpBtn",
    "_gpClamp",
    "_gpNum",
    "_gpRound",
    "_gpShape",
    "_gpTrig"
   ]
  }
 },
 "96-keybindings.js": {
  "provides": [
   "KeyBindingsModel"
  ],
  "depends": {
   "01-host.js": [
    "HOST"
   ]
  }
 },
 "97-threatfeedback.js": {
  "provides": [],
  "depends": {
   "01-host.js": [
    "HOST"
   ],
   "05-config.js": [
    "U2M"
   ]
  }
 },
 "98-career.js": {
  "provides": [
   "CAREER_KEY",
   "CAREER_MAX_EQUIP",
   "CAREER_MUTATORS",
   "CAREER_RANKS",
   "CAREER_SCHEMA",
   "CAREER_SCORE_CAP",
   "CAREER_UPGRADES",
   "CareerModule",
   "ENDLESS_DROPS",
   "ENDLESS_THEMES"
  ],
  "depends": {
   "01-host.js": [
    "HOST"
   ]
  }
 },
 "99-chain.js": {
  "provides": [
   "CHAIN_CFG",
   "ChainModule"
  ],
  "depends": {
   "01-host.js": [
    "HOST"
   ]
  }
 },
 "70-replay.js": {
  "provides": [
   "replayClear",
   "replayOffer",
   "replayRecord",
   "replayUpdate"
  ],
  "depends": {
   "00-utils.js": [
    "rnd"
   ],
   "01-host.js": [
    "HOST",
    "UI"
   ],
   "05-config.js": [
    "U2M"
   ],
   "45-flight.js": [
    "FLY"
   ],
   "70-app.js": [
    "S",
    "W",
    "apache",
    "rig"
   ],
   "70-appmode.js": [
    "appState"
   ],
   "70-killcam.js": [
    "killcamEnd",
    "killcamPose"
   ]
  }
 },
 "29-tacticalvis.js": {
  "provides": [],
  "depends": {
   "01-host.js": [
    "HOST"
   ]
  }
 }
}
```

## 00-utils.js

- **提供**: DEG, PI, STATS, TAU, _rnd, canvas2d, clamp, countScene, damp, disposeObject3D, easeInOut, easeOut, fbmCanvas, fbmInto, fmtK, heightToNormal, invLerp, lerp, mulberry32, noiseCanvas, rnd, rpick, rrect, rsign, smin, smoothstep, tex
- **依赖**: 无
- **调用时机**: 纯工具层（数学/种子随机/画布/噪声/法线/贴图），无生命周期，被所有后续文件随时调用。

## 01-host.js

- **提供**: HOST, UI, toast, toastT
- **依赖**: 无
- **调用时机**: 宿主层：UI/toast 声明即用；HOST 槽位由 70-app 顶部（renderer/orbit/S）与 finish（rig）、72-uibind（bindUI）注册，30/45/46/47 在运行期取用。

## 05-config.js

- **提供**: AC, GROUND_PITCH, GROUND_PITCH_COMP, GROUND_Y, GUN, MODEL_LIFT, MODEL_MIN_Y, PART_GROUPS, QUALITY_PRESETS, ROCKET, RPM_NOMINAL, SPIN_DOWN_SEC, SPIN_UP_SEC, TAIL_RATIO, WATER_Y, WIND, qualityPreset, windVec
- **依赖**: 00-utils.js（TAU）
- **调用时机**: 纯常量表（包围盒/部件绑定/武器参数/画质预设/风场），构建期静态读取，无生命周期。

## 06-paint.js

- **提供**: ARMY_OVERRIDE, applyDecalTex, grabSource, makeDecalText, makeExhaustCrust, makeLensFace, makeSkinDetail, subduedFromTexture
- **依赖**: 00-utils.js（TAU, canvas2d, fbmInto, noiseCanvas, rnd）
- **调用时机**: 涂装绘制：60-model 载入 GLB 后 setScheme/army 换装时调用；P9 补强批细节贴图（makeSkinDetail 蒙皮合成、makeExhaustCrust 排气积碳、makeLensFace 光电塔镜片）由 60-model _applyVisualDetail 一次性生成。

## 10-tex.js

- **提供**: makeContactShadow, makeFarGround, makeHelipad
- **依赖**: 00-utils.js（TAU, canvas2d, clamp, fbmCanvas, fbmInto, heightToNormal, noiseCanvas, rnd, tex）
- **调用时机**: 程序化地面贴图：30-world buildWorld 构建时一次性调用。

## 15-terrain.js

- **提供**: DFAR_LAM, DUNE_BASE, DUNE_H, DUNE_KC, DUNE_LAM, DUNE_R2, DUNE_SR, DUNE_STOSS, DUNE_SW, DUNE_T0, DUNE_WX, TERRAINS, desertEnvDim, duneFarH, duneH, makeDesertGround, makeGrassGround, makeWaterGround, terrainFog
- **依赖**: 00-utils.js（TAU, canvas2d, clamp, fbmCanvas, fbmInto, heightToNormal, rnd, smin, smoothstep, tex）；05-config.js（WIND）
- **调用时机**: 场地系统：TERRAINS 表 + 地面工厂被 30-world setTerrain 调用；duneH/duneFarH 被 17/21/22/26 采样；terrainFog 被 30-world/32-envpreset 两入口共用（P5-A(D) 场地雾色×环境协调，密度保持场地值）。desertEnvDim/DUNE_BASE 为沙漠远景沙丘色基（P5-B(B)：沙漠 farTint 沙色系×环境明度，替代停机坪 padTint 蓝紫断层）。

## 16-targets.js

- **提供**: TARGET_MODELS, TARGET_TYPES, TargetRange, _targetModelCache, addBox, applyModelToTarget, loadTargetModels, makeBarrelTarget, makeTankTarget, makeTruckTarget, targetMat
- **依赖**: 00-utils.js（DEG, PI, TAU, disposeObject3D, rnd）；01-host.js（HOST——P18 经 HOST.arcade 读难度系数）
- **调用时机**: 地面靶标：70-app finish 创建 TargetRange 实例；addBox 被 26/30 复用作几何工具。P8：补全敌方反击链路——AA 曳光飞行/命中结算（tr.hit 消费累加 _heliDmg）、威胁状态 _threat（0-3，由反击活跃/命中派生）、onHeliHit 回调（70-app 注入：受损 toast + rig._dmgPenalty）；reset 清威胁字段。Phase 18：AA 开火间隔/单发伤害经 HOST.arcade 系数表派生（standard=全 1.0 原值不变；命中概率保持标准公式不随难度缩放——S4）；_aaDmgMul 缓存命中结算，reset 复位；hitTest 对目标 HP 扣减经 _effDamage = power / targetResMul（S1 目标抗打击，veteran 更耐打；爆炸特效仍按原始 power 分档）。

## 17-washfx.js

- **提供**: WASH, WashParticles, makeWashSprite
- **依赖**: 00-utils.js（TAU, canvas2d, clamp, rnd, tex）
- **调用时机**: 下洗核心涡环粒子层（WashParticles + WASH 表 + makeWashSprite）：28-washfx 总装时实例化。

## 18-audio.js

- **提供**: RotorAudio
- **依赖**: 00-utils.js（mulberry32）
- **调用时机**: 程序化音效：70-app finish 创建 RotorAudio；audioKick 首手势启动 AudioContext。

## 19-reflect.js

- **提供**: WaterReflection
- **依赖**: 无
- **调用时机**: 湖面倒影：70-app finish 创建 WaterReflection，仅 water 场地启用，loop 每帧同步。

## 20-scene.js

- **提供**: ENV_PRESETS, FSQuad, skyMaterial, sunVector
- **依赖**: 00-utils.js（DEG）
- **调用时机**: 环境/天空/FSQuad：ENV_PRESETS 被 32-envpreset applyPreset 与 28-washfx setLighting 读取；FSQuad 被 40-post 复用。

## 21-washground.js

- **提供**: DuneSandFX, GrassDebrisFX, GrassImprint, WashTracks
- **依赖**: 00-utils.js（PI, TAU, canvas2d, clamp, rnd, tex）；15-terrain.js（duneH）
- **调用时机**: 地面痕迹类（沙雾/草屑/压痕/沙漠痕迹留存）：28-washfx 总装时实例化。

## 22-washdecal.js

- **提供**: WashDecal
- **依赖**: 15-terrain.js（duneH）；00-utils.js（PI）
- **调用时机**: 下洗地面刷痕层（P1-D 自 17-washfx 拆出）：28-washfx 总装时实例化，随 loop 每帧 update。

## 23-washmedia.js

- **提供**: GrassField, SpraySurfaceFX, WaterRipples
- **依赖**: 00-utils.js（PI, TAU, canvas2d, clamp, rnd, smoothstep, tex）；05-config.js（WATER_Y）
- **调用时机**: 介质表现类（草场/水花泡沫/悬停涟漪）：28-washfx 总装时实例化。

## 24-navlights.js

- **提供**: NightLights, nlGlowTex, nlPulse
- **依赖**: 无
- **调用时机**: 夜航灯组：70-app finish 创建 NightLights，loop 每帧 update。

## 26-airtargets.js

- **提供**: AirTargets, makeStripeTex
- **依赖**: 16-targets.js（addBox）；00-utils.js（DEG, PI, TAU, canvas2d, disposeObject3D, rnd, tex）；15-terrain.js（duneH）
- **调用时机**: 空中打击目标（无人机/热气球/靶机）：70-app finish 创建，loop 每帧 update；P6 新增 reset()（任务重试/靶场重置时复活全部空中目标+清残骸）。

## 28-washfx.js

- **提供**: WashFX
- **依赖**: 00-utils.js（clamp, damp, lerp, rnd, smoothstep）；21-washground.js（DuneSandFX, GrassDebrisFX, GrassImprint, WashTracks）；20-scene.js（ENV_PRESETS）；23-washmedia.js（GrassField, SpraySurfaceFX, WaterRipples）；17-washfx.js（WASH, WashParticles, makeWashSprite）；22-washdecal.js（WashDecal）；05-config.js（windVec）
- **调用时机**: 下洗总装（P1-A 自 17-washfx 尾部迁出）：70-app finish 创建 WashFX，loop 每帧 update。

## 29-tacticalvis.js

- **提供**: `HOST.makeTacticalVisuals(scene)` 工厂（状态所有者仍为 10-tactical.js）
- **依赖**: 01-host.js（HOST, groundHeightAt）；Three.js（Group, InstancedMesh, 网格/材质/矩阵/线条）
- **调用时机**: 70-start.js finish 创建一次；70-loop.js 每帧镜像当前任务状态。只渲染车队、救援点和低空入口/航点/终点，不持有胜负规则，不加入敌方命中统计；切关由 clear()/实例所有者变化释放临时几何与材质。

## 30-world.js

- **提供**: buildWorld
- **依赖**: 16-targets.js（addBox）；15-terrain.js（DUNE_BASE, TERRAINS, desertEnvDim, duneFarH, duneH, terrainFog）；20-scene.js（ENV_PRESETS, skyMaterial）；05-config.js（GROUND_Y, WATER_Y）；01-host.js（HOST）；10-tex.js（makeContactShadow, makeFarGround, makeHelipad）；00-utils.js（PI）
- **调用时机**: 场景搭建（P1-D 后仅保留 buildWorld 构建期）：70-app 顶部一次性调用，构建天空/灯光/停机坪/远景/平台。setTerrain 内 fog 经 terrainFog 与环境预设协调、duneFar 色基=沙漠 farTint×环境明度×0.78（P5-B(B)）。

## 32-envpreset.js

- **提供**: applyPreset, scene_fog
- **依赖**: 00-utils.js（clamp）；20-scene.js（ENV_PRESETS, sunVector）；15-terrain.js（DUNE_BASE, TERRAINS, desertEnvDim, terrainFog）
- **调用时机**: 环境预设切换（P1-D 自 30-world 拆出）：applyPreset 由 72-uibind 环境切换与 70-app 场地切换调用；scene_fog 设场地雾基准。非 pad 场地雾色经 terrainFog 混入预设雾色（P5-B(A) 权重 0.6）、沙漠 duneFar 色基=沙漠 farTint×环境明度×0.78（P5-B(B)）。

## 35-armorydata.js

- **提供**: ARMORY_CATS, ARMORY_ITEMS, armoryStep, armoryRel, armoryNearest, armoryTarget
- **依赖**: 无
- **调用时机**: 纯数据 + 纯函数（装备图鉴 13 条：结构 8 + 武器 5；轮盘角度数学），由 71-armory 读取；tools/tests_pure/test_armory.py 直接加载测试。

## 36-tree-data.js

- **提供**: TREE_TYPES, TREE_PLANTING
- **依赖**: 无
- **调用时机**: 离线烘焙的树木种植数据表（tools/gen_tree_planting.mjs 固定种子生成；峡谷 240 棵 / 城镇 86 棵），36-trees 读取；运行时只读，不做随机。

## 36-trees.js

- **提供**: TreeForest（HOST.makeTreeForest / HOST.TreeForest）
- **依赖**: 01-host.js（HOST）；36-tree-data.js（TREE_TYPES, TREE_PLANTING）
- **调用时机**: 70-start finish() 构造 `trees = new TreeForest(W.scene)` 并挂 HOST.trees；70-missiontick 依 targets.canyon.active / targets.town.active 调 setActive('canyon'|'town', on)；70-sortie.applyOperationSpace 调 setOffsets(offset)；70-start 的 updateSceneLOD 每 0.25s 调 updateLOD(camPos)（3 级距离 LOD + DRS 阈值）。只加载 assets/trees/*.glb 外部几何，运行时零 npm/EZ-Tree 代码。

## 40-post.js

- **提供**: BLUR_W, Composer
- **依赖**: 00-utils.js（clamp）；20-scene.js（FSQuad）；05-config.js（qualityPreset）
- **调用时机**: 后处理 Composer：70-app 顶部创建，loop 每帧 render；画质档位切换时 activeLevels 调整。

## 45-flight.js

- **提供**: FLY, flyUpdate
- **依赖**: 05-config.js（GROUND_PITCH, GROUND_PITCH_COMP）；01-host.js（HOST）；00-utils.js（lerp）
- **调用时机**: 起降状态机 FLY + flyUpdate：70-app loop 每帧调用；FLY 是全链路唯一飞行状态源。

## 46-fpview.js

- **提供**: FPView, keys, shortestAngle
- **依赖**: 00-utils.js（PI, clamp, rnd）；45-flight.js（FLY）；01-host.js（HOST, UI, toast）
- **调用时机**: 第一人称视角：70-app finish 创建 FPView；loop 每帧 update；keydown 路由经 72-uibind。P7：HUD 稳定度读数 fp-stab 经 HOST.S._stability 派生（悬停 100%，机动下降）。

## 47-betty.js

- **提供**: Betty, betty
- **依赖**: 45-flight.js（FLY）；01-host.js（HOST）
- **调用时机**: Betty 语音警告：模块尾部自实例化 const betty，70-app loop 每帧 betty.update 自查（S/rig 经 HOST 取用）。

## 48-rescue.js

- **提供**: Rescue
- **依赖**: 无
- **调用时机**: 绞车救援：70-app finish 创建 Rescue，loop 每帧 update；K 键 toggle 由 72-uibind 路由。P7：低速作业窗口——rescue.speed 由 70-app loop 派生（FPV 前向/侧飞合成、环绕平移 7u/s），toggle 中 speed>3u/s 拒绝部署并 toast（低空 2~30u 高度窗口既有）。

## 50-controls.js

- **提供**: Orbit, VIEWS
- **依赖**: 00-utils.js（PI, TAU, clamp, damp, easeInOut, lerp）
- **调用时机**: 环绕轨道控制器 Orbit + 12 机位预设 VIEWS：70-app 顶部创建，loop 每帧 update。

## 60-model.js

- **提供**: Apache, makeRotorDisc, saneName
- **依赖**: 06-paint.js（ARMY_OVERRIDE, applyDecalTex, grabSource, makeDecalText, makeExhaustCrust, makeLensFace, makeSkinDetail, subduedFromTexture）；05-config.js（MODEL_LIFT, PART_GROUPS）；00-utils.js（PI, clamp）
- **调用时机**: Apache 模型：70-app boot 载入 GLB 后创建；部件绑定/涂装/爆炸视图随实例方法。setEnvIntensity 由 70-app finish（初始化）与 72-uibind setEnv（切换事件）调用——机体环境反射随预设 hemi 联动（P5-A(C)），无逐帧材质扫描。P9：_applyVisualTokens（bind 尾部分区 PBR 微调，同步 lv 基线）、_envBoost 倍率表（Glass/Radome/RadarHousing/Exhaust 高反射件 envI 乘倍率随环境联动，Body/Metal boost=1 保持 P5-A/C 语义）、visualTokens() 材质诊断值（__dbg.apache.visualTokens 供测试）。P9 补强批：_applyVisualDetail（bind 尾随调用——蒙皮材质合成面板接缝/铆钉/磨损/污渍贴图、Exhaust 挂积碳贴图、lens 挂镜片渐变贴图；SKIN_DETAIL_MATS 表决定哪些材质合成；合成贴图存 userData.detailMap，setScheme 恢复 lowvis 时优先 detailMap；visualTokens().detail 暴露只读诊断含画布哈希）。

## 65-weapons.js

- **提供**: WeaponRig, makeGlowTex
- **依赖**: 00-utils.js（PI, TAU, canvas2d, rnd, tex）；05-config.js（GUN, ROCKET）
- **调用时机**: 武器系统 WeaponRig（P1-D 评估不拆——方法全部共享实例池状态，无独立生命周期边界）：70-app finish 创建，loop 每帧 update。P7：机炮散布随飞行稳定度——rig._stability（0.25~1）由 70-app loop 派生（FPV 速度/俯仰或环绕平移），_tracer 散布 base×(1+(1-stab)×2.5)（悬停=基础，机动≈2.9×）。P8：散布再乘受损惩罚 rig._dmgPenalty（70-app 由 _heliDmg 派生，上限 +50%）——散布 = base×(1+(1-stab)×2.5)×(1+dmg)。

> 2026-10-12：原 70-app.js（110KB）按职责拆成同前缀 70-* 八个文件。同前缀在拓扑检查中同级（parseInt 相同，互引不判反向）；build.mjs 按文件名字典序拼接，故 70-app.js 在前、70-start.js 在后。

## 70-app.js

- **提供**: S, W, _ctxLost, _kills, air, apache, applyQuality, arcade, audio, campaign, canvas, composer, damageSys, disc, discMat, dp, enemyAir, enemyVis, fp, hitMark, killFeed, music, narrative, nlights, orbit, refl, renderer, rescue, resize, resources, rig, samvis, samwar, shotPending, targets, updateTargetHUD, washfx, weather
- **依赖**: 01-host.js（HOST, UI, toast）；05-config.js（qualityPreset）；30-world.js（buildWorld）；40-post.js（Composer）；50-controls.js（Orbit）
- **调用时机**: 入口核心（2026-10-12 拆分后）：顶部创建 renderer/W/composer/orbit/S 并注册 HOST；子系统槽位 let（apache/rig/targets…）；靶场 HUD（updateTargetHUD/killFeed/连杀播报/hitMark）；resize/applyQuality。原入口编排的历史语义（P6 任务状态机、P7 稳定度派生、P8 威胁闭环、Phase 11 变体/训练）现分布在下列 70-* 文件，行为不变。

## 70-camera.js

- **提供**: buildViewBar, saveShot, setView
- **依赖**: 01-host.js（UI）；45-flight.js（FLY）；50-controls.js（VIEWS）；70-app.js（S, apache, canvas, orbit）；70-start.js（loadFill, loadTxt, loading）
- **调用时机**: 机位条 buildViewBar / setView（以机体位置与航向为参照）/ saveShot（render 后同帧取像素，由 loop 末尾 shotPending 触发）。

## 70-combat.js

- **提供**: _deathAnalysisHtml, _dmgApply, _dmgLogPush, _hitFeedback, _tickDamage, _tickEnemyAir, _tickResources, _tickSamwar
- **依赖**: 01-host.js（toast）；45-flight.js（FLY）；46-fpview.js（keys）；47-betty.js（betty）；70-app.js（S, _kills, apache, arcade, audio, damageSys, enemyAir, enemyVis, fp, killFeed, music, narrative, resources, rig, samwar, targets, updateTargetHUD）；70-mission.js（applyVariantAmmo, failMission）
- **调用时机**: 作战子系统帧逻辑：_tickSamwar（Phase 19 SAM scratch 环境组装+事件消费）、_tickDamage（86-damage 演化与派生量下发）、_tickEnemyAir（Phase 20 A2A）、_tickResources（Phase 20 燃油/补给）；scratch 对象 _swEnv/_swPrev/_eaEnv/_eaF/_rsEnv（零每帧分配）；_dmgApply 命中方位换算（finish 注入的 onHeliHit 使用）。均由 70-loop 在 if (apache) 段内按原顺序调用。

## 70-hud.js

- **提供**: _tickHud, _tickModeChip, _tickPostFx, syncFlyText

- **2026-12-03 补充**：威胁与 RWR 缓存记录最终显示值（包括航电失效占位），恢复时按同一通道更新。夜视徽标优先读取 `NightVisionModel.getMode()` 标量，旧对象可回退 `state().mode`；分数缓存使用字符串。`syncFlyText()` 与上下文引导通过 `HOST.keyBindings.display()` 读取当前操作键。
- **依赖**: 00-utils.js（clamp）；01-host.js（HOST, UI, toast）；20-scene.js（ENV_PRESETS）；45-flight.js（FLY）；70-app.js（S, W, applyQuality, arcade, composer, damageSys, fp, narrative, resources, rig, samwar, targets）；70-labels.js（_v）；70-mission.js（TRAIN_NUM, TRAIN_STEPS）
- **调用时机**: HUD/后处理帧逻辑：_tickPostFx（光晕/体积光/景深/白闪/震屏，返回慢动作 timeScale，loop 以 dt *= 返回值缩放）、_tickModeChip（P14 模式徽标，翻转才写 DOM）、_tickHud（RPM/弹药/FPS/自动降档/首访引导）；syncFlyText。

## 70-labels.js

- **提供**: LABELS, _v, buildLabels, hideLabelInfo, labelBox, labelInfo, labelNodes, updateLabels
- **依赖**: 01-host.js（UI）；70-app.js（S, W, apache）
- **调用时机**: 部件标签：LABELS 表、buildLabels（finish 调用）、解说牌、updateLabels（每帧，量化后变化才写 style）；共享 scratch _v。

## 70-loop.js

- **提供**: clock, loop
- **依赖**: 00-utils.js（DEG, PI, TAU, clamp, damp, easeInOut, lerp, smoothstep）；01-host.js（HOST, toast）；05-config.js（RPM_NOMINAL, SPIN_DOWN_SEC, SPIN_UP_SEC, TAIL_RATIO）；45-flight.js（FLY, flyUpdate）；46-fpview.js（keys）；47-betty.js（betty）；70-app.js（S, W, _ctxLost, _kills, air, apache, arcade, audio, composer, disc, discMat, fp, killFeed, music, narrative, nlights, orbit, refl, rescue, rig, samvis, shotPending, targets, washfx, weather）；70-camera.js（saveShot, setView）；70-combat.js（_tickDamage, _tickEnemyAir, _tickResources, _tickSamwar）；70-hud.js（_tickHud, _tickModeChip, _tickPostFx）；70-labels.js（updateLabels）；70-mission.js（_tickMission, _tickMissionMaps）
- **调用时机**: 动画循环 loop()：旋翼/雷达/姿态/蹬舵/峡谷碰撞/稳定度派生/救援，然后依次调用 _tickMission → _tickMissionMaps → targets.update → _tickSamwar → _tickDamage → _tickEnemyAir → _tickResources → 其余子系统 update → 渲染 → _tickModeChip → _tickHud → NaN 兜底 → 截图。

## 70-mission.js

- **提供**: MISSION_VARIANTS, TRAIN_NUM, TRAIN_STEPS, _tickMission, _tickMissionMaps, applyVariantAmmo, beginMission, completeMission, failMission, fmtMissionTime, missionRating, missionTimeout, missionVariant, renderBriefing, renderCampaignChips, renderDiffChips, renderVariantChips, retryMission, setMissionDifficulty, setMissionVariant, showMissionBriefing, startCampaign, startMission, trainAdvance, trainFinish, trainToastMs, updateMissionPanel
- **依赖**: 01-host.js（HOST, UI, toast）；05-config.js（GUN, ROCKET）；16-valley.js（CANYON_HOVER）；45-flight.js（FLY）；47-betty.js（betty）；70-app.js（S, W, _kills, air, apache, arcade, audio, campaign, damageSys, enemyAir, enemyVis, fp, music, narrative, rescue, resources, rig, samwar, targets, updateTargetHUD, washfx）；70-combat.js（_deathAnalysisHtml）
- **调用时机**: 任务系统：MISSION_VARIANTS/难度/战役 chip、简报 renderBriefing、面板 updateMissionPanel、completeMission/failMission/startMission/retryMission/beginMission、训练 TRAIN_STEPS/trainAdvance；帧逻辑 _tickMission（过场重试、接近基地触发、0.5s 面板刷新与胜负判定、训练推进）与 _tickMissionMaps（城镇/峡谷随变体派生）。

## 70-start.js

- **提供**: _startupStarted, boot, finish, finishStartupPaint, invalidateStartupPaint, loadFill, loadTxt, prog, queueStartupPaint
- **内部预编译生命周期**: `_beginStartupCompile` 与 `_startupCompileCancel` 仅在本模块使用，不新增跨模块或HOST接口。同步捕获预编译程序，材质dispose时移出待检查集合；完成、异常、启动兜底及上下文丢失取消编译轮询并摘除材质监听。缺程序或编译异常必须诊断后沿原首帧补编译回退，不能视为预编译成功。上下文丢失只取消编译轮询和监听器，保留原3秒/12秒启动deadline；加载错误层、两帧确认与恢复后单循环契约继续适用。
- **故障契约**: 上下文丢失或加载层存在错误时，进度与延迟淡出不得覆盖错误；丢失及恢复两种事件均取消旧淡出并废弃旧帧回调，覆盖丢失期间完成装配的情况。恢复事件只清自己产生的错误，装配完成后等本次恢复后的两帧提交就绪。连续丢失/恢复同样废弃上一轮回调。
- **依赖**: 00-utils.js（STATS, clamp, countScene, fmtK）；01-host.js（HOST, UI, toast）；05-config.js（AC, WATER_Y, qualityPreset）；16-targets.js（TargetRange）；16-town.js（TownDistrict）；16-valley.js（CanyonRun）；18-audio.js（RotorAudio）；19-reflect.js（WaterReflection）；20-scene.js（ENV_PRESETS）；24-navlights.js（NightLights）；26-airtargets.js（AirTargets）；28-washfx.js（WashFX）；32-envpreset.js（applyPreset）；46-fpview.js（FPView）；47-betty.js（betty）；48-rescue.js（Rescue）；50-controls.js（VIEWS）；60-model.js（Apache, makeRotorDisc）；62-detailparts.js（DetailParts）；65-weapons.js（WeaponRig）；70-app.js（S, W, _kills, air, apache, applyQuality, arcade, audio, campaign, canvas, damageSys, disc, discMat, dp, enemyAir, enemyVis, fp, hitMark, killFeed, music, narrative, nlights, orbit, refl, renderer, rescue, resources, rig, samvis, samwar, targets, updateTargetHUD, washfx, weather）；70-camera.js（buildViewBar）；70-combat.js（_dmgApply, _dmgLogPush, _hitFeedback）；70-loop.js（loop）
- **调用时机**: 载入与装配：prog 进度条、boot 载 GLB、finish 装配子系统并注册 HOST.rig；文件末尾调用 boot()——必须是 70-* 组按文件名排序的最后一个（boot 同步段要求 70-* 顶层 const 已初始化）。

## 71-armory.js

- **提供**: armOpen, armClose, armGo（经 HOST.armory 注册）
- **依赖**: 01-host.js（HOST）；35-armorydata.js（ARMORY_*、armory*）；70-app.js（S）
- **调用时机**: 装备图鉴全屏界面（纯 DOM + Canvas 2D）。入口：主菜单 #ln-armory / 按 3、展示「知识」页 #btn-armory、URL #armory（均在 70-appmode 经 HOST.armory.open）。打开前统一释放游戏输入，期间置 S.armoryOpen=true，70-loop 跳过整帧；capture 阶段处理 keydown 导航与 Esc，keyup 继续传递用于释放输入。DOM 与样式首次打开时动态创建。

## 72-uibind.js

- **提供**: actChaff, actHoist, actRadarChaff, bindUI, enhanceA11y
- **依赖**: 70-app.js（LABELS, S, W, _kills, air, apache, applyQuality, audio, beginMission, buildLabels, canvas, composer, fp, hideLabelInfo, labelBox, nlights, orbit, refl, renderer, rescue, retryMission, rig, setView, shotPending, startMission, syncFlyText, targets, updateLabels, updateMissionPanel, updateTargetHUD, washfx）；32-envpreset.js（applyPreset）；47-betty.js（betty）；45-flight.js（FLY, flyUpdate）；01-host.js（HOST, UI, toast）；46-fpview.js（keys）；15-terrain.js（TERRAINS）；50-controls.js（VIEWS）
- **调用时机**: UI 绑定与事件路由：70-app finish 经 HOST.bindUI() 调用；尾部注册 HOST.bindUI 供其取用。P6 新增三模式 chip（show/train/mission）+ 开始/重试任务按钮；resetRange 统一靶场/空中目标/救援/任务/瞬态全清理（键盘 B 与按钮同语义）。Phase 11：训练引导入口（setMode train 分支启动 S._train、Esc/点击画面跳过、拖拽环绕=第③步观察完成）；模式/变体 chip aria-pressed（enhanceA11y 扩展 data-mode/data-variant）；变体 chip 方向键切换（#mission-variants keydown）；__dbg 暴露 setMissionVariant。Task 4：`HOST.serviceActions.state()` 为只读快照，`action()` 委托原损伤与装填入口；N/I/U/V 与折叠机务面板同路由，服务按钮键事件止于面板且保留原生 Enter 激活。

## 73-coach.js

- **提供**: levelCoachTip（经 HOST.coachTip 注册）
- **依赖**: 01-host.js（HOST）；45-flight.js（FLY）；70-app.js（S, course, targets, rescue）
- **调用时机**: 70-hud 上下文提示条刷新时经 HOST.coachTip() 读取提示，仅 S.mode==='mission' 且 phase==='active' 时生效。train_flight/train_weapons/train_hellfire/train_rescue 提供实时分步教练；其它带 levelId 的作战关提供起飞、武器、干扰弹和视角的操作速查；无 levelId 的旧任务返回空串。非空时覆盖通用提示并清掉首访引导 S._guide；桌面提示读取当前改绑键位，触屏（pointer:coarse）使用 77-mobilefire 按钮名。零状态机，全部读既有状态源。

## 74-tour.js

- **提供**: clickEnv, clickTerrain, syncTourCtl, tour, tourCap, tourGo, tourKey, tourNext, tourStart, tourSteps, tourStop, tourTick, tourTogglePause
- **依赖**: 70-app.js（S, apache, orbit）；45-flight.js（FLY）；01-host.js（HOST）
- **调用时机**: 一键导览：72-uibind 导览按钮/合成键 tourKey 启动，rAF 驱动 tourTick，Esc/点按交还控制权；暂停/跳段按钮（P2-B4）与状态经 HOST.tourState 供 __dbg 读取。HOST.tourState.stop() 经 tourStop(true) 静默停止，供进入菜单使用，重复停止无副作用。

## 76-mobile.js

- **提供**: MobileSticks, mobileSticks
- **依赖**: 00-utils.js（clamp）；01-host.js（HOST, UI）；45-flight.js（FLY）；46-fpview.js（keys）
- **调用时机**: P4-A 移动端虚拟驾驶摇杆（环绕模式）：构造于脚本求值期（DOM 已就绪，静态绑定 Pointer Events）；左摇杆写 keys 表 arrowup/down/left/right（与键盘方向键同通路）、右摇杆 X 写 keys a/d（与 A/D 蹬舵同通路）、Y 事件驱动写 FLY.userAlt（仅 hover 且非 fp）；FPV 态经 body.fp-mode 由 CSS 隐藏（FPV 内由 #fp-touch 接管）；启旋/起降/FPV/武器复用面板按钮，本模块零新增按钮；遥测经 __dbg.mobile 供测试读取（250ms 轮询挂上后自清）。

## 77-mobilefire.js

- **提供**: MobileFire, mobileFire
- **依赖**: 01-host.js（HOST, UI, toast）；70-app.js（rig, fp）；70-nightops.js（NIGHT, setFlir, launchFlare）；72-uibind.js（actHoist, actChaff, actRadarChaff）
- **调用时机**: Q1 触屏浮动操作键 #mfire（3列最多4行：启旋/起降/热成像/机炮/火箭/地狱火/绞车/热焰弹/箔条/照明弹）：构造于脚本求值期；仅 pointer:coarse 显示，面板打开时由 CSS 让位，第一人称下保留；机炮/火箭按住期间写 rig.gunOn/rocketOn，pointerup/cancel/lostpointercapture/blur/页面隐藏即释放；启旋/起降复用 #btn-start/#btn-fly 点击；遥测经 __dbg.mobileFire。Task 4：失焦/页面隐藏清理同周期收起机务面板，不保留临时 UI 状态。

## 79-weather.js

- **提供**: WeatherFX
- **质量预算**: `HOST.makeWeather(renderer, W, audio, quality)` 启动时透传当前档位；`applyQuality(q)` 调 `setQuality(q)`，同活跃预算幂等。预算消费 `qualityPreset(q).effects`，容量固定280，0.75档154，1/1.5/2及未知默认档280；升档先初始化新增矩阵再提高count，不重建GL资源。稳定帧的更新、CPU复制、`bufferSubData`仅覆盖活跃前缀；首次`bufferData`仍分配280容量。`state()`提供`dustActive/dustAllocated`；非沙暴逐帧不更新实例矩阵。
- **依赖**: 00-utils.js（TAU, clamp, damp, lerp, rnd）；05-config.js（qualityPreset, windVec）
- **调用时机**: Phase 13-M4 动态天气（沙暴/夜雷暴）：70-app finish 创建（constructor 收 renderer/W/audio），loop 每帧 update(dt, S.time)；72-uibind weather-row chip 调 setWeather（S.weather 为状态源）。沙暴=fog 密度 ×3.2 缓变 + 沙尘 InstancedMesh（1 draw，相机周围 60u 盒沿 windVec 强放大漂移）+ sky uSand 橙化 + audio.setWind 风声层；雷暴=闪电随机调度（sky uLflash 白闪+二次小闪）+ 延迟雷声（audio.playSfx('thunder')）；state() 遥测供测试。

## 80-music.js

- **提供**: FilmMusic
- **依赖**: 无（audio 经构造器注入；调度全部 Web Audio 程序化 + audio 样本层 brass/pad）
- **调用时机**: Phase 13-S4 电影配乐：70-app finish 创建（constructor 收 audio），audioKick 首手势后 start()（幂等）+ 默认 ambient；模式状态机 idle/ambient/battle/victory——startMission→battle（132BPM 鼓机+贝斯，100ms 前瞻调度）、completeMission→victory（五声音阶旋律，1.6s 后自动回落 ambient）、failMission/resetRange→ambient、updateTargetHUD 击毁→brass()（A1 brass 样本）；state() 遥测供测试。

## 81-narrative.js

- **提供**: NarrativeFX
- **依赖**: 00-utils.js（TAU, rnd）；01-host.js（HOST）
- **调用时机**: Phase 13-M5 环境叙事：70-app finish 经 HOST.makeNarrative 创建（constructor 收 scene/W），loop 每帧 syncEnabled（随 targets.enabled——湖面禁用靶场时叙事一并隐藏）+ update(dt, S.time, S.env)；基地（0,0,42）静态造型一次性构建（旋转雷达/防空车/探照灯/弹药堆）+ 每帧驱动（雷达盘慢转/灯组摇摆/2 机巡逻编队环形轨道/2 处远烟柱呼吸）；state() 遥测供测试。性能：程序化静态几何，draws 增量 ≤8。

## 82-cutscene.js

- **提供**: CUT_PRESETS, cutscene
- **依赖**: 00-utils.js（clamp, easeInOut）；01-host.js（HOST）；70-app.js（S, orbit, setView）
- **调用时机**: Phase 13-M6 过场叙事：复用 78-cinematic 的 orbit 参数直写 + letterbox + 字幕框架（独立 id cut-bar-*/cut-sub）。触发点由 70-app 经 HOST.cutsceneState.maybe 调用——startMission→mission（基地远景→目标推近→回机体+简报字幕，每局一次）、rescue delivered→rescue replay（机体侧上→绞车区→定格）；Esc/点击/任意键跳过；?nocut=1 全集跳过（自动化默认通道）；HOST 槽名 cutsceneState 避开顶层符号 cutscene（P2-B4 教训）。

## 83-arcade.js

- **提供**: ACHIEVEMENTS, ArcadeModule, COMBO_CAP, COMBO_STEP, COMBO_WINDOW, DIFFICULTIES, MISSION_VARIANT_KEYS, TARGET_SCORES
- **依赖**: 01-host.js（HOST, toast）
- **调用时机**: Phase 18 轻街机层（难度/分数/成就）：纯逻辑模块，70-app finish 经 HOST.makeArcade() 工厂槽注册实例并赋 `HOST.arcade = arcade`（79/80/81 先例；P0-1 教训——槽位必须真正装配，16-targets 依赖它）；难度系数表 DIFFICULTIES 为唯一数值源，coeffs(m) 缺省读 `HOST.S._mission.difficulty` 快照（startMission 冻结本局；16-targets/70-app 计分/AA/最高分归属统一由此派生）；16-targets 经 HOST.arcade 读 aaRate（开火间隔）/aaDmg（单发伤害）/targetResMul（目标抗打击系数 S1）/coeffs（命中概率**不**随难度缩放——S4 边界），70-app missionTimeout 读 timeoutMul；生命周期钩子 onMissionStart（本局清零）/onKill（击毁计分+连击窗口+击杀类即时授予 first_blood/combo5/wipeout S2）/onMissionDone（结算奖励+结果判定类成就+最高分持久化）/onMissionFailed；loop 每帧 update(S.time) 驱动连击衰减；state() 只读遥测经 72-uibind __dbg.arcade/__dbg.arcSlot 供测试；成就抽屉与难度 chips 由 70/72 经 achList()/diffKeys()/diffName() 读取口渲染（低编号不反向引用 83 顶层符号）；持久化 localStorage ah64_arcade_hi_<难度>/ah64_arcade_achv/ah64_arcade_achv_persist（隐私模式静默降级内存）。


## 2026-12-04 持续输入与夜视补充契约

- `01-host.js` 提供 `HOST.makeHeldInputs(names)`，其 `state` 对象身份稳定；`set(source,key,on)` 仅变更指定来源，`clear(source)` 只清该设备，`clear()` 和 `clearKey(key)` 为全来源释放。直接写 `state` 兼容旧驱动，归入 `direct` 来源。
- `46-fpview.js` 装配 `HOST.flightInput` 并提供旧 `keys` 只读消费通路；键盘、FP触屏、移动触杆、手柄分别使用 `keyboard`、`fp-touch`、`touch-stick`、`gamepad` 来源。`65-weapons.js` 的 `setTrigger(source,weapon,on)` 保持同一合并规则；兼容属性 `gunOn/rocketOn=false` 明确为全来源安全释放。
- `72-uibind.js` 注册 `HOST.releaseGameplayInput()`；该函数增加 `HOST.inputEpoch`，清理持续驾驶、扳机、手柄重新武装/脉冲、移动触杆与射击按钮内部持有状态，并关闭 fp.cursor.on；保留 FP 转向惯性。菜单、战役地图、图鉴、设键、失焦/隐藏和FP退出使用这条统一通路。
- `HOST.isGameplayInputBlocked()` 判定菜单/地图/图鉴/设键与会话暂停隔离，`HOST.isKeyboardInputBlocked(e)` 另加文本焦点、输入法和系统组合键保护。触杆、触屏射击与 mousemove 的锁定/备用瞄准均检查游戏隔离；释放事件始终允许清理。
- `70-battlefield.js` 的手柄消费逐条检查 `inputEpoch`；任何离散意图触发输入释放后立即放弃同一快照余下动作与held，避免FP退出后重新开火。手柄未连接只释放自身来源；未武装状态仅保留连接与pressed遥测，所有轴、held及intents中性。重新武装须所有按钮/模拟扳机/摇杆同时回中。
- 夜视热表与锁定评分共用 `_nightEnvironment()` / `_nightTargetDesc()`，天气缺省采用晴朗值，地面热源高度0.8u、空中目标使用真实高度，并统一城镇/峡谷遮挡。评分复用临时对象，热表消费 `update()` 返回值。
- 热材质只恢复不在当前热集合的对象；`emissiveMap` 确实改变时才设 `needsUpdate`。关闭、目标移除或命中闪烁接管时归还贴图，命中颜色不被恢复覆盖。生命周期测试先记录夜视关闭态，确保热高亮不是同帧被错误还原。

## 70-replay.js（结算精彩回放）
- 记录任务内击毁轻量快照，结算时按评分选 1~3 段回放（复用 `killcamPose`/`killcamEnd`），`navigator.webdriver` 下不自动开播。
- v5-g2：遮幅样式在模块加载时注入（`#replay-ov` 默认 `display:none` + `aria-hidden`）；只在 `appState.mode==='play'` 且任务 `done/failed` 时开播；结算面板 `_presentMissionResult` 把 `.rp-btn` 留在折叠战报 `<details>` 之外。跳过：按钮 / Esc / 手柄 Start 或 B——`70-battlefield.js` 的 `applyGamepad` 在 `HOST.replay.on` 时把 `sensor`/`back` 意图改为 `HOST.replay.stop()`（95-gamepad 不合成 Esc）。

## v5-polish 收尾（2026-12-18）
- `92-progress.js` `record()` 返回值新增 `unlocked`（本次记档新解锁的全部 ready 关 id，按 ready 顺序）；`unlockedNext`/`next` 保留兼容。`70-mission.js` 内部 `missionUnlockHint(r)` 据此在结算面板列出全部新解锁关（如 1-1 → 1-2、2-1），文本仍以「已解锁」开头。
- `84-samwar.js` `threatView()`、`87-enemyair.js` `threatView()`：供 `70-combat.js` `_tickThreatFeedback` 每帧传给 `97-threatfeedback` `evaluate` 的轻量只读视图（复用对象，字段口径同 `state()` 同名字段；enemyAir 只列在场单位的 on/phase/memSearch/memOk）。返回值仅本帧有效，不得持有或修改；需要完整快照仍用 `state()`。
- 高度钳制统一口径：`70-loop.js` PageUp/PageDown、`70-battlefield.js` 手柄集体杆与 `76-mobile.js` `_altStep` 上限均为 `max(40, 地面+40, 当前高度)`，下限地面+2u。

## v5-drone 自杀无人机（2026-12-18）
- `87-enemyair.js` 追加 `KamikazeModule`（参数表 `KAMIKAZECFG`、单元工厂 `_kzUnit`），经 `HOST.makeKamikaze(opts)` 注册；纯逻辑（零 THREE/DOM），随机只用自带 `_swMulberry32`（种子由关卡 id 派生，仅 `spawn` 取出生点），不消耗 `rnd()` 与敌机编队 rng。接口：`countFor(level)`（关卡出现范围：第 3 章起、非 `layout.noAir`、非 `canyon_run`/`timed_rescue`；第 3 章 1 架、第 4/5 章 2 架）、`spawn(n, anchor, key)`、`reset()`、`update(env)`（`env={dt,heli,safe,aaRate,aaDmg,occluded}`）、`hitTest(pos,dmg,margin)`、`blastDamage(d,aaDmg)`、`threatView()`（每帧复用对象 `{warn,dive,nearest}`）、`state()`；事件队列 `blastEvent`/`killEvent`/`noticeEvent`（读=队首，写 null=出队）。
- `88-enemyvis.js` `attachKamikaze(km)` 建无人机视觉池（程序化 `_evPartsDrone` 兜底 + `shahed.glb` 换壳）；`nearest`/`hitTest`/`enabled` 同时覆盖无人机（65-weapons 对空链与 46-fpview 无需改动）；`kamikazeBoom(x,y,z)` 起爆视觉；`clearVisual()` 一并清理。
- `70-app.js` 新增顶层 `kamikaze`；`70-start.js` 创建并挂到 `enemyVis`；`70-combat.js` `_tickKamikaze(dt)`（在 `_tickEnemyAir` 末尾、威胁反馈之前）组装 `_kzEnv` 并消费事件：伤害经 `targets.onHeliHit`（`_hitSrc='shahed'`、`_lastHitFrom`=爆点），击落计分 `arcade.onKill('drone')` + `replayRecord`；`70-mission.js` `startMission` 按 `countFor` 生成、`resetScenarioState` 复位；`72-uibind.js` `__dbg.kamikaze` 只读遥测。
- `97-threatfeedback.js` `evaluate` 新增可选输入 `drone`，产出 `drone_dive`（tier 4，cue `drone_dive`）与 `drone_lock`（tier 3，cue `drone_lock`）。
- 停火：任务非 active / 过场 / 地面停放 / 已结算（`frozen`）时 `safe=true`，不锁定、不俯冲、不起爆，攻击中的无人机回巡航；结算后余留事件只消费不计伤。
- `26-airtargets.js` 训练靶机的死代码俯冲分支删除（`t.kamikaze` 字段保留恒 false，兼容浏览器回归断言）；`70-start.js` 移除从未触发的 `air.onNotice/onRam` 接线。
