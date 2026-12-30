param(
  [string]$Version = '',
  [string]$NodeVersion = '',
  [string]$WorkDir = '',
  [string]$NsisDir = ''
)

# بناء مثبّت Controle GSM (EXE) + نسخة محمولة (ZIP) داخل مجلد dist\
# المتطلبات: Windows + PowerShell 5.1+ + اتصال إنترنت (لتنزيل Node.js وNSIS) + npm.
# الاستعمال:  powershell -ExecutionPolicy Bypass -File scripts\build-installer.ps1

$ErrorActionPreference = 'Stop'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
try {
  [Console]::OutputEncoding = $utf8NoBom
} catch {
  try { [Console]::SetOut((New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), $utf8NoBom))) } catch {}
}

$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location -LiteralPath $root

$pkg = Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if (-not $Version) { $Version = [string]$pkg.version }
if (-not $WorkDir) { $WorkDir = Join-Path $env:TEMP 'ControleGSM-build' }

Write-Host ''
Write-Host "  بناء مثبّت Controle GSM v$Version"
Write-Host ''

$dlDir = Join-Path $WorkDir 'downloads'
$tools = Join-Path $WorkDir 'tools'
$stage = Join-Path $WorkDir 'stage'
$dist = Join-Path $root 'dist'
foreach ($d in @($dlDir, $tools, $dist)) { New-Item -ItemType Directory -Force -Path $d | Out-Null }

function Get-Download([string]$Url, [string]$Dest) {
  if ((Test-Path -LiteralPath $Dest) -and ((Get-Item -LiteralPath $Dest).Length -gt 1024)) {
    Write-Host "  [cache] $(Split-Path -Leaf $Dest)"
    return
  }
  Write-Host "  تحميل: $Url"
  & curl.exe -fsSL --retry 3 --max-time 900 -o $Dest $Url
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $Dest)) { throw "فشل التحميل: $Url" }
}

# 1) Node.js portable (win-x64)
if (-not $NodeVersion) {
  Write-Host '  [1/5] تحديد أحدث إصدار LTS من Node.js...'
  $idx = Invoke-RestMethod -Uri 'https://nodejs.org/dist/index.json' -TimeoutSec 60
  $entry = $idx | Where-Object { $_.lts -and ($_.files -contains 'win-x64-zip') } | Select-Object -First 1
  if (-not $entry) { throw 'تعذّر تحديد إصدار Node.js LTS.' }
  $NodeVersion = [string]$entry.version
}
$nodeTag = $NodeVersion.TrimStart('v')
$nodeDir = Join-Path $tools "node-v$nodeTag-win-x64"
if (-not (Test-Path -LiteralPath (Join-Path $nodeDir 'node.exe'))) {
  Write-Host "  [1/5] Node.js $NodeVersion (win-x64)..."
  $nodeZip = Join-Path $dlDir "node-$NodeVersion-win-x64.zip"
  Get-Download "https://nodejs.org/dist/$NodeVersion/node-$NodeVersion-win-x64.zip" $nodeZip
  if (Test-Path -LiteralPath $nodeDir) { Remove-Item -Recurse -Force -LiteralPath $nodeDir }
  Expand-Archive -LiteralPath $nodeZip -DestinationPath $tools -Force
} else {
  Write-Host "  [1/5] Node.js $NodeVersion موجود في الذاكرة المؤقتة."
}

# 2) NSIS 3.11 (نسخة محمولة للبناء فقط)
$makensis = $null
if ($NsisDir) {
  $makensis = Join-Path $NsisDir 'makensis.exe'
  if (-not (Test-Path -LiteralPath $makensis)) { $makensis = Join-Path $NsisDir 'Bin\makensis.exe' }
} else {
  $nsisRoot = Join-Path $tools 'nsis\nsis-3.11'
  $makensis = Join-Path $nsisRoot 'Bin\makensis.exe'
  if (-not (Test-Path -LiteralPath $makensis)) {
    Write-Host '  [2/5] NSIS 3.11...'
    $nsisZip = Join-Path $dlDir 'nsis-3.11.zip'
    Get-Download 'https://github.com/tauri-apps/binary-releases/releases/download/nsis-3.11/nsis-3.11.zip' $nsisZip
    if (Test-Path -LiteralPath (Join-Path $tools 'nsis')) { Remove-Item -Recurse -Force -LiteralPath (Join-Path $tools 'nsis') }
    Expand-Archive -LiteralPath $nsisZip -DestinationPath (Join-Path $tools 'nsis') -Force
  }
}
if (-not (Test-Path -LiteralPath $makensis)) { throw "لم يُعثر على makensis.exe: $makensis" }
Write-Host '  [2/5] NSIS جاهز.'

# 3) تجهيز مجلد الحزمة
Write-Host '  [3/5] تجهيز ملفات التطبيق...'
if (Test-Path -LiteralPath $stage) { Remove-Item -Recurse -Force -LiteralPath $stage }
New-Item -ItemType Directory -Force -Path $stage | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $stage 'runtime') | Out-Null
Copy-Item -LiteralPath (Join-Path $nodeDir 'node.exe') -Destination (Join-Path $stage 'runtime\node.exe')
Copy-Item -Recurse -LiteralPath (Join-Path $root 'server') -Destination (Join-Path $stage 'server')
Copy-Item -Recurse -LiteralPath (Join-Path $root 'public') -Destination (Join-Path $stage 'public')
New-Item -ItemType Directory -Force -Path (Join-Path $stage 'scripts') | Out-Null
foreach ($s in 'start.ps1', 'firewall.ps1', 'stop-server.ps1') {
  Copy-Item -LiteralPath (Join-Path $root "scripts\$s") -Destination (Join-Path $stage "scripts\$s")
}
foreach ($f in 'start.bat', 'firewall.bat', 'README.md', 'package.json', 'package-lock.json') {
  Copy-Item -LiteralPath (Join-Path $root $f) -Destination (Join-Path $stage $f)
}
Copy-Item -LiteralPath (Join-Path $root 'installer\icon.ico') -Destination (Join-Path $stage 'icon.ico')

Write-Host '  تثبيت متطلبات الإنتاج داخل الحزمة (npm ci --omit=dev)...'
Push-Location -LiteralPath $stage
try {
  & npm.cmd ci --omit=dev --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw 'فشل npm ci داخل الحزمة.' }
} finally {
  Pop-Location
}
if (-not (Test-Path -LiteralPath (Join-Path $stage 'node_modules\ws\package.json'))) { throw 'الحزمة ناقصة: node_modules\ws غير موجود.' }

# 4) مثبّت NSIS
Write-Host '  [4/5] بناء ملف التثبيت (EXE)...'
$setup = Join-Path $dist "ControleGSM-Setup-$Version.exe"
if (Test-Path -LiteralPath $setup) { Remove-Item -Force -LiteralPath $setup }
& $makensis /V2 "/DSTAGE_DIR=$stage" "/DOUT_FILE=$setup" "/DAPP_VERSION=$Version" (Join-Path $root 'installer\ControleGSM.nsi')
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $setup)) { throw 'فشل بناء المثبّت (NSIS).' }

# 5) نسخة محمولة ZIP
Write-Host '  [5/5] إنشاء النسخة المحمولة (ZIP)...'
$portable = Join-Path $dist "ControleGSM-Portable-$Version.zip"
if (Test-Path -LiteralPath $portable) { Remove-Item -Force -LiteralPath $portable }
& tar.exe -a -c -f $portable -C $stage .
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $portable)) { throw 'فشل إنشاء النسخة المحمولة.' }

Write-Host ''
Write-Host '  تم البناء بنجاح:'
Write-Host ("    - " + $setup + "  (" + [Math]::Round((Get-Item -LiteralPath $setup).Length / 1MB, 1) + " Mo)")
Write-Host ("    - " + $portable + "  (" + [Math]::Round((Get-Item -LiteralPath $portable).Length / 1MB, 1) + " Mo)")
Write-Host ''
