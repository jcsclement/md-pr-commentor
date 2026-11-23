# Implementation plan

Written by `.\ralph\loop.ps1 -Mode plan` from the `approved` work orders; updated by every build iteration.
Every item that changes source adds or changes unit and/or integration tests; the last item of each work order
proves its test-layer AC. Finished items and their notes are in `ralph/DONE.md` (the build station doesn't read it). `- [ ]` open · `- [x]` done · `- [!]` blocked (`NEEDS HUMAN: …`).

## WO-008 — Comment thread status in the right pane, auto-refreshed

- [x] WO-008-1 (M, backend/app/providers/ + backend/app/api/comments.py): `list_thread_status(ref)` on `CodeHostProvider`, `GitHubProvider` (one paged GraphQL query over `pullRequest.reviewThreads`: id, isResolved, isOutdated, path, line, startLine, comments totalCount and first/last node databaseId, createdAt, updatedAt; cursor pagination, 100 per page; GraphQL `errors` → ProviderError), `FakeProvider` (fixtures: resolved, outdated, multi-reply threads); merge `status: {resolved, outdated, replies, last_activity}` into each thread of `GET .../comments?path=` by root comment `databaseId`; GraphQL failure degrades to threads without status plus `status_unavailable`; observability records `POST /graphql` with the operation name `ReviewThreadStatus` as route; `backend/tests/unit/test_thread_status_provider.py`, `backend/tests/integration/test_comment_status_api.py`; API docs. Acceptance: AC-1..AC-3 of ralph/work-orders/WO-008-comment-status.md
  note: GET .../comments returns {threads,status_unavailable} envelope; api.ts has ThreadStatusOut/ThreadsResponse; App.tsx uses data.threads; WO-008-2 builds the status badge UI on top of ThreadOut.status.
- [x] WO-008-2 (M, frontend/src/components/CommentsPane.tsx + frontend/src/): status badges (Open / Resolved / Outdated, replies, last activity with exact time on hover), resolved threads dimmed and collapsed (expandable), summary line "N open · N resolved · N outdated" whose counts filter the list, local delivery state for comments written in the app (Posting… → posted; Failed with reason, Retry and Discard; failed drafts survive file switches); `src/components/threadStatus.test.ts` (injected clock); e2e for badges, summary filters and Posting/Failed/Retry. Acceptance: AC-4..AC-6 of ralph/work-orders/WO-008-comment-status.md
  note: threadStatus.ts exports formatRelativeTime/statusBadges/summaryCounts/applyFilter; CommentsPane adds PendingComment/PendingCommentCard/filter state; PR10 fixture (fake.py) is isolated from PR7 for comment-status.spec.ts; e2e route interceptors must guard POST only or GET is blocked.
- [ ] WO-008-3 (S, frontend + e2e): `src/hooks/useAutoRefresh.ts` — refresh thread status every 60 s while the tab is visible, pause when hidden and refresh on return, never overlap, stop after 429/403/auth errors with "Auto-refresh paused: <reason>" and Resume; `src/hooks/useAutoRefresh.test.ts` (fake timers); `e2e/comment-status.spec.ts` with `page.clock` advancing 60 s and the response changed between polls. Acceptance: AC-7, AC-8, AC-10, AC-11 of ralph/work-orders/WO-008-comment-status.md

## WO-007 — Reply to threads, edit and delete own comments

- [ ] WO-007-1 (S, backend/app/providers/ + backend/app/api/comments.py + frontend/src/components/ + e2e/): `reply`, `update_comment`, `delete_comment` on `CodeHostProvider`; `GitHubProvider` (`POST …/comments/{id}/replies`, `PATCH …/pulls/comments/{id}`, `DELETE …/pulls/comments/{id}`); `FakeProvider` (in-memory mutations); `POST /api/prs/{owner}/{repo}/{number}/comments/{id}/replies`, `PATCH /api/prs/{owner}/{repo}/{number}/comments/{id}`, `DELETE /api/prs/{owner}/{repo}/{number}/comments/{id}` — empty body → 422, another user's comment → 403 `not_own_comment` with no GitHub call (observability assert: zero outbound records); UI: reply box under each thread, Edit / Delete controls on own comments only, delete confirm dialog, failures keep text and show error, pane updates immediately without full reload; `backend/tests/test_comments_write.py`; `e2e/thread-actions.spec.ts`; API docs. Acceptance: AC-1..AC-5, AC-6 of ralph/work-orders/WO-007-reply-edit-delete.md

- note: iteration 1 of run 20261122-wo006-008-007 failed and was discarded: end-to-end (scripts\e2e.ps1) red. Summary: WO-008-1: added list_thread_status (GraphQL paged, fake fixtures), ThreadStatus dataclass, status merged into GET .../comments as {threads, status_unavailable} envelope; 31 new tests (18 unit + 13 integration); API docs regenerated; 250 backend tests green.
  - The attempt is saved as `ralph/runs/20261122-wo006-008-007-iter1.patch` (apply with `git apply`, then fix what failed).
  - Full check output: `ralph/runs/20261122-wo006-008-007-iter1-e2e.log`. What failed:
    > - Expect "toHaveCount" locator('.pane-comments > ul.comment-list').getByTestId('thread-card') with timeout 5000ms
    > - unexpected value "0"
    > 12 |   await expect(
    > at waitForThreads (C:\Users\GiftlinSelwynClement\tools\md-pr-commenter-ralph\md-pr-commenter-ralph\20261122-wo006-008-007\e2e\threads.spec.ts:14:5)
    > at C:\Users\GiftlinSelwynClement\tools\md-pr-commenter-ralph\md-pr-commenter-ralph\20261122-wo006-008-007\e2e\threads.spec.ts:123:11
    > Error Context: test-results\threads-AC-5-ΓÇö-outdated-an-0d6ef--without-a-full-page-reload-chromium\error-context.md
    > 28) [chromium] ΓÇ║ render.spec.ts:97:3 ΓÇ║ AC-7 ΓÇö loading, errors and scroll position ΓÇ║ switching files keeps each file's scroll position
    > Error: expect(locator).toHaveText(expected) failed
    > Expected: "Guide"
    > Timeout: 5000ms
    > Error: element(s) not found
    > - Expect "toHaveText" getByTestId('doc-pane').locator('h1') with timeout 5000ms
    > > 100 |     await expect(pane.locator("h1")).toHaveText("Guide");
    > at C:\Users\GiftlinSelwynClement\tools\md-pr-commenter-ralph\md-pr-commenter-ralph\20261122-wo006-008-007\e2e\render.spec.ts:100:38
    > Error Context: test-results\render-AC-7-ΓÇö-loading-erro-4602f-each-file-s-scroll-position-chromium\error-context.md
    > 29) [chromium] ΓÇ║ comment.spec.ts:104:3 ΓÇ║ AC-7 ΓÇö posting ΓÇ║ a failure keeps the text and shows GitHub's reason
    > TimeoutError: locator.scrollIntoViewIfNeeded: Timeout 10000ms exceeded.
    > at dragSelect (C:\Users\GiftlinSelwynClement\tools\md-pr-commenter-ralph\md-pr-commenter-ralph\20261122-wo006-008-007\e2e\comment.spec.ts:10:15)
    > at C:\Users\GiftlinSelwynClement\tools\md-pr-commenter-ralph\md-pr-commenter-ralph\20261122-wo006-008-007\e2e\comment.spec.ts:112:11
    > Error Context: test-results\comment-AC-7-ΓÇö-posting-a-f-127bd-t-and-shows-GitHub-s-reason-chromium\error-context.md
    > 29 failed
    > [chromium] ΓÇ║ render.spec.ts:76:3 ΓÇ║ AC-7 ΓÇö loading, errors and scroll position ΓÇ║ shows a loading state, then the file
    > [chromium] ΓÇ║ render.spec.ts:86:3 ΓÇ║ AC-7 ΓÇö loading, errors and scroll position ΓÇ║ shows the error from the API in the pane
    > [chromium] ΓÇ║ render.spec.ts:97:3 ΓÇ║ AC-7 ΓÇö loading, errors and scroll position ΓÇ║ switching files keeps each file's scroll position
    > E2E tests FAILED

- note: iteration 3 of run 20261122-wo006-008-007 failed and was discarded: end-to-end (scripts\e2e.ps1) red. Summary: WO-008-2: added status badges (Open/Resolved/Outdated/replies), resolved collapse, summary filter bar, and local delivery state (Posting/Failed/Retry/Discard) in CommentsPane; 18 new unit tests; e2e comment-status.spec.ts; updated comment.spec.ts failure test.
  - The attempt is saved as `ralph/runs/20261122-wo006-008-007-iter3.patch` (apply with `git apply`, then fix what failed).
  - Full check output: `ralph/runs/20261122-wo006-008-007-iter3-e2e.log`. What failed:
    > - Expect "toHaveCount" locator('.pane-comments > ul.comment-list').getByTestId('thread-card') with timeout 5000ms
    > - unexpected value "0"
    > - unexpected value "4"
    > 8 |   await expect(
    > at waitForThreads (C:\Users\GiftlinSelwynClement\tools\md-pr-commenter-ralph\md-pr-commenter-ralph\20261122-wo006-008-007\e2e\comment-status.spec.ts:10:5)
    > at C:\Users\GiftlinSelwynClement\tools\md-pr-commenter-ralph\md-pr-commenter-ralph\20261122-wo006-008-007\e2e\comment-status.spec.ts:243:11
    > Error Context: test-results\comment-status-AC-6-ΓÇö-loca-3a2f6-ceeds-on-the-second-attempt-chromium\error-context.md
    > [52/52] [chromium] ΓÇ║ comment-status.spec.ts:261:3 ΓÇ║ AC-6 ΓÇö local delivery state ΓÇ║ failed drafts survive switching files but not beyond their source file
    > 5) [chromium] ΓÇ║ comment-status.spec.ts:261:3 ΓÇ║ AC-6 ΓÇö local delivery state ΓÇ║ failed drafts survive switching files but not beyond their source file
    > Error: expect(locator).toHaveCount(expected) failed
    > Expected: 3
    > Received: 4
    > Timeout:  5000ms
    > - Expect "toHaveCount" locator('.pane-comments > ul.comment-list').getByTestId('thread-card') with timeout 5000ms
    > - unexpected value "0"
    > - unexpected value "4"
    > 8 |   await expect(
    > at waitForThreads (C:\Users\GiftlinSelwynClement\tools\md-pr-commenter-ralph\md-pr-commenter-ralph\20261122-wo006-008-007\e2e\comment-status.spec.ts:10:5)
    > at C:\Users\GiftlinSelwynClement\tools\md-pr-commenter-ralph\md-pr-commenter-ralph\20261122-wo006-008-007\e2e\comment-status.spec.ts:271:11
    > Error Context: test-results\comment-status-AC-6-ΓÇö-loca-26061-ot-beyond-their-source-file-chromium\error-context.md
    > 5 failed
    > [chromium] ΓÇ║ comment-status.spec.ts:178:3 ΓÇ║ AC-6 ΓÇö local delivery state ΓÇ║ a posting failure shows a Failed card with error, Retry and Discard
    > [chromium] ΓÇ║ comment-status.spec.ts:208:3 ΓÇ║ AC-6 ΓÇö local delivery state ΓÇ║ Discard removes the failed pending card
    > [chromium] ΓÇ║ comment-status.spec.ts:261:3 ΓÇ║ AC-6 ΓÇö local delivery state ΓÇ║ failed drafts survive switching files but not beyond their source file
    > E2E tests FAILED

- note: iteration 5 of run 20261122-wo006-008-007 failed and was discarded: end-to-end (scripts\e2e.ps1) red. Summary: WO-008-3: added useAutoRefresh hook (60s scheduler, visibility-aware, pause on 429/403/401, Resume); CommentsPane auto-refresh pause banner; 8 unit tests; e2e AC-7/AC-8 with page.clock.
  - The attempt is saved as `ralph/runs/20261122-wo006-008-007-iter5.patch` (apply with `git apply`, then fix what failed).
  - Full check output: `ralph/runs/20261122-wo006-008-007-iter5-e2e.log`. What failed:
    > ../md-pr-commenter-ralph/20261122-wo006-008-007/e2e/comment-status.spec.ts(415,22): error TS2339: Property 'tick' does not exist on type 'Clock'.
    > ../md-pr-commenter-ralph/20261122-wo006-008-007/e2e/comment-status.spec.ts(444,22): error TS2339: Property 'tick' does not exist on type 'Clock'.
    > ../md-pr-commenter-ralph/20261122-wo006-008-007/e2e/comment-status.spec.ts(473,22): error TS2339: Property 'tick' does not exist on type 'Clock'.
    > ../md-pr-commenter-ralph/20261122-wo006-008-007/e2e/comment-status.spec.ts(489,22): error TS2339: Property 'tick' does not exist on type 'Clock'.

- note: iteration 6 of run 20261122-wo006-008-007 failed and was discarded: end-to-end (scripts\e2e.ps1) red. Summary: WO-008-3: fixed e2e TypeScript error â€” replaced page.clock.tick() with page.clock.runFor() (Playwright 1.48 Clock has no tick method); all fast checks green.
  - The attempt is saved as `ralph/runs/20261122-wo006-008-007-iter6.patch` (apply with `git apply`, then fix what failed).
  - Full check output: `ralph/runs/20261122-wo006-008-007-iter6-e2e.log`. What failed:
    > Error: expect(locator).toHaveCount(expected) failed
    > Expected: 3
    > Received: 5
    > Timeout:  5000ms
    > - Expect "toHaveCount" locator('.pane-comments > ul.comment-list').getByTestId('thread-card') with timeout 5000ms
    > - unexpected value "0"
    > - unexpected value "5"
    > 13 |   await expect(
    > at waitForThreads (C:\Users\GiftlinSelwynClement\tools\md-pr-commenter-ralph\md-pr-commenter-ralph\20261122-wo006-008-007\e2e\comment-status.spec.ts:15:5)
    > at C:\Users\GiftlinSelwynClement\tools\md-pr-commenter-ralph\md-pr-commenter-ralph\20261122-wo006-008-007\e2e\comment-status.spec.ts:405:11
    > Error Context: test-results\comment-status-AC-7-ΓÇö-auto-55a56-er-60-s-without-user-action-chromium\error-context.md
    > [54/55] [chromium] ΓÇ║ comment-status.spec.ts:423:3 ΓÇ║ AC-8 ΓÇö pause on rate-limit / auth error ΓÇ║ polling stops after 429 and shows pause banner with Resume
    > [55/55] [chromium] ΓÇ║ comment-status.spec.ts:453:3 ΓÇ║ AC-8 ΓÇö pause on rate-limit / auth error ΓÇ║ Resume clears the banner, refreshes once and restarts polling
    > 3) [chromium] ΓÇ║ comment-status.spec.ts:453:3 ΓÇ║ AC-8 ΓÇö pause on rate-limit / auth error ΓÇ║ Resume clears the banner, refreshes once and restarts polling
    > Error: expect(received).toBeGreaterThan(expected)
    > Expected: > 3
    > Received:   3
    > - Test timeout of 30000ms exceeded
    > 490 |     await expect(async () => {
    > 491 |       expect(callCount).toBeGreaterThan(countAfterResume);
    > at C:\Users\GiftlinSelwynClement\tools\md-pr-commenter-ralph\md-pr-commenter-ralph\20261122-wo006-008-007\e2e\comment-status.spec.ts:492:8
    > Error Context: test-results\comment-status-AC-8-ΓÇö-paus-7c5ba-s-once-and-restarts-polling-chromium\error-context.md
    > 3 failed
    > [chromium] ΓÇ║ comment-status.spec.ts:453:3 ΓÇ║ AC-8 ΓÇö pause on rate-limit / auth error ΓÇ║ Resume clears the banner, refreshes once and restarts polling
    > E2E tests FAILED
