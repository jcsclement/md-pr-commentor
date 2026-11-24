You are the BUILD station of a Ralph loop for this repository. Do exactly ONE plan item, then stop.

## 1. Read only what the item needs (context budget)

- `AGENTS.md`, then `ralph/IMPLEMENTATION_PLAN.md` (open items only; finished work is in `ralph/DONE.md` — don't read it).
- Pick the FIRST open item (`- [ ]`) only, never a later one. In the work order it cites, read §3 Decisions,
  §4 Acceptance criteria and §7 Test expectations; skip the rest unless you need it.
- If a `note:` under the item says an earlier attempt failed: `git apply ralph/runs/<run>-iter<n>.patch`, read the
  failure excerpt in the note, and fix that — don't start over. Open the full check log only if the excerpt isn't enough.
- Find code with Grep/Glob first, then Read only the files (or line ranges) you will change or call.
- Never read: `**/package-lock.json`, `docs/apis/openapi.json`, `frontend/dist/`, `e2e/test-results/`,
  `e2e/playwright-report/`, `ralph/runs/*.json`, `ralph/work-orders/DASHBOARD.md`, `ralph/DONE.md`.

## 2. Build it

The work order is the spec: build exactly the item's ACs. Reuse what exists. Don't refactor existing code unless the
item says so. Write code through files (Write/Edit tools), never shell echo, `Set-Content` or heredocs. Code, tests and docs together:

- **Tests in both layers** (AGENTS.md rule 7): unit (`backend/tests/unit/`, `frontend/src/**/*.test.ts`) and integration
  (`backend/tests/integration/` with `client` / `github_client`; `e2e/*.spec.ts` for UI — specs import from `./hermetic`).
  Source changes without test changes are rejected by the driver.
- **Hermetic** (rule 3): fake provider, `github_client`, `tmp_path`, `vi.stubGlobal("fetch", …)`, fake timers; never
  the network, the real clock or `backend/.env`.
- **Observability** for every outbound call (`record_call`); **API docs** regenerated after API changes; LF endings.

## 3. Run commands exactly like this

Always from the repository root, exactly in these forms — anything else (`cd`, `Set-Location`, absolute paths,
`&` with a full path, `Start-Process`) is refused and wastes a turn:

| Purpose | Command |
|---|---|
| One backend test file | `backend\.venv\Scripts\python.exe -m pytest -q -p no:randomly backend/tests/unit/test_x.py` |
| Backend lint fix | `backend\.venv\Scripts\python.exe -m ruff check --fix backend` then `backend\.venv\Scripts\python.exe -m ruff format backend` |
| One frontend test file | `npm --prefix frontend run test -- src/x.test.ts` |
| Frontend lint / types | `npm --prefix frontend run lint` · `npm --prefix frontend run typecheck` |
| API docs | `.\scripts\api-docs.ps1` |
| All fast checks (once at the end, again only after a fix) | `.\scripts\test.ps1` |

Don't run `.\scripts\e2e.ps1`: the driver runs it after you finish (write the e2e specs anyway). Don't use skills, web
tools or sub-agents. Never edit any `settings.json`.

## 4. Finish

- `.\scripts\test.ps1` green.
- In `ralph/IMPLEMENTATION_PLAN.md`: mark the item `[x]` and replace any `note:` lines under it with ONE line
  (≤ 200 characters): what you did and what the next iteration must know.
- In the work order: tick (✅) only ACs proved by a passing test; set **Status** to `in-production` if it was `approved`.
- `AGENTS.md` → **Learned**: add at most one line, only for a durable fact the next item needs (not a summary).
- Write one line to `ralph/.iteration-summary`: `WO-nnn-k: <what changed>`. Don't commit; the driver does.

If the item fails twice (your second attempt at green checks fails, or a `note:` shows an earlier failed iteration and
yours fails too), the spec is ambiguous, or the only way forward deletes a test or relaxes an assertion: revert your
source changes, mark the item `- [blocked]` with `NEEDS HUMAN: <one-line reason>`, write the summary, stop.

Never edit `ralph/loop.ps1`, `ralph/PROMPT_*.md`, `scripts/test.ps1`, `scripts/e2e.ps1`, `backend/tests/conftest.py`,
`backend/tests/test_no_network.py`, or an approved work order's header rows (other than Status → in-production). Never
`git commit`, `git push` or use the network. New npm/pip packages only when the item needs them (name them in the summary).
