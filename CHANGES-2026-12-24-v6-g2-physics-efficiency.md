# 2026-12-24：v6-g2 物理逻辑 / 后处理 / 执行效率提升（40–69 段）

范围：40-post、46-fpview、47-betty、48-rescue、50-controls、65-weapons。不加玩法、不加关卡。
审核全文见工作目录 `work/v6/g2-audit.md`（24 项发现：P1 11、P2 13）。

## 逻辑修复
- **47-betty AMMO 告警**：任务准备快照弹药键为 `hellfire`，旧代码读 `cap.hf` 得 NaN，准备型关卡 AMMO 永不告警；改读 `hellfire`（兼容 `hf`），并按 (任务, 准备快照, 变体) 缓存上限，去掉每帧对象展开。
- **47-betty ALTITUDE 告警**：改用离地高度（与 IHADSS 雷达高度同源），远征/山地地面抬高后恢复告警；静音/暂停期间同步高度基准，解除静音不再误报；静音空闲不再每帧调用 `speechSynthesis.cancel()`。
- **46-fpview IHADSS 提前量环**：弹速由写死 260 改为与曳光同源的 `rig.gunVel`（355u/s），提前量不再放大 1.37 倍。
- **65-weapons 火箭对地半瞄准**：低空门限与瞄点改为地面基准（旧用世界 y≤4 与写死 y=0.9，高地瞄点钻地）。
- **65-weapons 爆炸飞溅尘**：贴当地地面生成（旧写死世界 y=0.15）。
- **50-controls 环绕相机**：防钻地钳制改为相机脚下地面 +0.35（平地不变，山地不再穿山）。
- **46-fpview 进入 FPV 方位播报**：夹角 >90° 写"右/左后方"（旧仍写"前方"）。

## 帧率无关
- 46-fpview FPV 速度/升降/侧飞/姿态收敛改为指数等效 `_dk(rate, dt)`：60fps 与旧 `Math.min(1, dt*rate)` 等价，其他帧率同一时间常数。
- 65-weapons 炮口火光衰减、地狱火加速与导引同法处理（60fps 等价）。

## 效率
- 46-fpview `_drawIhadss` 布局读数（getBoundingClientRect / getComputedStyle）0.25s 节流，消除 FPV 每帧强制重排。
- 46-fpview 锁定候选对象池，稳态零分配（每帧调用）。
- 65-weapons 弹道切片地面采样复用（每切片 2 次 → 1 次）；空中类型判定改模块 Set。
- 48-rescue 挥手姿态去掉每帧 `bones.map` 与自拷贝；50-controls 双指缩放不再展开数组。

## 画质
- 40-post 噪声时间 `uTime` 回绕到 [0,1000)，避免长局后颗粒/热噪因 fp32 `sin` 大自变量出现条纹。

## 验证
- `node build.mjs`、`node --check dist/app-check.mjs`、拓扑自测 8/8、影子自测 7/7（影子基线 96 不变）、`check_manifest` 122 项 1:1。
- `pytest tools/tests_pure`：689 passed（基线 670，新增 `test_v6_g2_runtime.py` 19 项，经 `v6_g2_drive.mjs` 在 node vm 中真实执行源码）。
