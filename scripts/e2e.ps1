# End-to-end suite: builds the frontend, starts the backend with PROVIDER=fake on :8020,
# runs the Playwright suite in e2e/, then exits non-zero on any failure.
param([switch]$SkipBuild)
$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $PSScriptRoot
$py = "$root\backend\.venv\Scripts\python.exe"

if (-not (Test-Path $py)) {
    Write-Host "Backend venv not found. Run .\scripts\setup.ps1 first." -ForegroundColor Red
    exit 2
}

# Build frontend into frontend\dist (unless skipped)
if (-not $SkipBuild) {
    Write-Host "Building frontend..."
    Push-Location "$root\frontend"
    npm run build
    $buildExit = $LASTEXITCODE
    Pop-Location
    if ($buildExit -ne 0) { Write-Host "Frontend build failed" -ForegroundColor Red; exit 1 }
}

# Install e2e deps and Chromium browser (idempotent)
Push-Location "$root\e2e"
npm install --no-fund --no-audit --silent
npx playwright install chromium
Pop-Location

# Start backend on :8020 with PROVIDER=fake; redirect output so it doesn't pollute the console
$savedProvider = $env:PROVIDER
$env:PROVIDER = "fake"
$backendLog = "$env:TEMP\md-pr-commenter-e2e-backend.log"
$backendProc = Start-Process -FilePath $py `
    -ArgumentList "-m", "uvicorn", "app.main:app", "--port", "8020" `
    -WorkingDirectory "$root\backend" `
    -PassThru -NoNewWindow `
    -RedirectStandardOutput $backendLog `
    -RedirectStandardError "$backendLog.err"
$env:PROVIDER = $savedProvider

$e2eExit = 1
try {
    # Give the process a moment to crash fast (port conflict, missing deps)
    Start-Sleep -Milliseconds 800
    if ($backendProc.HasExited) {
        Write-Host "Backend exited immediately. Check $backendLog for details." -ForegroundColor Red
        exit 1
    }

    # Poll the health endpoint until ready (up to 30 s)
    $ready = $false
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep 1
        try {
            $r = Invoke-WebRequest -Uri "http://127.0.0.1:8020/api/health" -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
            if ($r.StatusCode -eq 200) { $ready = $true; break }
        } catch { }
    }
    if (-not $ready) {
        Write-Host "Backend did not become ready on :8020 within 30 s. Check $backendLog" -ForegroundColor Red
        exit 1
    }

    # Run Playwright
    Push-Location "$root\e2e"
    npx playwright test
    $e2eExit = $LASTEXITCODE
    Pop-Location
} finally {
    # Kill the backend process tree cleanly
    if (-not $backendProc.HasExited) {
        taskkill /F /T /PID $backendProc.Id 2>$null | Out-Null
    }
}

if ($e2eExit -ne 0) { Write-Host "E2E tests FAILED" -ForegroundColor Red; exit 1 }
Write-Host "E2E tests passed." -ForegroundColor Green
exit 0
