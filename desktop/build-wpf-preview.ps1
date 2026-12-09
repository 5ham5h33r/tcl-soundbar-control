[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$previewRoot = Split-Path -Parent $PSScriptRoot
$previewProject = Join-Path $previewRoot 'native\Soundbar.Desktop\Soundbar.Desktop.csproj'
$previewOutput = Join-Path $previewRoot 'dist\wpf-preview'
$previewReport = Join-Path $previewOutput 'verification.json'

dotnet publish $previewProject -c Release -o $previewOutput --nologo
if ($LASTEXITCODE -ne 0) { throw 'Native preview publish failed.' }

$previewExecutable = Join-Path $previewOutput 'TCL-Soundbar-WPF-Preview.exe'
$previewProcess = Start-Process -FilePath $previewExecutable -ArgumentList @('--verify', '--report', ('"' + $previewReport + '"')) -WindowStyle Hidden -PassThru
if (-not $previewProcess.WaitForExit(60000)) { throw 'Native preview checks did not finish within 60 seconds.' }
if ($previewProcess.ExitCode -ne 0) { throw "Native preview checks failed. See $previewReport" }

$previewResult = Get-Content -LiteralPath $previewReport -Raw | ConvertFrom-Json
if (-not $previewResult.ok -or $previewResult.hardwareAccessed) { throw 'Native preview verification did not pass in isolated mode.' }
Write-Output "$($previewResult.checks) native checks passed. Preview: $previewExecutable"
