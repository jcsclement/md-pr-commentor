# Fast checks (the Ralph loop's backpressure): backend tests, frontend type-check, unit tests and build.
# Exits non-zero if any check fails.
$root = Split-Path -Parent $PSScriptRoot
$py = "$root\backend\.venv\Scripts\python.exe"
if (-not (Test-Path $py)) { Write-Host "Backend venv not found. Run .\scripts\setup.ps1 first." -ForegroundColor Red; exit 2 }
$failed = @()

Push-Location "$root\backend"
& $py -m pytest -q
if ($LASTEXITCODE -ne 0) { $failed += "backend tests" }
Pop-Location

Push-Location "$root\frontend"
npm run --silent typecheck
if ($LASTEXITCODE -ne 0) { $failed += "frontend type-check" }
npm run --silent test
if ($LASTEXITCODE -ne 0) { $failed += "frontend unit tests" }
npm run --silent build
if ($LASTEXITCODE -ne 0) { $failed += "frontend build" }
Pop-Location

if ($failed.Count) { Write-Host "FAILED: $($failed -join ', ')" -ForegroundColor Red; exit 1 }
Write-Host "All fast checks passed." -ForegroundColor Green
exit 0
