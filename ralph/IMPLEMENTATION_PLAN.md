# Implementation plan

Written by `.\ralph\loop.ps1 -Mode plan` from the `approved` work orders; updated by every build iteration.
Every item that changes source adds or changes unit and/or integration tests; the last item of each work order
proves its test-layer AC. Finished items and their notes are in `ralph/DONE.md` (the build station doesn't read it). `- [ ]` open · `- [x]` done · `- [!]` blocked (`NEEDS HUMAN: …`).

## WO-008 — Comment thread status in the right pane, auto-refreshed

- [x] WO-008-1 (M, backend/app/providers/ + backend/app/api/comments.py): `list_thread_status(ref)` on `CodeHostProvider`, `GitHubProvider` (one paged GraphQL query over `pullRequest.reviewThreads`: id, isResolved, isOutdated, path, line, startLine, comments totalCount and first/last node databaseId, createdAt, updatedAt; cursor pagination, 100 per page; GraphQL `errors` → ProviderError), `FakeProvider` (fixtures: resolved, outdated, multi-reply threads); merge `status: {resolved, outdated, replies, last_activity}` into each thread of `GET .../comments?path=` by root comment `databaseId`; GraphQL failure degrades to threads without status plus `status_unavailable`; observability records `POST /graphql` with the operation name `ReviewThreadStatus` as route; `backend/tests/unit/test_thread_status_provider.py`, `backend/tests/integration/test_comment_status_api.py`; API docs. Acceptance: AC-1..AC-3 of ralph/work-orders/WO-008-comment-status.md
  note: GET .../comments returns {threads,status_unavailable} envelope; api.ts has ThreadStatusOut/ThreadsResponse; App.tsx uses data.threads; WO-008-2 builds the status badge UI on top of ThreadOut.status.
- [x] WO-008-2 (M, frontend/src/components/CommentsPane.tsx + frontend/src/): status badges (Open / Resolved / Outdated, replies, last activity with exact time on hover), resolved threads dimmed and collapsed (expandable), summary line "N open · N resolved · N outdated" whose counts filter the list, local delivery state for comments written in the app (Posting… → posted; Failed with reason, Retry and Discard; failed drafts survive file switches); `src/components/threadStatus.test.ts` (injected clock); e2e for badges, summary filters and Posting/Failed/Retry. Acceptance: AC-4..AC-6 of ralph/work-orders/WO-008-comment-status.md
  note: threadStatus.ts exports formatRelativeTime/statusBadges/summaryCounts/applyFilter; CommentsPane adds PendingComment/PendingCommentCard/filter state; PR10 fixture (fake.py) is isolated from PR7 for comment-status.spec.ts; e2e route interceptors must guard POST only or GET is blocked.
- [x] WO-008-3 (S, frontend + e2e): `src/hooks/useAutoRefresh.ts` — refresh thread status every 60 s while the tab is visible, pause when hidden and refresh on return, never overlap, stop after 429/403/auth errors with "Auto-refresh paused: <reason>" and Resume; `src/hooks/useAutoRefresh.test.ts` (fake timers); `e2e/comment-status.spec.ts` with `page.clock` advancing 60 s and the response changed between polls. Acceptance: AC-7, AC-8, AC-10, AC-11 of ralph/work-orders/WO-008-comment-status.md
  note: AutoRefreshScheduler exported for unit tests; pauseState key-scoped; useLayoutEffect for refreshRef; e2e uses page.clock.install()+runFor (Playwright Clock has no tick — use runFor).

## WO-007 — Reply to threads, edit and delete own comments

All approved items are built (WO-006, WO-008, WO-007 on `ralph/20261122-wo006-008-007`).
