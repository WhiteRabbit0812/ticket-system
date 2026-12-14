# Start / stop / check a local MySQL 8 without Docker (SPEC 2: "沒有 Docker 時可本機安裝").
# Expects the layout created during setup:
#   binaries: %LOCALAPPDATA%\Programs\MySQL84-extract\PFiles64\MySQL\MySQL Server 8.4
#   config  : %LOCALAPPDATA%\ticket-system-mysql\my.ini   (bind-address=127.0.0.1, port 3306)
# Usage:  powershell -ExecutionPolicy Bypass -File scripts\mysql-local.ps1 start|stop|status
param([ValidateSet('start', 'stop', 'status')][string]$Action = 'status')

$base = Join-Path $env:LOCALAPPDATA 'Programs\MySQL84-extract\PFiles64\MySQL\MySQL Server 8.4'
$ini = Join-Path $env:LOCALAPPDATA 'ticket-system-mysql\my.ini'
$mysqld = Join-Path $base 'bin\mysqld.exe'
$mysqladmin = Join-Path $base 'bin\mysqladmin.exe'

if (-not (Test-Path $mysqld)) { Write-Error "MySQL not found at $base"; exit 1 }

function Test-MySqlUp {
  & $mysqladmin --host=127.0.0.1 --port=3306 -uticket_app -pticket_app_pw --connect-timeout=3 ping 2>$null | Out-Null
  return $LASTEXITCODE -eq 0
}

switch ($Action) {
  'start' {
    if (Test-MySqlUp) { 'MySQL is already running.'; break }
    Start-Process -FilePath $mysqld -ArgumentList "--defaults-file=`"$ini`"" -WindowStyle Hidden
    for ($i = 0; $i -lt 30; $i++) {
      if (Test-MySqlUp) { 'MySQL started on 127.0.0.1:3306.'; exit 0 }
      Start-Sleep -Seconds 1
    }
    Write-Error 'MySQL did not start; see %LOCALAPPDATA%\ticket-system-mysql\mysqld.err'
    exit 1
  }
  'stop' {
    $p = Get-Process mysqld -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $mysqld }
    if ($p) { $p | Stop-Process; 'MySQL stopped.' } else { 'MySQL is not running.' }
  }
  'status' {
    if (Test-MySqlUp) { 'MySQL is running on 127.0.0.1:3306.' } else { 'MySQL is not running.' }
  }
}
