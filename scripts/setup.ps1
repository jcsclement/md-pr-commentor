# First-time setup: backend virtual environment (with dev extras) and frontend packages.
# Native tools write warnings to stderr; with "Stop" PowerShell 5.1 would treat them as errors. Exit codes are checked.
$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $PSScriptRoot

Push-Location "$root\backend"
try {
    if (-not (Test-Path ".venv\Scripts\python.exe")) { python -m venv .venv }
    & ".venv\Scripts\python.exe" -m pip install --quiet --upgrade pip
    & ".venv\Scripts\python.exe" -m pip install --quiet -e ".[dev]"
    if ($LASTEXITCODE -ne 0) { throw "pip install failed" }
    if (-not (Test-Path ".env")) { Copy-Item ".env.example" ".env"; Write-Host "Created backend\.env - put your token in GITHUB_TOKEN." -ForegroundColor Yellow }
} finally { Pop-Location }

Push-Location "$root\frontend"
try {
    npm install --no-fund --no-audit
    if ($LASTEXITCODE -ne 0) { throw "npm install failed" }
} finally { Pop-Location }

Write-Host "Setup done. Run .\scripts\dev.ps1" -ForegroundColor Green
