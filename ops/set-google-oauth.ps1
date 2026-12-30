# ---------------------------------------------------------------------------
# Enables "Continue with Google" on the always-on KHATMA server.
#
# Usage (interactive, secret is hidden while typing):
#   ops\set-google-oauth.cmd
# or (non-interactive):
#   powershell -NoProfile -ExecutionPolicy Bypass -File ops\set-google-oauth.ps1 -ClientId "..." -ClientSecret "..."
#
# Writes GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, APP_URL and GOOGLE_REDIRECT_URI
# to <project>\.env, restarts the local server (the tunnel / public URL is not
# touched), and verifies that the public server reports Google as enabled.
# ---------------------------------------------------------------------------
param(
  [string]$ClientId = '',
  [string]$ClientSecret = ''
)
$ErrorActionPreference = 'Stop'
$Root       = Split-Path -Parent $PSScriptRoot
$EnvFile    = Join-Path $Root '.env'
$PublicUrl  = 'https://pqjaw6shz6a4vfjjsd6wzinil4.srv.us'
$Redirect   = $PublicUrl + '/api/auth/google/callback'
$Port       = 9347

if (-not $ClientId) {
  $ClientId = (Read-Host 'Google OAuth Client ID').Trim()
}
if (-not $ClientSecret) {
  $sec = Read-Host 'Google OAuth Client Secret' -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  try { $ClientSecret = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr).Trim() }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}
$ClientId = ($ClientId -replace '[\r\n]', '').Trim()
$ClientSecret = ($ClientSecret -replace '[\r\n]', '').Trim()

if (-not $ClientId -or -not $ClientSecret) {
  Write-Host 'Both the Client ID and the Client Secret are required.' -ForegroundColor Red
  exit 1
}
if ($ClientId -notmatch '\.apps\.googleusercontent\.com$') {
  Write-Host 'Warning: Google Client IDs usually end with .apps.googleusercontent.com' -ForegroundColor Yellow
}

# Update .env, keeping any unrelated lines and replacing these four keys.
$kept = @()
if (Test-Path $EnvFile) {
  $kept = @(Get-Content $EnvFile -Encoding UTF8 | Where-Object {
    $_ -notmatch '^\s*(GOOGLE_CLIENT_ID|GOOGLE_CLIENT_SECRET|APP_URL|GOOGLE_REDIRECT_URI)\s*='
  })
}
$newLines = @(
  ('GOOGLE_CLIENT_ID=' + $ClientId),
  ('GOOGLE_CLIENT_SECRET=' + $ClientSecret),
  ('APP_URL=' + $PublicUrl),
  ('GOOGLE_REDIRECT_URI=' + $Redirect)
)
$content = (@($kept) + $newLines) -join "`r`n"
$content += "`r`n"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($EnvFile, $content, $utf8NoBom)
Write-Host ('Saved Google OAuth settings to ' + $EnvFile)

# Make sure the watchdog is running so it relaunches the server.
$watchdog = Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -match '-File' -and $_.CommandLine -match 'keep-online\.ps1' }
if (-not $watchdog) {
  Start-Process -FilePath 'wscript.exe' -ArgumentList ('"' + (Join-Path $PSScriptRoot 'start-khatma.vbs') + '"')
  Start-Sleep -Seconds 4
}

# Restart only the local Node server; the tunnel and public URL stay untouched.
$conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($conn) {
  $proc = Get-Process -Id $conn.OwningProcess -ErrorAction SilentlyContinue
  if ($proc -and $proc.ProcessName -eq 'node') {
    Write-Host ('Restarting the KHATMA server (node pid ' + $proc.Id + ') ...')
    Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
  }
} else {
  Write-Host 'Server was not running; the watchdog will start it ...'
}

$enabled = $false
for ($i = 1; $i -le 15; $i++) {
  Start-Sleep -Seconds 3
  $local = ''
  try { $local = (& curl.exe -s --max-time 5 ('http://127.0.0.1:' + $Port + '/api/auth/providers')) -join '' } catch { }
  if ($local -match '"google"\s*:\s*true') { $enabled = $true; break }
}
if (-not $enabled) {
  Write-Host 'The local server did not report Google as enabled yet. Check the watchdog/server logs in %TEMP%\opencode.' -ForegroundColor Red
  exit 1
}

$public = ''
for ($i = 1; $i -le 6; $i++) {
  try { $public = (& curl.exe -s --max-time 20 ($PublicUrl + '/api/auth/providers')) -join '' } catch { }
  if ($public -match '"google"\s*:\s*true') { break }
  Start-Sleep -Seconds 3
}

Write-Host ''
Write-Host 'Google sign-in is enabled on the server.' -ForegroundColor Green
Write-Host ('  Local  /api/auth/providers -> ' + $local)
Write-Host ('  Public /api/auth/providers -> ' + $public)
Write-Host ('  Public URL: ' + $PublicUrl)
Write-Host ''
Write-Host 'Make sure this exact Authorized redirect URI is saved on the OAuth client in Google Cloud Console:'
Write-Host ('  ' + $Redirect)
