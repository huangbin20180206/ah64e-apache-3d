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
      # 从 pwsh 7 拉起 Windows PowerShell 5.1 时清理 PS7 模块路径，避免 Get-FileHash 加载失败
      $env:PSModulePath = (($env:PSModulePath -split ';') | Where-Object {
        $_ -and ($_ -notlike '*\PowerShell\7*') -and ($_ -notlike '*\Program Files\PowerShell\Modules*')
      }) -join ';'
    }
    $env:GATE_EXPECT_SHA = $head
    $env:APACHE_TEST_ONLY = ($selected -join ',')
    if ($Port -gt 0) { $env:APACHE_TEST_PORT = "$Port" }
    elseif (-not $env:APACHE_TEST_PORT) { $env:APACHE_TEST_PORT = '8653' }

    Write-Host "===== CORE SMOKE ($($selected.Count) browser tests + pure suite) ====="
    Write-Host "tests: $env:APACHE_TEST_ONLY"
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $scriptDir 'run_tests.ps1')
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
