# CHANGES-2026-11-29 — 第五章「远征与决战」（5-1..5-5，共 18 关）

## 改动一览

- `src/app/91-levels.js`：新增第 5 章（远征与决战，en `EXPEDITION`）+ 5 关
  `5-1..5-5`；文件头注释 `4 章 13 关` → `5 章 18 关`。无新增 variant /
  objective / bonus 类型，无新增存档字段，无新地形系统。
- `src/app/70-play.js`：3 处硬编码「13 关」改为动态 `progress.totals().ready`
 （演练特权按钮 title、特权 toast、重置确认框）；文件头注释同步。
- `tools/tests/test_levels.py`：L0 卡片数 `== 13` 改为与
  `HOST.levels.list.length` 对比派生；注明旧战役链双轨。
- `tools/tests/test_finale.py`：通关预置改为 `ready()` 全量除 `4-3` 动态派生；
  cleared 断言 `== 13` 改为 `== ready().length`；注明双轨。
- `tools/tests/test_campaign.py`：C6 `n == 6` 保留，加注说明这是旧战役链
  `CAMPAIGN_LEVELS`，与 LEVELS 双轨无关。
- `tools/tests_pure/test_levels.py` + `levels_drive.js`：纯逻辑同步——旧 13 关
  顺序前缀断言保留，5 关 id/章节/解锁语义（`next43 == 5-1`、`next55 is None`、
  4-3 通关 → 5-1 开 / 5-2 锁）新增；`fresh`/`totals` 由表长度派生。
- `tools/tests/test-manifest.json`：只追加 `test_level_expedition`。
- 新增 `tools/tests/test_level_expedition.py`：E0..E5 定向验收（见下）。
- 诊断用临时探针 `test_probe404.py` 已删，未入清单。

## 每关设计（全部 desert 场地，场景只走 startLevel 既有 chip 路径）

| 关 | 变体/场景/时限 | 布场（≤坦克3/卡车4/油桶3池） | 目标/附加 |
|---|---|---|---|
| 5-1 前哨拔除 threat0.9 | standard · day/none · 360s | 东侧前哨：坦克2（1巡逻）· 卡车2（1环线）· 油桶3（2u簇，教溅射连锁），noAir | 全歼；max_damage 3 |
| 5-2 黄昏护送 threat1.0 | timed_rescue · dusk/none · 240s | 幸存者偏西(-22,10)；卡车3绕圈r7 · 坦克2外围 · 油桶1，noAir | 全歼+救援；time_under 180 |
| 5-3 弹药远征 threat1.1 | limited_ammo · day/none · 360s | 西南加油点5目标挤2u · 坦克3分散 · 巡逻卡车2（弹药1200→600/38→19已验） | 全歼；min_acc 0.4 |
| 5-4 高原雷达 threat1.2 | sead_strike · dusk/none · 360s | radarFlak:true；坦克3 · 卡车4（2环线）· 油桶3；雷达/SAM走81叙事层（与3-1同语义，`_seadObjectiveDone`） | sead+全歼；max_damage 3 + shoot_down 1 |
| 5-5 雷暴决战 threat1.6 | standard · night/storm · 360s | 西侧纵队坦克3同环线错开 · 东侧宿营卡车4+油桶3 · 巡逻敌机随局升空 | 全歼；shoot_down 2 |

## 同步点

- 解锁链：沿 ready 序列自动延续（4-3 → 5-1 → … → 5-5，末关 `nextOf` 为 null，
  结算只显示重玩/地图）；旧 `CAMPAIGN_LEVELS` 6 关链未动，双轨并存。
- 过关/失败/结算：全复用既有——全歼 / `variantGoalMet`（救援送达/SEAD/空杀）/
  超时 / 损伤 / 弹尽；`progress.record` 的 ctx（damage/acc/elapsed/fuelPct/
  airKills/gunUsed/rkUsed）已覆盖全部 bonus 类型。
- night/storm：`startLevel` 经 `#env-row` / `#weather-row` 同一 chip 入口切换，
  地形仍强制 desert（`startMission` 第 801 行既有行为），未动地形系统。

## 测试结果（定向门禁，GATE_EXPECT_SHA=eb9af2a…fbfc8，端口 8655）

- `node build.mjs`（拓扑/契约/重名/注释剥离/SELFTEST 8/8）+ 纯逻辑 155 项 + `node --check`：全过。
- 定向 5 项：`test_levels` / `test_finale` / `test_challenge_variants` /
  `test_campaign` / `test_level_expedition` —— **5/5 PASS**（清单共 94 条；
  SUBSET，非发布认证）。
- 新测试逐关验证：briefing（id/名/intro/目标/附加）→ begin → 布场数量 /
  救援点 / 雷达存活+aaRateMul 1.45 / night+storm 双 chip 点亮 → `__dbg` 注入
  完成 → done + progress ≥ 1 星 + 下一关解锁；末关验证无下一关且
  totals ready/cleared 18/18。全程 `H.step / step_until` 条件等待。

## 已知取舍

1. **5-5 时限取 360 而非 420**：实际超时只读 variant（`missionTimeout`），
   standard=360；关卡级 timeout 仅展示（地图卡片分钟数）。写 420 会造成
   「卡片 7 分钟、实际 6 分钟判负」的虚假承诺。若以后要真 420，需扩展
   关卡级超时覆盖（本次按用户要求未扩展系统）。
2. **5-4 雷达目标无独立布场**：`applyLayout` 只认领坦克/卡车/油桶，雷达与
   防空车由 81 叙事层自动布在基地（与 3-1 同语义），`radarFlak: true` 触发
   雷达联动防空（存活 1.45× / 致盲 0.6×，测试已验）。
3. **5-5 布场打满 10 目标池上限**（3/4/3），与 4-2 同规模、东西镜像换区；
   更大场面需扩目标池（系统改动，未做）。
4. **threat 字段为元数据**：沿用 2-3/3-1/4-2 既有写法，当前无功能消费
   （威胁强度仍走既有 AA/难度系数），仅 marquee/后续扩展用。
5. 中途一次定向跑出现 18 个 404 console.error 致 FAIL；同流程探针复刻
   （E1..E5 全完成）零 404，重跑正式测试 PASS + ERRORS none，判定为当次
   运行环境抖动（当时有孤儿门禁进程并发占用另一端口），非产品问题。
6. 未提交 git、未动 CI；第五章与第一批 bug/画质改动合并后，第二轮完整
   94 项回归 **94/94 PASS**，运行后一致性校验通过。因工作树未提交 Git，
   门禁按 `APACHE_TEST_ONLY` 全清单运行，日志标记 `certification_valid=false`；
   这是当前工作树的全量回归结果，不是干净提交的发布认证。
