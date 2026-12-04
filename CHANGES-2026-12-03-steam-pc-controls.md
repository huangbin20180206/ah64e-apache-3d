# 变更记录：Steam/PC 键盘操作设置（2026-12-03）

## 目标

为 PC 试玩补上可自定义的键盘操作，降低固定键位对键鼠玩家的门槛。默认键位与现有游戏操作一致，所有设置保存在本机浏览器。

## 改动

- 新增 96-keybindings.js 纯逻辑模型：19 个驾驶、飞行和战斗动作支持重绑、重复键检测、Esc 取消和恢复默认。
- 设置面板新增键位捕获按钮；按键说明同步显示当前绑定，避免修改后帮助内容过期。
- 第一人称驾驶按动作读取当前绑定；自定义武器键支持按住连发，旧绑定停止触发。
- 旧的 FPV 轴键改绑后，在非 FPV 模式仍保留原有快捷键用途（例如解绑 R 上升后仍可切换自动旋转）。
- 第一人称接管状态下，新绑定的前进键通过真实飞行状态位移验证；退出后原始 W 仍可触发线框快捷键。
- 键位捕获期间屏蔽驾驶输入和主菜单快捷键。
- 新增键位模型纯逻辑测试和浏览器接线回归。

## 验证

- node build.mjs：PASS（模块拓扑、DOM ID、顶层重名和资源引用检查通过）。
- node --check dist/app-check.mjs：PASS。
- uv run --with pytest pytest -q tools/tests_pure/test_keybindings.py：6/6 PASS，覆盖键位默认/冲突/恢复和本地持久化。
- uv run --with pytest pytest -q tools/tests_pure：218/218 PASS。
- uv run --with playwright python tools/tests/test_keybindings.py：PASS；验证默认/自定义键位、旧键停用与旧快捷键保留、按住输入释放、冲突拒绝、刷新持久化与恢复默认。
- uv run --with playwright python tools/tests/test_fpv.py：PASS；第一人称位移、偏航、升降及武器输入回归通过。
- 浏览器证据截图：tools/tests/shot_keybindings.png。
- 当前证据为定向浏览器回归和完整纯逻辑集；99 项浏览器全量发布门禁尚未运行，因此未形成发布认证。
