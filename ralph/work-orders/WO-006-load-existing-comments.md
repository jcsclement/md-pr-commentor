# WO-006: Load the PR's existing review comments on the selected Markdown file into the right pane

| Field | Value |
|---|---|
| **Id** | WO-006 |
| **Status** | in-review |
| **Branch** | `ralph/20261122-wo006-008-007` |
| **PR** | Giftlin2026/md-pr-commenter#5 |
| **Priority** | P2 |
| **Size** | M |
| **Source** | Setup session design question, 2026-11-22 (product owner chose: load existing .md comments) |
| **Stage** | feature line · depends on WO-005 |
| **Areas** | `backend/app/providers/` · `backend/app/api/comments.py` · `frontend/src/components/` · `e2e/` · `docs/apis/` |
| **Drafted by / on** | agent (setup session) · 2026-11-22 |
| **Approved by / on** | product owner, in chat · 2026-11-22 |

## 1. Goal

When a file opens, the right pane shows the review comments already on it — from GitHub's UI, other reviewers, or
earlier sessions of this app — as threads, each linked to the block it is about, so the reviewer doesn't repeat
existing feedback.

## 2. Current behaviour (evidence)

After WO-005: the right pane shows only comments posted in the current session.

## 3. Decisions

| Question | Decision |
|---|---|
| Source | `GET /repos/{o}/{r}/pulls/{n}/comments` (all pages), filtered to the selected path; threads built from `in_reply_to_id` |
| Order | By anchor line in the document; file-level comments first; outdated last |
| Anchoring | A thread with a current `line` / `start_line` highlights those blocks. A thread whose position is outdated (`line` is null) is listed under "Outdated" with its `original_line` and is not highlighted |
| Content | Author avatar + login, relative time, body rendered as Markdown (sanitised, same renderer without line mapping), "View on GitHub" link |
| Counts | Each file in the left pane shows its comment count (one extra call per PR, not per file) |
| Refresh | A refresh button in the right pane; no polling |

## 4. Acceptance criteria

| Id | Criterion | How it is checked | Done |
|---|---|---|---|
| AC-1 | Provider `list_comments(ref)` for GitHub (pagination) and fake (fixture threads on `README.md`, including a reply, a multi-line, a file-level and an outdated comment) | provider tests | ✅ |
| AC-2 | `GET /api/prs/{owner}/{repo}/{number}/comments?path=` returns threads (root + replies, sorted) with anchor, outdated flag, author, timestamps, html_url, and whether the token's user wrote each comment (`is_own`, from `GET /user`, cached per process) | API tests | ✅ |
| AC-3 | `GET /api/prs?url=` file entries include `comment_count` | API test | ✅ |
| AC-4 | Right pane lists the threads in document order; clicking a thread scrolls to and highlights its blocks; blocks with comments show a margin badge, and clicking the badge selects the thread | e2e | ✅ |
| AC-5 | Outdated and file-level threads are shown as described; comment bodies are sanitised Markdown | vitest + e2e | ✅ |
| AC-6 | Fast checks and e2e green; API docs regenerated; GitHub calls recorded | standard checks | ✅ |
| AC-7 | Unit and integration tests listed in §7 exist, name the ACs they prove, are hermetic (AGENTS.md rule 3) and pass; lint is clean (rule 9) | `scripts\test.ps1` (lint, hermetic guardrails, unit, integration) + `scripts\e2e.ps1` (hermetic fixture) | ✅ |

## 5. Plan items for the Ralph loop

```text
- [ ] WO-006-1 (M, backend): list_comments, threads, is_own, comment_count, API docs. Acceptance: AC-1..AC-3
- [ ] WO-006-2 (M, frontend + e2e): thread list, badges, scroll/highlight both ways, outdated section. Acceptance: AC-4..AC-6
```

## 6. Constraints

AGENTS.md rules.

## 7. Test expectations

**Unit**: `backend/tests/unit/test_threads.py` (thread building from `in_reply_to_id`, ordering, outdated and
file-level handling), `backend/tests/unit/test_list_comments_provider.py` (pagination on stubbed responses, fake
fixtures; AC-1); frontend `src/components/threads.test.ts` (document-order sorting, anchor → block mapping).

**Integration**: `backend/tests/integration/test_comments_list_api.py` (`GET .../comments?path=` and `comment_count`
through the app with the fake provider and with `github_client` including `GET /user` for `is_own`; AC-2, AC-3);
Playwright `e2e/threads.spec.ts` (threads listed, badges, scroll/highlight both ways, outdated section; AC-4, AC-5).

All tests are **hermetic** (AGENTS.md rule 3: offline, any order, no `backend/.env`, no leftovers; e2e specs import from `./hermetic`) and the code is **lint-clean** (rule 9).

## 8. Out of scope

Replying, editing, deleting (WO-007); resolving threads (GraphQL; a later work order if wanted); PR conversation
(issue) comments and review summaries.

## 9. Open questions

None.
