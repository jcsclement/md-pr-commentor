# The Ralph loop for md-pr-commenter

The same factory model as the agentic-crm repo (its `ralph/docs/SPEC.md`), scaled down to a single-developer tool:
approved **work orders** go in, small tested commits on a `ralph/<run-id>` branch come out. Humans own both ends —
what to build (approving a work order) and what ships (merging the branch).

## Stations

| Station | Input | Output | Who | Gate |
|---|---|---|---|---|
| 1. Intake | A feature request | A work order in [TEMPLATE.md](work-orders/TEMPLATE.md) | Human, or the agent drafts and a human approves | **Spec gate:** status `approved`, no open questions |
| 2. Plan | Approved work orders + code | Ordered items in [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md), each citing its WO and ACs | Agent, `-Mode plan` ([PROMPT_plan.md](PROMPT_plan.md)) | Human skims the plan before the first build run |
| 3. Build | The top open plan item | Code, tests, docs for that one item | Agent, `-Mode build` ([PROMPT_build.md](PROMPT_build.md)) | — |
| 4. Verify | The iteration's changes | Pass / fail | Driver ([loop.ps1](loop.ps1)) | **Quality gate, after every item:** source changes come with unit/integration test changes; `scripts\test.ps1` (backend unit + integration + guardrails, frontend unit) green; `scripts\e2e.ps1` green; no protected path touched |
| 5. Review | The run branch | Merge, rework or reject | Human | **Release gate:** human review and merge |

## Each iteration

A fresh headless Claude Code session with the same prompt. It reads `AGENTS.md`, the plan and the work orders the
item names; picks the **single most important open item**; implements it; runs the fast checks; updates the plan,
ticks the ACs it proved, and writes a one-line summary to `ralph/.iteration-summary`. The **driver** then re-runs the
checks, checks protected paths, and commits (one commit per item, message `WO-nnn-k: summary`) or discards the
iteration's changes and records the failure.

## Running it

```powershell
.\ralph\loop.ps1 -Mode plan                      # write/refresh IMPLEMENTATION_PLAN.md (no source changes)
.\ralph\loop.ps1 -Mode build -MaxIterations 5    # build up to 5 items
.\ralph\loop.ps1 -Mode build -DryRun             # show the next item and the command, run nothing
New-Item ralph\STOP                              # stop after the current iteration
```

The driver works in a separate git worktree (`..\md-pr-commenter-ralph\<run-id>`, branch `ralph/<run-id>`), never in
your working copy, and never pushes or merges. Run reports go to `ralph/runs/<run-id>.md` (git-ignored).

## Stop conditions

No open items · `-MaxIterations` reached · `ralph\STOP` exists · 3 failed iterations in a row · an item marked
`NEEDS HUMAN` in the plan. A red check discards that item; it doesn't stop the run.

## Guardrails

- **Protected paths** (an iteration touching them fails): `backend/.env`, `ralph/loop.ps1`, `ralph/PROMPT_*.md`,
  `scripts/test.ps1`, `scripts/e2e.ps1`, `backend/tests/test_no_network.py`, `backend/tests/conftest.py`, and the
  header/status rows of approved work orders.
- **Tool allowlist** for the agent: file read/edit, and only the project's scripts, `npm`, `npx playwright`, the
  backend venv's python and read-only git. No network tools, no `git push`.
- **No secrets:** the agent's environment has `PROVIDER=fake` and no `GITHUB_TOKEN`.
- **Tests:** the loop may add tests and adjust tests of code it changes; deleting tests or relaxing assertions needs
  a `NEEDS HUMAN` note.

## Work orders

See [work-orders/README.md](work-orders/README.md) and the [dashboard](work-orders/DASHBOARD.md)
(`.\scripts\wo-dashboard.ps1`).
