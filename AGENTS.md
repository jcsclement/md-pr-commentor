# AGENTS.md — how to build, run and test this repo

Short operational facts for humans and for every Ralph loop iteration. Keep it current and short; the loop may add
facts it learned (one line each) under **Learned**.

## Layout

- `backend/` — FastAPI app (`app/`), tests (`tests/`), venv in `backend/.venv`.
  - `app/providers/` — code-host providers behind `CodeHostProvider` (`base.py`): `github.py` (real), `fake.py`
    (fixtures in `app/providers/fixtures/`, used by all tests and e2e). Pick with `PROVIDER=github|fake`.
  - `app/observability/` — every outbound call to a code host is recorded here.
  - `app/api/` — routers. `app/cli.py` — `export-api-docs`.
- `frontend/` — React + Vite + TS. Dev server :5180 proxies `/api` to the backend on :8010.
- `e2e/` — Playwright suite; runs the app with `PROVIDER=fake`.
- `docs/apis/` — generated REST API reference and `openapi.json`. Never edit by hand.
- `ralph/` — the factory: work orders, prompts, plan, loop driver.

## Commands (PowerShell, from the repo root)

| What | Command |
|---|---|
| First-time setup | `.\scripts\setup.ps1` |
| Run the app | `.\scripts\dev.ps1` |
| **Fast checks** (must be green to finish an item) | `.\scripts\test.ps1` |
| End-to-end suite (slow check; created by WO-002) | `.\scripts\e2e.ps1` |
| Regenerate API docs | `.\scripts\api-docs.ps1` |
| Work order dashboard | `.\scripts\wo-dashboard.ps1` |

## Standing rules

1. **Observability first.** Every new outbound call (GitHub REST/GraphQL, raw content, any future provider) goes
   through `app.observability.record_call(...)` — method, route template, status, latency, rate-limit remaining,
   correlation id. Never record tokens, `Authorization` headers, or file/comment bodies.
2. **API docs follow the interface.** Any change to a route, request or response model ⇒ run `scripts\api-docs.ps1`
   and commit `docs/apis/`. `tests/test_api_docs.py` fails while they are stale.
3. **Tests never touch the network.** Backend tests and e2e use the fake provider. `tests/test_no_network.py` guards it.
4. **No secrets.** Never read, print or write `backend/.env` or any token. The token lives only in the backend.
5. **Provider interface.** UI and API code talk to `CodeHostProvider`, never to GitHub-specific code directly.
6. **Line endings.** LF everywhere (`.gitattributes`). Don't introduce CRLF.
7. **Tests.** Add tests for new behaviour; you may adjust tests of code you change. Deleting tests or relaxing an
   assertion needs a *needs human* note in the plan.
8. **Docs.** Update the docs a change affects (README, this file, work order AC ticks).

## Learned

- Fake provider fixtures are JSON files in `backend/app/providers/fixtures/`; each PR needs `pr_N.json` (PullRequest fields) and `pr_N_files.json` (list of ChangedFile fields). Register them in `_PR_FIXTURES` in `fake.py`.
- The sandbox in this environment requires explicit approval to run Python binaries; if `test_api_docs.py` fails, run `.\scripts\api-docs.ps1` to regenerate the docs.
- `GET /api/prs?url=` route is in `backend/app/api/prs.py`; ProviderError exceptions are handled by the app-level exception handler in `main.py`.
- e2e Playwright suite is in `e2e/`; config uses `channel: "msedge"` (system Edge, always present on Windows 10/11); `scripts/e2e.ps1` builds the frontend, starts the backend on :8020 with `PROVIDER=fake`, then runs Playwright. Run `.\scripts\e2e.ps1` after any UI change to verify AC-6..AC-9 of WO-002.
- Sandbox in this environment also blocks running `npx`/Playwright from agent invocations; run `.\scripts\e2e.ps1` manually from the repo root if the agent cannot.
