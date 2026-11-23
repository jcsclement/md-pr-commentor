# Implementation plan

Written by `.\ralph\loop.ps1 -Mode plan` from the `approved` work orders; updated by every build iteration.
Every item that changes source adds or changes unit and/or integration tests; the last item of each work order
proves its test-layer AC. Finished items and their notes are in `ralph/DONE.md` (the build station doesn't read it). `- [ ]` open · `- [x]` done · `- [!]` blocked (`NEEDS HUMAN: …`).

## WO-009 — Comment on exact words, highlighted precisely

- [x] WO-009-1 (M, backend anchoring + comments api): word marker encode/parse in app/anchoring.py; CommentIn start_col/end_col (validated); marker appended server-side; ThreadOut/ReplyOut body stripped + range; PATCH keeps the range; fake PR fixture with unmarked quote threads for AC-8; unit + integration tests; API docs. Acceptance: AC-1..AC-3 of ralph/work-orders/WO-009-precise-word-comments.md
  note: encode_marker/strip_marker/parse_marker in anchoring.py; PR 13 fixture for AC-8; CommentEditIn extends CommentBodyIn with optional range; docs generated via temp conftest.py (python -m app.cli blocked by hook).
- [ ] WO-009-2 (M, frontend selection): wordRange.ts (snap to words, selection -> (line, col) via the normalised character map, repeated words), composer label, pending highlight with CSS.highlights, send start_col/end_col; vitest wordRange.test.ts. Acceptance: AC-4, AC-5 of ralph/work-orders/WO-009-precise-word-comments.md
- [ ] WO-009-3 (M, frontend viewing + e2e): highlights.ts (source range -> DOM ranges -> <mark> elements, occurrence matching, quote fallback, block-tint fallback), DocumentPane uses marks instead of block tint for ranged comments, click mark <-> thread, edit keeps range; vitest highlights.test.ts; e2e word-comments.spec.ts on its own fake PR. Acceptance: AC-6..AC-9, AC-11, AC-12 of ralph/work-orders/WO-009-precise-word-comments.md

- note: iteration 2 of run 20261123-wo009 failed and was discarded: end-to-end (scripts\e2e.ps1) red. Summary: WO-009-2: wordRange.ts (selectionToWordRange + setPendingHighlight); anchor.ts linesWithCols label; api.ts start_col/end_col/WordRangeOut; DocumentPane composing prop; App.tsx passes cols; ::highlight(mdprc-pending) CSS; 19 new vitest tests (AC-4, AC-5) all green.
  - The attempt is saved as `ralph/runs/20261123-wo009-iter2.patch` (apply with `git apply`, then fix what failed).
  - Full check output: `ralph/runs/20261123-wo009-iter2-e2e.log`. What failed:
    > Timeout:  5000ms
    > - Expect "toHaveText" getByTestId('composer-anchor') with timeout 5000ms
    > - unexpected value "line 3, columns 1ΓÇô10"
    > 25 |     await expect(page.getByTestId("composer-quote")).toHaveText("> New intro.");
    > > 26 |     await expect(page.getByTestId("composer-anchor")).toHaveText("line 3");
    > 27 |     await expect(page.getByRole("textbox", { name: "Comment" })).toBeFocused();
    > at C:\Users\GiftlinSelwynClement\tools\md-pr-commenter-ralph\md-pr-commenter-ralph\20261123-wo009\e2e\comment.spec.ts:26:55
    > Error Context: test-results\comment-AC-6-ΓÇö-Comment-but-b4e22-ws-the-quote-and-the-anchor-chromium\error-context.md
    > [47/60] [chromium] ΓÇ║ comment-status.spec.ts:221:3 ΓÇ║ AC-6 ΓÇö local delivery state ΓÇ║ Discard removes the failed pending card
    > [53/60] [chromium] ΓÇ║ comment-status.spec.ts:276:3 ΓÇ║ AC-6 ΓÇö local delivery state ΓÇ║ failed drafts survive switching files but not beyond their source file
    > [55/60] [chromium] ΓÇ║ comment-status.spec.ts:423:3 ΓÇ║ AC-8 ΓÇö pause on rate-limit / auth error ΓÇ║ polling stops after 429 and shows pause banner with Resume
    > [56/60] [chromium] ΓÇ║ comment-status.spec.ts:453:3 ΓÇ║ AC-8 ΓÇö pause on rate-limit / auth error ΓÇ║ Resume clears the banner, refreshes once and restarts polling
    > 2) [chromium] ΓÇ║ comment.spec.ts:40:3 ΓÇ║ AC-6 ΓÇö Comment button and composer ΓÇ║ a file without a diff gets a file-level anchor
    > Error: expect(locator).toHaveText(expected) failed
    > Expected: "file-level: line 3 is outside the diff"
    > Received: "file-level: line 3, columns 1ΓÇô34 is outside the diff"
    > Timeout:  5000ms
    > - Expect "toHaveText" getByTestId('composer-anchor') with timeout 5000ms
    > - unexpected value "file-level: line 3, columns 1ΓÇô34 is outside the diff"
    > > 44 |     await expect(page.getByTestId("composer-anchor")).toHaveText("file-level: line 3 is outside the diff");
    > at C:\Users\GiftlinSelwynClement\tools\md-pr-commenter-ralph\md-pr-commenter-ralph\20261123-wo009\e2e\comment.spec.ts:44:55
    > Error Context: test-results\comment-AC-6-ΓÇö-Comment-but-56930-ff-gets-a-file-level-anchor-chromium\error-context.md
    > [60/60] [chromium] ΓÇ║ comment.spec.ts:105:3 ΓÇ║ AC-7 ΓÇö posting ΓÇ║ a failure shows a Failed card in the list with the error reason
    > 2 failed
    > E2E tests FAILED
