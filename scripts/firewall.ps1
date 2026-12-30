$ErrorActionPreference = 'Stop'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
try {
  [Console]::OutputEncoding = $utf8NoBom
} catch {
  try {
    [Console]::SetOut((New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), $utf8NoBom)))
    [Console]::SetError((New-Object System.IO.StreamWriter([Console]::OpenStandardError(), $utf8NoBom)))
  } catch {}
}

Write-Host ''

$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Write-Host '  [خطأ] يجب تشغيل هذا الملف بصلاحيات المسؤول.'
  Write-Host '  اضغط بزر الفأرة الأيمن على firewall.bat ثم اختر «تشغيل كمسؤول».'
  Write-Host ''
  exit 1
}

$ruleName = 'Controle GSM HTTPS 3443'
$action = ''
if ($args.Count -gt 0) { $action = [string]$args[0] }

if ($action -ieq 'remove') {
  & netsh advfirewall firewall delete rule "name=$ruleName" | Out-Null
  Write-Host '  تم حذف قاعدة جدار الحماية الخاصة بـ Contrôle GSM (إن كانت موجودة).'
  Write-Host ''
  exit 0
}

& netsh advfirewall firewall delete rule "name=$ruleName" | Out-Null
& netsh advfirewall firewall add rule "name=$ruleName" dir=in action=allow protocol=TCP localport=3443 profile=private,domain | Out-Null
if ($LASTEXITCODE -ne 0) {
  Write-Host '  [خطأ] تعذّر إضافة قاعدة جدار الحماية.'
  Write-Host ''
  exit 1
}

Write-Host '  تم السماح بالمنفذ 3443 (TCP) لـ Contrôle GSM على الشبكات الخاصة.'
Write-Host '  يمكن الآن فتح صفحة الهاتف من نفس شبكة الواي فاي.'
Write-Host '  لإزالة القاعدة شغّل: firewall.bat remove'
Write-Host ''
exit 0
