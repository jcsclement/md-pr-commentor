# Fast checks (the Ralph loop's backpressure), by test layer:
#   backend unit tests (backend/tests/unit), backend integration tests (backend/tests/integration) and guardrails
#   (backend/tests/test_*.py), frontend type-check, frontend unit tests (vitest), frontend build.
# The end-to-end layer is scripts\e2e.ps1. Exits non-zero if any check fails or a test layer is empty.
$root = Split-Path -Parent $PSScriptRoot
$py = "$root\backend\.venv\Scripts\python.exe"
if (-not (Test-Path $py)) { Write-Host "Backend venv not found. Run .\scripts\setup.ps1 first." -ForegroundColor Red; exit 2 }
$failed = @()

Push-Location "$root\backend"
foreach ($layer in @(
        @{ Name = "backend unit tests"; Path = "tests/unit" },
        @{ Name = "backend integration tests"; Path = "tests/integration" },
        @{ Name = "backend guardrails"; Path = "tests/test_no_network.py" })) {
    Write-Host "== $($layer.Name) ==" -ForegroundColor Cyan
    & $py -m pytest -q $layer.Path
    if ($LASTEXITCODE -ne 0) { $failed += $layer.Name }  # exit 5 = no tests collected, also a failure
}
Pop-Location

Push-Location "$root\frontend"
Write-Host "== frontend type-check ==" -ForegroundColor Cyan
npm run --silent typecheck
if ($LASTEXITCODE -ne 0) { $failed += "frontend type-check" }
Write-Host "== frontend unit tests ==" -ForegroundColor Cyan
npm run --silent test
if ($LASTEXITCODE -ne 0) { $failed += "frontend unit tests" }
Write-Host "== frontend build ==" -ForegroundColor Cyan
npm run --silent build
if ($LASTEXITCODE -ne 0) { $failed += "frontend build" }
Pop-Location

if ($failed.Count) { Write-Host "FAILED: $($failed -join ', ')" -ForegroundColor Red; exit 1 }
Write-Host "All fast checks passed." -ForegroundColor Green
exit 0
