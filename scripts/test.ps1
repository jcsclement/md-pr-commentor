# Fast checks (the Ralph loop's backpressure), in this order:
#   lint:      backend ruff (lint + format check), frontend ESLint (zero warnings), frontend type-check
#   hermetic:  backend guardrails (tests/test_no_network.py: no network/DNS, scrubbed env, no .env, no leftovers)
#   unit:      backend tests/unit, frontend vitest (fetch blocked, shuffled order)
#   integration: backend tests/integration (whole app: fake provider, and real GitHub provider on canned HTTP)
#   build:     frontend production build
# All backend tests run in random order (pytest-randomly) and fail if they leave files behind.
# The end-to-end layer is scripts\e2e.ps1. Exits non-zero if any check fails or a test layer is empty.
$root = Split-Path -Parent $PSScriptRoot
$py = "$root\backend\.venv\Scripts\python.exe"
if (-not (Test-Path $py)) { Write-Host "Backend venv not found. Run .\scripts\setup.ps1 first." -ForegroundColor Red; exit 2 }
$failed = @()

function Invoke-Check([string]$name, [scriptblock]$body) {
    Write-Host "== $name ==" -ForegroundColor Cyan
    & $body
    if ($LASTEXITCODE -ne 0) { $script:failed += $name }  # pytest exit 5 = no tests collected, also a failure
}

Push-Location "$root\backend"
Invoke-Check "backend lint (ruff)" { & $py -m ruff check . }
Invoke-Check "backend format (ruff format --check)" { & $py -m ruff format --check . }
Invoke-Check "backend hermetic guardrails" { & $py -m pytest -q tests/test_no_network.py }
Invoke-Check "backend unit tests" { & $py -m pytest -q tests/unit }
Invoke-Check "backend integration tests" { & $py -m pytest -q tests/integration }
Pop-Location

Push-Location "$root\frontend"
Invoke-Check "frontend lint (eslint)" { npm run --silent lint }
Invoke-Check "frontend type-check" { npm run --silent typecheck }
Invoke-Check "frontend unit tests (hermetic)" { npm run --silent test }
Invoke-Check "frontend build" { npm run --silent build }
Pop-Location

if ($failed.Count) { Write-Host "FAILED: $($failed -join ', ')" -ForegroundColor Red; exit 1 }
Write-Host "All fast checks passed." -ForegroundColor Green
exit 0
