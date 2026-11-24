# AGENTS.md — build, test and conventions (read by every Ralph iteration; keep under ~60 lines)

**Don't refactor existing code unless the plan item says so.** Add one line under **Learned** only for a durable fact.

## Layout
- `backend/` FastAPI (`app/`; venv `backend/.venv`). `app/providers/` code hosts behind `CodeHostProvider`: `github.py`, `fake.py`
  (fixtures `app/providers/fixtures/pr_N*.json`, register in `_PR_FIXTURES`/`_FILE_CONTENT_FIXTURES`). `PROVIDER=github|fake`.
- Routes `app/api/` (`prs.py`, `comments.py`, auth); `ProviderError` → envelope in `main.py`; `diff.py`, `anchoring.py`.
- `frontend/` React + Vite + TS (dev :5180, proxies `/api` to :8010). `e2e/` Playwright on the fake provider (:8020).
- `docs/apis/` generated, never hand-edited. `ralph/` work orders, prompts, plan, loop driver.

## Commands (PowerShell 5.1, from the repo root; no `cd`, no absolute paths)
| What | Command |
|---|---|
| Setup / run app | `.\scripts\setup.ps1` · `.\scripts\dev.ps1` |
| All fast checks: lint, hermetic, unit, integration, build | `.\scripts\test.ps1` |
| End-to-end (Playwright, fake provider, :8020) | `.\scripts\e2e.ps1` |
| Lint fix | `backend\.venv\Scripts\python.exe -m ruff check --fix backend` · `... -m ruff format backend` · `npm --prefix frontend run lint -- --fix` |
| Types | `npm --prefix frontend run typecheck` |
| One backend test file | `backend\.venv\Scripts\python.exe -m pytest -q -p no:randomly backend/tests/unit/test_x.py` |
| One frontend test file | `npm --prefix frontend run test -- src/x.test.ts` |
| API docs | `.\scripts\api-docs.ps1` |
| Work order dashboard | `.\scripts\wo-dashboard.ps1` |

## Conventions
1. **Observability first**: every outbound code-host call goes through `app.observability.record_call(...)`; never record tokens, auth headers or bodies.
2. **API docs follow the interface**: any route/model change ⇒ `.\scripts\api-docs.ps1` and commit `docs/apis/` (`test_api_docs` enforces).
3. **Tests in both layers** for every source change: unit (`backend/tests/unit/`, `frontend/src/**/*.test.ts(x)`) and integration
   (`backend/tests/integration/` with `client` / `github_client`; `e2e/*.spec.ts` for UI). Name tests after the AC. Deleting a test or relaxing an assertion needs a human.
4. **Hermetic tests**: no network or DNS (loopback only); env scrubbed; never read `backend/.env`; random order (rerun with
   `-p randomly -p "randomly_seed=N"`); no files left in the tree (use `tmp_path`); no real clock/randomness in assertions.
   Frontend: `fetch`/`WebSocket` throw unless stubbed (`vi.stubGlobal`). e2e specs import `test`/`expect` from `./hermetic`;
   only 127.0.0.1:8020 is reachable (not `localhost`).
5. **Provider interface**: UI and API talk to `CodeHostProvider`, never GitHub code directly.
6. **No secrets**: never read, print or commit `backend/.env` or a token.
7. **Lint clean**: ruff + ruff format; ESLint zero warnings; `tsc`. Fix code rather than disabling a rule.
8. **Docs**: update what a change affects (README, this file, work order AC ticks).

## Gotchas
- PowerShell 5.1: native stderr aborts under `$ErrorActionPreference = "Stop"` — use `Continue` and check exit codes; keep `.ps1` ASCII;
  commit with `git commit -F <file>`, not `-m` with quotes.
- Write code with the Write/Edit tools or Python files, never shell echo or heredocs (Bash collapses `\` and `\n`).
- LF line endings everywhere (`.gitattributes`); in Python write with `newline="\n"`.
- e2e: FakeProvider comment state is shared across specs — a spec that posts comments uses its own fake PR (PRs 10–18 exist for this).
  Guard `page.route` handlers to the method you mean (POST), or GETs are blocked too. Avatars are initials SVGs; never load `author_avatar_url`.
- WO-010 auth: signed-out backend tests use the `anon_client` fixture; the e2e `page` fixture signs in as fake-reviewer;
  `ALLOW_ENV_TOKEN=true` lets `/api/auth/me` fall back to the `.env` token.
- react-hooks v7: no synchronous `setState` at the top of a `useEffect` (`set-state-in-effect`); no `ref.current = x` in render
  (wrap in `useLayoutEffect`). `vitest.config.ts` needs the `react()` plugin for TSX tests.
- Mermaid 11: top-level `htmlLabels: false`, or labels go into foreignObject and DOMPurify strips them. DOMPurify strips `data-*`
  values: recover source via `code.textContent`, kept in a stable ref (React clears the original `pre/code` after `createRoot`).
  SVG node ids look like `{renderId}-flowchart-{id}-{n}`: match `(?:^|-)flowchart-{id}-\d+$`.
- `applyHighlights` must never `normalize()` React-owned DOM or wrap marks around a `.md-mermaid` box.

## Learned
- Comments API: GET `.../comments` returns `{threads, status_unavailable}`; word ranges ride in a `<!-- mdprc:{...} -->` marker (`anchoring.py`); PR 13 is the unmarked-quote fixture.
