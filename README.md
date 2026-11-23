# md-pr-commenter

Review the Markdown files of a GitHub pull request the way a reader sees them: rendered, not as raw source. Paste a PR
link, pick a changed `.md` file, select text or an image in the rendered view, and comment. Comments are posted to the
PR on GitHub as inline review comments, anchored to the source lines of the selection.

```
┌───────────────┬──────────────────────────────────┬───────────────────┐
│ Changed .md   │ Rendered file at PR head         │ Comments          │
│ files         │ (read-only, changed blocks       │ (existing threads │
│               │  marked in the margin)           │  + new comments)  │
└───────────────┴──────────────────────────────────┴───────────────────┘
```

Single-user, runs locally. Comments post as the owner of the GitHub token.

## Stack

| Part | Choice |
|---|---|
| Backend | Python 3.12+ · FastAPI · httpx — talks to GitHub, holds the token, proxies images |
| Frontend | TypeScript · React · Vite — three-pane UI, Markdown rendering with source-line mapping |
| Tests | pytest (fake GitHub provider, no network) · vitest · Playwright e2e against the fake provider |
| Code hosts | GitHub.com, behind a provider interface (`backend/app/providers/`) so others can be added later |

## Getting started

```powershell
.\scripts\setup.ps1          # backend venv + frontend npm install
copy backend\.env.example backend\.env   # then put your token in GITHUB_TOKEN
.\scripts\dev.ps1            # backend on :8010, frontend on :5180
```

Token: a fine-grained personal access token with **Pull requests: Read and write** and **Contents: Read** on the
repositories you review. It stays in `backend/.env` (git-ignored) and never reaches the browser.

Without a token, set `PROVIDER=fake` to run against built-in sample PRs (this is what the tests use).

## Checks

```powershell
.\scripts\test.ps1           # fast checks: lint, hermetic guardrails, backend unit + integration, frontend unit, build
.\scripts\e2e.ps1            # Playwright end-to-end suite (fake provider, network-guarded, type-checked specs)
.\scripts\api-docs.ps1       # regenerate docs/apis after any API change (a test fails until you do)
```

Every work order ships **unit and integration tests** (AGENTS.md rule 7), all **hermetic** (rule 3: offline, any
order, never your `backend/.env`, nothing left behind), on **lint-clean** code (rule 9: ruff, ESLint, tsc). The Ralph
driver rejects an item that changes source without tests, and runs every layer, e2e included, after every item.

## How it is built

Features are built as **work orders** by a Ralph loop: see [ralph/README.md](ralph/README.md),
[ralph/work-orders/README.md](ralph/work-orders/README.md) and the live
[dashboard](ralph/work-orders/DASHBOARD.md). Repository rules are in [AGENTS.md](AGENTS.md).
