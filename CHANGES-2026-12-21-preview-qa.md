# Preview P2–P4 QA 收口补充（2026-12-21）

## 改动

- `tools/run_smoke.ps1` 不再依赖 PATH 中不稳定的 `powershell` 解析结果，按当前宿主选择绝对 PowerShell 可执行文件；同时过滤 Codex 注入的 PowerShell 7 模块路径，避免 Windows PowerShell 5.1 的 `Get-FileHash` 被错误模块遮蔽。
- 补充 Intel Iris Xe + D3D11 低功耗渲染路径采样，覆盖 pad/grass/desert/water × quality 1/0.75 八组合，并记录 WebGL renderer、帧率长尾和页面错误。
- 更新 P2–P4 计划记录，明确低功耗集显证据的边界：它是同机集显代理样本，不冒称独立低配 PC 认证。
- `tools/run_tests.ps1` 同步隔离 Windows PowerShell 5.1 的 Codex/PowerShell 7 模块路径，避免直接运行正式门禁时 `Get-FileHash` 被错误模块遮蔽。

## 验证

- `npm run test:smoke -- -Tests test_ci_smoke`：1/1 PASS；`post consistency: True`；无 `Get-FileHash` 错误。
- Intel Iris Xe 强制路径：八组合平均 `46.6–60.3 FPS`，页面错误 0；原始 JSON 见 `releases/qa-2026-12-21-preview-p2-p4/performance-low-power-iris-xe.json`。
