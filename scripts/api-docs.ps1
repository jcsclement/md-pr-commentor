# Regenerates the API documentation in docs/apis (REST_API.md + openapi.json) from the code.
# Run it after any interface change; backend/tests/test_api_docs.py fails until you do.
#   .\scripts\api-docs.ps1 --check    only check, exit 1 if stale
$ErrorActionPreference = "Continue"  # exit codes are checked; stderr warnings must not abort PowerShell 5.1
$root = Split-Path -Parent $PSScriptRoot
Push-Location "$root\backend"
try {
    & "$root\backend\.venv\Scripts\python.exe" -m app.cli export-api-docs @args
    if ($LASTEXITCODE -ne 0) { throw "export-api-docs failed (exit $LASTEXITCODE)" }
} finally { Pop-Location }
