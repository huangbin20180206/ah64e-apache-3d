# tools/run_smoke.ps1 — 日常开发快速核心冒烟入口（构建 + 静态检查 + 纯单测 + 10 项核心浏览器链路）
param(
  [string]$Tests = '',
  [string]$ExtraTests = '',
  [int]$Port = 0
)

$ErrorActionPreference = 'Stop'
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $scriptDir
Push-Location $root

try {
  $defaultSmoke = @(
    'test_ci_smoke',
    'test_entry_consistency',
    'test_weapons_air',
    'test_weapons_range',
    'test_mission',
    'test_mobile_mission',
    'test_mobile_drive',
    'test_audio',
    'test_gameplay_integrity',
    'test_hud_recovery'
  )

  $selected = if ($Tests.Trim()) {
    @($Tests.Split(',') | ForEach-Object { $_.Trim() } | Where-Object { $_ })
  } else {
    $defaultSmoke
  }
  if ($ExtraTests.Trim()) {
    $selected += @($ExtraTests.Split(',') | ForEach-Object { $_.Trim() } | Where-Object { $_ })
  }
  $selected = @($selected | Select-Object -Unique)

  $head = (git rev-parse HEAD).Trim()
  if ($LASTEXITCODE -ne 0 -or $head.Length -ne 40) {
    throw '获取 git HEAD SHA 失败'
  }

  $prevExpect = $env:GATE_EXPECT_SHA
  $prevOnly = $env:APACHE_TEST_ONLY
  $prevPort = $env:APACHE_TEST_PORT
  $prevModPath = $env:PSModulePath
  try {
    if ($PSVersionTable.PSVersion.Major -lt 6 -and $env:PSModulePath) {
      # Windows PowerShell 5.1 不能混载 PowerShell 7 的模块；Codex 运行时会把
      # 这些路径注入父进程，必须在拉起门禁子进程前移除，否则 Get-FileHash 可能
      # 被错误模块遮蔽，造成“测试通过但一致性哈希全是空值”的污染输出。
      $env:PSModulePath = (($env:PSModulePath -split ';') | Where-Object {
        $_ -and ($_ -notlike '*\PowerShell\7*') -and
          ($_ -notlike '*\Program Files\PowerShell\Modules*') -and
          ($_ -notlike '*codex-runtimes*\dependencies\native\powershell*')
      }) -join ';'
    }
    $env:GATE_EXPECT_SHA = $head
    $env:APACHE_TEST_ONLY = ($selected -join ',')
    if ($Port -gt 0) { $env:APACHE_TEST_PORT = "$Port" }
    elseif (-not $env:APACHE_TEST_PORT) { $env:APACHE_TEST_PORT = '8653' }

    Write-Host "===== CORE SMOKE ($($selected.Count) browser tests + pure suite) ====="
    Write-Host "tests: $env:APACHE_TEST_ONLY"
    # 不再依赖 PATH 中名为 powershell 的可执行文件：该名字在 Codex/PowerShell
    # 嵌套环境里可能解析到不同宿主。固定使用当前宿主同族的绝对路径，保证
    # run_tests 的 Get-FileHash、模块加载和 dist-tree 指纹逻辑一致。
    $childShell = if ($PSVersionTable.PSEdition -eq 'Core') {
      Join-Path $PSHOME 'pwsh.exe'
    } else {
      Join-Path $PSHOME 'powershell.exe'
    }
    if (-not (Test-Path $childShell)) {
      $childName = if ($PSVersionTable.PSEdition -eq 'Core') { 'pwsh' } else { 'powershell' }
      $childShell = (Get-Command $childName -ErrorAction Stop).Source
    }
    & $childShell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $scriptDir 'run_tests.ps1')
    exit $LASTEXITCODE
  } finally {
    $env:GATE_EXPECT_SHA = $prevExpect
    $env:APACHE_TEST_ONLY = $prevOnly
    $env:APACHE_TEST_PORT = $prevPort
    $env:PSModulePath = $prevModPath
  }
} finally {
  Pop-Location
}
