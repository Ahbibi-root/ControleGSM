param([string]$Root = '')
# Arrête uniquement les processus node.exe lancés depuis ce dossier (runtime\node.exe).
$ErrorActionPreference = 'SilentlyContinue'

if (-not $Root) {
  $Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
}
$rootFull = [System.IO.Path]::GetFullPath($Root).TrimEnd('\') + '\'

Get-CimInstance Win32_Process -Filter "Name='node.exe'" | ForEach-Object {
  $exe = $_.ExecutablePath
  if ($exe) {
    $exeFull = [System.IO.Path]::GetFullPath($exe)
    if ($exeFull.StartsWith($rootFull, [System.StringComparison]::OrdinalIgnoreCase)) {
      Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
    }
  }
}
Start-Sleep -Milliseconds 500
exit 0
