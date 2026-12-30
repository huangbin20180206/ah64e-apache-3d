# AH-64E 阿帕奇 · 交互式 3D 试玩预览

这是一个持续迭代中的 AH-64E 阿帕奇浏览器游戏与 3D 交互展示项目。当前候选适合亲友体验和开发者试玩；GitHub Pages 由 `main` 部署，只有该候选同步到 `main` 并部署后，在线页面才会包含这里的改动。

**试玩入口：** [GitHub Pages](https://huangbin20180206.github.io/ah64e-apache-3d/)（部署完成后可直接访问；在此之前请按下方步骤本地运行）

## 30 秒开始

1. 若在线页面已包含当前候选，使用桌面版 Chrome 或 Edge 打开试玩页面。首次加载需要下载机体、场景和音频资源，请等待加载条完成。
2. 在战役工作台选择已解锁任务，先阅读简报，再按提示启动旋翼、起飞、交战并返航。
3. 在线页面尚未包含当前候选时，在本地执行 `node build.mjs`，再用 `uv run python -m http.server 8642 --directory dist` 启动服务，访问 `http://localhost:8642`。必须使用 HTTP 服务，直接双击 HTML 会导致 GLB 资源加载失败。

## 当前版本

- 已包含任务准备、训练关、战役任务（含车队护航/多人质撤离/低空突防）、飞行控制、机炮/火箭/地狱火、敌方防空、战术径向轮盘、街机快飞、返航结算、结算精彩回放、失败复盘与战役存档。
- 画质与性能包含实例化 3 级 LOD、隐藏着色器预热、动态分辨率缩放（DRS）、2-Split CSM 阴影、最高画质档半分辨率 SSAO 及 61 份靶标 GLB 纹理 WebP 瘦身。
- 3-1 压制防空完成并成功归队后，会把确认情报接续到 3-2 制空作战。
- 桌面键鼠、模拟触控与模拟手柄均已通过本地自动化回归；iOS/Android 真机传感、实体手柄震动与弱设备长时间性能仍待真机验收。

## 操作速查

| 桌面操作 | 功能 | 移动操作 | 功能 |
|---|---|---|---|
| 空格 | 启动/关停旋翼 | 启旋按钮 | 启动旋翼 |
| T | 起飞/降落 | 起降按钮 | 起飞或降落 |
| G / X | 机炮 / 火箭 | 武器按钮 | 按住开火 |
| F | 地狱火 | 地狱火按钮 | 发射制导弹 |
| C（悬停后） | 第一人称驾驶 | FPV 按钮 | 进入驾驶视角 |
| 方向键、A/D | 平移、转向 | 双摇杆 | 平移、转向 |
| V | 装填弹药 | 装填按钮 | 装填弹药 |

## 反馈与授权

- 发现问题请在 [GitHub Issues](https://github.com/huangbin20180206/ah64e-apache-3d/issues) 提供浏览器、设备、复现步骤和截图。
- 代码许可证见根目录 [`LICENSE`](LICENSE)。
- 第三方模型、图片、音效和 AI 生成素材的来源与许可见 [`CREDITS.md`](CREDITS.md) 以及各资源旁的 `LICENSE.txt`、`NOTE.txt` 和 `AIGC-NOTICE.txt`。第三方素材不继承本项目代码许可证。

零依赖单文件 HTML 产品：three.js + GLTFLoader + 全部应用代码打进一个 `dist/index.html`，
无打包器、运行时无 npm 依赖、无外部 CDN 请求（GLB/蒙皮保持外部文件流式下载）。

2026-12-04历史交付记录见 [DELIVERY-2026-12-04-physics-gameplay.md](DELIVERY-2026-12-04-physics-gameplay.md)：
294项纯逻辑、103项完整浏览器及独立解压包9项检查通过，304份源文件前后一致。
部署包为本地 `releases/apache-web-2026-12-04-physics-gameplay.zip`；ZIP、截图及原始日志留在本地，
GitHub 保存源码、测试和交付报告。验收执行于未提交工作树，原始记录
`certification_valid=false`；后续 Git 提交不改变该次验收性质，范围与性能详见报告。

**资源压缩（2026-10）**：所有 GLB 做了 `EXT_meshopt_compression` **无损**压缩（不量化：
顶点属性逐字节一致、三角形顺序与绕向一致，仅起始顶点轮换），靶标贴图 PNG→JPEG q95 4:4:4
（PSNR ≥36 dB）。模型合计 14.5MB → 6.6MB。meshopt 解码器（`vendor/meshopt_decoder.js`，
MIT，内嵌 wasm ~29KB）由 build.mjs 内联并统一注入 `THREE.GLTFLoader`，app 代码无需改动。
⚠ `tools/` 下直接读 GLB 二进制的 Python 离线脚本（exact_bounds/dump_tree/inspect_glb 等）
需先解压：`npx @gltf-transform/cli copy in.glb out.glb`（输出为未压缩副本）。

## 快速开始

```bash
# 构建（src/app/*.js 按数字前缀拼接，src/styles/product.css 内联 → dist/index.html）
node build.mjs

# 语法体检（build 特意输出 app-check.mjs 供此命令）
node --check dist/app-check.mjs

# 本地服务（必须走 HTTP，GLB 由 fetch 相对路径加载）
uv run python -m http.server 8642 --directory dist
# 浏览器打开 http://localhost:8642
```

## 自动化测试

测试默认走 Playwright 无头模式；Windows 下护具指定 D3D11，使用本机显卡。
`APACHE_PW_HEADFUL=1` 可切换为有头排障。由 `tools/tests/pw_harness.py` 统一托管
看门狗、全路径关闭浏览器和结果落盘，门禁总控在起测前统一清理测试残留进程：

```bash
# 日常质量入口：构建、语法、检查器自检与完整纯逻辑测试
npm test

# 唯一发布门禁入口（PowerShell）：构建 → 静态检查 → 起服务 →
# 按清单串行跑浏览器测试 → 一致性检查 → 证据落盘 → 清理服务。
# 认证要求源码已提交且工作树干净，运行时间取决于显卡和清单。
$env:GATE_EXPECT_SHA=(git rev-parse HEAD).Trim()
powershell -File tools/run_tests.ps1

# 单项示例（navlights/grass/desert 需要 pillow 做像素统计）
uv run --with playwright==1.62.0 --with pillow python tools/tests/test_navlights.py

# 性能基准（产出 docs/perf.json）
uv run --with playwright==1.62.0 python tools/bench_perf.py
```

回归清单的唯一来源是 `tools/tests/test-manifest.json`（数量以该文件实时为准——最终闭环修复
起 run_tests.ps1 会在输出中打印 `manifest_tests` 真实数量，避免文档数字再次过期；与磁盘
`test_*.py` 双向核对一致，新增测试文件必须同步入清单，全过才算绿）。覆盖：
test_ci_smoke（CI 冒烟，帧率无关结构断言）/ test_fpv（FPV 驾驶+武器）/
test_navlights（夜灯）/ test_weapons_air（空中目标）/ test_water_ripple（涟漪）/
test_edge_cases（画质·A11y·上下文丢失·降档冷却·引导·reduced-motion）/
test_grass（草密度+压痕）/ test_desert（远景沙丘+brownout）/
test_desert_sink（沙地陷轮+扬沙）/ test_targets_mov（动目标巡逻）/
test_tour + test_tour_full（导览与全程）/ test_view_anchor（机位锚定）/
test_hover_translation（悬停平移+侧飞）/ test_orbit_yaw（蹬舵转向）/
test_dive（俯冲攻击）/ test_betty（语音警告）/ test_mission（任务系统）/
test_rescue（绞车救援）/ test_phase0_regressions（Phase 0 核心：FPV 鼠标 dx/dy
各自单次累加、任务双路径重置、救援跨地形全状态矩阵）/ test_phase0_evidence
（验收证据截图生成）/ test_mobile（移动端触控，390×844 竖屏仿真）/
test_fail_paths（失败路径：WebGL 不可用 / context lost / GLB 载入失败）。

CI（GitHub Actions，Linux 无 GPU）：SwiftShader 软渲染下游戏时间约 1/50 实速，
实时 WebGL 断言不可行——CI 门禁为 build + 静态检查 + test_ci_smoke（帧率无关
断言）；完整清单在 CI 用同一 manifest 照跑（手动触发/每周，标注环境阻塞，
仅归档输出不计红）。**全量权威门禁在本地** `tools/run_tests.ps1`。

未提交改动可通过 `APACHE_TEST_ONLY` 指定清单中的测试名，以逗号分隔进行验证；
即使指定全部名字，该通道也会标注 `certification_valid=false`，保留运行前后
源码指纹校验。`npm test` 不能替代浏览器发布门禁。

参赛评审材料：`docs/TECH.html`（自包含技术文档页）。演示视频待补录。

验证方法论（重要，踩坑总结见 CODELY.md 结构化记忆）：
- **像素断言用主色占优**（`g > 1.8*r`）：ACES 色调映射会把灯芯白热化，纯通道阈值漏判
- **闪烁效果用峰值保持轮询**（`state().peak`，1.2/s 衰减）：截图连拍 ~700ms 间隔必然错过 ~100ms 窄脉冲
- **单侧航行灯分机位验证**：默认机位看右舷，左舷灯被机身遮挡是物理正确

## 架构

```
src/app/*.js 按两位数字前缀排序拼接进单 IIFE（顺序即依赖顺序）：

  00-utils      数学/种子随机/画布/噪声/法线/贴图 工具
  05-config     AC 包围盒常量、PART_GROUPS 绑定表、GUN 参数
  06-paint      机体涂装程序化绘制
  10-tex        停机坪/接触阴影贴图
  15-terrain    起降场地系统（pad/grass/water/desert 四介质）
  16-targetmodels 靶标程序化建模 + AI 高模换壳 + 按材质合批（mergeTargetStatics）
  16-targets    TargetRange：布阵/命中接口/摧毁动画/AA 反击/警报撤离
  16-targetscenery 靶场阵地布景（掩体/沙袋/围堰/警戒桩/车辙）
  16-town       城镇地图（可摧毁建筑/伏击车/视线遮挡，urban_strike）
  16-valley     峡谷地图（heightAt 地形/旋翼碰撞/崖顶雷达/FPV 地形读数，canyon_run）
  17-washfx     下洗核心：WASH 表 + 涡环粒子 + 地面贴花 + WashFX 总装
  18-audio      程序化音效（桨叶拍击/涡流嘶声/卷积混响）
  19-reflect    湖面倒影（镜像克隆体 + 灯珠材质恢复）
  20-scene      天空/环境预设/灯光/PMREM
  21-washground 地面痕迹：沙漠盖章/沙脊沙雾/草屑碎片
  23-washmedia  介质表现：草叶实例场/水花泡沫/悬停涟漪
  24-navlights  机体夜间灯光（航行灯/信标/频闪/搜索灯/编队灯/仪表绿光）
  26-airtargets 空中打击目标（无人机/热气球/靶机）
  30-world      场景搭建（天空球/停机坪/远景盘/浮筒平台）
  40-post       后处理（亮部提取→mip 链→叠加→ACES+色散+暗角）
  45-flight     起降状态机（FLY：ground/up/hover/down + FP 平移通道 x/z）
  46-fpview     第一人称座舱视角（指针锁定/WASD 驾驶/扳机转发）
  50-controls   环绕轨道控制器 + 12 机位预设
  60-model      Apache 类：GLB 载入/部件绑定/涂装/爆炸视图/阴影代理（批 E）
  65-weapons    武器系统（M230 曳光/地狱火/火箭，对象池+自动追踪）
  70-app        入口核心：渲染器/世界/状态 S/子系统槽/靶场 HUD/画质
  70-camera     机位条/setView/截图
  70-combat     SAM/机务损伤/A2A/资源 的逐帧 _tick*
  70-hud        后处理参数/模式徽标/HUD 读数 的逐帧 _tick*
  70-labels     部件标签与解说牌
  70-loop       动画循环 loop()（按序调用各 _tick*）
  70-mission    任务系统（变体/简报/面板/结算/训练）+ _tickMission
  70-start      载入装配 boot/finish，文件末尾启动（须为 70-* 最后一个）
  72-uibind     UI 绑定与事件路由（bindUI 唯一入口）
  74-tour       一键智能导览（60 秒自动巡航+中文字幕，Esc/点按即接管；
                停止只交还控制权，场景保留当前状态——刻意的产品行为）

vendor/        three.module.min.js + BufferGeometryUtils + GLTFLoader + meshopt_decoder（剥壳内联）
tools/         离线分析脚本（GLB 节点树/包围盒实测）
tools/tests/   Playwright 验证脚本 + pw_harness 护具
```

## 键位

下表列出 `src/app/96-keybindings.js` 中的默认键位。战役与 FPV 控制可以在“PC 键位”设置中重绑。

| 默认键位 | 功能 |
|---|---|
| 空格 / T | 启动或关停旋翼 / 起飞或降落 |
| C | 第一人称驾驶 |
| W / S | 向前飞 / 向后飞 |
| A / D | 左转 / 右转 |
| Z / E | 左侧飞 / 右侧飞 |
| R / Q | 上升 / 下降 |
| G / X | 机炮（按住）/ 火箭（按住） |
| F / V | 发射地狱火 / 重新装填 |
| J | 投放热焰弹（红外干扰） |
| `;` | 投放箔条（雷达干扰） |
| K | 绞车救援 |
| O | 切换夜视 |
| Y | 发射照明弹 |

其他展示快捷键包括拖拽与滚轮环绕/缩放、方向键平移、`1–9`、`0`、`-`、`=` 选择机位，以及 `B` 重置靶场。版本变更摘要见 [`CHANGELOG.md`](CHANGELOG.md)。

## 约定（改代码前必读）

- **模块按数字前缀排序拼接**：新文件选好前缀即声明了依赖顺序；app 代码禁用
  `import`（单 IIFE 共享顶层作用域），跨模块符号直接引用
- **可复现随机**：一切视觉噪声用 `rnd()`（固定种子 mulberry32），禁 `Math.random`
- **渲染管线色彩只转换一次**：renderer 保持 Linear，sRGB 由 40-post 末端统一
- **模型常量以实测为准**：换模型后重跑 tools/exact_bounds.py 核对包围盒
- **节点名契约**：PART_GROUPS/LABELS 的 Blender 原始名重命名需三处同步
- **每帧重建 root.position**：外部系统的平移累积必须走状态通道（如 FLY.x/z），
  直接写 root.position 会被 loop 的振动重置冲掉
