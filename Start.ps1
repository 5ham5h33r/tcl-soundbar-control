$ErrorActionPreference = 'Stop'
$appPath = Join-Path $PSScriptRoot 'dist/TCL-Soundbar-Control.exe'
if (Test-Path -LiteralPath $appPath) {
    Start-Process -FilePath $appPath -WorkingDirectory $PSScriptRoot -WindowStyle Hidden
} else {
    Write-Host 'Download TCL-Soundbar-Control.exe from the latest release, then double-click it.'
    Start-Process 'https://github.com/5ham5h33r/tcl-soundbar-control/releases/latest'
}
