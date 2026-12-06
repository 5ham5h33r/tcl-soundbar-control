$ErrorActionPreference = 'Stop'
$projectRoot = $PSScriptRoot
$localUrl = 'http://localhost:4173'
try {
    $response = Invoke-WebRequest -Uri "$localUrl/app-info.json" -UseBasicParsing -TimeoutSec 2
    if (($response.Content | ConvertFrom-Json).app -ne 'tcl-soundbar-control') {
        throw 'Port 4173 is occupied by another application.'
    }
} catch {
    $nodeCommand = Get-Command node -ErrorAction Stop
    Start-Process -FilePath $nodeCommand.Source -ArgumentList @('server.mjs') -WorkingDirectory $projectRoot -WindowStyle Hidden
    $ready = $false
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        Start-Sleep -Milliseconds 200
        try {
            $response = Invoke-WebRequest -Uri "$localUrl/app-info.json" -UseBasicParsing -TimeoutSec 1
            if (($response.Content | ConvertFrom-Json).app -eq 'tcl-soundbar-control') { $ready = $true; break }
        } catch {}
    }
    if (-not $ready) { throw 'Could not start Soundbar Control. Run npm start in this directory to see the error.' }
}
$chromePath = Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'
if (Test-Path -LiteralPath $chromePath) {
    Start-Process -FilePath $chromePath -ArgumentList $localUrl
} else {
    Start-Process "microsoft-edge:$localUrl"
}
