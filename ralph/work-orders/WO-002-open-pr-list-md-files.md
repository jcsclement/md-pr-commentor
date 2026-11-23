# WO-002: Open a PR from its link and list its changed Markdown files (left pane), with the e2e harness

| Field | Value |
|---|---|
| **Id** | WO-002 |
| **Status** | in-review |
| **Branch** | `ralph/plan-20261122` |
| **PR** | Giftlin2026/md-pr-commenter#1 |
| **Priority** | P1 |
| **Size** | M |
| **Source** | Product owner request in chat, 2026-11-22 (features 2 and 4: "user provides a GitHub PR link"; "left pane lists all .md files changed in the PR") |
| **Stage** | feature line · depends on WO-001 |
| **Areas** | `backend/app/providers/` (`base.py`, `github.py`, `fake.py`, `fixtures/`) · `backend/app/api/prs.py` · `backend/tests/` · `frontend/src/` · `e2e/` · `scripts/e2e.ps1` · `docs/apis/` |
| **Drafted by / on** | agent (setup session) · 2026-11-22 |
| **Approved by / on** | product owner, in chat · 2026-11-22 |

## 1. Goal

The user pastes a pull request link, the app loads the PR, and the left pane lists every Markdown file the PR changes,
so they can pick one to review. This WO also sets up the Playwright suite every later UI work order adds to.

## 2. Current behaviour (evidence)

WO-001 skeleton (2026-11-22): the PR-link form validates the link client-side only (`frontend/src/App.tsx`,
`frontend/src/prUrl.ts`); `CodeHostProvider` has only `parse_url` (`backend/app/providers/base.py`); there is no e2e suite.

## 3. Decisions

| Question | Decision |
|---|---|
| Which files count as Markdown | Extensions `.md` and `.markdown`, case-insensitive |
| Statuses shown | added, modified, renamed (shows "old → new"), removed. Removed files are listed greyed out and can't be opened (nothing to render at head) |
| Order | Repository path order, grouped by folder |
| Big PRs | Follow GitHub pagination (100 per page) up to GitHub's 3000-file limit; say so if the PR has more |
| Remember the PR | The PR link is put in the page URL (`?pr=<link>`) so a reload or a shared local link reopens it; selected file in `&file=` |
| Fake provider | Sample PR `https://github.com/octo/handbook/pull/7` with: `README.md` (modified), `docs/guide.md` (added), `docs/setup.markdown` (renamed from `docs/install.md`), `docs/old.md` (removed), `src/app.py` and `docs/images/flow.png` (not Markdown). A second sample PR `…/pull/8` has no Markdown changes |

## 4. Acceptance criteria

| Id | Criterion | How it is checked | Done |
|---|---|---|---|
| AC-1 | `CodeHostProvider` gains `get_pull_request(ref)` (title, number, state, author, base/head SHA, html_url) and `list_changed_files(ref)` (path, previous path, status, additions, deletions, patch or none); both GitHub and fake implement them | provider tests (GitHub via a stubbed `httpx` transport, never the network) | ✅ |
| AC-2 | `GET /api/prs?url=<link>` returns the PR summary and its Markdown files only, with status and previous path; an invalid link is 422 `invalid_pr_url` | API test against the fake provider | ✅ |
| AC-3 | GitHub errors map to the envelope: 404 → 404 `pr_not_found` ("not found or the token can't see it"), 401 → 502 `github_auth_failed`, 403 rate limit → 429 `rate_limited` with reset time, network errors → 502 `github_unreachable` | API tests with stubbed responses | ✅ |
| AC-4 | GitHub pagination is followed for files; a PR with more than 3000 files shows a "list truncated by GitHub" note | provider test with a stubbed 2-page response | ✅ |
| AC-5 | Every GitHub call goes through `_request` and is recorded with its route template | observability test asserts the records for one `GET /api/prs` | ✅ |
| AC-6 | Left pane: submitting a valid link loads the PR (title, #number, state shown in the header) and lists the Markdown files grouped by folder with a status badge; removed files greyed and not clickable; a PR with no Markdown changes says so; errors shown in the alert bar | e2e | ✅ |
| AC-7 | The PR link and selected file are kept in the page URL; reloading reopens the same PR and file | e2e | ✅ |
| AC-8 | Playwright suite in `e2e/` runs the built app against the backend with `PROVIDER=fake` on its own port; `scripts\e2e.ps1` runs it and exits non-zero on failure; `README.md` and `AGENTS.md` document it | run `scripts\e2e.ps1` | ✅ |
| AC-9 | Fast checks and e2e green; API docs regenerated | `scripts\test.ps1`, `scripts\e2e.ps1`, `tests/integration/test_api_docs.py` | ✅ |
| AC-10 | Unit and integration tests listed in §7 exist, name the ACs they prove, are hermetic (AGENTS.md rule 3) and pass; lint is clean (rule 9) | `scripts\test.ps1` (lint, hermetic guardrails, unit, integration) + `scripts\e2e.ps1` (hermetic fixture) | ✅ |

## 5. Plan items for the Ralph loop

```text
- [ ] WO-002-1 (M, backend providers + api): data classes, get_pull_request/list_changed_files for GitHub and fake
      (fixtures for PR 7 and 8), error mapping, pagination, GET /api/prs, API docs. Acceptance: AC-1..AC-5
- [ ] WO-002-2 (M, frontend + e2e): left pane, PR header, URL state; Playwright harness + scripts/e2e.ps1; e2e for
      AC-6, AC-7. Acceptance: AC-6..AC-9
```

## 6. Constraints

- AGENTS.md rules (observability first, provider interface, no network in tests, API docs, LF).
- The token never reaches the browser; responses carry no token or auth headers.

## 7. Test expectations

**Unit** (`backend/tests/unit/`): `test_pr_providers.py` (fake fixtures, GitHub provider on stubbed responses,
error mapping, pagination, 3000-file truncation; AC-1, AC-3, AC-4); frontend `src/prUrl.test.ts`.

**Integration**: `backend/tests/integration/test_prs_api.py` (`GET /api/prs` with the fake provider, and with the real
GitHub provider on canned HTTP via `github_client`: envelope for 404 and rate limit; observability records; AC-2, AC-3,
AC-5); Playwright `e2e/files.spec.ts` (AC-6, AC-7).

All tests are **hermetic** (AGENTS.md rule 3: offline, any order, no `backend/.env`, no leftovers; e2e specs import from `./hermetic`) and the code is **lint-clean** (rule 9).

## 8. Out of scope

Rendering (WO-003); comments (WO-005+); GitLab/Azure DevOps; GitHub Enterprise Server.

## 9. Open questions

None.
