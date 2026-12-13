# 天气性能专项采样记录

更新日期：2026-12-11。baseline 与 candidate 均已采集；两批的实际 GPU 和源码范围不同，不满足同设备、同产品范围的归因条件，帧率收益保持 `INCONCLUSIVE`。

## 固定条件

- 只测现有生产 `dist`，不在采样脚本内构建。端口 `8792`；默认无头 Chromium，遵循 `pw_harness.browser_args()` 的 D3D11 参数；浏览器版本、实际 WebGL renderer、主机、平台、DPR 均写入每次样本。
- 1280×800，`app=all` / `mode=show`，`terrain=desert`、`env=day`、`quality=0.75`、`weather=sand`、旋翼停止。关闭自动环绕，英雄机位固定：target `[0,1.25,0.2]`、theta `0.78`、phi `1.19`、dist `12.6`、FOV `34`。
- 沙尘强度收敛到至少 `0.995` 后预热 5 秒；随后 3 次各 3 秒 rAF 帧间隔，保存原始间隔、P50/P95/P99/max、平均 FPS、JS heap 峰值。
- 每次帧时之后另开 500ms 的 renderer 遥测窗口：临时包裹 `composer.render`，记录它内部整帧全部 calls/triangles/geometries/textures/programs。此窗口有探针开销，不混入主帧时统计。
- 最后独立执行 `_updateDust` CPU 微测：128 次预热，48 批×32 次调用，固定 `dt=1/60`。每批仅两次 `performance.now()`，保存摊到每次操作的原始成本；另存空调用控制组，保留循环/计时开销，不做不稳定的微小差值扣除。

## 证据与归因边界

每次运行使用全新独立目录，写 `samples.json`、`harness-result.json` 和固定场景截图；允许 `APACHE_TEST_OUT` / `APACHE_PW_RESULT` 指定独立路径，已有路径会拒绝覆盖。不会写入 `docs/perf.json`。

记录完整 `src/`、`dist/` 和 `build.mjs` 的 SHA256 清单、源码树/产物树摘要、Git HEAD，并验证 HTTP 实际返回的 index 哈希与磁盘一致，采样结束复核源码和 dist 未改动；检查天气源码是否直接嵌入产物。开始采样前需暂停其他代理对源码和 dist 的改写。

rAF 是呈现间隔，受 vsync、合成器、系统调度和 GPU 竞争影响；不代表 GPU 执行时间。此脚本不使用 GPU timer query。renderer/resource 指标属于另外的有探针窗口。CPU 样本是批次均摊单次成本，包含粒子运动、生命周期重生、矩阵 CPU copy 和 needsUpdate 标记；不含随后渲染触发的 GL 上传和 GPU 透明绘制，不能将其等同完整天气帧成本。CPU 微测最后执行，因为它会推进粒子和全局 PRNG。

固定源码种子 `20260827`，但不同实现的随机调用次序、预热帧数及系统节奏仍可能不同，不能声称逐粒子逐帧一致。3×3 秒小样本用于局部定向观察，P99/max 易受单个长帧影响；实例工作量下降与 FPS 改善分开判定，不预设性能收益。

## 运行方式

先用同一命令启动生产服务：

```powershell
uv run python tools/serve_dist.py --port 8792 --root dist
```

在主代理确认 GPU 独占且源码/产物稳定后执行；两个批次必须使用相同参数与启动方式，OUT 和 RESULT 各自不同：

```powershell
$env:APACHE_TEST_PORT='8792'
# 可不设置 OUT/RESULT，脚本自动生成带 UTC 时间戳的独立 run 目录
uv run --with playwright==1.62.0 python tools/tests/measure_weather_budget.py --label baseline
# 实现构建完毕后，相同条件再运行 --label after
```

静态验证：Python AST 解析、CLI `--help` 和三段 JS 探针语法已通过；baseline 与 candidate 浏览器采样均已完成，原件分别保留。

## Baseline 观测

独占窗口运行于 HEAD `40c849a`，run 目录 `docs/evidence/weather-20261210T155354690817Z-baseline/`。源码树 SHA256 `c51ede4abf88f704185fe7f0e655d923866cf7bc215ed9ed2984ad45662eb2bd`；dist 树 SHA256 `e9e30978318ae25329598d3639c7f26c34c787403223ab349cdbedf649cd527a`。服务返回 index 与磁盘哈希相符，采样前后源码/dist 未变；浏览器及 8792 服务已关闭。实际 WebGL 为 Intel Iris Xe / ANGLE D3D11。

| 重复 | FPS | P50 | P95 | P99 | max | calls/frame | triangles/frame | geometries | textures |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 59.34 | 16.7 ms | 16.7 ms | 33.3 ms | 33.3 ms | 142 | 564,975 | 131 | 30 |
| 2 | 57.68 | 16.7 ms | 16.8 ms | 33.4 ms | 50.0 ms | 142 | 564,975 | 131 | 30 |
| 3 | 49.06 | 16.7 ms | 33.4 ms | 50.0 ms | 66.7 ms | 142 | 564,975 | 131 | 30 |

三次运行中第三次长尾较高，可能来自设备/OS/GPU 调度或自然运行波动，不能单凭本样本归因于沙尘。CPU 微测 1,536 次、280/280 粒子活跃，48 批摊销成本范围约 0.01875–0.046875 ms/call；该量包含 CPU 矩阵写入/复制，不含 GL 上传/GPU。以上只是 baseline 描述，不宣称 FPS 增益或回归。

## Candidate 观测与最终结论

候选运行于 HEAD `15085f3`，原件为 `docs/evidence/weather-20261211T-candidate/samples.json`。Chromium 为 `151.0.7922.34`，实际 WebGL 为 NVIDIA GeForce RTX 4060 Laptop GPU / ANGLE D3D11；1280×800、沙漠、正午、沙暴、质量 `0.75`，三次 FPS 分别为 **60.00、60.00、54.70**，沙尘活跃/容量为 **154/280**。采样记录状态为 `SAMPLED`，采样前后源码和 dist 未变。

baseline 使用相同版本 Chromium，但 HEAD 为 `40c849a`、实际 GPU 为 Intel Iris Xe。候选源码范围除天气预算外，还包含 Task 2 武器/HUD 等改动。因此两个批次不满足同设备、同产品范围条件，不能从上述 FPS 数字归因出天气预算的收益或回归；FPS、GPU 时间和整帧改善结论保持 **`INCONCLUSIVE`**。

功能专项已经确认低档活跃实例、矩阵写入/复制及稳定帧上传前缀从 280 缩为 154，工作量减少 **45%**；固定实例容量及首次 GL 分配仍为 280。这项工作量结论与 FPS 结论分开记录。若需量化帧率收益，仍须补齐同一 GPU、相同产品范围及固定场景的前后采样。

## 同设备、同产品范围补充对照（2026-12-11）

为隔离前述跨设备及源码范围差异，另在同一 Windows 主机上从 HEAD `40c849a` 构建基线，并只叠加 Task 3 天气预算提交（候选 HEAD `c84b085`）。两份独立工作区使用相同 `measure_weather_budget.py`、Chromium `151.0.7922.34`、RTX 4060 Laptop GPU / ANGLE D3D11、1280×800、沙漠/正午/沙暴/质量 `0.75`、固定镜头和三次各3秒样本。基线和候选采样前后源码与 dist 均未变化，HTTP 返回内容与磁盘 `dist/index.html` 哈希匹配；证据分别在 `docs/evidence/weather-20261211-samegpu-baseline/`、`docs/evidence/weather-20261211-samegpu-weather-only-candidate/`。

| 重复 | 基线 FPS | 候选 FPS | 两侧 P50/P95/P99/max | calls/frame | 基线/候选 triangles/frame | 沙尘活跃/分配 |
|---|---:|---:|---|---:|---:|---:|
| 1 | 60.00 | 60.00 | 16.7 / 16.7 / 16.8 / 16.8 ms | 142 | 564,975 / 564,471 | 280/280 → 154/280 |
| 2 | 60.00 | 60.00 | 16.7 / 16.8 / 16.8 / 16.8 ms | 142 | 564,975 / 564,471 | 280/280 → 154/280 |
| 3 | 60.00 | 60.00 | 16.7 / 16.7 / 16.8 / 16.8 ms | 142 | 564,975 / 564,471 | 280/280 → 154/280 |

这组对照把产品源码差异限制为天气预算改动，并消除了 GPU/浏览器/场景差异；它观察到的是两侧相同的约60 FPS，而非可测得的帧率提升。短时 rAF 样本全部受约60Hz呈现节奏限制，无法量化预算改动是否缩短 GPU/CPU 关键路径；renderer 统计窗口没有 GPU timer query。候选 CPU `_updateDust` 批次中位数为 0.0125 ms/call，基线为 0.01875 ms/call，方向与活跃矩阵工作量下降一致，但计时分辨率、粒子随机重生与短批次噪声使其仅作辅助观察，不能等同完整帧收益。

因此，45% 是有功能/矩阵范围证据支持的沙尘活跃实例及持续矩阵处理工作量减少；在本轮设备和样本条件下**未观察到 FPS 增益**，也不能宣称 GPU 或整帧收益。FPS/GPU/整帧性能结论仍记为 **`INCONCLUSIVE`**。前述 `40c849a` Intel Iris Xe baseline 对 `15085f3` RTX 4060 candidate 的跨设备比较仍不可归因，保留原始记录作为历史候选，不用于这组单变量判断。
