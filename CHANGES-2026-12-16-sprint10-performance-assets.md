# Sprint 10：性能基线与资源审计（2026-12-16）

## 改动

- `tools/bench_perf_append.py`：增强历史批次追加采样，保留 `docs/perf.json` 的 `batches` 结构与历史，不覆盖归档；增加 `firstInteractiveMs`、P50/P95/P99、最长帧、堆峰值与原有 FPS/Draw Call/三角面字段。
- `tools/audit_assets.py`：新增只读资源审计脚本，统计资源体积、GLB 内嵌图片字节、mimeType 与 meshopt 使用情况，不改资源文件。
- `docs/assets-audit-sprint10.json`：记录当前 `assets/` 审计结果：121 个文件、34.26 MB；最大未进一步处理资源为 `assets/apache_v2.glb`（3.05 MB，6 张 JPEG，内嵌图片约 0.29 MB）。

## 当前资源结论

- 61 个目标 GLB 已完成 WebP 化，仍保持 meshopt。
- `assets/apache_v2.glb` 的主要体积不完全来自纹理，不能只做图片转码就预期大幅收益；应先测加载/解码时间再决定拆分或重编码。
- 本轮未盲目引入 KTX2/Basis、Draco 或音频重编码，避免新增离线解码器和兼容性风险。

## 验证

- `tools/audit_assets.py --out docs/assets-audit-sprint10.json`：通过。
- `npm run check`：通过（manifest 122 项）；纯测 585/585 PASS。
- 浏览器设备模拟 `test_sprint10_device_simulation`：1/1 PASS，覆盖手机触屏模式下轮盘长按/拖动、陀螺仪授权与传感器增量限幅、5 档 Dual-Rumble 参数边界；这些是浏览器模拟，不代表实体设备验收。
- 最新并发浏览器全量诊断（122 项，含设备模拟）正在执行；结果待回填。
- 追加性能采样已写入 `docs/perf.json`（保留历史 32 批，新增第 33 批）：Windows 1280×800 无头 Chromium，ANGLE/D3D11（RTX 4060 Laptop GPU）；首次可交互约 **2.09s**，八种场地/画质组合均 **60.3 FPS**，P95 **16.7–16.8ms**、P99/最大帧 **16.8ms**，JS 堆峰值 **202MB**。
- 同一基准中高画质 Draw Calls 247–269，流畅档 140–147；三角面 0.41M–1.65M。FPS 接近本机刷新上限，不能据此判断弱设备性能，且未覆盖 iOS/Android 实机。

## 实体设备验收边界

- 本轮新增的 `test_sprint10_device_simulation` 在 Chromium 手机仿真里真实走长按轮盘交互，并以模拟 `deviceorientation`/Gamepad actuator 验证事件限幅与 rumble profile。
- 这不能替代真机：当前执行环境没有连接并授权的 iPhone/Android/游戏手柄，因此 iOS 系统授权弹窗、真实传感器方向/采样率、马达体感、弱设备 GPU/热降频仍标记为“未验收”。不把仿真结果写成硬件通过。

## 未做 / 已知限制

- 当前性能样本是本机 Windows 无头 Chromium + ANGLE/D3D11，不等价于实体弱设备；移动端、iOS、手柄和陀螺仪仍须人工设备验收。
- 未在没有前后性能数据前继续压缩主机体、军械库或音频。
