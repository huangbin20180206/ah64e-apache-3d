# 架构、真实感与 bug 修复批次（2026-11-29）

> 基线：`eb9af2a`，工作树 `feat-visuals-aerodynamics`。本批未提交 Git、未改 CI；
> `dist/` 为构建产物。原有未跟踪 `scratch/` 未处理。

## 1. 架构结论

- **产品形态**：原生 JavaScript + Three.js，无框架、无打包器、无运行时 CDN。
  `src/app/*.js` 按文件名排序拼接为单 IIFE；HTML 外壳是 `src/template.html`。
- **构建**：`build.mjs` 内联 Three.js/GLTFLoader/meshopt 解码器和全部 app 代码，
  输出 `dist/index.html`；GLB、图片和音频保持外部资源。
- **依赖纪律**：低编号模块不能引用高编号顶层符号；运行期实例统一走 `01-host.js`
  的 `HOST.*`。跨文件符号由 `docs/module-contracts.md` 声明，构建时强校验。
- **状态源**：飞行状态 `FLY`（45）由 FPV（46）和帧循环（70-loop）共同驱动；
  武器（65）读取机体姿态；伤害、SAM、敌机、燃油、战役评级各有纯逻辑层，
  由 70 层接线。
- **关卡**：`91-levels` 是当前 18 关产品链（本批新增第 5 章 5 关），`92-progress` 负责解锁/存档；
  `90-campaign` 是旧 6 关战役链，两套入口目前并存，不能互相覆盖存档。
- **测试**：纯逻辑 pytest + Playwright 值级浏览器断言；权威清单是
  `tools/tests/test-manifest.json`，发布门禁入口是 `tools/run_tests.ps1`。

## 2. 已修复的确定性问题

| 编号 | 问题 | 修复 | 验证 |
|---|---|---|---|
| B1 | 地狱火/火箭发射初速恒为固定值，不继承载机速度，高速前飞时弹体相对后掉 | `WeaponRig._carrierBoost` 将 FPV 前向/侧飞/垂直速度转到世界系，只继承沿发射方向的正向投影；非 FPV 为 0 | 纯测试 + `test_fpv` 浏览器断言：HF `v0>0`、火箭 `vel>V0`、非 FPV `boost=0` |
| B2 | `startMission` 直接置地面，绕过 `flyUpdate` 触地清理，`userAlt/auto/vrs/vrsBuffet/ige` 跨局残留 | 任务飞行状态复位处补全上述字段 | 纯测试 + `test_phase0_regressions` 浏览器断言 |
| B3 | 野战补给后只降结构伤，机炮散布惩罚仍按旧伤计算 | 补给后按实际剩余伤害和 `damageSys.fx().spreadAdd` 重算，公式与受击入口一致 | 纯测试 + `test_resources` R4b |
| B4 | FPV 的 VRS/过载晃动使用 `Math.random`，破坏可复现性 | 改用项目种子随机 `rnd()`，同步模块契约 | 静态守护 + 纯测试 |
| B5 | 敌机开火只有曳光，没有声音 | 在 `fireEvent` 被渲染层消费前读取真实发射坐标，调用现有距离衰减音效；单槽只消费一次 | `test_enemyair` E3b：`gun/0.8`、坐标误差 <6u |

## 3. 战场真实感校准

- 保留既有“可追可甩”的导弹速度、SAM 半前置量、敌机规避和伤害数值，
  不凭观感重调平衡；这些属于需要专项可玩性验证的模型参数。
- 旋翼起降、有限弹药、野战补给、机务损伤、燃油消耗、救援低速窗口继续复用现有机制。
- 本批不增加新的武器类型、不增加命中特效数量、不扩大爆炸半径，优先修复
  “状态不一致”和“反馈链断裂”，避免用虚假的声光爆炸掩盖机制问题。

## 4. 画质升级

只调整现有渲染层，不新增外部资产、不增加 draw call：

- **天空与雾**：正午天顶更蓝、地平线更清透，降低灰霾和云量，让远景轮廓更明确。
- **光照层次**：正午提高天空半球光与补光，并给轮廓光独立强度；其他时段保持原公式。
- **旋翼**：桨盘不再使用近黑色实心盘观感，透明度从 0.70 降到 0.48，
  保留中央桨毂和长弓雷达的结构可读性。
- **镜头**：降低暗角、胶片颗粒和常态色散；保留受击、慢动作、白闪等事件效果。
- **减少动态效果**：`prefers-reduced-motion` 下同时关闭机体振动、自动旋转、
  击毁白闪、震屏、慢动作、FPV 过载随机晃动、胶片颗粒和色散；`test_edge_cases`
  新增真实浏览器断言。不是只关一个振动 checkbox。
- **材质契约**：保留机身 `envMapIntensity=1.0` 的既有测试语义，不把低可视漆面改成镜面材质。

### 同机位实测（1280×720 / 390×844，Chromium D3D11）

| 指标 | 基线 | 本批 |
|---|---:|---:|
| 桌面 draw calls | 129 | 129 |
| 桌面 triangles | 376,473 | 376,473 |
| 移动端 draw calls | 131 | 131 |
| 移动端 triangles | 376,477 | 376,477 |
| 桌面 FPS | 48.0 | 60.0 |
| 移动端 FPS | 59.7 | 59.9 |
| 几何 / 纹理 / program | 130 / 29 / 52 | 130 / 29 / 52 |

像素指标（桌面）：熵 5.15→5.07 bits、边缘密度 0.242→0.233、
亮度对比 135.6→145.8、主色占比 0.108→0.104。
这些指标证明画面非空且有足够层次；它们不等价于“逼真”的主观评分。

证据目录：`C:\Users\huang\.claude\tmp\apache-graphics-evidence\`
（`before/` 与 `after-levels/`）。

## 5. 验证结果

- `uv run --with pytest pytest -q tools/tests_pure`：**155 passed**。
- `node build.mjs`：拓扑、DOM ID、顶层重名、资源引用全部通过。
- `node --check dist/app-check.mjs`：通过。
- 定向浏览器：`test_fpv`、`test_enemyair`、`test_resources`、
  `test_phase0_regressions` 等通过；运行记录见本批测试输出。
- 画质证据：桌面/移动主动游玩截图、canvas 像素指标、renderer 统计和帧时间已归档。
- 第二轮完整浏览器回归：**94/94 PASS**，运行后一致性校验通过。
  证据：`C:\Users\huang\.claude\tmp\apache-final-gate-2\evidence-20261129-014015-5984.json`。
  因工作树未提交 Git，门禁按 `APACHE_TEST_ONLY` 全清单运行，日志明确标记
  `certification_valid=false`；它证明当前工作树全部测试通过，但不是干净提交的发布认证。

## 6. 已知边界

- 未进行真实耳机听感、真人手感与极端 GPU 兼容性验收；浏览器音频测试验证的是触发链和信号参数。
- 环绕模式平移没有显式速度源，因此导弹在环绕模式下仍不继承平移速度；这是为了避免引入第二套速度状态。
- 当前 baseline/after 是固定主动游玩机位的证据组，用于证明渲染非空、层次和性能；
  不把它当成摄影棚级真实感认证。
