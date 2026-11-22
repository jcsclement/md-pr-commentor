# Runs the backend (:8010, auto-reload) in a new window and the Vite dev server (:5180) here.
#   .\scripts\dev.ps1            uses backend\.env (PROVIDER=github by default)
#   .\scripts\dev.ps1 -Fake      sample PRs, no token, no network
param([switch]$Fake)
$root = Split-Path -Parent $PSScriptRoot
$py = "$root\backend\.venv\Scripts\python.exe"
if (-not (Test-Path $py)) { Write-Host "Backend venv not found. Run .\scripts\setup.ps1 first." -ForegroundColor Red; exit 2 }

$envPrefix = if ($Fake) { '$env:PROVIDER="fake"; ' } else { '' }
Start-Process powershell -ArgumentList "-NoExit", "-Command", "$envPrefix Set-Location '$root\backend'; & '$py' -m uvicorn app.main:app --port 8010 --reload"
Push-Location "$root\frontend"
try { npm run dev } finally { Pop-Location }
