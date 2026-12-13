# 第四阶段：威胁状态与交战反馈可读性规格

日期：2026-12-12。状态：实施中。适用范围：SAM 地空导弹威胁链（`84-samwar.js`）与敌方武装直升机空战链（`87-enemyair.js`）在 HUD、FPV IHADSS 平显及语音/提示通道的统一呈现。

## 产品目标

将已有 `samwar.state()` 与 `enemyAir.state()` 的真实交战状态（搜索/跟踪 → 锁定/接敌 → 发射来袭 → 玩家反制或脱离 → 真实解除）以一致的优先级、可读文案与音画通道呈现给玩家，消除多威胁并发覆盖、误报安全、停摆/重启残留与音画重复刷屏，同时**不改变**任何命中概率、规避物理、AI 状态转移或难度参数。

## 状态映射矩阵

| 威胁 ID | 真实状态判据（只读） | 级别 (tier) | HUD 横幅 / 建议 | IHADSS 平显 | 音频/提示去重键 | 解除条件 |
|---|---|---:|---|---|---|---|
| `sam_incoming` | `sam.missiles > 0 && sam.activeMissiles > 0` | 4 (`critical`) | 导弹来袭 + 距离(m) · 机动规避或按 J 放干扰弹 | `MSL INBOUND` | `sam_launch`（沿用 `launchN` 增量） | 全部导弹自毁/命中/被诱骗/失锁 |
| `sam_lock` | `sam.phase === 'lock'` | 3 (`danger`) | 防空导弹锁定 · 准备机动或备干扰弹 | `SAM LOCK` | `sam_lock`（`betty.warn('SAM LOCK')`） | `phase !== 'lock'` |
| `air_attack` | `enemyAir.units` 任一 `u.on && u.phase === 'attack'` | 3 (`danger`) | 敌机接敌开火 · 横向机动降命中并反击 | `BANDIT ENGAGE` | `air_attack`（`betty.warn('BANDIT ENGAGING')`） | 无单元处于 `attack` |
| `air_evade` | `enemyAir.units` 任一 `u.on && u.phase === 'evade'` | 3 (`danger`) | 敌机规避反击 · 保持跟瞄压制 | `BANDIT EVADE` | `air_evade` | 无单元处于 `evade` |
| `sam_decoyed` | `sam.missiles > 0 && sam.activeMissiles === 0 && sam.decoyed` | 3 (`caution`) | 干扰弹诱骗成功 · 导弹偏航，保持机动 | `MSL DECOYED` | `sam_decoyed`（`toast`） | `sam.missiles === 0` 或新导弹发射 |
| `sam_lost` | `sam.missiles > 0 && sam.activeMissiles === 0 && !sam.decoyed && sam.lost` | 3 (`caution`) | 导弹失锁偏航 · 继续机动脱离杀伤区 | `MSL TRASHED` | `sam_lost`（`toast`） | `sam.missiles === 0` 或新导弹发射 |
| `sam_track` | `sam.phase === 'track'` | 2 (`warn`) | 防空雷达跟踪 · 利用地形遮蔽或压制雷达 | `SAM TRACK` | `sam_track` | `phase !== 'track'` |
| `air_search` | `enemyAir.units` 任一 `u.on && u.phase === 'search'` | 2 (`warn`) | 敌机记忆搜索 / 敌机发现跟踪 · 留意周边来袭 | `BANDIT MEM` / `BANDIT TRACK` | `air_search` | 无单元处于 `search` |
| `sam_suppressed` | `radarSuppressed && sam.phase === 'idle' && sam.missiles === 0` | 1 (`info`) | 防空雷达压制 · 防空网致盲，趁机推进 | `SAM SUPP` | 无 | `radarSuppressed === false` 或新威胁激活 |
| `clear` | 上述全部不成立（或暂停/冻结） | 0 (`clear`) | 空域安全（HUD 横幅自动隐藏） | 无 | 无 | 任一威胁成立 |

## 并发优先级、去重与解除规则

1. **稳定排序**：按 `tier` 降序；同 `tier` 按固定权重 `sam_incoming > sam_lock > air_attack > air_evade > sam_decoyed > sam_lost > sam_track > air_search > sam_suppressed`，再按 `id` 字典序兜底。
2. **绝不假解除**：仅当 `active.length === 0` 时返回 `clear`，不使用显示计时器假定安全；高优先级威胁解除后（如导弹诱骗结束或击落接敌敌机），下一次评估立即暴露仍然存在的次级威胁（如 `sam_track` 或 `air_search`）。
3. **去重与冷却**：同一 `cue` 在 `cueCool`（默认 `3.0s`）内不重复播报；仅 `sam.launchN` 严格递增代表新导弹发射时允许立即触发新发射提醒。
4. **电子战失效隔离**：`hudUnavailable === true` 时内部继续跟踪真实状态以便恢复后即时刷新，但对外 `displayLabel = '---'`、`displayIhadss = ''`、不发新语音提示。
5. **生命周期清理**：`startMission`、`completeMission`、`failMission` 与进入暂停时调用 `reset()` 清空旧威胁和提示缓存，防止重试或结算残留。
