<#
.SYNOPSIS
  Ralph loop driver for md-pr-commenter (see ralph/README.md).

.EXAMPLE
  .\ralph\loop.ps1 -Mode plan
  .\ralph\loop.ps1 -Mode build -MaxIterations 5
  .\ralph\loop.ps1 -Mode build -RunId 20261122-1500     # resume a run
  .\ralph\loop.ps1 -Mode build -DryRun
#>
param(
    [ValidateSet("plan", "build")][string]$Mode = "build",
    [int]$MaxIterations = 10,
    [string]$RunId = "",
    [switch]$DryRun,
    [int]$MaxConsecutiveFailures = 3
)
$ErrorActionPreference = "Continue"  # native tools (git, claude) write to stderr; exit codes are checked instead
$root = Split-Path -Parent $PSScriptRoot
$stopFile = Join-Path $root "ralph\STOP"
$lockFile = Join-Path $root "ralph\.lock"
$runsDir = Join-Path $root "ralph\runs"

$protected = @(
    "backend/.env", "ralph/loop.ps1", "ralph/PROMPT_plan.md", "ralph/PROMPT_build.md",
    "scripts/test.ps1", "scripts/e2e.ps1", "backend/tests/test_no_network.py", "backend/tests/conftest.py"
)
# Work order header rows the agent must never change (Status may move approved -> in-production).
$protectedWoRows = '^[-+]\| \*\*(Id|Priority|Size|Source|Stage|Approved by / on)\*\* \|'

# The command forms below are the ones PROMPT_build.md tells the agent to use (repo root, no cd / absolute paths).
# A refused call costs a whole turn of context, so the two lists must stay in step.
$allowedTools = @(
    "Read", "Edit", "Write", "Glob", "Grep",
    "PowerShell(.\scripts\test.ps1*)", "PowerShell(.\scripts\api-docs.ps1*)",
    "PowerShell(backend\.venv\Scripts\python.exe -m pytest *)", "PowerShell(backend\.venv\Scripts\python.exe -m ruff *)",
    "PowerShell(npm --prefix frontend run *)", "PowerShell(npm --prefix frontend install *)",
    "PowerShell(git status*)", "PowerShell(git diff*)", "PowerShell(git log*)", "PowerShell(git apply ralph/runs/*)",
    "Bash(./scripts/*)", "Bash(backend/.venv/Scripts/python.exe -m pytest *)", "Bash(backend/.venv/Scripts/python.exe -m ruff *)",
    "Bash(npm --prefix frontend run *)", "Bash(npm --prefix frontend install *)",
    "Bash(git status*)", "Bash(git diff*)", "Bash(git log*)", "Bash(git apply ralph/runs/*)"
) -join ","
# Tools the loop never needs, and large files that only burn context.
$disallowedTools = @(
    "Skill", "WebFetch", "WebSearch", "Agent", "NotebookEdit",
    "Read(**/package-lock.json)", "Read(./docs/apis/openapi.json)", "Read(./frontend/dist/**)",
    "Read(./e2e/test-results/**)", "Read(./e2e/playwright-report/**)", "Read(./ralph/runs/*.json)"
) -join ","

function Write-Report([string]$line) {
    Add-Content -Path $script:report -Value $line -Encoding utf8
    Write-Host $line
}

function Get-OpenItems([string]$planPath) {
    if (-not (Test-Path $planPath)) { return @() }
    return @(Select-String -Path $planPath -Pattern '^- \[ \] ' | ForEach-Object { $_.Line })
}

function Get-NeedsHumanCount([string]$planPath) {
    if (-not (Test-Path $planPath)) { return 0 }
    return @(Select-String -Path $planPath -Pattern 'NEEDS HUMAN').Count
}

# Check output is kept in $logFile (ralph/runs/ in the worktree, git-ignored) so a failure can be explained.
function Invoke-Checks([string]$wt, [string]$logFile) {
    & powershell -NoProfile -ExecutionPolicy Bypass -File "$wt\scripts\test.ps1" *>&1 | ForEach-Object { "$_" } | Tee-Object -FilePath $logFile | Out-Host
    return ($LASTEXITCODE -eq 0)
}

function Invoke-E2e([string]$wt, [string]$logFile) {
    if (-not (Test-Path "$wt\scripts\e2e.ps1")) { return $true }  # added by WO-002
    & powershell -NoProfile -ExecutionPolicy Bypass -File "$wt\scripts\e2e.ps1" *>&1 | ForEach-Object { "$_" } | Tee-Object -FilePath $logFile | Out-Host
    return ($LASTEXITCODE -eq 0)
}

# The lines of a check log that say what failed (for the plan note the next iteration reads).
function Get-FailureExcerpt([string]$logFile, [int]$max = 25) {
    if (-not (Test-Path $logFile)) { return @() }
    $pattern = 'FAILED|failed|Error|error TS|AssertionError|assert |expect\(|Expected|Received|Timeout|Timed out|\d+\) \[chromium\]|^\s+at .+\.(ts|tsx|py):\d+'
    return @(Select-String -Path $logFile -Pattern $pattern | ForEach-Object { $_.Line.Trim() } | Where-Object { $_ } | Select-Object -Last $max)
}

# Every item that changes source must add or change tests (AGENTS.md rule 7: unit and integration for every WO).
function Test-TestsMissing([string]$wt) {
    Push-Location $wt
    try {
        $changed = @(git status --porcelain --untracked-files=all | ForEach-Object { $_.Substring(3).Trim('"') -replace '\\', '/' })
        $tests = @($changed | Where-Object { $_ -match '^(backend/tests/(unit|integration)/.+\.py|frontend/src/.+\.test\.tsx?|e2e/.+\.spec\.ts)$' })
        $source = @($changed | Where-Object { ($_ -match '^(backend/app/|frontend/src/)') -and ($_ -notmatch '\.test\.tsx?$') })
        return ($source.Count -gt 0 -and $tests.Count -eq 0)
    } finally { Pop-Location }
}

function Test-ProtectedTouched([string]$wt) {
    Push-Location $wt
    try {
        $changed = @(git status --porcelain | ForEach-Object { $_.Substring(3).Trim('"') -replace '\\', '/' })
        # A protected file that doesn't exist yet (e.g. scripts/e2e.ps1 before WO-002) may be created once.
        $hits = @()
        foreach ($p in $changed) {
            if ($protected -notcontains $p) { continue }
            git cat-file -e "HEAD:$p" 2>$null
            if ($LASTEXITCODE -eq 0) { $hits += $p }
        }
        $woDiff = git diff -U0 -- ralph/work-orders | Select-String -Pattern $protectedWoRows
        if ($woDiff) { $hits += "work order header rows" }
        return $hits
    } finally { Pop-Location }
}

# --- one loop per working copy ---------------------------------------------------------------------------------
if (Test-Path $lockFile) { Write-Host "Another loop holds $lockFile. Delete it if no loop is running." -ForegroundColor Red; exit 2 }
if (-not (Get-Command claude -ErrorAction SilentlyContinue)) { Write-Host "Claude Code CLI (claude) not found." -ForegroundColor Red; exit 2 }

# --- worktree on ralph/<run-id> --------------------------------------------------------------------------------
if (-not $RunId) { $RunId = Get-Date -Format "yyyyMMdd-HHmm" }
$branch = "ralph/$RunId"
$wt = Join-Path (Split-Path -Parent $root) "md-pr-commenter-ralph\$RunId"
New-Item -ItemType Directory -Force $runsDir | Out-Null
$script:report = Join-Path $runsDir "$RunId.md"
$plan = Join-Path $wt "ralph\IMPLEMENTATION_PLAN.md"

if ($DryRun) {
    $planNow = if (Test-Path $plan) { $plan } else { Join-Path $root "ralph\IMPLEMENTATION_PLAN.md" }
    $open = Get-OpenItems $planNow
    Write-Host "Run $RunId - mode $Mode - worktree $wt - branch $branch"
    Write-Host ("Next item: " + $(if ($Mode -eq "plan") { "(planning pass)" } elseif ($open.Count) { $open[0] } else { "none - queue empty" }))
    Write-Host "Command: claude -p <ralph/PROMPT_$Mode.md> --permission-mode acceptEdits --allowedTools `"$allowedTools`" --disallowedTools `"$disallowedTools`" --output-format json"
    $e2eNote = if ($Mode -eq "build") { "; source changes need test changes; scripts\e2e.ps1 after every item" } else { "" }
    Write-Host ("Checks after the iteration: scripts\test.ps1" + $e2eNote)
    exit 0
}

New-Item -ItemType File $lockFile | Out-Null
try {
    if (-not (Test-Path $wt)) {
        Push-Location $root
        try {
            git worktree add -b $branch $wt HEAD
            if ($LASTEXITCODE -ne 0) { throw "git worktree add failed" }
        } finally { Pop-Location }
        & powershell -NoProfile -ExecutionPolicy Bypass -File "$wt\scripts\setup.ps1" | Out-Host
    }
    Write-Report "# Ralph run $RunId ($Mode)`n`nStarted $(Get-Date -Format s) on ``$branch`` in ``$wt``.`n"

    # The agent's environment: fake provider, no token (README guardrails).
    $env:PROVIDER = "fake"; $env:GITHUB_TOKEN = ""
    $prompt = Get-Content (Join-Path $wt "ralph\PROMPT_$Mode.md") -Raw
    $failures = 0; $committed = 0; $stopReason = if ($Mode -eq "plan") { "planning pass done" } else { "iteration limit ($MaxIterations)" }
    $iterations = if ($Mode -eq "plan") { 1 } else { $MaxIterations }

    for ($i = 1; $i -le $iterations; $i++) {
        if (Test-Path $stopFile) { $stopReason = "stop file"; break }
        $open = Get-OpenItems $plan
        if ($Mode -eq "build" -and $open.Count -eq 0) { $stopReason = "queue empty"; break }
        $needsHumanBefore = Get-NeedsHumanCount $plan
        $summaryFile = Join-Path $wt "ralph\.iteration-summary"
        Remove-Item $summaryFile -ErrorAction SilentlyContinue

        Write-Report "## Iteration $i - $(Get-Date -Format s)`n`nItem: $(if ($Mode -eq 'build') { $open[0] } else { 'planning pass' })"
        $started = Get-Date
        Push-Location $wt
        try {
            $out = Join-Path $runsDir "$RunId-iter$i.json"
            claude -p $prompt --permission-mode acceptEdits --allowedTools $allowedTools --disallowedTools $disallowedTools --output-format json > $out
            $agentExit = $LASTEXITCODE
        } finally { Pop-Location }

        # A usage/rate limit is not a code failure: keep the worktree as it is (no discard, no failure count) and stop.
        $agentResult = $null
        try { $agentResult = Get-Content $out -Raw | ConvertFrom-Json } catch { $agentResult = $null }
        if ($agentResult -and ($agentResult.api_error_status -eq 429 -or "$($agentResult.result)" -match 'limit')) {
            Write-Report "Usage limit: $($agentResult.result). Worktree left as is (uncommitted); rerun the same -RunId after the reset."
            $stopReason = "usage limit ($($agentResult.result))"
            break
        }

        $summary = if (Test-Path $summaryFile) { (Get-Content $summaryFile -Raw).Trim() } elseif ($Mode -eq "plan") { "ralph: plan pass $RunId" } else { "ralph: iteration $i of $RunId (no summary written)" }
        Write-Report "Agent exit $agentExit after $([int]((Get-Date) - $started).TotalMinutes) min. Summary: $summary"

        $hits = Test-ProtectedTouched $wt
        $ok = ($agentExit -eq 0) -and ($hits.Count -eq 0)
        if ($hits.Count) { Write-Report "Protected paths touched: $($hits -join ', ')" }
        if ($ok -and $Mode -eq "plan") {
            Push-Location $wt
            $other = @(git status --porcelain | Where-Object { $_ -notmatch 'ralph/IMPLEMENTATION_PLAN\.md$' -and $_ -notmatch 'ralph/\.iteration-summary$' })
            Pop-Location
            if ($other.Count) { $ok = $false; Write-Report "Plan mode changed other files: $($other -join '; ')" }
        }
        # An iteration that ends without its summary did not finish its item (e.g. ran out of turns): discard it.
        $failDir = Join-Path $wt "ralph\runs"  # git-ignored: survives the discard, readable by the next iteration
        New-Item -ItemType Directory -Force $failDir | Out-Null
        $failReason = if ($hits.Count) { "touched protected paths: $($hits -join ', ')" } elseif ($agentExit -ne 0) { "agent exited with $agentExit" } else { "" }
        $failLog = $null
        if ($ok -and $Mode -eq "build" -and -not (Test-Path $summaryFile)) { $ok = $false; $failReason = "incomplete: no ralph/.iteration-summary written"; Write-Report "Incomplete: no ralph/.iteration-summary written" }
        if ($ok -and $Mode -eq "build" -and (Test-TestsMissing $wt)) { $ok = $false; $failReason = "source changed but no unit/integration test added or changed"; Write-Report "Rejected: source changed but no unit/integration test added or changed" }
        if ($ok -and $Mode -eq "build") {
            $failLog = Join-Path $failDir "$RunId-iter$i-fast-checks.log"
            $ok = Invoke-Checks $wt $failLog
            Write-Report "Fast checks (lint, hermetic, unit, integration): $(if ($ok) { 'green' } else { 'RED' })"
            if (-not $ok) { $failReason = "fast checks (scripts\test.ps1) red" }
        }
        if ($ok -and $Mode -eq "build") {
            $failLog = Join-Path $failDir "$RunId-iter$i-e2e.log"
            $ok = Invoke-E2e $wt $failLog
            Write-Report "End-to-end: $(if ($ok) { 'green' } else { 'RED' })"
            if (-not $ok) { $failReason = "end-to-end (scripts\e2e.ps1) red" }
        }

        Push-Location $wt
        try {
            if ($ok) {
                git add -A
                # The message goes through a file: PowerShell 5.1 mangles quotes in native-command arguments, and an
                # agent summary often contains them (a commit then fails silently).
                $msgFile = Join-Path $failDir "$RunId-iter$i-commit-msg.txt"
                $msg = "$summary`n`nRalph run $RunId, iteration $i ($Mode). Unit, integration and e2e checks green.`n`nCo-Authored-By: Claude <noreply@anthropic.com>`n"
                [System.IO.File]::WriteAllText($msgFile, $msg, (New-Object System.Text.UTF8Encoding $false))
                $before = git rev-parse HEAD
                git commit -q -F $msgFile
                if ($LASTEXITCODE -ne 0 -or (git rev-parse HEAD) -eq $before) {
                    Write-Report "COMMIT FAILED (git exit $LASTEXITCODE); changes left staged. Stopping."
                    $stopReason = "commit failed"
                    break
                }
                $failures = 0; $committed++
                Write-Report "Committed: $(git log -1 --format='%h %s')"
            } else {
                $failures++
                # Keep the attempt as a patch so the next iteration can apply it and fix the failure, not start over.
                $patch = Join-Path $failDir "$RunId-iter$i.patch"
                git add -A
                # git writes the patch itself (a PowerShell pipe would re-encode it and can lose it).
                git diff --cached --binary --output="$patch"
                if ((Get-Item $patch -ErrorAction SilentlyContinue).Length -eq 0) { Remove-Item $patch -ErrorAction SilentlyContinue; $patch = "(no changes to save)" }
                git reset -q
                git reset -q --hard HEAD
                git clean -q -fd
                $excerpt = if ($failLog) { Get-FailureExcerpt $failLog } else { @() }
                $note = @("", "- note: iteration $i of run $RunId failed and was discarded: $failReason. Summary: $summary")
                if (Test-Path $patch) { $note += "  - The attempt is saved as ``ralph/runs/$(Split-Path $patch -Leaf)`` (apply with ``git apply``, then fix what failed)." }
                if ($failLog) { $note += "  - Full check output: ``ralph/runs/$(Split-Path $failLog -Leaf)``. What failed:" }
                $note += ($excerpt | ForEach-Object { "    > $_" })
                Add-Content -Path $plan -Encoding utf8 -Value ($note -join "`n")
                Write-Report "Failure: $failReason; attempt saved to $patch"
                git add ralph/IMPLEMENTATION_PLAN.md
                git commit -q -m "ralph: record failed iteration $i of run $RunId" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
                Write-Report "Discarded. Consecutive failures: $failures"
            }
        } finally { Pop-Location }

        if ($failures -ge $MaxConsecutiveFailures) { $stopReason = "$failures failed iterations in a row"; break }
        if ((Get-NeedsHumanCount $plan) -gt $needsHumanBefore) { $stopReason = "NEEDS HUMAN"; break }
    }

    Write-Report "`n## Result`n`nStop reason: $stopReason. Commits: $committed. Branch: ``$branch`` (not pushed; review and merge by hand)."
} finally {
    Remove-Item $lockFile -ErrorAction SilentlyContinue
}
