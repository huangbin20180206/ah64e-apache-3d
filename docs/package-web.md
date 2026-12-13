# 网页交付包与独立验包

工具为 tools/package_web.py，提供 create 与 verify。它不构建、不提交源码，也不修改 dist 中的 HTML、JS、构建身份或诊断出口。

先提交本轮生产代码、工具和测试，再以 Windows PowerShell 5.1 运行 tools/run_tests.ps1 完整门禁。完整清单的当前数量为105；验包默认从 tools/tests/test-manifest.json 读取数量，仍逐一验证测试集合、名称唯一性、状态及退出码。可用 --expected-tests 105 明确锁定预期数量，与当前清单不符会直接失败。

正式 evidence 必须同时满足 certification_valid=true、subset_only=false、全部测试PASS、gate_exit_code=0、dirty_before=false及post_consistency_ok=true。子集、覆盖清单、旧HEAD、变化后的源码或dist均会被拒绝。

~~~powershell
uv run --with playwright==1.62.0 python tools/package_web.py create --evidence artifacts/product-upgrade/full-gate-r4/evidence-RUN_ID.json --name apache-web-product-upgrade-2026-12-07-r4 --output-dir releases --work-dir artifacts/product-upgrade/package-check-r4 --gate-port 8677 --port 0
~~~

RUN_ID 替换为该次完整认证的真实编号。输出名和目录可自选；已有 ZIP、校验文件或验包目录不会被覆盖，失败现场保留，重跑使用新名称和目录。--gate-port 填正式门禁端口；--port 0 自动分配另一个空闲端口。工具只绑定127.0.0.1，不关闭其它服务。

create 会生成 ZIP 并自动完成独立验包。全部通过后输出 .zip.sha256、覆盖所有ZIP成员的 .files.sha256，以及验包目录中的 package-verification.json、smoke-result.json、smoke-observed.json、smoke.log和菜单、实际飞行截图。ZIP 内 PACKAGE-MANIFEST.json 列出其它成员SHA256；外部清单额外覆盖该清单本身，避免自引用。

包内保留dist产品文件，排除仅用于语法检查的app-check.mjs；另附署名、许可、标准库本地服务脚本和启动说明。index.html及内联JS与门禁构建逐字节一致。当前产品保留 window.__dbg 诊断出口。

对同一版本再次独立验包：

~~~powershell
uv run --with playwright==1.62.0 python tools/package_web.py verify --evidence artifacts/product-upgrade/full-gate-r4/evidence-RUN_ID.json --archive releases/apache-web-product-upgrade-2026-12-07-r4.zip --work-dir artifacts/product-upgrade/package-recheck-r4 --gate-port 8677 --port 0
~~~

验包先检查ZIP CRC、每个成员SHA、独立解压结果与当前正式受测产品完全一致，再从独立HTTP服务逐文件读回哈希。浏览器smoke通过统一护具验证无参数默认菜单、新档仅解锁1-1；准备四个训练关存档后，仅定位地图任务按钮验证2-1解锁。随后真实选关、跳过过场、启动旋翼、T起飞、G开火及释放、点击巡航验证积分位移并截图。页面异常、console.error、HTTP错误、资源请求失败均使验包失败。结束时重新核对HEAD、源码、清单、dist、正式证据和ZIP。

运行依赖Python 3、Git、PowerShell、已安装的Playwright Chromium与仓库浏览器测试依赖。Windows自动优先选择powershell（与正式门禁5.1一致），缺失时回退pwsh；非Windows优先pwsh，再回退powershell。dist指纹沿用正式门禁实际Get-ChildItem顺序，不能改排序、修改evidence或绕过指纹校验。

Windows选择powershell时，仅在该指纹子进程环境中移除继承的PSModulePath，避免PowerShell 7模块遮住5.1内置模块；父进程PATH和模块路径保持原状。无需scratch包装器。

verify必须保留同一受测提交的源码、dist与正式证据。源码、工具、dist、assets及CREDITS.md须干净，源码与dist指纹均须匹配正式门禁。验包结束前不要创建新提交，报告提交放在验包后，并明确区分受测产品SHA与报告提交SHA。
