[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$nativeRoot = Split-Path -Parent $PSScriptRoot
$nativeProject = Join-Path $nativeRoot 'native\Soundbar.Desktop\Soundbar.Desktop.csproj'
$nativeOutput = Join-Path $nativeRoot 'dist\native'
$nativeReport = Join-Path $nativeOutput 'verification.json'

dotnet publish $nativeProject -c Release -o $nativeOutput --nologo
if ($LASTEXITCODE -ne 0) { throw 'Native desktop publish failed.' }

# Include the notices for the exact runtime/SDK packages resolved by this build.
$assets = Get-Content (Join-Path $nativeRoot 'native/Soundbar.Desktop/obj/project.assets.json') -Raw | ConvertFrom-Json
$packageRoot = $assets.packageFolders.psobject.Properties.Name | Select-Object -First 1
$notices = [Collections.Generic.List[string]]::new()
$notices.Add((Get-Content (Join-Path $nativeRoot 'public/ICONS-LICENSE.txt') -Raw))
foreach ($dependency in $assets.project.frameworks.psobject.Properties.Value.downloadDependencies) {
    if ($dependency.name -notin @('Microsoft.NETCore.App.Runtime.win-x64','Microsoft.WindowsDesktop.App.Runtime.win-x64','Microsoft.Windows.SDK.NET.Ref')) { continue }
    $version = $dependency.version.Trim('[',']').Split(',')[0].Trim()
    $directory = Join-Path $packageRoot ($dependency.name.ToLowerInvariant() + '/' + $version)
    $notices.Add("`n`n=== $($dependency.name) $version ===`n")
    $files = @(Get-ChildItem -LiteralPath $directory -File | Where-Object { $_.Name -match '^(LICENSE|THIRD-PARTY-NOTICES)(\.|$)' })
    foreach ($file in $files) { $notices.Add((Get-Content -LiteralPath $file.FullName -Raw)) }
    if ($files.Count -eq 0) {
        [xml]$manifest = Get-Content (Join-Path $directory ($dependency.name.ToLowerInvariant() + '.nuspec'))
        $notices.Add($manifest.package.metadata.copyright)
        $notices.Add('License: ' + $manifest.package.metadata.licenseUrl)
    }
}
[IO.File]::WriteAllText((Join-Path $nativeOutput 'THIRD-PARTY-NOTICES.txt'), ($notices -join "`n"))

$nativeExecutable = Join-Path $nativeOutput 'TCL-Soundbar-Control.exe'
$nativeProcess = Start-Process -FilePath $nativeExecutable -ArgumentList @('--verify', '--report', ('"' + $nativeReport + '"')) -WindowStyle Hidden -PassThru
if (-not $nativeProcess.WaitForExit(60000)) {
    Stop-Process -Id $nativeProcess.Id
    throw 'Native desktop checks did not finish within 60 seconds.'
}
if ($nativeProcess.ExitCode -ne 0) { throw "Native desktop checks failed. See $nativeReport" }
$nativeResult = Get-Content -LiteralPath $nativeReport -Raw | ConvertFrom-Json
if (-not $nativeResult.ok -or $nativeResult.hardwareAccessed) { throw 'Native desktop verification did not pass in isolated mode.' }
$hash = (Get-FileHash -LiteralPath $nativeExecutable -Algorithm SHA256).Hash.ToLowerInvariant()
"$hash  TCL-Soundbar-Control.exe" | Set-Content -Encoding ascii (Join-Path $nativeOutput 'SHA256SUMS.txt')
Write-Output "$($nativeResult.checks) native checks passed. App: $nativeExecutable"
