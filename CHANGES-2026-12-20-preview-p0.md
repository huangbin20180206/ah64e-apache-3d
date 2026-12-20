# Browser Preview P0：门禁稳定性与发布署名

## 目标冻结

本轮目标为 Chrome / Edge 浏览器 Preview + 静态网页分发；不引入 Windows 桌面壳，也不改写 Three.js 游戏引擎。

## 变更

- 门禁“续跑最近运行目录”测试明确写入不同目录 mtime，不再依赖本机文件系统时间戳粒度或测试执行间隔。
- 整理 `CREDITS.md`：覆盖仓库全部 64 个 GLB，记录 4 个经项目方确认的原创模型、39 个 AIGC 模型、现存第三方模型和待核实项目。
- 为 MQ-1 补充基于 GLB 内嵌出处/许可元数据的 attribution sidecar；构建现在会把 `CREDITS.md`、目标模型许可/AIGC 文本和树木贴图许可文本复制进静态 `dist`。
- 启动页的完整署名入口改为可点击链接；新增纯逻辑清单测试校验每个 GLB 与 AIGC 元数据都被披露。
- 建立 `docs/preview-release-asset-audit-2026-12-20.md`，保留来源证据及发行阻塞项。

## 验证口径

`npm test` 是本地构建/静态检查/纯逻辑测试通道；发布认证仍必须在提交后、干净工作树、单一完整 HEAD SHA 上运行 `tools/run_tests.ps1` 权威全量门禁。分片诊断结果不代替正式认证。

## 发行状态

代码门禁与资产授权审计分开记录。`assets/skin_army.jpg` 的第三方来源/许可证待项目方补充；`assets/targets/tank.glb` 虽被回忆为 CC0，仍缺可核验来源；团结 AI 条款快照也需要归档。以上未闭环前，不宣称 Preview 候选已达到“资产授权全绿”。
