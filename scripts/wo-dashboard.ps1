# Work order dashboard: writes ralph/work-orders/DASHBOARD.md and dashboard.html
# from the work orders, git and GitHub (gh). See scripts/wo_dashboard.py.
#
#   .\scripts\wo-dashboard.ps1              full run
#   .\scripts\wo-dashboard.ps1 --offline    work order files only
#   .\scripts\wo-dashboard.ps1 --record     also record PRs found for a work order's branch in its PR row
$root = Split-Path -Parent $PSScriptRoot
$py = "$root\backend\.venv\Scripts\python.exe"
if (-not (Test-Path $py)) { Write-Host "Backend venv not found. Run .\scripts\setup.ps1 first." -ForegroundColor Red; exit 2 }
& $py "$root\scripts\wo_dashboard.py" @args
exit $LASTEXITCODE
