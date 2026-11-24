# WO-009: Comment on exact words — select, post and see highlighted only the words, not whole lines

| Field | Value |
|---|---|
| **Id** | WO-009 |
| **Status** | in-review |
| **Branch** | `ralph/20261123-wo009` |
| **PR** | Giftlin2026/md-pr-commenter#6 |
| **Priority** | P1 |
| **Size** | M |
| **Source** | Product owner request in chat, 2026-11-23 ("select and highlight the exact word/words and not the entire line when posting and viewing comments"); design answers below |
| **Stage** | feature line · depends on WO-005 (posting), WO-006 (threads), WO-007 (edit) |
| **Areas** | `backend/app/anchoring.py` · `backend/app/api/comments.py` · `frontend/src/markdown/selection.ts` · `frontend/src/markdown/` (new `wordRange.ts`, `highlights.ts`) · `frontend/src/components/DocumentPane.tsx` · `frontend/src/components/CommentsPane.tsx` · `frontend/src/components/ThreadActions.tsx` · `e2e/` · `docs/apis/` |
| **Drafted by / on** | agent (setup session) · 2026-11-23 |
| **Approved by / on** | product owner, in chat · 2026-11-23 ("create a workorder for the feature and run thru the ralph loop") |

## 1. Goal

A reviewer selects a few words inside a line and comments on exactly those words. While writing, and later whenever the
file is viewed (after reload, on another machine, by the app for comments others wrote), only those words are
highlighted — not the whole line or block. GitHub still receives a normal line comment, so the PR page is unchanged.

## 2. Current behaviour (evidence)

Verified 2026-11-23 on `main` (`4adc2ab`):

- `frontend/src/markdown/selection.ts` narrows a selection to source **lines** only; the composer shows "line 12".
- Posted and existing comments highlight whole **blocks** (`.md-commented` in `DocumentPane.tsx`), e.g. a whole
  paragraph for a one-word comment.
- GitHub review comments store only line numbers (`line`, `start_line`); the body starts with `> <quote>`.

## 3. Decisions (product owner, 2026-11-23)

| Question | Decision |
|---|---|
| Where the exact range lives | A **hidden marker** appended to the comment body: `<!-- mdprc:{"v":1,"start":[L,C],"end":[L,C]} -->` — 1-based source line `L`, 1-based column `C` in Unicode code points; `start` inclusive, `end` exclusive. GitHub doesn't render HTML comments, so the PR page shows only the quote and the text. Written by the backend (one format), read back by the backend |
| Highlight when viewing | **Exact words only**: a `<mark class="md-comment-mark" data-comment-id>` around just the commented text (split across text nodes / inline elements / blocks when the range spans them); no whole-block tint for these comments. Clicking a mark focuses its thread; clicking a thread card scrolls to and flashes its marks |
| Comments without a marker | If the body starts with `> <quote>` and that text (whitespace collapsed, Markdown syntax ignored) occurs **once** in the commented lines, mark it; otherwise tint the commented lines' blocks as today |
| While composing | The exact selection **stays highlighted** (pending style) while the composer is open, also after focus moves to the textarea — via the CSS Custom Highlight API (`::highlight(mdprc-pending)`), so the document DOM isn't changed; cleared on post or cancel |
| Snapping | A selection that starts or ends mid-word **extends to whole words** (letters, digits, `_`, `-`, `'`) before it is anchored |
| Composer label | Shows the column range: "line 12, columns 5–18" (one line) or "lines 12–14, from line 12 column 5 to line 14 column 18"; the GitHub anchor note (clamped / file-level) still follows when it applies |
| Mapping rendered text ↔ source | Selection → source: per-character map from normalised rendered text to (line, column), reusing the normalisation in `selection.ts` (syntax characters, list markers, entities). Source → rendered (viewing): take the source slice, normalise it, find it in the rendered text of the blocks covering those lines; when it occurs more than once there, pick the occurrence whose source position matches (count occurrences before the start column) |
| GitHub anchor | Unchanged: the comment is still a line comment on the selected lines (WO-005 rules: inside the diff / clamped / file-level) |
| Editing (WO-007) | The editor shows the text without the marker; saving keeps the original marker (the API takes the range back and re-appends it) |
| Images | Unchanged (an image anchors to its own line; no columns) |

## 4. Acceptance criteria

| Id | Criterion | How it is checked | Done |
|---|---|---|---|
| AC-1 | `POST .../comments` accepts optional `start_col` / `end_col` (with `start_line` / `end_line`); the backend appends exactly one valid marker to the body sent to GitHub; invalid columns (< 1, end before start on one line) are 422 | unit `tests/unit/test_word_marker.py` + integration `tests/integration/test_word_comments_api.py` (fake and `github_client`: exact body sent) | ✅ |
| AC-2 | `GET .../comments?path=` returns each thread (and reply) with `body` **without** the marker and `range: {start: [L, C], end: [L, C]} \| null`; malformed or foreign markers are ignored (range `null`), never echoed as HTML | unit (parse: valid, malformed JSON, wrong version, extra keys, marker inside a code block of the text) + integration | ✅ |
| AC-3 | `PATCH .../comments/{id}` accepts an optional `range` and re-appends the marker, so an edit keeps the word highlight | integration | ✅ |
| AC-4 | Selecting part of a line maps to exact source (line, column) — snapped to whole words — for plain text, **bold**/*italic*, links, inline code, list items, table cells, code blocks, and selections spanning two lines and two blocks; a word repeated in the line maps to the selected occurrence | vitest `src/markdown/wordRange.test.ts` (jsdom) | ✅ |
| AC-5 | The composer shows "line 12, columns 5–18" (or the multi-line form) and the selected words stay highlighted while typing (CSS highlight `mdprc-pending` holds exactly the selection); cleared on Comment / Cancel / Escape | vitest + e2e | ✅ |
| AC-6 | A posted comment marks exactly its words (`mark.md-comment-mark[data-comment-id]` text equals the selection) and the rest of the line is unmarked; after a reload the same words are marked (range read back from GitHub / the fake) | e2e `e2e/word-comments.spec.ts` | ✅ |
| AC-7 | Ranges spanning inline formatting or two blocks produce several marks with the same `data-comment-id`; clicking any mark focuses the thread; clicking the thread card scrolls to and flashes the marks | vitest `src/markdown/highlights.test.ts` + e2e | ✅ |
| AC-8 | Comments without a marker: a unique `> quote` in the commented lines is marked; otherwise the lines' blocks are tinted as before | vitest + e2e (fixture threads on a fake PR without markers) | ✅ |
| AC-9 | Editing a comment keeps its word highlight; the marker never appears in the composer, the editor, the right-pane text or a rendered body | e2e | ✅ |
| AC-10 | Manual check (product owner): on a real PR, comment on two words; GitHub shows a normal line comment with the quote (no visible marker); reloading the app marks only those two words | checklist in the PR description | |
| AC-11 | Fast checks and e2e green; API docs regenerated | standard checks | ✅ |
| AC-12 | Unit and integration tests listed in §7 exist, name the ACs they prove, are hermetic (AGENTS.md rule 3) and pass; lint is clean (rule 9) | `scripts\test.ps1` (lint, hermetic guardrails, unit, integration) + `scripts\e2e.ps1` (hermetic fixture) | ✅ |

## 5. Plan items for the Ralph loop

```text
- [ ] WO-009-1 (M, backend anchoring + comments api): word marker encode/parse in app/anchoring.py; CommentIn
      start_col/end_col (validated); marker appended server-side; ThreadOut/ReplyOut body stripped + range; PATCH keeps
      the range; fake PR fixture with unmarked quote threads for AC-8; unit + integration tests; API docs.
      Acceptance: AC-1..AC-3
- [ ] WO-009-2 (M, frontend selection): wordRange.ts (snap to words, selection -> (line, col) via the normalised
      character map, repeated words), composer label, pending highlight with CSS.highlights, send start_col/end_col;
      vitest wordRange.test.ts. Acceptance: AC-4, AC-5
- [ ] WO-009-3 (M, frontend viewing + e2e): highlights.ts (source range -> DOM ranges -> <mark> elements, occurrence
      matching, quote fallback, block-tint fallback), DocumentPane uses marks instead of block tint for ranged comments,
      click mark <-> thread, edit keeps range; vitest highlights.test.ts; e2e word-comments.spec.ts on its own fake PR.
      Acceptance: AC-6..AC-9, AC-11, AC-12
```

## 6. Constraints

- AGENTS.md rules (observability, hermetic tests, lint, API docs, LF). No new network calls.
- The marker is data, not markup: parse it with a strict schema; never insert its contents into HTML.
- GitHub must keep showing a normal line comment; nothing visible changes on the PR page except the hidden marker.
- e2e specs that post or edit comments use their own fake PR (see PRs 10–12) so counts in other specs never change.

## 7. Test expectations

**Unit**: `backend/tests/unit/test_word_marker.py` (encode, parse, strip, malformed / foreign / versioned markers,
marker text inside a quoted code span; AC-1, AC-2); frontend `src/markdown/wordRange.test.ts` (AC-4, AC-5) and
`src/markdown/highlights.test.ts` (AC-7, AC-8) — jsdom, real rendered HTML from `renderMarkdown`.

**Integration**: `backend/tests/integration/test_word_comments_api.py` (POST with columns → exact GitHub body via
`github_client`; GET returns stripped body + range with the fake and `github_client`; PATCH keeps the marker; 422 for
bad columns; AC-1..AC-3); Playwright `e2e/word-comments.spec.ts` (select two words → pending highlight → post → only
those words marked → reload → still marked → edit keeps it → click mark ↔ thread; unmarked fallback; AC-5..AC-9).

All tests are **hermetic** (AGENTS.md rule 3: offline, any order, no `backend/.env`, no leftovers; e2e specs import from
`./hermetic`) and the code is **lint-clean** (rule 9).

## 8. Out of scope

- Changing how GitHub anchors comments (always lines).
- Word-level highlights on GitHub's own PR page.
- Character-precise image regions (images stay whole).
- Re-anchoring a word range when the file changes after the comment (an outdated thread falls back to its lines).

## 9. Open questions

None. (Composer wording: "words 5–18" from the design question is shown as "columns 5–18", meaning character
columns of the source line.)
