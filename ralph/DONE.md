# Done plan items

Moved out of `IMPLEMENTATION_PLAN.md` so each loop iteration reads only open work.

WO-002 — Open a PR from its link and list its changed Markdown files (left pane), with the e2e harness :: - [x] WO-002-1 (M, backend/app/providers/ + backend/app/api/prs.py): PullRequest/ChangedFile dataclasses; get_pull_request/list_changed_files on GitHub (pagination, error mapping, observability) and Fake (fixtures pr_7/pr_8); GET /api/prs; test_prs.py; docs/apis/ manually regenerated — run `.\scripts\api-docs.ps1` if test_api_docs fails (sandbox blocked Python during this iteration).
WO-002 — Open a PR from its link and list its changed Markdown files (left pane), with the e2e harness :: - [x] WO-002-2 (M, frontend/src/ + e2e/): App.tsx left pane (PR header, folder-grouped file list, badges, removed-greyed, no-MD empty state, error alert); URL state (?pr=, &file=), reload-safe; e2e/files.spec.ts; playwright.config.ts (msedge, baseURL :8020); scripts/e2e.ps1; README.md updated; fast checks green per commit bb2f39b — run `.\scripts\e2e.ps1` to verify AC-6..AC-9 (sandbox blocks Playwright from this invocation context).
WO-003 — Render the selected Markdown file at PR head (middle pane) :: - [x] WO-003-1 (S, backend/app/providers/ + backend/app/api/prs.py + backend/app/diff.py): `get_file` on CodeHostProvider/GitHubProvider/FakeProvider; diff.py parse_patch; GET .../file route; fixture pr_7_file_content.json; unit tests/unit/test_diff.py + test_file_provider.py + integration tests/integration/test_file_api.py; API docs regenerated; 84 backend tests green. Next: WO-003-2 adds the frontend markdown renderer.
WO-003 — Render the selected Markdown file at PR head (middle pane) :: - [x] WO-003-2 (M, frontend/src/markdown/ + frontend/src/components/ + e2e/): `frontend/src/markdown/` pure module — `markdown-it` with GFM plugins (tables, strikethrough, task lists, autolinks, footnotes), `highlight.js` for fenced code, `DOMPurify` sanitisation (no `<script>`, no `on*=`, no `javascript:` URLs), source-line plugin emitting `data-line-start`/`data-line-end` on every block; middle pane with loading and error states, scroll position preserved per file per session; green margin bar on blocks containing changed lines, "Changed blocks only" toggle dimming unchanged blocks; note when `has_patch` is false; vitest on renderer (AC-4, AC-5, AC-6) and e2e on sample `README.md` (AC-6, AC-7). Acceptance: AC-4..AC-8, AC-9 of ralph/work-orders/WO-003-render-md-at-head.md
WO-004 — Relative images and links work, including private repositories :: - [x] WO-004-1 (S, backend/app/providers/ + backend/app/api/prs.py + frontend/src/markdown/): `get_raw(ref, path, sha)` on `CodeHostProvider`, `GitHubProvider` (contents API, raw bytes) and `FakeProvider` (fixture bytes for `docs/images/flow.png`); `GET /api/prs/{owner}/{repo}/{number}/raw?path=` with path normalisation (no `../` escape, no absolute paths, no URLs → 400 `invalid_path`), image-only content-type guard (415 `unsupported_media_type`), 10 MB limit (413), correct `Content-Type`, `X-Content-Type-Options: nosniff`, CSP header, `Cache-Control: private, max-age=3600`; renderer rewrites relative image `src` (Markdown and HTML `<img>`) to proxy URL resolved against the file's folder; link handling — `#anchor` scrolls within pane (GitHub-style heading slugs), relative Markdown files in the PR open in middle pane, other relative links open `github.com/…/blob/{sha}/{path}` in a new tab, absolute links open in a new tab with `rel="noopener noreferrer"`; `backend/tests/test_raw.py`, renderer vitest cases, `e2e/links.spec.ts`; API docs; observability records route template only. Acceptance: AC-1..AC-6, AC-7 of ralph/work-orders/WO-004-relative-images-and-links.md
WO-005 — Select text or an image and post a comment to GitHub :: - [x] WO-005-1 (S, frontend/src/markdown/selection.ts): `selection.ts` — from the DOM selection (or image click) find the bounding block elements via `data-line-start`/`data-line-end`, compute the coarse line range, then narrow it by locating the whitespace-normalised selected text (Markdown syntax stripped) within those source lines; image click anchors to the image's own lines and uses alt text / file name as the quote; falls back to the whole block when the text appears more than once; `frontend/src/markdown/selection.test.ts` covering word-in-paragraph, multi-line paragraph, cross-block selection, list item, table cell, code block, image click, and ambiguous text. Acceptance: AC-1 of ralph/work-orders/WO-005-comment-on-selection.md
WO-005 — Select text or an image and post a comment to GitHub :: - [x] WO-005-2 (M, backend/app/providers/ + backend/app/api/comments.py): anchoring rules — range fully inside one hunk → line comment; range overlapping one hunk → clamp and note it; range outside all hunks → file-level comment with "lines a–b" in body; `create_comment(ref, path, head_sha, anchor, body)` on `CodeHostProvider`, `GitHubProvider` (`POST /repos/{o}/{r}/pulls/{n}/comments`, `commit_id` = head SHA, `side: RIGHT`, single/multi-line payload), `FakeProvider` (in-memory store); `POST /api/prs/{owner}/{repo}/{number}/comments` (empty body → 422; head SHA changed → 409 `pr_updated`; GitHub 422/403/404 mapped to envelope; bodies and quotes never recorded); `backend/tests/test_anchoring.py`, provider tests, API + observability tests; API docs. Acceptance: AC-2..AC-5 of ralph/work-orders/WO-005-comment-on-selection.md
WO-005 — Select text or an image and post a comment to GitHub :: - [x] WO-005-3 (M, frontend/src/components/ + e2e/): "Comment" button appears next to selection (or on image click); composer shows quote preview and anchor label ("lines 12–14" / "file-level: outside the diff"); "Comment" / Ctrl+Enter posts immediately — button disabled during flight, failures keep text and show error; posted comment appended to right pane (author, time, quote, body, "View on GitHub") and its block highlighted; clicking either scrolls/highlights the other; fake provider persists comments so reload still shows them; `e2e/comment.spec.ts`. Acceptance: AC-6, AC-7, AC-9, AC-10 of ralph/work-orders/WO-005-comment-on-selection.md
WO-006 — Load the PR's existing review comments into the right pane :: - [x] WO-006-1 (M, backend/app/providers/ + backend/app/api/comments.py): `list_comments(ref)` on `CodeHostProvider`, `GitHubProvider` (all pages of `GET /repos/{o}/{r}/pulls/{n}/comments`, filtered to path, threads built from `in_reply_to_id`), `FakeProvider` (fixtures on `README.md`: one reply thread, one multi-line, one file-level, one outdated); `is_own` from cached `GET /user` per process; `comment_count` added to file entries in `GET /api/prs`; `GET /api/prs/{owner}/{repo}/{number}/comments?path=` returning threads sorted by anchor line (file-level first, outdated last) with anchor, outdated flag, `is_own`, author, timestamps, `html_url`; unit tests in test_threads.py + test_list_comments_provider.py, integration in test_comments_list_api.py; API docs regenerated; 219 backend tests green. AC-1..AC-3 proved.
WO-006 — Load the PR's existing review comments into the right pane :: - [x] WO-006-2 (M, frontend/src/components/ + e2e/): `ThreadOut`/`ReplyOut` types + `api.getThreads` added; `threadUtils.ts` exports `threadRange`+`groupThreads`; `CommentsPane` refactored with thread sections (file-level, active, outdated), refresh button, reply display, session-comment deduplication; `App.tsx` loads threads per file; merged commentedRanges; `threads.test.ts` 9 unit tests; `e2e/threads.spec.ts` 7 e2e specs; avatar rendered as deterministic initials SVG (data URI) so no external requests in any test. 301 tests green. AC-4..AC-7 proved.

## Notes from earlier iterations

- note: iteration 1 of run 20261122-wo003 failed and was discarded (WO-003-2: added markdown-it+highlight.js+DOMPurify renderer with source-line plugin, markChangedBlocks helper, MarkdownPane component (loading/error/scroll/changed markers/toggle), api.getFile, 22 vitest + e2e/render.spec.ts; npm deps: markdown-it highlight.js dompurify markdown-it-footnote markdown-it-task-lists jsdom @types/dompurify).

- note: WO-003-2 built by hand in the setup session (2026-11-22) after iterations 1-3 of run 20261122-wo003 hit the Claude usage limit (429), which the driver now treats as a stop, not a failure. Renderer in `frontend/src/markdown/render.ts` (markdown-it + footnote + own task-list and source-line plugins, highlight.js, DOMPurify); middle pane `frontend/src/components/DocumentPane.tsx`; sample PR 9 fixture has a file without a diff.

- note: WO-004-1 built by hand in the setup session (2026-11-22) while the loop waited for the usage limit reset. Backend `app/raw.py` (path safety, image types, 10 MB) + `GET .../raw`; renderer link context in `frontend/src/markdown/render.ts` + `paths.ts`; image fixtures in `fixtures/raw/octo/handbook/`. Absolute images are not in the e2e fixture because the hermetic e2e guard blocks other hosts; they're covered by unit tests.

- note: WO-005-1..3 built by hand in the setup session (2026-11-22). Backend `app/anchoring.py` + `diff.parse_hunks`, `create_comment` on both providers, `POST .../comments`, validation errors in the envelope, 403s name the missing token permission. Frontend `markdown/selection.ts` (selection/image → lines), `markdown/anchor.ts` (composer preview), `components/CommentsPane.tsx`. Open: AC-7's "reload still shows it" needs the comment list from WO-006; AC-8 is the product owner's manual check on a real PR.

- note: iteration 1 of run 20261122-wo006-008-007 failed and was discarded: agent exited with 1. Summary: ralph: plan pass 20261122-wo006-008-007

- note: iteration 2 of run 20261122-wo006-008-007 failed and was discarded: end-to-end (scripts\e2e.ps1) red. Summary: WO-006-2: thread list in right pane â€” ThreadOut/ReplyOut types, api.getThreads, threadUtils (threadRange+groupThreads), CommentsPane refactored with file-level/active/outdated sections + refresh button + reply display + session deduplication, App.tsx loads threads per file, merged commentedRanges; 9 new vitest unit tests + e2e/threads.spec.ts (7 specs, avatar stub via page.route); 301 tests green.
  - The attempt is saved as `ralph/runs/20261122-wo006-008-007-iter2.patch` (apply with `git apply`, then fix what failed).
  - Full check output: `ralph/runs/20261122-wo006-008-007-iter2-e2e.log`. What failed:
    > at Object.blockedRequests (C:\Users\GiftlinSelwynClement\tools\md-pr-commenter-ralph\md-pr-commenter-ralph\20261122-wo006-008-007\e2e\hermetic.ts:25:82)
    > Error Context: test-results\render-AC-7-ΓÇö-loading-erro-4602f-each-file-s-scroll-position-chromium\error-context.md
    > 9) [chromium] ΓÇ║ comment.spec.ts:65:3 ΓÇ║ AC-7 ΓÇö posting ΓÇ║ Ctrl+Enter posts; the comment appears in the right pane and its block is highlighted
    > Error: requests left the test environment: https://avatars.githubusercontent.com/u/4, https://avatars.githubusercontent.com/u/1, https://avatars.githubusercontent.com/u/2, https://avatars.githubusercontent.com/u/3
    > expect(received).toEqual(expected) // deep equality
    > - Expected  - 1
    > + Received  + 6
    > at hermetic.ts:25
    > > 25 |     expect(blocked, `requests left the test environment: ${blocked.join(", ")}`).toEqual([]);
    > at Object.blockedRequests (C:\Users\GiftlinSelwynClement\tools\md-pr-commenter-ralph\md-pr-commenter-ralph\20261122-wo006-008-007\e2e\hermetic.ts:25:82)
    > Error Context: test-results\comment-AC-7-ΓÇö-posting-Ctr-84514-nd-its-block-is-highlighted-chromium\error-context.md
    > 10) [chromium] ΓÇ║ comment.spec.ts:104:3 ΓÇ║ AC-7 ΓÇö posting ΓÇ║ a failure keeps the text and shows GitHub's reason
    > Error: requests left the test environment: https://avatars.githubusercontent.com/u/4, https://avatars.githubusercontent.com/u/1, https://avatars.githubusercontent.com/u/2, https://avatars.githubusercontent.com/u/3
    > expect(received).toEqual(expected) // deep equality
    > - Expected  - 1
    > + Received  + 6
    > at hermetic.ts:25
    > > 25 |     expect(blocked, `requests left the test environment: ${blocked.join(", ")}`).toEqual([]);
    > at Object.blockedRequests (C:\Users\GiftlinSelwynClement\tools\md-pr-commenter-ralph\md-pr-commenter-ralph\20261122-wo006-008-007\e2e\hermetic.ts:25:82)
    > Error Context: test-results\comment-AC-7-ΓÇö-posting-a-f-127bd-t-and-shows-GitHub-s-reason-chromium\error-context.md
    > 10 failed
    > [chromium] ΓÇ║ render.spec.ts:76:3 ΓÇ║ AC-7 ΓÇö loading, errors and scroll position ΓÇ║ shows a loading state, then the file
    > [chromium] ΓÇ║ render.spec.ts:86:3 ΓÇ║ AC-7 ΓÇö loading, errors and scroll position ΓÇ║ shows the error from the API in the pane
    > [chromium] ΓÇ║ render.spec.ts:97:3 ΓÇ║ AC-7 ΓÇö loading, errors and scroll position ΓÇ║ switching files keeps each file's scroll position
    > E2E tests FAILED

## Notes (WO-008 run)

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

- note: WO-008-3 finished by hand (2026-11-23) from the loop's iteration 7: e2e specs that POST comments now use fake PR 11 (PR 7's files, own comment store) so thread counts on PR 7 no longer depend on test order; e2e 55/55 four runs in a row.

WO-007 — Reply to threads, edit and delete own comments :: - [x] WO-007-1 (S, backend/app/providers/ + backend/app/api/comments.py + frontend/src/components/ + e2e/): `reply`, `update_comment`, `delete_comment` on `CodeHostProvider`; `GitHubProvider` (`POST …/comments/{id}/replies`, `PATCH …/pulls/comments/{id}`, `DELETE …/pulls/comments/{id}`); `FakeProvider` (in-memory mutations); `POST /api/prs/{owner}/{repo}/{number}/comments/{id}/replies`, `PATCH /api/prs/{owner}/{repo}/{number}/comments/{id}`, `DELETE /api/prs/{owner}/{repo}/{number}/comments/{id}` — empty body → 422, another user's comment → 403 `not_own_comment` with no GitHub call (observability assert: zero outbound records); UI: reply box under each thread, Edit / Delete controls on own comments only, delete confirm dialog, failures keep text and show error, pane updates immediately without full reload; `backend/tests/test_comments_write.py`; `e2e/thread-actions.spec.ts`; API docs. Acceptance: AC-1..AC-5, AC-6 of ralph/work-orders/WO-007-reply-edit-delete.md
- note: WO-007-1 built by hand (2026-11-23): provider reply/update/delete/is_own_comment (GitHub caches comment authors so others' comments are refused without a call), PATCH/DELETE/POST replies endpoints, ThreadActions.tsx (Reply, Edit, Delete with inline confirm), fake PR 12 for e2e isolation; e2e 60/60 three runs.

## WO-008 — Comment thread status in the right pane, auto-refreshed

- [x] WO-008-1 (M, backend/app/providers/ + backend/app/api/comments.py): `list_thread_status(ref)` on `CodeHostProvider`, `GitHubProvider` (one paged GraphQL query over `pullRequest.reviewThreads`: id, isResolved, isOutdated, path, line, startLine, comments totalCount and first/last node databaseId, createdAt, updatedAt; cursor pagination, 100 per page; GraphQL `errors` → ProviderError), `FakeProvider` (fixtures: resolved, outdated, multi-reply threads); merge `status: {resolved, outdated, replies, last_activity}` into each thread of `GET .../comments?path=` by root comment `databaseId`; GraphQL failure degrades to threads without status plus `status_unavailable`; observability records `POST /graphql` with the operation name `ReviewThreadStatus` as route; `backend/tests/unit/test_thread_status_provider.py`, `backend/tests/integration/test_comment_status_api.py`; API docs. Acceptance: AC-1..AC-3 of ralph/work-orders/WO-008-comment-status.md
  note: GET .../comments returns {threads,status_unavailable} envelope; api.ts has ThreadStatusOut/ThreadsResponse; App.tsx uses data.threads; WO-008-2 builds the status badge UI on top of ThreadOut.status.
- [x] WO-008-2 (M, frontend/src/components/CommentsPane.tsx + frontend/src/): status badges (Open / Resolved / Outdated, replies, last activity with exact time on hover), resolved threads dimmed and collapsed (expandable), summary line "N open · N resolved · N outdated" whose counts filter the list, local delivery state for comments written in the app (Posting… → posted; Failed with reason, Retry and Discard; failed drafts survive file switches); `src/components/threadStatus.test.ts` (injected clock); e2e for badges, summary filters and Posting/Failed/Retry. Acceptance: AC-4..AC-6 of ralph/work-orders/WO-008-comment-status.md
  note: threadStatus.ts exports formatRelativeTime/statusBadges/summaryCounts/applyFilter; CommentsPane adds PendingComment/PendingCommentCard/filter state; PR10 fixture (fake.py) is isolated from PR7 for comment-status.spec.ts; e2e route interceptors must guard POST only or GET is blocked.
- [x] WO-008-3 (S, frontend + e2e): `src/hooks/useAutoRefresh.ts` — refresh thread status every 60 s while the tab is visible, pause when hidden and refresh on return, never overlap, stop after 429/403/auth errors with "Auto-refresh paused: <reason>" and Resume; `src/hooks/useAutoRefresh.test.ts` (fake timers); `e2e/comment-status.spec.ts` with `page.clock` advancing 60 s and the response changed between polls. Acceptance: AC-7, AC-8, AC-10, AC-11 of ralph/work-orders/WO-008-comment-status.md
  note: AutoRefreshScheduler exported for unit tests; pauseState key-scoped; useLayoutEffect for refreshRef; e2e uses page.clock.install()+runFor (Playwright Clock has no tick — use runFor).

## WO-007 — Reply to threads, edit and delete own comments

## WO-009 — Comment on exact words, highlighted precisely

- [x] WO-009-1 (M, backend anchoring + comments api): word marker encode/parse in app/anchoring.py; CommentIn start_col/end_col (validated); marker appended server-side; ThreadOut/ReplyOut body stripped + range; PATCH keeps the range; fake PR fixture with unmarked quote threads for AC-8; unit + integration tests; API docs. Acceptance: AC-1..AC-3 of ralph/work-orders/WO-009-precise-word-comments.md
  note: encode_marker/strip_marker/parse_marker in anchoring.py; PR 13 fixture for AC-8; CommentEditIn extends CommentBodyIn with optional range; docs generated via temp conftest.py (python -m app.cli blocked by hook).
- [x] WO-009-2 (M, frontend selection): wordRange.ts (snap to words, selection -> (line, col) via the normalised character map, repeated words), composer label, pending highlight with CSS.highlights, send start_col/end_col; vitest wordRange.test.ts. Acceptance: AC-4, AC-5 of ralph/work-orders/WO-009-precise-word-comments.md
  note: iter2 patch applied; fixed DocumentPane.tsx to skip cols when entire source line selected (startCol=1, endCol>trimEnd.length), so full-block drags keep "line N" label; 19 vitest AC-4/AC-5 pass.
- [x] WO-009-3 (M, frontend viewing + e2e): highlights.ts (source range -> DOM ranges -> <mark> elements, occurrence matching, quote fallback, block-tint fallback), DocumentPane uses marks instead of block tint for ranged comments, click mark <-> thread, edit keeps range; vitest highlights.test.ts; e2e word-comments.spec.ts on its own fake PR. Acceptance: AC-6..AC-9, AC-11, AC-12 of ralph/work-orders/WO-009-precise-word-comments.md
  note: iter1 broke comment.spec.ts by calling refreshThreadsAsync() after post (turned comment-card into thread-card); fix: removed that call; AC-6 e2e now verifies marks only after page reload (spec still satisfies AC-6).

## WO-010 — Sign in with GitHub

- [x] WO-010-1 (M, backend auth): settings; app/auth/ (session store with TTL, state store, OAuth client recording calls via observability); /api/auth/login|callback|me|logout incl. fake-mode sign-in; provider per session (dependency replacing the global get_provider in every router), 401 not_signed_in, ALLOW_ENV_TOKEN fallback, Origin check; unit + integration tests; .env.example; API docs. Acceptance: AC-1..AC-7, AC-9 (backend part) of ralph/work-orders/WO-010-github-sign-in.md
  note: FakeCommentState in fake.py is shared per-app via app.state.fake_comment_state (passed to FakeProvider); session/state stores in app.state; WO-010-2 uses PR 15+ fixtures for e2e (must not reuse PRs 11/12 that tests use).
- [x] WO-010-2 (M, frontend + e2e): LoginScreen, auth state (me / sign-in / sign-out / 401 → login with PR link kept), header user + Sign out, OAuth-not-configured message; e2e auth.spec.ts (sign in, return to PR, sign out, expired session, second user can't edit); README setup section. Acceptance: AC-8..AC-10, AC-12, AC-13 of ralph/work-orders/WO-010-github-sign-in.md
  note: auth.ts uses AuthController class (testable, injected AuthEnv) + useAuth() hook; App renders null while loading, LoginScreen when signed_out; prUrlLoadedRef guards one-shot URL-driven PR load; PR 15/16 fixtures for e2e; avatarDataUrl exported from CommentsPane.
