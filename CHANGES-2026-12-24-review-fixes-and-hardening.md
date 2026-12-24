# 2026-12-24：代码复核缺陷修复与公开构建加固

承接 `HANDOFF-2026-12-24-release-code-review.md` 对基线 `7a3204b` 的独立复核结论，统一修复以下问题并补齐运行期纯单测与公开构建能力。

## 修复内容

1. **统一火控门控与清除残留闩锁**
   - `src/app/65-weapons.js`：`launchHf()` 改为调用 `this.isFireBlocked()`（置于 `hfAmmo <= 0` 与 `launched.add` 之前），与 `update()` / `shoot()` / `launchRocket()` 共享同一门控入口，自带 `typeof HOST !== 'undefined'` 保护并尊重 `rig._fireBlocked`。
   - `src/app/70-mission.js`：`resetScenarioState()` 在清空瞬态武器与损伤惩罚时同步清零 `rig._fireBlocked = false`。
   - `src/app/72-uibind.js`：`resetRange()` 在清空 `S._mission` 后同步清零 `rig._fireBlocked = false` 作为兜底；`notifyHfUnavailable()` 最前接入 `rig.isFireBlocked()` 拦截误导提示。
   - `src/app/77-mobilefire.js`：`mf-hf` 点击分支补充 `rig.isFireBlocked()` 检查，避免门控生效时误弹“已打完或未挂载”。

2. **补齐自杀无人机 FLIR 热源**
   - `src/app/70-battlefield.js`（`_tickNightVision`）与 `src/app/70-nightops.js`（`_flirScan`）补充遍历 `enemyVis.kzUnits` 并以热度 `1.95` 调用 `_flirHeat`，解决 5-5 等夜间关卡中自杀无人机在热成像下缺少热源高亮的问题。

3. **解耦运行期对 `window.__dbg` 的依赖并支持公开构建关闭诊断出口**
   - `src/app/01-host.js`：新增显式槽位 `HOST.uiReady = false`、`HOST.mobileSticks = null`、`HOST.mobileFire = null`。
   - `src/app/72-uibind.js`：`enhanceA11y()` 后置 `HOST.uiReady = true`；将 `window.__dbg` 挂载受 `!(window.__BUILD_ID && window.__BUILD_ID.public_build)` 门控，并通过 `HOST` getter 同步暴露 `mobile` / `mobileFire` / `cinema`。
   - `src/app/76-mobile.js`、`src/app/77-mobilefire.js`、`src/app/78-cinematic.js`：移除 3 处 `setInterval` 轮询挂载 `window.__dbg` 的代码；`78-cinematic.js` 首访开场等待改为 `HOST.uiReady`。
   - `build.mjs`：新增 `APACHE_PUBLIC_BUILD=1` 开关，开启时向 `window.__BUILD_ID` 写入 `public_build = true` 以关闭 `window.__dbg`；默认预览构建严格保持仅 `git_sha` 与 `bundle_sha256` 两键，兼容 `tools/package_web.py` 全等校验。

4. **移除未清权第三方贴图 `assets/skin_army.jpg`，改用程序化 CARC 哑光迷彩**
   - `src/app/06-paint.js`：新增 `makeArmySkin(size = 1024)`，基于局部固定种子 `mulberry32(0x41524d59)` 生成浅中性橄榄灰底 CARC 哑光贴图（乘算 `ARMY_OVERRIDE` 得到 FS 34031 暗橄榄褐绿），不消耗全局 `rnd()`。
   - `src/app/60-model.js`：新增 `_ensureArmySkin()` 并在切换到 `army` 涂装时懒生成缓存（保留 `setArmySkin()` 对外接口兼容）。
   - `src/app/70-start.js`、`src/template.html`、`build.mjs`：移除 `assets/skin_army.jpg` 预加载、下载等待与打包复制。
   - 删除 `assets/skin_army.jpg` 并更新 `CREDITS.md` 与 `docs/module-contracts.md`。

5. **补齐运行期纯逻辑测试**
   - 更新 `tools/tests_pure/test_v5_g2_settle.py` 以匹配统一后的 `launchHf()` → `isFireBlocked()`。
   - 新增 `tools/tests_pure/weapon_fire_gate_drive.js` 与 `tools/tests_pure/test_weapon_fire_gate.py`，直接执行真实 `WeaponRig` 方法验证 `briefing`、`frozen`、残留 `_fireBlocked` 及无 `HOST` 场景。
   - 新增 `tools/tests_pure/test_release_hardening.py`，覆盖清门闩、FLIR 热源、`window.__dbg` 解耦与公开构建开关、以及 `skin_army.jpg` 彻底移除和 `makeArmySkin()` 确定性。

## 遗留事项（未擅自替代）

- `assets/targets/tank.glb`：仓库内无替代主战坦克 GLB 且 `test_target_len_yaw.py` 依赖该模型，本次保留文件与 `CREDITS.md` 中的“来源待核实”发行阻塞说明，需项目方补齐来源证据或提供已清权替代模型后再公开发行。
- 正式发布 ZIP 仍需在干净的新 SHA 上完成完整 122 项 `npm run test:browser` 全量门禁并用 `tools/package_web.py` 重打包；非 headless 真人视觉与音频签收仍需人工执行。

## 验证

- 结果将在提交后同步补记至交接单 `E:\ai_test\new_apache\HANDOFF-2026-12-24-post-review-fixes.md`。

## 复核二轮补充修复（2026-12-24）

承接 `HANDOFF-2026-12-24-independent-code-review.md` 对 `382925a` 的独立复核反馈：

1. **修复 `makeArmySkin()` 经 `fbmInto()` → `noiseCanvas()` 泄漏全局 `_rnd` 的问题**（已核实属实：`octaves=4, base=4` 时 `4² + 8² + 16² + 32² = 1360` 次全局 `_rnd` 调用）
   - `src/app/00-utils.js`：`noiseCanvas(n, mono = true, rand = _rnd)` 与 `fbmInto(..., { ..., rand = _rnd } = {})` 增加可选 `rand` 参数，默认仍为共享 `_rnd`（既有调用零漂移）。
   - `src/app/06-paint.js`：`makeArmySkin()` 调用 `fbmInto()` 时显式透传局部 `mulberry32(0x41524d59)` 实例 `rand: r`，确保不推进全局 `_rnd` 且噪声输出完全不受运行期随机状态影响。

2. **补强纯逻辑单测覆盖真实调用链**
   - `tools/tests_pure/test_release_hardening.py`：
     - 将 `test_uncleared_skin_army_removed_and_procedural_skin_deterministic` 升级为在 Node `vm` 中真实求值 `src/app/00-utils.js` 与 `src/app/06-paint.js`（不再 mock `fbmInto`/`noiseCanvas`/`mulberry32`），校验：① 调用 `makeArmySkin(256)` 后 16 次连续 `rnd()` 与对照组完全一致（0 步泄漏）；② 全局 `rnd()` 预推进 100 次前后，`makeArmySkin(256)` 记录的真实 4 个八度 `ImageData` 像素与绘制指令完全一致；③ 实际生成像素数为 `16 + 64 + 256 + 1024 = 1360` 且非常量；④ `fbmInto` 省略 `rand` 时仍按默认 `_rnd` 推进全局序列。
     - 新增 `test_flir_kamikaze_glb_swap_and_restore`：真实求值 `src/app/70-nightops.js`，验证自杀无人机程序化机体加热并跳过无 `emissive` 告警灯、`shahed.glb` 异步换壳后 `_flirMaterials` 缓存自动失效并加热全部 GLB 材质、以及 `_flirRestore()` 完整恢复原 `emissive`/`emissiveIntensity`/`emissiveMap` 并清空 `NIGHT.mats`。
