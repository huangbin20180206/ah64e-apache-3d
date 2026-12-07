# 网页交付包与独立验包

工具为 tools/package_web.py，提供 create 与 verify 两个命令。它不构建、不提交源码，也不修改 dist 中的 HTML、JS、构建身份或诊断出口。

2026-12-07 产品升级的权威清单已增加到105项，必须显式传入
`--expected-tests 105`。使用本轮正式证据和新输出名，例如：

~~~powershell
uv run --with playwright python scratch/package_windows_ps.py create --evidence artifacts/product-upgrade/full-gate/evidence-RUN_ID.json --name apache-web-product-upgrade-2026-12-07 --output-dir releases --work-dir artifacts/product-upgrade/package-check --expected-tests 105 --gate-port 8677 --port 0
~~~

将 RUN_ID 替换为该次完整认证的实际编号。PowerShell适配的原因和内容见本文末尾；
旧版战役交付的104项记录及以下旧命令保留作历史参考。

先将本工具及本轮生产和测试变更提交，再运行权威完整门禁。只有本轮正式 evidence 显示 certification_valid=true、104 项全部 PASS、干净源码和运行后一致性检查通过，才执行以下命令。子集、覆盖清单、旧 HEAD、变化后的源码或 dist 均会被拒绝。

~~~powershell
py -3 tools/package_web.py create --evidence artifacts/delivery-campaign/full-gate/evidence-RUN_ID.json --name apache-web-campaign-2026-12-07 --output-dir releases --work-dir artifacts/delivery-campaign/package-check --gate-port 8674 --port 0
~~~

其中 evidence 路径必须替换为真实正式门禁 JSON；输出名和目录可自选。--gate-port 填本轮正式门禁服务端口；--port 0 自动分配另一个空闲端口，也可显式指定未占用端口。工具只绑定 127.0.0.1，不关闭任何其它服务。已有 ZIP、校验文件或验包目录不会被覆盖；失败现场保留，重跑请选择新目录和新输出名。

生成内容包括 ZIP、ZIP 的 .zip.sha256、覆盖 ZIP 所有成员的 .files.sha256，以及验包目录中的 package-verification.json、smoke-result.json、smoke-observed.json、smoke.log、主菜单和实际飞行截图。ZIP 内 PACKAGE-MANIFEST.json 列出其它成员的 SHA256；外部 .files.sha256 和报告额外覆盖清单本身，避免清单自引用。只有完整验包通过才输出最终校验侧文件和 PASS 报告。

包内保留 dist 产品文件，排除仅用于语法检查的 app-check.mjs；另附署名、许可、标准库本地服务脚本和启动说明。index.html 及其中 JS 与门禁构建逐字节一致。当前产品沿用内置 window.__dbg 诊断出口，工具不声称发布包已关闭诊断功能。

对同一正式版本重新独立验包：

~~~powershell
py -3 tools/package_web.py verify --evidence artifacts/delivery-campaign/full-gate/evidence-RUN_ID.json --archive releases/apache-web-campaign-2026-12-07.zip --work-dir artifacts/delivery-campaign/package-recheck --gate-port 8674 --port 0
~~~

验包先检查 ZIP CRC、全部成员 SHA、独立解压结果和当前正式受测产品是否完全一致，再从独立 HTTP 服务逐文件读回哈希。精简浏览器 smoke 使用仓库统一护具，核对默认无参数主菜单和新档仅开放 1-1；随后仅为场景准备依次记录 1-1、1-2、1-3、1-4 四个训练关完成存档，并检查 2-1 已解锁及地图按钮可用。实际点击实战关卡、可见的跳过按钮和发动机按钮，以真实 T 起飞、G 开火及释放、真实巡航按钮验证积分位移并截图。启动旋翼前后检查发动机状态，避免切换按钮反向关停。页面异常、console.error、HTTP 404/其它错误、资源请求失败均使验包失败。最后重新核对 HEAD、源码、清单、dist、证据和 ZIP，防止验证期间被替换。

运行依赖 Python 3、Git、PowerShell、已安装的 Playwright Chromium 及当前仓库浏览器测试依赖。PowerShell 用于完全复现正式门禁现有的 dist 遍历顺序。verify 需要保留同一提交的源码、dist 和对应正式证据，不能作为脱离受测源码的离线认证。104 是本轮默认清单数；以后权威清单正式增加时显式传 --expected-tests，实际摘要和完整测试集合仍须逐一一致。

## 同时安装 PowerShell 5.1 与 7 的环境

2026-12-07 的正式门禁运行于 Windows PowerShell 5.1。当前验包工具优先查找
`pwsh`，而 PowerShell 7 对带下划线等文件名的遍历顺序与 5.1 不同；即使
120 个构建文件逐字节相同，拼接后的 dist 指纹也会不同。因此重现该次
认证必须使用同一 shell；先核对逐文件哈希，不能改 evidence 或忽略指纹检查。

可将以下内容保存到忽略目录 `scratch/package_windows_ps.py`，再用原命令的
Python 依赖运行它并传入相同 create/verify 参数。适配只调整子进程环境，
继续执行原始 tools/package_web.py 的全部检查：

~~~python
import os
import runpy
import shutil
import sys
from pathlib import Path

os.environ['PATH'] = os.pathsep.join(
    p for p in os.environ['PATH'].split(os.pathsep)
    if p and not (Path(p) / 'pwsh.exe').is_file()
)
os.environ.pop('PSModulePath', None)
assert shutil.which('pwsh') is None and shutil.which('powershell')
sys.argv = ['tools/package_web.py', *sys.argv[1:]]
runpy.run_path('tools/package_web.py', run_name='__main__')
~~~

清理继承的 PSModulePath 是为避免 PowerShell 7 的模块路径遮住 5.1 的
Get-FileHash 等内置模块。正式复验还须保留证据对应的原代码 HEAD；
交付后的报告提交不是该次受测产品 HEAD。
