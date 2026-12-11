# Task 3 天气质量预算实施与自验

日期：2026-12-11。业务实现与相关专项已通过；独立审计确认预算实现和定向功能证据符合 brief。candidate 性能样本已采集，但 GPU 与源码范围不同，未满足同条件性能归因要求，FPS 收益保持 `INCONCLUSIVE`。

## 实现

- `WeatherFX.setQuality(q)` 消费 `qualityPreset(q).effects`，保留280容量；0.75档154活跃，1/1.5/2及未知默认档280。同预算立即返回，不改矩阵版本、粒子或随机源。
- 构造工厂透传当前 `S.quality`，统一 `applyQuality` 下发后续切档。`state()`增加 `dustActive/dustAllocated`。
- 稳定沙暴帧只更新活跃粒子的运动/寿命/矩阵，CPU复制与GL `bufferSubData`限定活跃前缀。升档先生成新增实例的有限矩阵再扩大count；降档重置待上传范围，避免同帧先升后降保留高档范围。
- 首次GL `bufferData`仍分配固定280容量，这不属于稳定帧上传收益。切档不重建网格、几何、材质或实例缓冲；初始化仍消耗原280×8次随机调用。非沙暴逐帧不写沙尘矩阵/version。雾、风声、闪电、雷声逻辑未改。

## 自验与原件

1. 红测：新增纯测在原实现以 `dustActive undefined !== 154` 失败，确认预算接口缺失。
2. 绿测：`uv run --with pytest pytest -q tools/tests_pure/test_weather_quality_budget.py`，1 passed。真实Three对象覆盖低档构造、合法高档/未知档、幂等、未活跃数据不变、有限矩阵、count扩大顺序、非沙暴无逐帧写入、资源identity、初始化随机调用量。原件：`task3-evidence/pure.log`。
3. `node build.mjs`和`node --check dist/app-check.mjs`通过；首次构建发现新增 `qualityPreset` 依赖未登记，补齐契约块后通过。`git diff --check`通过。原件：`task3-evidence/build.log`、`syntax.log`。
4. 8657生产服务运行 `tools/tests/test_weather_quality_budget.py`，PASS，console/page errors为空。真实点击质量chip与天气chip，低/正常/高/低档逐次观察到沙尘GL上传2464/4480/4480/2464浮点；有限矩阵、重复setQuality幂等及五种资源identity均通过。none/storm逐帧不改矩阵版本；菜单真实点击展示入口后仍保留低档154。原件：`docs/evidence/task3-evidence/run-01-budget/`及`task3-evidence/budget-run01.log`。
5. 同一生产构建运行既有 `tools/tests/test_weather.py`，PASS，errors为空。停机沙暴风声gain0.213、output1、ambient RMS0.0184；体积光0.594→0.33；flashCount1、thunder1；none恢复黄昏基准雾0.007。原件：`docs/evidence/task3-evidence/run-02-weather/harness-result.json`及`task3-evidence/weather-run02.log`。

已查看两张1280×800截图：`shot_weather_budget_sand.png`中停机机体、沙尘条及沙暴选中态可见；`shot_weather_budget_restored.png`显示菜单返回后的展示画面与低画质提示。截图仅证明本次场景可见，未用它推断FPS收益或实体移动端表现。

## 候选身份与交接

自验构建的基础HEAD为 `040fa5712ef0cda3a2f0071d91713a81ba0e7ceb`，加本任务尚未提交的天气源码；本次天气源码SHA256：`a37684ac77dbf7fe22fa009279370e4a231cf7d07d53f26759217dfdd834b565`。产物 `dist/index.html` SHA256：`f80c69b56382fad6e628265dde326a2d2bec1bf2767a2c50abe3d408e215c88f`；app bundle SHA256：`62c6e8780feddbb781342961d360c634ee1e40c22bc762aaf0bfb659e6617aee`。身份原件：`task3-evidence/candidate-identity.json`。

8657服务及浏览器已关闭；实施代理未运行全量门禁或重复 baseline，没有写历史 `docs/perf.json`。后续 candidate 采样已由整合阶段完成，原件为 `docs/evidence/weather-20261211T-candidate/samples.json`：HEAD `15085f3`、Chromium `151.0.7922.34`、NVIDIA RTX 4060 Laptop GPU，1280×800、沙漠/正午/沙暴/0.75 档，三次 FPS 为 60.00、60.00、54.70，活跃/容量为 154/280。采样前后源码和 dist 保持不变。

baseline HEAD `40c849a` 使用相同版本 Chromium，实际 GPU 为 Intel Iris Xe；candidate 范围除天气预算外，还包含 Task 2 武器/HUD 等代码变化。独立审计见 `task2-task3-audit.md`，后续采样结论见 `weather-benchmark-report.md`。两批尚不满足同设备、同产品范围的性能归因条件，不能据此宣称 FPS、GPU 时间或整帧改善，结论继续为 `INCONCLUSIVE`。低档 154/280 证明活跃实例、矩阵写入/复制及稳定帧上传前缀工作量减少 45%；固定容量和首次 GL 分配仍为 280。

## 同GPU单变量补充采样（2026-12-11）

整合阶段在同一台 RTX 4060 Laptop GPU / Chromium `151.0.7922.34` 主机补做 weather-only 对照：baseline `40c849a`，候选只叠加 Task 3 天气预算提交 `c84b085`。两边都使用 1280×800 沙漠/正午/沙暴/0.75、相同固定镜头与相同 3×3 秒采样脚本；两侧各三次均为 60.00 FPS，候选活跃粒子为 154/280。三次 P99均约16.8ms，场景 draw calls 均142，三角形数由564,975降至564,471。原始完整记录和源码/产物逐项哈希分别在 `docs/evidence/weather-20261211-samegpu-baseline/` 与 `docs/evidence/weather-20261211-samegpu-weather-only-candidate/`；两次采样期间源码和 dist 均未变化。

该同设备、单变量样本支持实例及矩阵稳定帧工作量减少，但 rAF 受60Hz呈现上限约束，未观察到 FPS 提升；CPU `_updateDust` 微测中位数方向改善只是辅助观察，样本分辨率有限且不包含后续 GPU 上传/绘制。因此不把它解读为可量化 FPS、GPU 时间或整帧收益，性能结论仍为 `INCONCLUSIVE`。
