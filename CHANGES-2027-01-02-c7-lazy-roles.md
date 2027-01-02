# C7 首屏资源体量 · 角色与敌机换壳 GLB 懒加载（2027-01-02，trial/ez-tree 分支）

上一轮四维审计遗留的 **C7（首屏/资源体积偏大）** 被列为「评估项、未做」。实测首屏
（主菜单/展示态）共向 `assets/targets/*.glb` 发起 56 个不同 GLB 的下载，合计 ≈22.5 MB；
其中 **步兵 4 个（≈2.5 MB）、平民/牲口/摩托/民用车 10 个（≈5.2 MB）、敌机换壳 mi24/mi8
2 个（≈1.5 MB）** 只在「进入任务」后才会出现，首屏展示/训练场景根本用不到。

## 改动

| 文件 | 改动 |
|---|---|
| `src/app/27-infantry.js` | 构造期不再加载 4 个兵种 GLB；改为 `_loadModels()`，在 `update(env)` 首次 `env.can`（任务可战斗）时调用一次（`_modelsStarted` 防重入） |
| `src/app/27-life.js` | 构造期不再加载 10 个平民/摩托/民用车/牲口 GLB；改为 `_loadModels()`，在 `update(env)` 首次 `env.base \|\| env.town`（进入任务）时调用一次 |
| `src/app/88-enemyvis.js` | 构造期不再加载 `mi24.glb`/`mi8.glb`（移入 `_shellDefs` 数据表）；改为 `_loadShells()`，在 `update(dt)` 首次 `env.active`（敌机已 spawn）时调用一次 |

**行为不变**：程序化模型仍作加载完成前/失败时的兜底（与旧实现同语义）；模型加载完成后的
烘焙、`InstancedMesh` 池、命中/击毁/计分/热成像链路零改动；不涉及飞行/武器/任务逻辑。

## 验证

- **实测首屏下载**（`scratch/startup_probe.py`，本地静态服务、禁用缓存）：请求 237 → **166 条**，
  总字节 25.39 MB → **16.71 MB**，首屏不同 GLB 56 → **40 个**；角色/敌机换壳 16 个 GLB
  在首屏 **0 命中**。
- 新增浏览器回归 `tools/tests/test_c7_lazy_roles.py`（manifest 第 128 项）：
  - L0 首屏不请求角色/敌机 GLB（0 命中），首屏 GLB ≤ 44 个；
  - L1 `startMission('standard')` 后 4 个兵种 GLB 出队、mi24/mi8 出队；
  - L2 `urban_strike` 后 `civMeshes` / `animMeshes` / 3 辆车 / 3 辆摩托 / `infantry.ready` 全部就绪；
  - L3 无 `pageerror`。
- 新增纯测 `tools/tests_pure/test_c7_lazy_roles.py`（3 项）：三处构造函数不得出现
  `GLTFLoader`，必须带 `_modelsStarted`/`_shellsStarted` 防重入并在任务更新路径触发。
- 门禁：`npm test` **879 passed**（原 876 + 新增 3）；浏览器回归
  `run_smoke.ps1 -Tests "test_c7_lazy_roles,test_enemyair,test_town,test_ci_smoke,test_battlefield_next,test_trees_eztree"`
  → **6/6 PASS**（post consistency: True；证据 `C:\Users\huang\AppData\Local\Temp\apache_pw\20270102-130814\evidence-20270102-130814-7300.json`）。
- `dist/app-check.mjs` SHA-256 已追加进 `artifacts/final-evidence.md`。

## 边界 / 未做

- 首屏仍有 40 个 GLB（≈13.4 MB）：基地/城镇/峡谷的靶标、道具（16-targetmodels /
  16-targetprops / 31-theater）按既有按需加载逻辑仍在任务外预取——继续下压需要改
  靶场构建时序，本轮不碰。
- 懒加载发生在首次进入任务的 `update()` 帧；队列并发上限内（默认 4 路）首帧起陆续到位，
  到位前显示程序化兜底模型（与旧「加载期间兜底」一致）。
- 本改动与 EZ-Tree 试验（`trial/ez-tree`）在同一分支，可独立回滚（只 revert 本提交即恢复首屏全量预取）。
