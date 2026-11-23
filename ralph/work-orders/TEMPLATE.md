# WO-nnn: <short title>

<!--
Work-order template (ralph/README.md). Copy to WO-<nnn>-<slug>.md. One work order = one approved spec. Keep it testable.

Status rules:
  draft -> approved -> in-production -> in-review -> done | rejected
  - Only a human sets `approved` (and `done` / `rejected`).
  - The loop plans and builds `approved` work orders only.
  - The agent may create new `draft` work orders but never edits an approved one (except ticking ACs it proved).
-->

| Field | Value |
|---|---|
| **Id** | WO-nnn |
| **Status** | draft |
| **Branch** | — (the work's git branch, e.g. `ralph/<run-id>` or `feature/<slug>`, once work starts) |
| **PR** | — (`owner/repo#n` once a pull request is open) |
| **Priority** | P1 (highest) … P4 |
| **Size** | S (≤ 1 day) · M (2–5 days) · L (> 1 week; split it before approval) |
| **Source** | where the request came from (chat, issue, …) |
| **Stage** | feature line · depends on WO-nnn |
| **Areas** | backend/app/… · frontend/src/… · e2e/… · docs/… |
| **Drafted by / on** | name or "agent (intake)" · date |
| **Approved by / on** | — |

## 1. Goal

One or two sentences: what changes for the user, and why it matters.

## 2. Current behaviour (evidence)

What happens today, with file:line references. Verified on: <date>.

## 3. Decisions

Design decisions already made (who, when), so the loop doesn't re-decide them.

## 4. Acceptance criteria

Each criterion is checkable by a test or a command. Plan items cite these ids.

| Id | Criterion | How it is checked | Done |
|---|---|---|---|
| AC-1 | … | layer + test file (unit / integration / e2e) |  |
| AC-n | Unit and integration tests listed in §7 exist, name the ACs they prove, are hermetic (AGENTS.md rule 3) and pass; lint is clean (rule 9) | `scripts\test.ps1` (lint, hermetic guardrails, unit, integration) + `scripts\e2e.ps1` (hermetic fixture) |  |

Every work order has the last row above: both test layers are required, written and run.

## 5. Plan items for the Ralph loop

Suggested split into one-iteration items (planning mode may refine it).

## 6. Constraints

- Repository rules (AGENTS.md): observability first; API docs follow the interface; no network in tests; no secrets;
  provider interface; LF line endings.
- Anything that must not change.

## 7. Test expectations

Both layers are mandatory (AGENTS.md rule 7). List each test file with the ACs it proves:

**Unit** — `backend/tests/unit/test_<x>.py`, `frontend/src/**/<x>.test.ts`: one module in isolation (… AC-n).

**Integration** — `backend/tests/integration/test_<x>_api.py` through the app with `client` (fake provider) and
`github_client` (real GitHub provider, canned HTTP); `e2e/<x>.spec.ts` for UI behaviour (… AC-n).

Existing suites stay green. Deleting tests or relaxing assertions needs a *needs human* note.

All tests are **hermetic** (AGENTS.md rule 3: offline, any order, no `backend/.env`, no leftovers; e2e specs import from `./hermetic`) and the code is **lint-clean** (rule 9).

## 8. Out of scope

What this work order deliberately does not do, and where that belongs instead.

## 9. Open questions

Questions a human must answer before approval (numbered `1.`, `2.` …). A work order with an open question stays `draft`.

None.
