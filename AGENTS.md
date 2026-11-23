# AGENTS.md — how to build, run and test this repo

Short operational facts for humans and for every Ralph loop iteration. Keep it current and short; the loop may add
facts it learned (one line each) under **Learned**.

## Layout

- `backend/` — FastAPI app (`app/`), tests (`tests/unit/`, `tests/integration/`, guardrails in `tests/test_*.py`), venv in `backend/.venv`.
  - `app/providers/` — code-host providers behind `CodeHostProvider` (`base.py`): `github.py` (real), `fake.py`
    (fixtures in `app/providers/fixtures/`, used by all tests and e2e). Pick with `PROVIDER=github|fake`.
  - `app/observability/` — every outbound call to a code host is recorded here.
  - `app/api/` — routers. `app/cli.py` — `export-api-docs`.
- `frontend/` — React + Vite + TS. Dev server :5180 proxies `/api` to the backend on :8010.
- `e2e/` — Playwright end-to-end suite; runs the built app with `PROVIDER=fake`.
- `docs/apis/` — generated REST API reference and `openapi.json`. Never edit by hand.
- `ralph/` — the factory: work orders, prompts, plan, loop driver.

## Commands (PowerShell, from the repo root)

| What | Command |
|---|---|
| First-time setup | `.\scripts\setup.ps1` |
| Run the app | `.\scripts\dev.ps1` |
| **Fast checks**: backend unit + integration + guardrails, frontend unit + type-check + build (must be green to finish an item) | `.\scripts\test.ps1` |
| End-to-end suite (run by the driver after every item) | `.\scripts\e2e.ps1` |
| Regenerate API docs | `.\scripts\api-docs.ps1` |
| Work order dashboard | `.\scripts\wo-dashboard.ps1` |

## Standing rules

1. **Observability first.** Every new outbound call (GitHub REST/GraphQL, raw content, any future provider) goes
   through `app.observability.record_call(...)` — method, route template, status, latency, rate-limit remaining,
   correlation id. Never record tokens, `Authorization` headers, or file/comment bodies.
2. **API docs follow the interface.** Any change to a route, request or response model ⇒ run `scripts\api-docs.ps1`
   and commit `docs/apis/`. `tests/integration/test_api_docs.py` fails while they are stale.
3. **Tests never touch the network.** Backend tests and e2e use the fake provider. `tests/test_no_network.py` guards it.
4. **No secrets.** Never read, print or write `backend/.env` or any token. The token lives only in the backend.
5. **Provider interface.** UI and API code talk to `CodeHostProvider`, never to GitHub-specific code directly.
6. **Line endings.** LF everywhere (`.gitattributes`). Don't introduce CRLF.
7. **Tests: unit AND integration for every work order, written and run.** Every work order ships both layers, and
   every plan item that changes source code adds or changes tests (the loop driver rejects an item that doesn't):
   - **Unit** — one module in isolation, no app, no HTTP: `backend/tests/unit/` (parsers, anchoring rules, providers
     with stubbed responses, fake fixtures) and `frontend/src/**/*.test.ts(x)` (vitest: renderer, selection mapping).
   - **Integration** — through the running app: `backend/tests/integration/` with the `client` fixture (whole app,
     fake provider) and the `github_client` fixture (whole app, real GitHub provider, canned HTTP via
     `httpx.MockTransport`); and for UI behaviour, Playwright specs in `e2e/`.
   - Name tests after the AC they prove (`AC-3` in the docstring or test name). Each AC row's "How it is checked"
     says which layer(s). Run `scripts\test.ps1` (unit + integration + guardrails) and, for UI items,
     `scripts\e2e.ps1`; the driver re-runs both after every item.
   - You may adjust tests of code you change. Deleting tests or relaxing an assertion needs a *needs human* note.
8. **Docs.** Update the docs a change affects (README, this file, work order AC ticks).

## Learned

- Fake provider fixtures are JSON files in `backend/app/providers/fixtures/`; each PR needs `pr_N.json` (PullRequest fields) and `pr_N_files.json` (list of ChangedFile fields). Register them in `_PR_FIXTURES` in `fake.py`.
- The sandbox in this environment requires explicit approval to run Python binaries; if `test_api_docs.py` fails, run `.\scripts\api-docs.ps1` to regenerate the docs.
- `GET /api/prs?url=` route is in `backend/app/api/prs.py`; ProviderError exceptions are handled by the app-level exception handler in `main.py`.
- e2e Playwright suite is in `e2e/` (bundled Chromium, base URL `http://127.0.0.1:8020` - not `localhost`, which resolves to ::1 first on Windows while uvicorn listens on 127.0.0.1). `scripts/e2e.ps1` builds the frontend, starts the backend on :8020 with `PROVIDER=fake`, then runs Playwright.
- The agent sandbox blocks `npx`/Playwright; the loop driver runs `scripts\e2e.ps1` itself after every item. Still write the e2e specs.
- `get_file(ref, path, sha)` is in `backend/app/providers/`; file content fixtures are `pr_N_file_content.json` (a `{path: text}` JSON dict) in `fixtures/`, registered in `_FILE_CONTENT_FIXTURES` in `fake.py`. The route `/api/prs/{owner}/{repo}/{number}/file?path=` is in `prs.py`. Diff parsing (patch → changed/commentable line lists) is in `backend/app/diff.py`.
