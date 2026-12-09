$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $repoRoot
$python = Join-Path $repoRoot '.runtime/venv/Scripts/python.exe'
if (-not (Test-Path -LiteralPath $python)) {
    python -m venv .runtime/venv
    if ($LASTEXITCODE -ne 0) { throw 'Could not create the build environment.' }
}
& $python -m pip install --disable-pip-version-check -r desktop/requirements-build.txt
if ($LASTEXITCODE -ne 0) { throw 'Could not install build dependencies.' }
dotnet publish native/Soundbar.Native/Soundbar.Native.csproj -c Release -o native/Soundbar.Native/bin/publish --nologo
if ($LASTEXITCODE -ne 0) { throw 'Native Windows Bluetooth build failed.' }
& './native/Soundbar.Native/bin/publish/Soundbar.Native.exe' --test-fixtures native/tests/protocol-fixtures.json
if ($LASTEXITCODE -ne 0) { throw 'Native S55H protocol compatibility checks failed.' }
& $python -m scripts.collect_notices
if ($LASTEXITCODE -ne 0) { throw 'Could not collect dependency licenses.' }
& $python -m PyInstaller --noconfirm --clean --paths . --onefile --windowed --noupx --name TCL-Soundbar-Control --icon artifacts/soundbar.ico --add-data 'public:public' --add-data 'dist/THIRD-PARTY-NOTICES.txt:public' --add-binary 'native/Soundbar.Native/bin/publish/Soundbar.Native.exe:native' --collect-all pystray --collect-data winrt.windows.media.control --collect-data winrt.windows.storage.streams --collect-data winrt.windows.foundation --collect-data winrt.windows.foundation.collections desktop/app.py
if ($LASTEXITCODE -ne 0) { throw 'Windows build failed.' }
Get-FileHash -Algorithm SHA256 dist/TCL-Soundbar-Control.exe
