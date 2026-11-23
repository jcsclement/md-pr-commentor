# WO-008: Show each comment thread's status in the right pane, kept current automatically

| Field | Value |
|---|---|
| **Id** | WO-008 |
| **Status** | in-review |
| **Branch** | `ralph/20261122-wo006-008-007` |
| **PR** | Giftlin2026/md-pr-commenter#5 |
| **Priority** | P2 |
| **Size** | M |
| **Source** | Product owner request in chat, 2026-11-22 ("add a work order to show the status of the comments as well on the right"); design answers below |
| **Stage** | feature line · depends on WO-006 (threads in the right pane) and WO-005 (posting) · built right after WO-006, before reply / edit / delete |
| **Areas** | `backend/app/providers/` (`base.py`, `github.py`, `fake.py`, `fixtures/`) · `backend/app/api/comments.py` · `frontend/src/components/CommentsPane.tsx` · `frontend/src/` · `e2e/` · `docs/apis/` |
| **Drafted by / on** | agent (setup session) · 2026-11-22 |
| **Approved by / on** | product owner, in chat · 2026-11-22 |

## 1. Goal

The reviewer sees at a glance which comment threads on the open file still need attention: whether each thread is
resolved or unresolved, whether the code it was about has since changed (outdated), how many replies it has and when
it last changed — and, for comments they write in the app, whether the comment is still posting, was posted, or
failed. The status stays current on its own while the app is open.

## 2. Current behaviour (evidence)

Verified 2026-11-22 on `main` (`79ca398`):

- WO-005: the right pane lists only comments posted in the current session (`frontend/src/components/CommentsPane.tsx`);
  a failed post shows an error inside the composer, not on a comment.
- WO-006 (approved, not built): loads existing review comments as threads via REST; outdated threads (`line` is null)
  go under "Outdated"; refresh is a button only ("no polling").
- Thread resolution is not exposed by the REST review-comments API; it is in GraphQL (`PullRequestReviewThread`).

## 3. Decisions (product owner, 2026-11-22)

| Question | Decision |
|---|---|
| Statuses shown | **Resolved / unresolved** (thread), **Outdated** (thread), **Posting / posted / failed** (comments written in this app), **Replies count + last activity** (thread) |
| Change status from the app | **No** — read-only badges; resolving and unresolving stay on GitHub. (A resolve button can be a later work order.) |
| Keeping it current | **Auto-refresh every 60 s** while the app is open, plus on file open and the WO-006 Refresh button. This replaces WO-006's "no polling" for thread data |
| Build order | **After WO-006, as WO-008**: WO-006 → WO-008 → WO-007 |
| Source of thread status | GitHub GraphQL `pullRequest.reviewThreads` (`id`, `isResolved`, `isOutdated`, `path`, `line`, `startLine`, `comments { totalCount, nodes { databaseId, createdAt, updatedAt } }`), paged; matched to WO-006's REST threads by the root comment's `databaseId` |
| Badges | Unresolved: neutral "Open" · Resolved: green "Resolved" (card dimmed, collapsed to its first line, expandable) · Outdated: amber "Outdated" (can combine with either) · Posting: grey spinner "Posting…" · Failed: red "Failed" with **Retry** and **Discard** · Replies: "3 replies" · Last activity: relative time ("5 min ago"), exact time on hover |
| Summary | Above the list: "4 open · 2 resolved · 1 outdated" for the open file; each count filters the list when clicked (click again to clear) |
| Polling rules | Poll only while the browser tab is visible (pause when hidden, refresh at once when it becomes visible again); stop polling after a rate-limit or auth error and show "Auto-refresh paused: <reason>" with a Resume button; never overlap two refreshes |
| Local delivery state | A comment written in the app appears in the list immediately as "Posting…"; on success it becomes the GitHub comment (badge disappears, it then has the thread's status); on failure it stays as "Failed" with the error and Retry / Discard. Failed drafts survive switching files but not a page reload |

## 4. Acceptance criteria

| Id | Criterion | How it is checked | Done |
|---|---|---|---|
| AC-1 | Provider method `list_thread_status(ref)` returns, per review thread, root comment id, path, resolved, outdated, reply count and last-activity time; GitHub via one paged GraphQL query (cursor pagination, ≤ 100 threads per page); fake from fixtures with resolved, outdated and multi-reply threads | unit `tests/unit/test_thread_status_provider.py` (stubbed GraphQL responses incl. 2 pages and a GraphQL `errors` payload) | ✅ |
| AC-2 | `GET /api/prs/{owner}/{repo}/{number}/comments?path=` (WO-006) includes per thread `status: {resolved, outdated, replies, last_activity}`; a GraphQL failure degrades to threads without status plus a `status_unavailable` reason, not a 5xx | integration `tests/integration/test_comment_status_api.py` (fake and `github_client`) | ✅ |
| AC-3 | GraphQL calls are recorded by observability as `POST /graphql` with the operation name (`ReviewThreadStatus`) as the route; no query variables, bodies or comment text in records | integration test asserting the record | ✅ |
| AC-4 | Each thread card shows the badges from §3 (Open / Resolved / Outdated, replies, last activity); resolved threads are dimmed and collapsed, expandable | vitest `src/components/threadStatus.test.ts` (badge mapping, relative time with an injected clock) + e2e | ✅ |
| AC-5 | The summary line shows open / resolved / outdated counts for the file; clicking a count filters the list, clicking again clears it | e2e | ✅ |
| AC-6 | A comment being posted shows "Posting…"; on success it turns into the posted comment; on failure it shows "Failed", the reason, **Retry** (posts again with the same text and anchor) and **Discard** | vitest + e2e (POST intercepted to fail once, then succeed on Retry) | ✅ |
| AC-7 | Auto-refresh: thread status reloads every 60 s while the tab is visible, pauses while hidden and refreshes on return; a status change on GitHub (e.g. resolved) appears without user action | e2e with Playwright's clock (`page.clock`) advancing 60 s and the comments response changed between polls; vitest for the scheduler (visibility, no overlap) | ✅ |
| AC-8 | After a 429 / 403 / auth error, polling stops and the pane shows "Auto-refresh paused: <reason>" with Resume; Resume refreshes once and restarts polling | vitest + e2e | ✅ |
| AC-9 | Manual check (product owner): resolve a thread on GitHub; within a minute the app shows it as Resolved without reloading | checklist in the PR description | |
| AC-10 | Fast checks and e2e green; API docs regenerated | standard checks | ✅ |
| AC-11 | Unit and integration tests listed in §7 exist, name the ACs they prove, are hermetic (AGENTS.md rule 3) and pass; lint is clean (rule 9) | `scripts\test.ps1` (lint, hermetic guardrails, unit, integration) + `scripts\e2e.ps1` (hermetic fixture) | ✅ |

## 5. Plan items for the Ralph loop

```text
- [ ] WO-008-1 (M, backend providers + api): list_thread_status (GitHub GraphQL paged, fake fixtures), status merged
      into GET .../comments?path=, degraded mode, observability route for GraphQL, API docs. Acceptance: AC-1..AC-3
- [ ] WO-008-2 (M, frontend CommentsPane): badges, resolved collapse, summary counts and filters, local delivery
      state with Retry / Discard. Acceptance: AC-4..AC-6
- [ ] WO-008-3 (S, frontend + e2e): 60 s auto-refresh scheduler (visibility-aware, no overlap, pause on errors,
      Resume), e2e with page.clock. Acceptance: AC-7, AC-8, AC-10, AC-11
```

## 6. Constraints

- AGENTS.md rules: observability first (GraphQL included), provider interface, hermetic tests, no secrets, lint clean,
  API docs regenerated.
- Token permissions stay as they are (Pull requests: Read and write; Contents: Read-only); GraphQL review threads
  need no extra permission.
- Polling must not exceed one request set per 60 s per open file, and none while the tab is hidden.
- Status is read-only: the app never resolves, unresolves or edits threads in this work order.

## 7. Test expectations

**Unit**: `backend/tests/unit/test_thread_status_provider.py` (GraphQL query and pagination on stubbed responses,
`errors` payload, fake fixtures; AC-1); frontend `src/components/threadStatus.test.ts` (status → badges, relative time
with an injected clock, summary counts; AC-4, AC-5) and `src/hooks/useAutoRefresh.test.ts` (60 s schedule,
visibility pause, no overlap, stop on error, Resume; AC-7, AC-8) — fake timers only, never the real clock.

**Integration**: `backend/tests/integration/test_comment_status_api.py` (status merged into the comments response with
the fake provider and with `github_client` answering REST + GraphQL; degraded mode when GraphQL fails; observability
record for `POST /graphql`; AC-2, AC-3); Playwright `e2e/comment-status.spec.ts` (badges, collapse, summary filters,
Posting/Failed/Retry, auto-refresh with `page.clock`; AC-4..AC-8).

All tests are **hermetic** (AGENTS.md rule 3: offline, any order, no `backend/.env`, no leftovers; e2e specs import from
`./hermetic`) and the code is **lint-clean** (rule 9).

## 8. Out of scope

- Resolving / unresolving threads from the app (read-only by decision; possible later work order).
- Reactions, review states (approved / changes requested), and comments on non-Markdown files.
- Push updates (webhooks); polling only.
- Status of PR conversation (issue) comments.

## 9. Open questions

None.
