# 产品体验改进 r10：短屏首任务与暂停触控

日期：2026-12-08。当前候选五尺寸30场景局部视觉通过，有限四场景性能样本校验通过；未提交、推送、打包或运行全量门禁，尚未完成同版本完整认证、独立验包、实体设备与用户签收。

## 总体路线与本轮价值

产品路线继续按任务闭环、触控与信息层级、真实运行效率、视觉一致性与交付四层推进。本轮让320×568与667×375零滚动首屏直接露出可执行1-1任务，并让触屏暂停具备真实44px目标；实测同时发现并修复横屏引导与左摇杆相交。

- `src/styles/product.css`：短屏任务列表先于预览，压缩非交互间距，保留字体、全文和触控目标。存档状态持续显示，四项动作渐进展开；桌面动作常显。主动预览标题增加12px滚动留白，原top>=0条件不变。
- `src/app/70-play.js`：提供真实“存档管理”按钮及aria-controls/aria-expanded；地图重建保留展开状态与焦点，不新增常驻帧循环或全局尺寸监听，不改变存档结构。
- 触屏暂停44×44，桌面30×30；保留相邻控件和HUD避让。横屏引导调整信息区位置/布局，保留全文、内部滚读及摇杆尺寸。
- `tools/tests/product_workspace_visuals.py`：在任何展开/滚动前保存首卡、各地图区块几何与截图；补真实辅助路径、桌面同页尺寸切换、旧30px外暂停触摸及失败诊断。每视口独立空存储context仅导航一次，移除专项冗余reload；共享load_fresh不变。全部错误仍判FAIL，原有视觉阈值未放宽。40点运动采样属于既有r9运动专项，本轮未运行该专项，不计入30场景视觉覆盖。

## 构建、身份与回收

最终构建原件：`artifacts/product-upgrade/r10-build-20261208-180710-786.log`。拓扑契约通过；template267、代码引用237、死引用0；373顶层声明无重名；66静态资源引用在dist全覆盖。

| 身份 | 值 |
| --- | --- |
| HEAD | `36848528fd524e31e25e04a8d7f4aae13b077713` |
| 工作树 | dirty，包含未提交的r10及已有其他改动；本轮保留已有修改 |
| JS bundle SHA256 | `25e3d843acb2e4cdfb1898da5a629d13847a7cbfad585ea9a4bae5e582396af0` |
| dist/index SHA256 | `cda1e44cb8f52092ab562b6631229377bbd72a4df56e9110ff279ee730192aba` |

视觉与性能各自相邻`-runner/identity.json`均为PASS：实际子命令/runner退出0、源码/dist/HEAD/dirty与HTTP前后一致、consistency全true。全部受管Windows Job回收成功，after.active=0；独占HTTP服务关闭、主服务线程停止。性能rawSha256与rawFinalSha256均为`46dc4009791ba55b74dc7d596d44314d07b25de4cb4b26945503c9068a1cb6d1`。这证明本轮运行绑定的快照与清理，不证明构建可重现或所有外部资产完整哈希。

定向纯测采用此前主代理记录：三个文件26 passed，此后生产代码仅调整CSS，视觉探针另有更新；原始纯测日志未留存，不将该记录升级为本次独立复验。确切命令为：

```powershell
py -3 -X utf8 -m pytest -q tools/tests_pure/test_product_workspace.py tools/tests_pure/test_product_final_review.py tools/tests_pure/test_product_session.py
```

## 最终局部视觉

原件目录：`artifacts/product-upgrade/r10-targeted-20261208-180716-090/`；`geometry.json`为PASS、30场景、errors=[]、errorEvents=[]。尺寸为320×568、667×375、1280×800、390×844、844×390，各含菜单、地图、简报、飞行、暂停、结果。五个context导航前origins为空，均为singleFreshNavigation=true、documentNavigationCount=1。

| 路径 | 真实结果 |
| --- | --- |
| 320×568首次地图 | scrollTop=0，1-1 bottom=516.375px，余量51.625px；可出击、完整可见及中心/四边命中 |
| 667×375首次地图 | scrollTop=0，1-1 bottom=363.78125px，余量11.21875px；同口径通过 |
| 存档管理 | 两短屏按钮高44px，默认false、动作隐藏、状态可见；真实展开/收起同步ARIA；rookie→standard重建保留展开及焦点 |
| 辅助入口 | 四动作均滚动可达、真实命中；导出/导入实际打开关闭，演练/重置只命中而不触发；真实搜索、状态/末章筛选、清空/恢复全部章节 |
| 主动预览 | 标题获焦且进入视口，top=11.5625px / 12.46875px；辅助路径前后存档原文和导出JSON相等，恢复原焦点/滚动再实际出击 |
| 桌面同页resize | 导出获焦后缩至667×375仍fine pointer，管理出现、动作隐藏、aria=false；一次真实Tab落到可见且可操作lm-dchip；恢复1280×800、常显动作及原焦点/滚动，存档不变 |
| 暂停 | 四触屏44×44、桌面30×30；中心/边缘和邻键/HUD避让通过；旧中央30px外新增区域真实暂停恢复，paused/dialog/aria-expanded同步 |
| 横屏引导 | 667飞行引导bottom200、摇杆top223；844简报213.78125、飞行215、摇杆top238。667简报截图时引导未显示，几何只断言可见元素；该帧不单独证明引导显示时避让 |

负责人实际查看五张联系表覆盖30场景，记录于`scratch/r10-visual-review.md`；没有逐张独立打开30张PNG，也不是用户签收。`contact-sheets.json`记录30张原PNG、五张联系表及SHA；绑定geometry SHA256为`801f61dc8d9f5e43108ae44eb8ac436e6ed8b9e12e742a52548f7eaf30510b9a`。

## 有限运行效率现状

原件：`artifacts/product-upgrade/r10-local-perf-20261208-180955-589/performance.json`及相邻runner身份。固定1280×800、quality1、Chromium145.0.7632.6、RTX4060 Laptop/ANGLE D3D11；每场1600ms稳态后1800ms真实rAF/composer采样，诊断step不参与。四样本visible、focused=true。

| 场景 | rAF P50/P95/P99 ms | composer间隔 P50/P95/P99 ms | rAF/render计数 | 实际负载 |
| --- | --- | --- | --- | --- |
| menu | 16.7 / 16.8 / 116.7 | 33.7 / 70.9 / 149.1 | 85 / 41 | 菜单、pad、ground、fpv=false |
| hover | 16.7 / 16.8 / 250.0 | 16.4 / 18.5 / 209.6 | 49 / 49 | 1-2、desert、active/hover、fpv=false |
| whitehot | 16.7 / 16.7 / 16.7 | 16.7 / 18.6 / 19.4 | 108 / 108 | 1-2、desert、6热目标、fpv=true |
| city | 16.7 / 16.7 / 16.8 | 16.6 / 21.3 / 22.3 | 110 / 110 | 3-3、grass、town=true、fpv=false |

分位数保留一位小数，原始时刻与统计未重写。city不是“城市地形/座舱”样本；menu与hover存在116.7ms/250ms的rAF P99，须继续诊断长帧。样本有效不等于提速或稳定FPS，rAF/composer间隔也不等于GPU帧耗时。cleanupRepeat unchanged=true、observerCleanup disconnected=true。

性能pageerrors=[]仅覆盖既有pageerror监听，不能推导console、requestfailed或所有资产零错误。单版本同页顺序、程序准备和短时稳态采样受缓存及负载影响，不覆盖首次可信音频手势、完整冷启动、实体设备、持续性能或全部堆分配/GC。

## 保留失败与后续边界

所有轮次均使用新目录，失败证据未覆盖、过滤或改写。下表目录均位于`artifacts/product-upgrade/`：

| 轮次目录 | 保留结论 |
| --- | --- |
| r10-targeted-20261208-173832-339 | 320首卡bottom599.375，超31.375px，FAIL |
| r10-targeted-20261208-174350-899 | 320首卡通过，主动预览标题等待超时；3条纹理blob错误，FAIL |
| r10-targeted-20261208-174857-529 | 只补诊断：标题获焦但top=-0.4375且30s不变；3条纹理错误均在旧load-fresh首次导航/重载阶段，FAIL |
| r10-targeted-20261208-175342-624 | 320六场景通过，667首卡bottom393.78125超18.78125px，FAIL |
| r10-targeted-20261208-175939-715 | 667首卡仍超约2.78px，FAIL |
| r10-targeted-20261208-180234-823 | 两首卡通过，667引导侵左摇杆5.78125px；errors=[]仍FAIL |
| r10-targeted-20261208-180716-090 | 修正产品布局后30场景PASS，原阈值保留 |

独立终审已完成，见`scratch/r10-evidence-review.md`第五轮。本轮局部规格符合，当前生产、探针和有限runner审查范围未发现明确P1/P2；终审已独立重算30张PNG、五张联系表和geometry哈希，并核对源码/产物身份、原始性能记录和进程回收。该结论仅适用于本轮局部范围，整体升级与完整交付仍未完成。

后续保留短屏暂停/结果滚读发现性、390×844和844×390地图首任务路径、长帧诊断及飞行视野/信息密度实测。本轮仅320与667验证零滚动首卡；五尺寸局部通过不覆盖所有关卡/消息组合、安全区、实体设备或所有浏览器。完整认证继续等待用户指令，独立ZIP验包和远端交付尚未完成。
