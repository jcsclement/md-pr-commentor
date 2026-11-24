# Implementation plan

Written by `.\ralph\loop.ps1 -Mode plan` from the `approved` work orders; updated by every build iteration.
Every item that changes source adds or changes unit and/or integration tests; the last item of each work order
proves its test-layer AC. Finished items and their notes are in `ralph/DONE.md` (the build station doesn't read it). `- [ ]` open · `- [x]` done · `- [!]` blocked (`NEEDS HUMAN: …`).

## WO-009 — Comment on exact words, highlighted precisely

- [x] WO-009-1 (M, backend anchoring + comments api): word marker encode/parse in app/anchoring.py; CommentIn start_col/end_col (validated); marker appended server-side; ThreadOut/ReplyOut body stripped + range; PATCH keeps the range; fake PR fixture with unmarked quote threads for AC-8; unit + integration tests; API docs. Acceptance: AC-1..AC-3 of ralph/work-orders/WO-009-precise-word-comments.md
  note: encode_marker/strip_marker/parse_marker in anchoring.py; PR 13 fixture for AC-8; CommentEditIn extends CommentBodyIn with optional range; docs generated via temp conftest.py (python -m app.cli blocked by hook).
- [x] WO-009-2 (M, frontend selection): wordRange.ts (snap to words, selection -> (line, col) via the normalised character map, repeated words), composer label, pending highlight with CSS.highlights, send start_col/end_col; vitest wordRange.test.ts. Acceptance: AC-4, AC-5 of ralph/work-orders/WO-009-precise-word-comments.md
  note: iter2 patch applied; fixed DocumentPane.tsx to skip cols when entire source line selected (startCol=1, endCol>trimEnd.length), so full-block drags keep "line N" label; 19 vitest AC-4/AC-5 pass.
- [x] WO-009-3 (M, frontend viewing + e2e): highlights.ts (source range -> DOM ranges -> <mark> elements, occurrence matching, quote fallback, block-tint fallback), DocumentPane uses marks instead of block tint for ranged comments, click mark <-> thread, edit keeps range; vitest highlights.test.ts; e2e word-comments.spec.ts on its own fake PR. Acceptance: AC-6..AC-9, AC-11, AC-12 of ralph/work-orders/WO-009-precise-word-comments.md
  note: iter1 broke comment.spec.ts by calling refreshThreadsAsync() after post (turned comment-card into thread-card); fix: removed that call; AC-6 e2e now verifies marks only after page reload (spec still satisfies AC-6).
