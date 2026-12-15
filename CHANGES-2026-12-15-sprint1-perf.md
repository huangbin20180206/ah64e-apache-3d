# Sprint 1 变更日志：性能地基与门禁提速（2026-12-15）

> 主线仓库：`e:\ai_test\new_apache\apache_web-main`（基于本地第 1 期存档 `39aa5e0`）
> 目标：在不新增任何拓扑依赖边的前提下，落地实例/合批/3 级 LOD、隐藏与后处理着色器预热、动态分辨率缩放（DRS）与多路并发分片门禁，为后续 Sprint 2~7（画质/气象/可破坏/玩法）打好帧率与验证基座。

---

## 一、实测效果前后对比（城镇突击 `3-3` + D3D11 无头 Chromium 1280×800）

| 指标 | Sprint 1 改造前（城镇激活实测） | Sprint 1 改造后实测 | 变化 |
|---|---|---|---|
| **城市激活渲染调用 `composerCalls`（全场景可见视角）** | `315`（原始基线 `448–449`） | **LOD0 `231` / LOD2 `161`**（基地视口 HUD 实测 **`绘制 108 / FPS 54`**） | **最高 −49%（相对历史基线 −64%）** |
| **渲染三角面数 `ir.tris`** | `1,150,407`（历史基线 `~2.2M`） | **LOD0 `868,133` / LOD2 `654,364`** | **最高 −43%** |
| **隐藏/后处理着色器预热** | 启动仅编译当前可见节点 | **`615` 材质 + `6` 后处理 Pass（`106ms`）+ 切战区异步预编译** | 启动期消化变体编译 |
| **动态分辨率缩放 DRS** | 无（仅粗粒度切画质档） | **`0.65× ~ 1.0×` P95 帧时间调节**（`960px → 864px → 960px`，HUD 保持 `1280px` 100% 锐利） | 稳帧无感微调 |
| **多路并发门禁 `shard_gate.py`** | 仅 `K=2` 共享单端口 + 依赖漂移 | **默认 `--workers 3` 独立进程内 HTTP 服务（跳过 `8651`）+ LPT 装箱 + `playwright==1.62.0` 锁版本** | 核心 10 项 `143.7s → 87.4s`（`1.64×` 加速） |

---

## 二、逐模块改动清单

### 1. 实例化、合批修漏与 3 级距离 LOD（零新增拓扑边）
* [src/app/16-targetmodels.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/16-targetmodels.js)
  * **深层 Bug 修复（`applyModelToTarget`）**：此前换壳时对每个子网格无条件 `m.clone()`，把车内共享材质拆成了几十个独立材质实例，导致 `mergeTargetStatics` 分桶完全失效（单台车辆多达 29 mesh × 2 = 58 次 Draw Call）。改为在单辆车内按源材质实例 `Map` 去重克隆，恢复跨部件真合批并保持车际受击着色完全隔离。
* [src/app/16-targetprops.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/16-targetprops.js)
  * 同款重复静态道具（`palm`、`stall`、`tent`、`ammo`、`fueltank`、`drums`、`dshk`、`rubble`）升级为真 GPU `THREE.InstancedMesh`；单件保持 `props-static-batch` 跨件合批；挂载 `updatePropsLOD`（`<62u` 全显投影 / `62~135u` 去投影藏小件 / `>=135u` 隐藏细节）。
* [src/app/16-town.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/16-town.js)
  * 挂载 `HOST.mergeStatics = mergeTargetStatics` 供跨模块安全调用；保留 `body/roof` 程序化简模引用并实现 `TownDistrict.updateLOD`（`<55u` 高模有影 / `55~120u` 高模无影 / `>=120u` 切 24 面简模，绝不复活已塌建筑）；首次建城异步调用 `HOST.warmupScene`。
* [src/app/16-targets.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/16-targets.js)
  * 新增 `TargetRange.updateLOD`：触发基地道具 LOD，并在 `>75u` 关闭活靶阴影（`<70u` 恢复）。
* [src/app/31-theater.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/31-theater.js)
  * 战区重复建筑/营帐/仓库生成共享 `InstancedMesh` + 远距 LOD2 剪影简模代理；单件调用 `HOST.mergeStatics` 合批；实现 `updateLOD` 并在 `clear()` 自动释放代理资源。
* [src/app/81-narrative.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/81-narrative.js)
  * `osa.glb` 防空车经 `HOST.mergeStatics` 合批（子网格 `40 → 14`），并加 `>75u` 阴影 LOD；2 架 `mq1_predator.glb` 巡逻无人机关闭高空阴影并合批，且在 `>58u` 自动切轻量程序化 `fus` 简模（省 ~24 万面/架）。
* [src/app/27-life.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/27-life.js)
  * 驴车车轮先各自合批标 `noMerge` 保持独立滚动，整车骨架与麻袋以及民用车、摩托统一经 `this.mergeStatics` 合批。
* [src/app/70-loop.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/70-loop.js)
  * 主渲染循环以 4Hz（`0.25s`）驱动 `HOST.updateSceneLOD(W.camera.position)`。

### 2. 扩展着色器预热（启动 + 切战区）
* [src/app/70-start.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/70-start.js) & [src/app/70-sortie.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/70-sortie.js)
  * 严守 `test_startup_compile.py` 与 `test_context_loading.py` 契约，保留 `_beginStartupCompile` 可取消轮询机制；新增 `_warmupHiddenShaders` 临时显隐 `W.duneFar` / `W.water` / `W.far` / 树木与草皮 / 武器爆炸冲击波样本 / 天气粒子并在 `finally` 精准还原，同时预编 `composer` 全 6 个后处理 Pass，遥测写入 `HOST.shaderWarmup`。
  * 注册 `HOST.warmupScene(root)` 在切战区与城镇首次建造时异步预编译新材质。

### 3. 动态分辨率缩放（DRS）
* [src/app/70-app.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/70-app.js) & [src/app/70-hud.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/70-hud.js)
  * 零每帧分配环形样本窗（`Float32Array(45)`）统计 P95 帧时间，在 `0.65× ~ 1.0×` 间平滑微调 WebGL 渲染目标分辨率（P95 > `22ms` 降、`17.5ms` 以下回升），DOM HUD 始终保持 100% 原生清晰度；`webdriver` 默认关闭，公开 `HOST.drs` 调试/控制接口，且绝不阻断既有 `<38fps` `applyQuality` 自动降档。

### 4. 分片并发门禁加速
* [tools/shard_gate.py](file:///e:/ai_test/new_apache/apache_web-main/tools/shard_gate.py) & [package.json](file:///e:/ai_test/new_apache/apache_web-main/package.json)
  * 锁定 `playwright==1.62.0`，支持 `--workers N`（默认 3）、`--smoke`、`--only`、`--skip-static`、`--no-isolated` 与 `--resume`；每 worker 启动独立进程内 `ThreadingHTTPServer`（显式跳过保留端口 `8651`），按历史实测耗时 `timings.json` 做 LPT 负载均衡分片。`package.json` 新增 `test:browser:fast`。

---

## 三、验证与验收记录

1. **静态与拓扑契约（`npm run check`）**：PASS — 0 拓扑违规、303 template IDs / 261 refs / 0 死引用、424 顶层符号 0 重名、`check_manifest` 118:118 匹配。
2. **纯逻辑测试（`uv run --with pytest pytest -q tools/tests_pure`）**：**563/563 PASS**（含新增 7 项 [test_sprint1_perf.py](file:///e:/ai_test/new_apache/apache_web-main/tools/tests_pure/test_sprint1_perf.py)）。
3. **分层浏览器冒烟 + 相关专项（`tools/run_smoke.ps1 -ExtraTests test_town,test_narrative,test_narrative_strike,test_context_restore_quality,test_weather_quality_budget`）**：**15/15 PASS**，`post consistency: True`（`certification_valid=false`，子集门禁，`run_id: 20261215-225438-7901`）。
4. **验收截图**：[shot_sprint1_urban.jpg](file:///e:/ai_test/new_apache/apache_web-main/shot_sprint1_urban.jpg)（0 控制台/页面报错，HUD 实时读取 `三角面 179k | 网格 86 | 绘制 108 | FPS 54`）。
5. **已同步修复既有测试随机隐患**：[test_mobile_mission.py](file:///e:/ai_test/new_apache/apache_web-main/tools/tests/test_mobile_mission.py#L133) 在重算命中率时未加 `Math.min(100, ...)`（与生产代码 `src/app/70-mission.js:673` 不一致），若测试前置点射偶然打出 1~2 发实弹命中会导致 `m.hits > shots`（产品 HUD 显示 `100%`，测试重算 `140%`）。现已按 `Math.min(100, ...)` 对齐并复跑 `shard_gate.py --workers 1 --only test_mobile_mission --skip-static` 验证 PASS。
