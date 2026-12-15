# Sprint 2 变更日志：画质深度重构（2026-12-15）

> 主线仓库：`e:\ai_test\new_apache\apache_web-main`（基于 Sprint 1 本地存档 `e20c185`）
> 目标：在不新增任何拓扑依赖边的前提下，落地地形坡度露岩与高度谷雾、2-Split CSM 双级联阴影、城建与战区 PBR 法线粗糙度+底部接触 AO、以及 3D 碗形立体弹坑与裂纹余烬贴花，全面消除远近地形拼接感与建筑/弹坑“塑料平面感”。

---

## 一、四项画质核心升级清单（零新增拓扑边）

### 1. 近/远景地形防平铺 + 按坡度露岩壁 + 按高度聚谷雾
* [src/app/30-world.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/30-world.js)
  * 升级 `groundAtmo` 与 `_attachGroundEnhancement(mat, opts)`（挂接至近景 `padMat`、远景 `farMat`/`duneFarMat`，并导出 `W.attachGroundEnhancement`）：
    * **双频世界空间防平铺**：近/远景分别按 `uNearMacroAmt` / `uMacroAmt` 注入两组非公倍频世界坐标正弦宏观噪声（停机坪水泥盘保持 `0` 零污染，`grass`/`desert` 启用 `0.06`/`0.055`）。
    * **按水平坡度露岩壁**：改用 `length(normalize(vAtmoNormal).xz)` 真实水平坡度分量，战区陡坡（`smoothstep(0.22, 0.56, gSlope)`）在 `#include <color_fragment>` 后自动混合水平沉积岩层纹与高频岩石碎裂颗粒（沙丘柔和斜面按 `0.25×` 保守处理不突兀）。
    * **按高度聚谷雾 + 前向散射**：在 `#include <fog_fragment>` 后叠加指数高度谷雾（`exp(-max(y, 0) / uValleyFogHeight) * smoothstep(24, 260, dist) * uValleyFogDensity`）并保留太阳前向 Mie 散射。
    * **切场色差与远景 Z-fighting 修复**：`setTerrain` 切换 `desert`/`grass` 时同步重置 `padMat.color` 为 `0xffffff`，同时将停机坪下方的 `duneFarGeo` 顶点下沉至 `-0.18` 并配置 `polygonOffset`，消除高空圆盘锯齿穿模。
* [src/app/31-theater.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/31-theater.js)
  * 战区地形材质 `terrainMat` 统一接入 `W.attachGroundEnhancement(terrainMat, { theater: true })`，18 套战区丘陵、垭口与台地均具备分层露岩与谷底高度雾。
* [src/app/32-envpreset.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/32-envpreset.js)
  * `applyPreset` 与 `scene_fog` 随 `dawn/day/afternoon/dusk/night/studio` 同步 `uSlopeStrength`、`uValleyFogDensity`、`uValleyFogHeight` 与 `uValleyFogCol`（所有新字段均带安全守卫）。

### 2. 2-Split CSM 双级联阴影
* [src/app/05-config.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/05-config.js) & [src/app/70-app.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/70-app.js)
  * `QUALITY_PRESETS` 各画质档配置 `csm` 与 `shadowFar`（`0.75`: 关闭 CSM；`1`: `1024` 远级联；`1.5`/`2`: `4096` 近级联 + `2048` 远级联），并经 `applyQuality` 下发至 `W.setShadowQuality`。
* [src/app/30-world.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/30-world.js) & [src/app/32-envpreset.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/32-envpreset.js)
  * 安装幂等 `_installTwoSplitCsmShader()` 补丁至 `THREE.ShaderChunk.lights_fragment_begin`：在主光近景视锥边缘（`|uv - 0.5| ∈ [0.42, 0.495]`）平滑混合 `sunFar` 广域级联阴影，副光 `intensity = 0` 绝不重复叠加光照。
  * 在 `sun` 后紧接加入 `sunFar`（占定向阴影槽位 `[1]`），并在 `releaseContextTargets()` 同步释放 `sunFar.shadow.map` 防上下文恢复残留。
  * `syncWorldLighting()` 按远级联纹素宽对齐目标点并动态扩放广域视锥（实测 `1.5` 档下 `nearSpan = 22.5u / nearMap = 4096`，`farSpan = 96u / farMap = 2048`），退出部署恢复基准视锥。

### 3. 城建 / 道路细节法线粗糙度 + 底部接触 AO
* [src/app/16-town.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/16-town.js)
  * 新增 `townSurfaceMaps()`（保持 `townWallTex()` 兼容）：生成 256×256 砖石灰缝外墙、砾石夯土广场、带双道车辙与路缘尘土的柏油街道之 `map` / `normalMap` / `roughnessMap`（砖墙 `normalScale(1.45)`，窗框/玻璃/灰泥差异化粗糙度 + 窗面斜向微弱高光）。
  * 新增单 Draw Call 的 10 建筑底部接触 AO `InstancedMesh('town-contact-ao')`：墙脚接触暗影贴图，楼塌隐藏对应实例、`reset()` 自动复原。
* [src/app/16-targetprops.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/16-targetprops.js)
  * `skinTownBuilding()` 改按源材质 `Map` 去重克隆，压实哑光墙面粗糙度（`≥ 0.86`）并注入 `town_contact_ao_v1`，对 GLB 换壳建筑墙脚 `0..1.35u` 叠加底部接触 AO（`0.46 → 1.0`）。
* [src/app/31-theater.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/31-theater.js)
  * 在原有合批材质 `theater-material-roles-v1`（零新增 Draw Call）追加世界空间骨料颗粒（反照率+粗糙度微扰）、路面磨痕与竖直建筑底部 `1.2u` 接触 AO；为重复 GLB 建筑群增挂共享 `InstancedMesh` 底部接触 AO 贴片。

### 4. 3D 碗形立体弹坑与碎裂裂纹余烬贴花
* [src/app/16-targetmodels.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/16-targetmodels.js)
  * `scorchTexture()` 升级至 `256×256` 多环碳化坑底、外翻焦土环与放射状烟熏贴图（确定性固定种子）。
* [src/app/65-weapons.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/65-weapons.js) & [src/app/70-start.js](file:///e:/ai_test/new_apache/apache_web-main/src/app/70-start.js)
  * `_craters` 池扩至 `64` 槽，共享 `16×16` 细分 **3D 碗形隆起翻土壁网格**，升级为带 `256×256` 凹凸法线图的 `THREE.MeshStandardMaterial`（`normalScale(2.2)`、`receiveShadow = true`）；`_crater()` 通过 4 邻点差分采样地面法线四元数对齐斜坡。
  * 新增 `8` 槽零分配新鲜余烬池 `_craterEmbers`，使用非规则 2D 碎裂焦炭掩膜+炽热裂纹纹理，在 6.5~9.5 秒内平滑渐冷熄灭；纳入 `70-start.js:_warmupHiddenShaders` 启动期预热。

---

## 二、实测验证数据与截图清单

| 验证项 | 结果 / 实测数值 |
|---|---|
| `npm run check`（构建/拓扑/ID/重名/Manifest） | **PASS**（0 拓扑违规、303 ID / 0 死引用、429 符号 0 重名、`check_manifest` 118:118、`dist/index.html` 2540 KB / gzip 755 KB） |
| `uv run --offline --with pytest pytest -q tools/tests_pure` | **567/567 PASS**（含新增 [test_sprint2_visuals.py](file:///e:/ai_test/new_apache/apache_web-main/tools/tests_pure/test_sprint2_visuals.py) 4 项及原 `test_lighting.py`、`test_upgrade_2026_12_15.py`） |
| D3D11 实机 4 组截图探针 | 全程 `errors: []`、`glErr: 0`；`terrain` (`composerCalls=269, clear=41.38u, rock=0.72, valleyFog=0.38`)；`csm` (`csmEnabled=true, nearSpan=22.5, farSpan=96, 4096/2048, composerCalls=256`)；`town` (`composerCalls=219, aoInstCount=10`)；`craters` (`64 槽 PBR + 8 槽余烬, visible=4/4, composerCalls=71`) |
| `tools/run_smoke.ps1 -ExtraTests test_town,test_battlefield_lifecycle,test_battlefield_next,test_context_restore_quality,test_weather_quality_budget` | **15/15 PASS**（4m33s，`run_id: 20261215-233658-7302`，`post consistency: True`，`certification_valid=false` 分层门禁） |

* 实机验证截图（根目录，不入库供双击验收）：
  * [shot_sprint2_terrain.jpg](file:///e:/ai_test/new_apache/apache_web-main/shot_sprint2_terrain.jpg)（高山垭口：坡度露岩分层 + 谷底高度雾 + 黄昏光影）
  * [shot_sprint2_csm.jpg](file:///e:/ai_test/new_apache/apache_web-main/shot_sprint2_csm.jpg)（`urban_strike` + `1.5` 高画质：2-Split CSM 双级联阴影）
  * [shot_sprint2_town.jpg](file:///e:/ai_test/new_apache/apache_web-main/shot_sprint2_town.jpg)（城镇主街：砖墙法线粗糙度 + 柏油车辙 + 底部接触 AO）
  * [shot_sprint2_craters.jpg](file:///e:/ai_test/new_apache/apache_web-main/shot_sprint2_craters.jpg)（下午侧阳沙地：3D 碗形隆起弹坑 + 碎裂焦炭裂纹余烬）
