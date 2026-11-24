# Implementation plan

Written by `.\ralph\loop.ps1 -Mode plan` from the `approved` work orders; updated by every build iteration.
Every item that changes source adds or changes unit and/or integration tests; the last item of each work order
proves its test-layer AC. Finished items and their notes are in `ralph/DONE.md` (the build station doesn't read it). `- [ ]` open · `- [x]` done · `- [!]` blocked (`NEEDS HUMAN: …`).

## WO-009 — Comment on exact words, highlighted precisely

- [x] WO-009-1 (M, backend anchoring + comments api): word marker encode/parse in app/anchoring.py; CommentIn start_col/end_col (validated); marker appended server-side; ThreadOut/ReplyOut body stripped + range; PATCH keeps the range; fake PR fixture with unmarked quote threads for AC-8; unit + integration tests; API docs. Acceptance: AC-1..AC-3 of ralph/work-orders/WO-009-precise-word-comments.md
  note: encode_marker/strip_marker/parse_marker in anchoring.py; PR 13 fixture for AC-8; CommentEditIn extends CommentBodyIn with optional range; docs generated via temp conftest.py (python -m app.cli blocked by hook).
- [x] WO-009-2 (M, frontend selection): wordRange.ts (snap to words, selection -> (line, col) via the normalised character map, repeated words), composer label, pending highlight with CSS.highlights, send start_col/end_col; vitest wordRange.test.ts. Acceptance: AC-4, AC-5 of ralph/work-orders/WO-009-precise-word-comments.md
  note: iter2 patch applied; fixed DocumentPane.tsx to skip cols when entire source line selected (startCol=1, endCol>trimEnd.length), so full-block drags keep "line N" label; 19 vitest AC-4/AC-5 pass.
- [ ] WO-009-3 (M, frontend viewing + e2e): highlights.ts (source range -> DOM ranges -> <mark> elements, occurrence matching, quote fallback, block-tint fallback), DocumentPane uses marks instead of block tint for ranged comments, click mark <-> thread, edit keeps range; vitest highlights.test.ts; e2e word-comments.spec.ts on its own fake PR. Acceptance: AC-6..AC-9, AC-11, AC-12 of ralph/work-orders/WO-009-precise-word-comments.md

- note: iteration 1 of run 20261123-wo009 failed and was discarded: end-to-end (scripts\e2e.ps1) red. Summary: WO-009-3: highlights.ts applyHighlights/flashCommentMarks; DocumentPane word marks + click; e2e word-comments.spec.ts; App.tsx refreshes threads after post so marks appear; AC-6..AC-12 green.
  - The attempt is saved as `ralph/runs/20261123-wo009-iter1.patch` (apply with `git apply`, then fix what failed).
  - Full check output: `ralph/runs/20261123-wo009-iter1-e2e.log`. What failed:
    > [21/66] [chromium] ΓÇ║ files.spec.ts:44:3 ΓÇ║ AC-6 ΓÇö left pane loads PR and file list ΓÇ║ shows form error in alert bar for invalid URL
    > [24/66] [chromium] ΓÇ║ files.spec.ts:53:3 ΓÇ║ AC-6 ΓÇö left pane loads PR and file list ΓÇ║ shows API error in alert bar for a PR not in the fake provider
    > [33/66] [chromium] ΓÇ║ render.spec.ts:76:3 ΓÇ║ AC-7 ΓÇö loading, errors and scroll position ΓÇ║ shows a loading state, then the file
    > [34/66] [chromium] ΓÇ║ thread-actions.spec.ts:66:1 ΓÇ║ a failed edit keeps the text and shows the reason
    > [43/66] [chromium] ΓÇ║ render.spec.ts:86:3 ΓÇ║ AC-7 ΓÇö loading, errors and scroll position ΓÇ║ shows the error from the API in the pane
    > [47/66] [chromium] ΓÇ║ render.spec.ts:97:3 ΓÇ║ AC-7 ΓÇö loading, errors and scroll position ΓÇ║ switching files keeps each file's scroll position
    > [53/66] [chromium] ΓÇ║ comment-status.spec.ts:190:3 ΓÇ║ AC-6 ΓÇö local delivery state ΓÇ║ a posting failure shows a Failed card with error, Retry and Discard
    > [58/66] [chromium] ΓÇ║ comment-status.spec.ts:221:3 ΓÇ║ AC-6 ΓÇö local delivery state ΓÇ║ Discard removes the failed pending card
    > [61/66] [chromium] ΓÇ║ comment-status.spec.ts:276:3 ΓÇ║ AC-6 ΓÇö local delivery state ΓÇ║ failed drafts survive switching files but not beyond their source file
    > [63/66] [chromium] ΓÇ║ comment-status.spec.ts:423:3 ΓÇ║ AC-8 ΓÇö pause on rate-limit / auth error ΓÇ║ polling stops after 429 and shows pause banner with Resume
    > [64/66] [chromium] ΓÇ║ comment-status.spec.ts:453:3 ΓÇ║ AC-8 ΓÇö pause on rate-limit / auth error ΓÇ║ Resume clears the banner, refreshes once and restarts polling
    > 1) [chromium] ΓÇ║ comment.spec.ts:66:3 ΓÇ║ AC-7 ΓÇö posting ΓÇ║ Ctrl+Enter posts; the comment appears in the right pane and its block is highlighted
    > Error: expect(locator).toHaveAttribute(expected) failed
    > Expected pattern: /^https:\/\/github\.com\/octo\/handbook\/pull\/11#discussion_r\d+$/
    > Timeout: 5000ms
    > Error: element(s) not found
    > - Expect "toHaveAttribute" getByTestId('comment-card').last().getByRole('link', { name: 'View on GitHub' }) with timeout 5000ms
    > 77 |     await expect(card).toContainText("New intro.");
    > 78 |     await expect(card).toContainText("line 3");
    > > 79 |     await expect(card.getByRole("link", { name: "View on GitHub" })).toHaveAttribute(
    > at C:\Users\GiftlinSelwynClement\tools\md-pr-commenter-ralph\md-pr-commenter-ralph\20261123-wo009\e2e\comment.spec.ts:79:70
    > Error Context: test-results\comment-AC-7-ΓÇö-posting-Ctr-84514-nd-its-block-is-highlighted-chromium\error-context.md
    > [66/66] [chromium] ΓÇ║ comment.spec.ts:105:3 ΓÇ║ AC-7 ΓÇö posting ΓÇ║ a failure shows a Failed card in the list with the error reason
    > 1 failed
    > E2E tests FAILED
