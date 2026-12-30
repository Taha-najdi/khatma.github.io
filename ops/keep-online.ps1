# ---------------------------------------------------------------------------
# KHATMA always-on watchdog
#
# Keeps two things alive on this PC:
#   1. the production server on http://127.0.0.1:9347  (dist/ + local API)
#   2. the fixed srv.us tunnel that publishes it at the permanent URL
#      https://pqjaw6shz6a4vfjjsd6wzinil4.srv.us
#
# The srv.us hostname is derived from the SSH key in this folder (srvus_key),
# so every reconnect gets the SAME public URL. Do not replace that key.
# Runs forever, single instance. Started by start-khatma.vbs / Task Scheduler.
#
# Note: port 9347 is used instead of the default 8787 because another app on
# this PC (rigbuilder-api) also listens on 8787; the public URL is unaffected.
# ---------------------------------------------------------------------------
$ErrorActionPreference = 'SilentlyContinue'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { }

$Ops          = $PSScriptRoot
$Root         = Split-Path -Parent $Ops
$Key          = Join-Path $Ops 'srvus_key'
$KnownHosts   = Join-Path $Ops 'known_hosts'
$LogDir       = Join-Path $env:TEMP 'opencode'
$ServerLog    = Join-Path $LogDir 'khatma-server.log'
$TunnelOut    = Join-Path $LogDir 'khatma-tunnel.out.log'
$TunnelErr    = Join-Path $LogDir 'khatma-tunnel.err.log'
$WatchLog     = Join-Path $LogDir 'khatma-watchdog.log'
$PublicUrl    = 'https://pqjaw6shz6a4vfjjsd6wzinil4.srv.us'
$LocalHealth  = 'http://127.0.0.1:9347/api/health'
$PublicHealth = $PublicUrl + '/api/health'
$Port         = 9347
$Ssh          = 'C:\Windows\System32\OpenSSH\ssh.exe'
if (-not (Test-Path $Ssh)) { $Ssh = 'ssh.exe' }
$Curl         = 'C:\Windows\System32\curl.exe'
if (-not (Test-Path $Curl)) { $Curl = 'curl.exe' }

if (-not (Test-Path $LogDir)) { New-Item -ItemType Directory -Path $LogDir -Force | Out-Null }

function Write-WatchLog([string]$msg) {
  $line = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ') + '  ' + $msg
  Add-Content -Path $WatchLog -Value $line -Encoding UTF8
  if ((Test-Path $WatchLog) -and ((Get-Item $WatchLog).Length -gt 2097152)) {
    $tail = Get-Content $WatchLog -Tail 400 -Encoding UTF8
    Set-Content -Path $WatchLog -Value $tail -Encoding UTF8
  }
}

# Single instance: a second watchdog (e.g. from Task Scheduler) exits right away.
$createdNew = $false
$mutex = New-Object System.Threading.Mutex($true, 'Local\KhatmaWatchdog', [ref]$createdNew)
if (-not $createdNew) { exit 0 }

function Test-Url([string]$url, [int]$timeoutSec) {
  try {
    $out = & $Curl -s -o NUL -w '%{http_code}' --max-time $timeoutSec $url 2>$null
    $code = ($out | Out-String).Trim()
    if (($LASTEXITCODE -eq 0) -and ($code -eq '200')) { return $true }
  } catch { }
  return $false
}

function Test-LocalHealth {
  if (Test-Url $LocalHealth 6) { return $true }
  Start-Sleep -Seconds 2
  return (Test-Url $LocalHealth 6)
}

function Test-PublicHealth {
  if (Test-Url $PublicHealth 25) { return $true }
  Start-Sleep -Seconds 3
  return (Test-Url $PublicHealth 25)
}

function Get-PortOwner {
  $c = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($c) { return [int]$c.OwningProcess }
  return 0
}

function Start-KhatmaServer {
  $env:PORT = [string]$Port
  $env:NODE_ENV = 'production'
  $cmd = '/c npm start >> "' + $ServerLog + '" 2>&1'
  Start-Process -FilePath 'cmd.exe' -ArgumentList $cmd -WorkingDirectory $Root -WindowStyle Hidden | Out-Null
  Write-WatchLog 'server: launching npm start'
}

function Get-TunnelProcesses {
  $res = @()
  $all = Get-CimInstance Win32_Process -Filter "Name='ssh.exe'"
  foreach ($p in $all) {
    if ($p.CommandLine -and ($p.CommandLine -match 'srv\.us') -and ($p.CommandLine -match 'khatma:80:localhost:')) {
      $res += $p
    }
  }
  return $res
}

function Stop-Tunnel {
  foreach ($p in (Get-TunnelProcesses)) {
    Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
  }
}

function Start-Tunnel {
  Stop-Tunnel
  Start-Sleep -Milliseconds 500
  $sshArgs = @(
    '-T',
    '-i', $Key,
    '-o', 'IdentitiesOnly=yes',
    '-o', 'BatchMode=yes',
    '-o', 'StrictHostKeyChecking=no',
    '-o', ('UserKnownHostsFile=' + $KnownHosts),
    '-o', 'ServerAliveInterval=20',
    '-o', 'ServerAliveCountMax=3',
    '-o', 'ConnectTimeout=15',
    '-R', 'khatma:80:localhost:9347',
    'srv.us'
  )
  Start-Process -FilePath $Ssh -ArgumentList $sshArgs -RedirectStandardOutput $TunnelOut -RedirectStandardError $TunnelErr -WindowStyle Hidden | Out-Null
  Write-WatchLog 'tunnel: launching ssh srv.us'
}

function Restart-KhatmaServer {
  $owner = Get-PortOwner
  if ($owner -gt 0) {
    $proc = Get-Process -Id $owner -ErrorAction SilentlyContinue
    if ($proc -and $proc.ProcessName -eq 'node') {
      Write-WatchLog ('server: not responding, stopping node pid ' + $owner)
      Stop-Process -Id $owner -Force -ErrorAction SilentlyContinue
      Start-Sleep -Seconds 1
    }
  }
  if ((Get-PortOwner) -eq 0) { Start-KhatmaServer }
}

Write-WatchLog 'watchdog: started'
$publicFails = 0
$lastPublicCheck = [datetime]::MinValue
$wasPublicHealthy = $false
$lastServerOk = $false
$firstLoop = $true

while ($true) {
  # ── 1. local server ────────────────────────────────────────────────────────
  if (Test-LocalHealth) {
    if (-not $lastServerOk) { Write-WatchLog ('server: healthy on port ' + $Port) }
    $lastServerOk = $true
  } else {
    Write-WatchLog 'server: health check failed, restarting'
    Restart-KhatmaServer
    $lastServerOk = $false
    $firstLoop = $false
    Start-Sleep -Seconds 4
    continue
  }

  # ── 2. tunnel process ──────────────────────────────────────────────────────
  $tunnels = @(Get-TunnelProcesses)
  if ($tunnels.Count -eq 0) {
    Start-Tunnel
    $publicFails = 0
    $wasPublicHealthy = $false
    $lastPublicCheck = (Get-Date).AddSeconds(25)
    Start-Sleep -Seconds 6
    continue
  }

  # ── 3. public URL health (every ~45 s) ─────────────────────────────────────
  if (((Get-Date) -ge $lastPublicCheck) -and (-not $firstLoop)) {
    $lastPublicCheck = (Get-Date).AddSeconds(45)
    if (Test-PublicHealth) {
      if (-not $wasPublicHealthy) { Write-WatchLog 'public: URL is reachable' }
      $wasPublicHealthy = $true
      $publicFails = 0
    } else {
      $publicFails++
      Write-WatchLog ('public: health check failed (' + $publicFails + '/2)')
      if ($publicFails -ge 2) {
        Write-WatchLog 'public: restarting tunnel'
        Start-Tunnel
        $publicFails = 0
        $wasPublicHealthy = $false
        $lastPublicCheck = (Get-Date).AddSeconds(25)
        Start-Sleep -Seconds 6
        continue
      }
    }
  }
  $firstLoop = $false

  Start-Sleep -Seconds 10
}
