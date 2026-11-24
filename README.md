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

Multi-user sign-in with GitHub. Each browser session is independent; comments are posted as whoever signed in.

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
copy backend\.env.example backend\.env
.\scripts\dev.ps1            # backend on :8010, frontend on :5180
```

### OAuth App setup

Sign-in requires a GitHub OAuth App (why, and what happens during sign-in: [docs/ARCHITECTURE.md — Security: login](docs/ARCHITECTURE.md#security-login)):

1. Go to **GitHub → Settings → Developer settings → OAuth Apps → New OAuth App**.
2. Set **Homepage URL** to `http://localhost:5180` (or your hosted URL).
3. Set **Authorization callback URL** to `http://localhost:5180/api/auth/callback`.
4. After creating the app, copy the **Client ID** and generate a **Client Secret**.
5. Add both to `backend/.env`:
   ```
   GITHUB_OAUTH_CLIENT_ID=<your client id>
   GITHUB_OAUTH_CLIENT_SECRET=<your client secret>
   ```

Without OAuth configured, set `PROVIDER=fake` to run against built-in sample PRs (this is what the tests use).

For a quick local test without OAuth, set `ALLOW_ENV_TOKEN=true` and add a `GITHUB_TOKEN` (fine-grained PAT with
**Pull requests: Read and write** and **Contents: Read**) — anonymous requests then fall back to that token.

## Checks

```powershell
.\scripts\test.ps1           # fast checks: lint, hermetic guardrails, backend unit + integration, frontend unit, build
.\scripts\e2e.ps1            # Playwright end-to-end suite (fake provider, network-guarded, type-checked specs)
.\scripts\api-docs.ps1       # regenerate docs/apis after any API change (a test fails until you do)
```

Every work order ships **unit and integration tests** (AGENTS.md rule 7), all **hermetic** (rule 3: offline, any
order, never your `backend/.env`, nothing left behind), on **lint-clean** code (rule 9: ruff, ESLint, tsc). The Ralph
driver rejects an item that changes source without tests, and runs every layer, e2e included, after every item.

## Mermaid diagrams

```` ```mermaid ```` fences render as interactive diagrams (flowchart, sequence, class, and others). Each diagram has a **Diagram / Source** toggle, zoom (50 %–400 %, 25 % steps), and drag-to-pan. Comments can be left on the whole diagram or, for flowchart and sequence diagrams, on a specific node or message — clicking a node opens the composer anchored to its source line. Existing comments on a node are shown as an outline on that node; clicking the outline focuses the thread.

## How it is built

Features are built as **work orders** by a Ralph loop: see [ralph/README.md](ralph/README.md),
[ralph/work-orders/README.md](ralph/work-orders/README.md) and the live
[dashboard](ralph/work-orders/DASHBOARD.md). Repository rules are in [AGENTS.md](AGENTS.md).
