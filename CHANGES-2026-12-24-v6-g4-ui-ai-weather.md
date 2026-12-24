# 2026-12-24：v6-g4 交互 / 敌方逻辑 / 天气画质缺陷修复（71–99 号文件）

基线 origin/main 2146744。只修缺陷与体验，不加玩法、不加关卡。

## 游戏逻辑
- `84-samwar.js`：导弹飞行中锁定我的发射位被摧毁（requireSiteValidation 剔除）后，旧逻辑带着空 site 进入 track→lock→launch 循环，RWR 一直报“跟踪/锁定”却永不出弹。现在导弹结束时从仍合法的发射位重抽；lock 到期 site 为空则按锁定中断回 idle。
- `80-music.js`：任何非 victory 模式切换都清除胜利回落标记，修复“胜利 1.6s 内重开任务，战斗鼓点被回落逻辑掐成 ambient”。
- `88-enemyvis.js`：敌武装直升机坠毁触地改按 `HOST.groundHeightAt` 判定（原绝对高度 0.4，山地穿山、峡谷半空爆）；坠毁火焰 puff 参数常量化。
- `92-progress.js`：读到损坏或未来版本存档时，覆盖前把原串一次性备份到 `ah64_progress_unreadable`（已有备份不覆盖），状态文案注明已备份。

## 画质
- `88-enemyvis.js`：敌机与无人机 group 改用 `rotation.order='YXZ'`（先偏航后俯仰），修复航向沿 ±X 时机头不俯仰、朝 −Z 俯冲时机头上扬。
- `79-weather.js`：暴雨雨丝实例矩阵列向量写反（竖直高度只有 ~0.04u、长边横躺），改为沿下落速度方向的 1.35u 斜落长条 + 柱面公告板宽度轴；风向量每帧只取一次。

## 交互 / 可访问性
- `71-armory.js`：全屏图鉴 Tab/Shift+Tab 圈定在「容器 ↔ 关闭按钮」，不再跳到被遮住的面板。
- `72-uibind.js`：操作说明 / 成就抽屉关闭时若焦点在抽屉内，回焦顶栏触发按钮；机务面板 2Hz 同步改为比较后写 DOM。
- `73-keycard.js`：从帮助抽屉「再看 30 秒出动说明」打开的说明卡关闭后回焦打开按钮（任务开场自动弹出不回焦，保持原行为）。
- `76-mobile.js`：右摇杆升降意图加 15% 死区并线性重标定（满偏仍 ±1），横推转向不再带动高度漂移；拖动期间缓存底座矩形，pointermove 不再逐事件 `getBoundingClientRect`。

## 测试
- 新增 `tools/tests_pure/test_v6_g4_polish.py`（9 项，node vm 真实求值源码；其中 8 项在基线上失败、修复后通过）。
- `python -m pytest -q -p no:cacheprovider tools/tests_pure`：679 passed（基线 670）。
