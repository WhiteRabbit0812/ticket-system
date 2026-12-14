# Put the live site online from this computer (SPEC 15):
#   local MySQL -> build the React app -> Express on 127.0.0.1:3100 -> Cloudflare quick tunnel (public https URL).
# The site stays online while this window runs; Ctrl+C (or closing the window) takes it offline.
# Usage:  powershell -ExecutionPolicy Bypass -File scripts\live.ps1
# First time only: copy server\.env.example-style settings into server\.env.live and run `npm run live:init` in server\.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$server = Join-Path $root 'server'
$client = Join-Path $root 'client'
$logs = Join-Path $root '.live'
$envFile = Join-Path $server '.env.live'

if (-not (Test-Path $envFile)) {
  Write-Error "找不到 server\.env.live。請先照 README「上線（本機＋Cloudflare Tunnel）」一節建立。"
}
$portLine = Select-String -Path $envFile -Pattern '^PORT=(\d+)' | Select-Object -First 1
$port = if ($portLine) { $portLine.Matches[0].Groups[1].Value } else { '3100' }
$origin = "http://127.0.0.1:$port"

$cloudflared = (Get-Command cloudflared -ErrorAction SilentlyContinue).Source
if (-not $cloudflared) {
  $cloudflared = @("${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe", "$env:ProgramFiles\cloudflared\cloudflared.exe") |
    Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $cloudflared) { Write-Error '找不到 cloudflared。安裝：winget install --id Cloudflare.cloudflared -e' }

New-Item -ItemType Directory -Force $logs | Out-Null

Write-Host '1/4 啟動 MySQL…'
# Separate process: this script's ErrorActionPreference=Stop would turn mysqladmin's harmless stderr warning into an error.
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'mysql-local.ps1') start
if ($LASTEXITCODE) { Write-Error 'MySQL 沒有啟動（用 Docker 的話請先 docker compose up -d）' }

Write-Host '2/4 建置前端…'
& npm --prefix $client run build --silent | Out-Null
if ($LASTEXITCODE) { Write-Error '前端建置失敗：請在 client 資料夾執行 npm run build 查看錯誤' }

$serverProc = $null
$tunnelProc = $null
try {
  Write-Host "3/4 啟動伺服器（$origin，只接受本機連線）…"
  $node = (Get-Command node -ErrorAction Stop).Source
  $serverProc = Start-Process -FilePath $node -ArgumentList 'src/live.js' -WorkingDirectory $server -NoNewWindow -PassThru `
    -RedirectStandardOutput (Join-Path $logs 'server.log') -RedirectStandardError (Join-Path $logs 'server.err.log')
  $up = $false
  for ($i = 0; $i -lt 30 -and -not $up) {
    Start-Sleep -Seconds 1
    if ($serverProc.HasExited) { break }
    try { Invoke-WebRequest -UseBasicParsing "$origin/login" -TimeoutSec 2 | Out-Null; $up = $true } catch { }
  }
  if (-not $up) { Write-Error "伺服器沒有啟動，請看 .live\server.err.log" }

  Write-Host '4/4 建立 Cloudflare Tunnel…'
  $tunnelLog = Join-Path $logs 'tunnel.log'
  Remove-Item $tunnelLog -ErrorAction SilentlyContinue
  $tunnelProc = Start-Process -FilePath $cloudflared -ArgumentList 'tunnel', '--no-autoupdate', '--url', $origin -NoNewWindow -PassThru `
    -RedirectStandardOutput (Join-Path $logs 'tunnel.out.log') -RedirectStandardError $tunnelLog
  $url = $null
  for ($i = 0; $i -lt 60 -and -not $url) {
    Start-Sleep -Seconds 1
    if ($tunnelProc.HasExited) { break }
    $m = Select-String -Path $tunnelLog -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($m) { $url = $m.Matches[0].Value }
  }
  if (-not $url) { Write-Error '沒有取得 Tunnel 網址，請看 .live\tunnel.log' }
  [IO.File]::WriteAllText((Join-Path $logs 'url.txt'), $url)  # no BOM, unlike Set-Content -Encoding utf8 in PowerShell 5.1

  Write-Host ''
  Write-Host "網站已上線：$url" -ForegroundColor Green
  Write-Host '帳號密碼在 server\live-credentials.txt。這個網址每次重新啟動都會不同。'
  Write-Host '保持這個視窗開著網站才會在線上；按 Ctrl+C 下線。'
  while (-not $serverProc.HasExited -and -not $tunnelProc.HasExited) { Start-Sleep -Seconds 2 }
  if ($serverProc.HasExited) { Write-Warning '伺服器停止了，請看 .live\server.err.log' }
  if ($tunnelProc.HasExited) { Write-Warning 'Tunnel 中斷了，請看 .live\tunnel.log' }
}
finally {
  foreach ($p in @($tunnelProc, $serverProc)) {
    if ($p -and -not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
  }
  Write-Host '網站已下線。'
}
