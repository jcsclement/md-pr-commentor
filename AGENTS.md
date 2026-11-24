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

## Commands (PowerShell, always from the repo root — no `cd`, no absolute paths)

| What | Command |
|---|---|
| First-time setup | `.\scripts\setup.ps1` |
| Run the app | `.\scripts\dev.ps1` |
| **Fast checks**: lint (ruff, ruff format, ESLint, tsc), hermetic guardrails, backend unit + integration, frontend unit, build (must be green to finish an item) | `.\scripts\test.ps1` |
| Auto-fix lint and formatting | `backend\.venv\Scripts\python.exe -m ruff check --fix backend` · `backend\.venv\Scripts\python.exe -m ruff format backend` · `npm --prefix frontend run lint -- --fix` |
| One backend test file | `backend\.venv\Scripts\python.exe -m pytest -q -p no:randomly backend/tests/unit/test_x.py` |
| One frontend test file | `npm --prefix frontend run test -- src/x.test.ts` (loads the hermetic setup) |
| One backend test file | `backend\.venv\Scripts\python.exe -m pytest -q -p no:randomly backend/tests/unit/test_x.py` |
| One frontend test file | `npm --prefix frontend run test -- src/x.test.ts` (loads the hermetic setup) |
| End-to-end suite (run by the driver after every item) | `.\scripts\e2e.ps1` |
| Regenerate API docs | `.\scripts\api-docs.ps1` |
| Work order dashboard | `.\scripts\wo-dashboard.ps1` |

## Standing rules

1. **Observability first.** Every new outbound call (GitHub REST/GraphQL, raw content, any future provider) goes
   through `app.observability.record_call(...)` — method, route template, status, latency, rate-limit remaining,
   correlation id. Never record tokens, `Authorization` headers, or file/comment bodies.
2. **API docs follow the interface.** Any change to a route, request or response model ⇒ run `scripts\api-docs.ps1`
   and commit `docs/apis/`. `tests/integration/test_api_docs.py` fails while they are stale.
3. **Hermetic tests.** Every test gives the same result on any machine, offline, in any order, and leaves nothing
   behind. Guards (each has its own test, so a broken guard fails loudly):
   - backend (`tests/conftest.py`, checked by `tests/test_no_network.py`): socket connects and DNS lookups to
     anything but loopback raise; app env vars, proxies and `backend/.env` are never seen (scrubbed env, tests run
     in `tests/`); settings, provider and recorder reset around each test; random order (pytest-randomly — rerun a
     failure with `-p randomly -p "randomly_seed=N"`); the session fails if tests create or change files in the
     working tree (use `tmp_path`).
   - frontend unit (`src/test/hermetic.ts`): `fetch` and `WebSocket` throw unless a test stubs them
     (`vi.stubGlobal`); shuffled order; UTC; mocks restored after each test.
   - e2e (`e2e/hermetic.ts`): every spec imports `test`/`expect` from `./hermetic` (enforced by `scripts\e2e.ps1`);
     the browser may only reach the app on 127.0.0.1:8020, other requests are aborted and fail the test; the backend
     runs with `PROVIDER=fake`, no token, and a temp working directory (never `backend/.env`).
   - No real clock or randomness in assertions: inject time/ids or compare shapes.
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
     says which layer(s). Run `scripts\test.ps1` (lint + hermetic + unit + integration) and, for UI items,
     `scripts\e2e.ps1`; the driver re-runs both after every item. All tests follow rule 3 (hermetic).
   - You may adjust tests of code you change. Deleting tests or relaxing an assertion needs a *needs human* note.
8. **Docs.** Update the docs a change affects (README, this file, work order AC ticks).
9. **Lint clean.** Backend: `ruff check` and `ruff format --check` (config in `backend/pyproject.toml`). Frontend:
   ESLint with zero warnings (`frontend/eslint.config.js`: TypeScript, React hooks, no `console`/`debugger`) and
   `tsc`. e2e specs: type-checked by `scripts\e2e.ps1`. Fix the code rather than disabling a rule; an inline disable
   needs a reason in the same comment.

## Learned

- Fake fixtures: `backend/app/providers/fixtures/` — `pr_N.json`, `pr_N_files.json`, `pr_N_file_content.json` (`{path: text}`), images under `raw/<owner>/<repo>/`; register PRs in `_PR_FIXTURES` / `_FILE_CONTENT_FIXTURES` (`fake.py`).
- Routes: `backend/app/api/prs.py` (PR, file, raw), `comments.py` (comments); `ProviderError` → error envelope in `main.py`; diff parsing in `backend/app/diff.py`, anchoring in `anchoring.py`.
- e2e: base URL `http://127.0.0.1:8020` (not `localhost`); bundled Chromium; the driver runs `scripts\e2e.ps1` after every item — the agent doesn't.
- Thread author avatars in `CommentsPane` are rendered as deterministic initials-based SVG data URIs (never the external `author_avatar_url`). This keeps all e2e specs hermetic — do not add `<img src={author_avatar_url}>` back.
- `eslint-plugin-react-hooks` v7 adds `react-hooks/set-state-in-effect` which forbids synchronous `setState` at the top level of a `useEffect` body; call it from async `.then()` callbacks or event handlers instead. e2e avatar images from `avatars.githubusercontent.com` must be stubbed via `page.route('**/avatars.githubusercontent.com/**', route => route.fulfill({...}))` before navigation — `page.route` takes precedence over the context-level network guard.
- GET .../comments now returns `{threads, status_unavailable}` envelope (WO-008-1); GraphQL thread status recorded with route `ReviewThreadStatus`; `python -m app.cli` is blocked by hook — regenerate docs by running a temporary `conftest.py` with `pytest_configure` calling `export_api_docs(False)` before the hermetic snapshot.
- FakeProvider `_comments` is shared across all e2e specs in one process: give each spec its own PR fixture to prevent cross-spec state pollution; guard `page.route` handlers to POST-only or GET requests are blocked too.
- WO-009: word-range marker `<!-- mdprc:{...} -->` is encoded/stripped/parsed in `app/anchoring.py`; `ThreadOut`/`ReplyOut` carry `range: WordRange | null`; `CommentEditIn` (extends `CommentBodyIn`) carries optional `range` for PATCH; PR 13 fixture is the unmarked-quote fallback fixture for AC-8.
- WO-011: mermaid source recovered via `code.textContent` (DOMPurify strips data-* attribute values); MermaidDiagram mounts via `createRoot` in `useLayoutEffect [html]`; vitest.config.ts needs `react()` plugin for TSX tests; use combined DiagramState union (not separate svgHtml/error) to satisfy react-hooks/set-state-in-effect.
- react-hooks/refs: `ref.current = value` is forbidden in the render body; wrap in `useLayoutEffect(() => { ref.current = value; })` (no deps) for a stable-ref-to-latest-callback pattern.
- Mermaid flowchart SVG g element ids use `{renderId}-flowchart-{nodeId}-{n}` when a diagramId is set; match with suffix regex `(?:^|-)flowchart-{id}-\d+$` to handle both prefixed and unprefixed forms.
- WO-011 AC-9: pass a stable `diagramCommentedRef` (useRef from DocumentPane) to MermaidDiagram — never re-read `div.querySelector("code")` after `createRoot` renders, as React clears the original pre/code content.
