$ErrorActionPreference = 'Stop'
try { $Host.UI.RawUI.WindowTitle = 'Contrôle GSM' } catch {}
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
try {
  [Console]::OutputEncoding = $utf8NoBom
  [Console]::InputEncoding  = $utf8NoBom
} catch {
  # Pas de console attachée (sortie redirigée) : forcer UTF-8 sur les flux standard.
  try {
    [Console]::SetOut((New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), $utf8NoBom)))
    [Console]::SetError((New-Object System.IO.StreamWriter([Console]::OpenStandardError(), $utf8NoBom)))
  } catch {}
}

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $scriptDir
Set-Location -LiteralPath $root

Write-Host ''
Write-Host '  =============================================='
Write-Host '    Contrôle GSM - تشغيل المنصة المحلية'
Write-Host '  =============================================='
Write-Host ''

$bundledNode = Join-Path $root 'runtime\node.exe'
if (Test-Path -LiteralPath $bundledNode) {
  # النسخة المثبّتة: تأتي مع Node.js مدمجًا فلا حاجة إلى تثبيت شيء.
  $nodeExe = $bundledNode
} elseif (Get-Command node -ErrorAction SilentlyContinue) {
  $nodeExe = 'node'
} else {
  Write-Host '  [خطأ] Node.js غير مثبت على هذا الحاسوب.'
  Write-Host '  ثبّت Node.js الإصدار 20 أو أحدث من الموقع الرسمي: https://nodejs.org'
  Write-Host '  ثم أغلق هذه النافذة وشغّل start.bat من جديد.'
  Write-Host ''
  exit 1
}

$major = 0
try { $major = [int](& $nodeExe -p "parseInt(process.versions.node.split('.')[0],10)") } catch { $major = 0 }
if ($LASTEXITCODE -ne 0 -or $major -lt 20) {
  Write-Host '  [خطأ] إصدار Node.js المثبت قديم. المطلوب الإصدار 20 أو أحدث.'
  Write-Host ('  الإصدار الحالي: ' + (& $nodeExe -v))
  Write-Host '  حدّث Node.js من https://nodejs.org ثم أعد المحاولة.'
  Write-Host ''
  exit 1
}

if (Test-Path -LiteralPath $bundledNode) {
  Write-Host '  [1/2] المتطلبات مثبتة بالفعل.'
} elseif (-not (Test-Path -LiteralPath (Join-Path $root 'node_modules\ws\package.json'))) {
  Write-Host '  [1/2] تثبيت متطلبات المشروع لأول مرة... قد يستغرق ذلك دقيقة.'
  & npm.cmd install --omit=dev --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) {
    Write-Host ''
    Write-Host '  [خطأ] تعذّر تثبيت المتطلبات. تحقق من اتصال الإنترنت ثم أعد المحاولة.'
    Write-Host ''
    exit 1
  }
} else {
  Write-Host '  [1/2] المتطلبات مثبتة بالفعل.'
}

Write-Host '  [2/2] تشغيل الخادم المحلي... لا تغلق هذه النافذة أثناء الاستعمال.'
Write-Host '        للإيقاف اضغط Ctrl+C أو أغلق النافذة.'
Write-Host ''

& $nodeExe server/server.js @args
$code = $LASTEXITCODE
if ($code -ne 0) {
  Write-Host ''
  Write-Host '  [خطأ] توقف الخادم بشكل غير متوقع. راجع الرسالة أعلاه.'
  Write-Host ''
}
exit $code
