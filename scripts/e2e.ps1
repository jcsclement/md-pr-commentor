# End-to-end suite: builds the frontend, starts the backend with PROVIDER=fake on :8020,
# runs the Playwright suite in e2e/, then exits non-zero on any failure.
#   .\scripts\e2e.ps1 -Watch                 visible browser, slowed down, videos in e2e\test-results
#   .\scripts\e2e.ps1 -Watch -Grep "AC-6"    only tests whose title matches
param([switch]$SkipBuild, [switch]$Watch, [string]$Grep = "", [int]$SlowMo = 500)
$ErrorActionPreference = "Continue"
if ($Watch) { $env:E2E_HEADED = "1"; $env:E2E_SLOWMO = "$SlowMo"; $env:E2E_VIDEO = "1" }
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

# Hermetic: every spec must use the network-guarded fixture in e2e/hermetic.ts, not "@playwright/test" directly.
$unguarded = @(Get-ChildItem "$root\e2e" -Filter *.spec.ts | Where-Object { (Get-Content $_.FullName -Raw) -match 'from\s+"@playwright/test"' })
if ($unguarded.Count) {
    Write-Host "Specs must import test/expect from ./hermetic: $($unguarded.Name -join ', ')" -ForegroundColor Red
    exit 1
}

# Start the backend on :8020, hermetic: fake provider, and an empty working directory so backend/.env (your real
# token and settings) is never read. (In PowerShell 5.1 an empty env var is deleted, so .env would win otherwise.)
$saved = @{ PROVIDER = $env:PROVIDER; GITHUB_TOKEN = $env:GITHUB_TOKEN; OBSERVABILITY_LOG = $env:OBSERVABILITY_LOG
    APP_BASE_URL = $env:APP_BASE_URL; ALLOW_ENV_TOKEN = $env:ALLOW_ENV_TOKEN; GITHUB_OAUTH_CLIENT_ID = $env:GITHUB_OAUTH_CLIENT_ID
    GITHUB_OAUTH_CLIENT_SECRET = $env:GITHUB_OAUTH_CLIENT_SECRET }
$env:PROVIDER = "fake"
# WO-010: the app under test is served from this origin (callback URL, Origin check); no OAuth app, no env token.
$env:APP_BASE_URL = "http://127.0.0.1:8020"
Remove-Item Env:GITHUB_TOKEN, Env:OBSERVABILITY_LOG, Env:ALLOW_ENV_TOKEN, Env:GITHUB_OAUTH_CLIENT_ID, Env:GITHUB_OAUTH_CLIENT_SECRET -ErrorAction SilentlyContinue
$runDir = Join-Path $env:TEMP "md-pr-commenter-e2e-$PID"
New-Item -ItemType Directory -Force $runDir | Out-Null
$backendLog = "$runDir\backend.log"
$backendProc = Start-Process -FilePath $py `
    -ArgumentList "-m", "uvicorn", "app.main:app", "--app-dir", "`"$root\backend`"", "--host", "127.0.0.1", "--port", "8020" `
    -WorkingDirectory $runDir `
    -PassThru -NoNewWindow `
    -RedirectStandardOutput $backendLog `
    -RedirectStandardError "$backendLog.err"
foreach ($k in $saved.Keys) { if ($null -ne $saved[$k]) { Set-Item "Env:$k" $saved[$k] } else { Remove-Item "Env:$k" -ErrorAction SilentlyContinue } }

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

    # Type-check the specs (lint layer for e2e), then run Playwright
    & "$root\frontend\node_modules\.bin\tsc.cmd" -p "$root\e2e\tsconfig.json" --noEmit
    if ($LASTEXITCODE -ne 0) { Write-Host "e2e specs don't type-check" -ForegroundColor Red; exit 1 }
    Push-Location "$root\e2e"
    if ($Grep) { npx playwright test --grep "$Grep" } else { npx playwright test }
    $e2eExit = $LASTEXITCODE
    Pop-Location
} finally {
    # Kill the backend process tree cleanly
    if (-not $backendProc.HasExited) {
        taskkill /F /T /PID $backendProc.Id 2>$null | Out-Null
    }
    Remove-Item -Recurse -Force $runDir -ErrorAction SilentlyContinue
}

if ($e2eExit -ne 0) { Write-Host "E2E tests FAILED" -ForegroundColor Red; exit 1 }
Write-Host "E2E tests passed." -ForegroundColor Green
exit 0
