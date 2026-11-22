# Builds the frontend into frontend\dist and serves app + API on one port (:8010).
$ErrorActionPreference = "Continue"  # exit codes are checked; stderr warnings must not abort PowerShell 5.1
$root = Split-Path -Parent $PSScriptRoot
Push-Location "$root\frontend"
try { npm run build; if ($LASTEXITCODE -ne 0) { throw "frontend build failed" } } finally { Pop-Location }
Push-Location "$root\backend"
try { & "$root\backend\.venv\Scripts\python.exe" -m uvicorn app.main:app --port 8010 } finally { Pop-Location }
