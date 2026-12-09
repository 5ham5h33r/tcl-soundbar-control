[CmdletBinding(SupportsShouldProcess)]
param(
    [string]$Executable = (Join-Path (Split-Path -Parent $PSScriptRoot) 'dist\native\TCL-Soundbar-Control.exe'),
    [switch]$NoLaunch
)

$ErrorActionPreference = 'Stop'
$source = (Resolve-Path -LiteralPath $Executable).Path
$hashFile = Join-Path (Split-Path -Parent $source) 'SHA256SUMS.txt'
$expected = @(Get-Content -LiteralPath $hashFile | Where-Object { $_ -match '^[a-fA-F0-9]{64}  TCL-Soundbar-Control\.exe$' })
if ($expected.Count -ne 1 -or (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash -ne $expected[0].Substring(0,64)) { throw 'The executable does not match its SHA256SUMS.txt file.' }
$destinationDirectory = Join-Path $env:LOCALAPPDATA 'Programs\TCL Soundbar Control'
$destination = Join-Path $destinationDirectory 'TCL-Soundbar-Control.exe'
$oldPreview = Join-Path $env:LOCALAPPDATA 'Programs\TCL Soundbar Control WPF Preview\TCL-Soundbar-WPF-Preview.exe'
if (-not $PSCmdlet.ShouldProcess($destination, 'Install Soundbar Control and update its shortcuts')) { return }

New-Item -ItemType Directory -Path $destinationDirectory -Force | Out-Null
foreach ($process in @(Get-Process -Name 'TCL-Soundbar-Control','TCL-Soundbar-WPF-Preview' -ErrorAction SilentlyContinue)) {
    $processPath = $process.Path
    if ($processPath -notin @($destination,$oldPreview)) { continue }
    if ($processPath -eq $destination) {
        $exit = Start-Process -FilePath $destination -ArgumentList '--exit' -WindowStyle Hidden -PassThru
        [void]$exit.WaitForExit(5000)
        if (-not $process.WaitForExit(10000)) { throw 'Choose Exit from the soundbar tray menu before updating.' }
    } else {
        # Preview 1 predates --exit. Limit this one-time migration to its exact installed path.
        Stop-Process -Id $process.Id
        if (-not $process.WaitForExit(10000)) { throw 'The previous preview did not exit.' }
    }
}
if (Test-Path -LiteralPath $destination) { Copy-Item -LiteralPath $destination -Destination ($destination + '.previous') -Force }
if ($source -ne $destination) { Copy-Item -LiteralPath $source -Destination $destination -Force }
Copy-Item -LiteralPath $hashFile -Destination (Join-Path $destinationDirectory 'SHA256SUMS.txt') -Force
Copy-Item -LiteralPath (Join-Path (Split-Path -Parent $source) 'THIRD-PARTY-NOTICES.txt') -Destination (Join-Path $destinationDirectory 'THIRD-PARTY-NOTICES.txt') -Force

$startup = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$existing = Get-ItemProperty -LiteralPath $startup -ErrorAction SilentlyContinue
if ($existing.TCLSoundbarControl -or $existing.TCLSoundbarWpfPreview) {
    New-Item -Path $startup -Force | Out-Null
    Set-ItemProperty -LiteralPath $startup -Name TCLSoundbarControl -Value ('"' + $destination + '" --start-hidden')
}
if ($existing.TCLSoundbarWpfPreview) { Remove-ItemProperty -LiteralPath $startup -Name TCLSoundbarWpfPreview }

$shell = New-Object -ComObject WScript.Shell
foreach ($directory in @([Environment]::GetFolderPath('Desktop'), (Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs'))) {
    $shortcut = $shell.CreateShortcut((Join-Path $directory 'TCL Soundbar Control.lnk'))
    $shortcut.TargetPath = $destination
    $shortcut.WorkingDirectory = $destinationDirectory
    $shortcut.Description = 'Control your TCL S55H soundbar'
    $shortcut.IconLocation = "$destination,0"
    $shortcut.Save()
}
if (-not $NoLaunch) { Start-Process -FilePath $destination -WindowStyle Hidden }
Write-Output "Installed: $destination"
