[CmdletBinding()]
param([Parameter(Mandatory)][string]$Executable)

$ErrorActionPreference = 'Stop'
$exe = (Resolve-Path -LiteralPath $Executable).Path
if (Get-Process -Name 'TCL-Soundbar-Control','TCL-Soundbar-WPF-Preview' -ErrorAction SilentlyContinue) {
    throw 'Exit the soundbar app before running the single-instance lifecycle check.'
}
$main = $null
try {
    $main = Start-Process -FilePath $exe -ArgumentList '--start-hidden' -WindowStyle Hidden -PassThru
    Start-Sleep -Seconds 3
    if ($main.HasExited) { throw 'Starting hidden did not retain the process.' }
    $second = Start-Process -FilePath $exe -WindowStyle Hidden -PassThru
    if (-not $second.WaitForExit(10000) -or $second.ExitCode -ne 0) { throw 'Second launch did not hand off to the existing instance.' }
    if ($main.HasExited) { throw 'Second launch closed the existing instance.' }
    $exit = Start-Process -FilePath $exe -ArgumentList '--exit' -WindowStyle Hidden -PassThru
    if (-not $exit.WaitForExit(10000) -or -not $main.WaitForExit(15000) -or $main.ExitCode -ne 0) { throw 'Graceful exit did not release the running instance.' }
    $emptyExit = Start-Process -FilePath $exe -ArgumentList '--exit' -WindowStyle Hidden -PassThru
    if (-not $emptyExit.WaitForExit(10000) -or $emptyExit.ExitCode -ne 0) { throw 'Exit without a running app opened a new window or failed.' }
    Write-Output 'Single-instance handoff, hidden startup, graceful exit, and empty exit passed.'
} finally {
    if ($main -and -not $main.HasExited -and $main.Path -eq $exe) { Stop-Process -Id $main.Id }
}
