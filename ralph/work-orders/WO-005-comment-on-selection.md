# WO-005: Select text or an image in the rendered file and post a comment to the PR on GitHub

| Field | Value |
|---|---|
| **Id** | WO-005 |
| **Status** | in-review |
| **Branch** | `ralph/20261122-wo005` |
| **PR** | Giftlin2026/md-pr-commenter#4 |
| **Priority** | P1 |
| **Size** | M |
| **Source** | Product owner request in chat, 2026-11-22 (features 6, 7, 8; decisions: inline review comment on source lines, posted immediately) |
| **Stage** | feature line · depends on WO-003 (images: WO-004) |
| **Areas** | `backend/app/providers/` · `backend/app/api/comments.py` (new) · `frontend/src/markdown/selection.ts` (new) · `frontend/src/components/` · `e2e/` · `docs/apis/` |
| **Drafted by / on** | agent (setup session) · 2026-11-22 |
| **Approved by / on** | product owner, in chat · 2026-11-22 |

## 1. Goal

The reviewer selects text (or clicks an image) in the rendered document, writes a comment, and it is posted at once to
the pull request on GitHub as a review comment on the matching source lines of the `.md` file. The new comment shows
in the right pane and is visible on GitHub's "Files changed" tab.

## 2. Current behaviour (evidence)

After WO-003: blocks carry `data-line-start` / `data-line-end`; the file response has `commentable_lines`; nothing can
be selected for comment and the right pane is a placeholder.

## 3. Decisions

| Question | Decision |
|---|---|
| Selection → lines | Take the block elements at the selection's start and end; range = first block's start … last block's end. Then narrow it: if the selected text (whitespace-normalised, Markdown syntax ignored) is found in exactly one place within those source lines, use only the lines it spans |
| Image | Clicking an image (or selecting it) anchors to the image's own source line(s); the image's alt text / file name is the quote |
| GitHub comment kind | A pull request review comment (`POST /repos/{o}/{r}/pulls/{n}/comments`, `commit_id` = head SHA, `side: RIGHT`). Single line → `line`; several lines → `start_line` + `line` |
| Lines outside the diff | GitHub only accepts line comments on lines inside a diff hunk. If the range is fully inside one hunk: use it. If it overlaps one hunk: clamp to the overlapping lines and say so in the composer. Otherwise: a file-level comment (`subject_type: file`) and the body notes "lines a–b" |
| Body format | `> <quoted selection, max 300 chars, "…" if cut>` (for an image `> 🖼 <alt or file name>`), a blank line, then the comment text. The composer previews it |
| Posting | Immediately on "Comment" (Ctrl+Enter); no pending review. While posting the button is disabled; failures keep the text in the composer with the error |
| Right pane | The posted comment appears at once (author, time, quote, body, "View on GitHub" link) and its block is highlighted in the document; clicking either scrolls/highlights the other |
| Removed / no-patch files | Removed files can't be opened (WO-002); files without a patch only get file-level comments |

## 4. Acceptance criteria

| Id | Criterion | How it is checked | Done |
|---|---|---|---|
| AC-1 | Selection → source lines: vitest cases for a word in a paragraph, a multi-line paragraph narrowed to one line, a selection across two blocks, list items, a table cell, a code block, an image, and selected text that occurs twice in the block (falls back to the whole block) | `frontend/src/markdown/selection.test.ts` | ✅ |
| AC-2 | Anchoring rules: inside one hunk → line comment; overlapping → clamped; outside → file-level with "lines a–b" | backend unit tests `tests/unit/test_anchoring.py` | ✅ |
| AC-3 | Provider `create_comment(ref, path, head_sha, anchor, body)` for GitHub (exact request payloads checked against a stubbed transport) and fake (in memory) | provider tests | ✅ |
| AC-4 | `POST /api/prs/{owner}/{repo}/{number}/comments` with `{path, start_line, end_line, quote, kind: text|image, body}` computes the anchor server-side from the head SHA's diff and returns the created comment; empty body is 422; head SHA moved since the file was loaded is 409 `pr_updated` ("reload the file") | API tests | ✅ |
| AC-5 | GitHub errors (422 from GitHub, 403, 404) map to the envelope with a readable message; the comment text is never logged or recorded | API + observability tests | ✅ |
| AC-6 | UI: selecting text shows a "Comment" button next to the selection; clicking an image does the same; the composer shows the quote and the anchor ("lines 12–14" / "file-level: outside the diff") | e2e | ✅ |
| AC-7 | Posting adds the comment to the right pane and highlights its block; the fake provider holds it, so reloading the file still shows it | e2e | |
| AC-8 | Manual smoke test on a real sandbox PR (product owner): a text comment and an image comment appear on GitHub's Files changed tab on the right lines | checklist in the PR description | |
| AC-9 | Fast checks and e2e green; API docs regenerated | standard checks | ✅ |
| AC-10 | Unit and integration tests listed in §7 exist, name the ACs they prove, are hermetic (AGENTS.md rule 3) and pass; lint is clean (rule 9) | `scripts\test.ps1` (lint, hermetic guardrails, unit, integration) + `scripts\e2e.ps1` (hermetic fixture) | ✅ |

## 5. Plan items for the Ralph loop

```text
- [ ] WO-005-1 (S, frontend pure module): selection.ts mapping selection/image to source lines + vitest. Acceptance: AC-1
- [ ] WO-005-2 (M, backend): anchoring rules, create_comment for GitHub + fake, POST comments, error mapping, API docs.
      Acceptance: AC-2..AC-5
- [ ] WO-005-3 (M, frontend + e2e): comment button, composer, posting, right pane entry, block highlight. Acceptance: AC-6, AC-7, AC-9
```

## 6. Constraints

- AGENTS.md rules. Comment bodies and quotes are never written to observability records or logs.
- AC-8 needs a real token and PR: it is the product owner's check, never run by the loop.

## 7. Test expectations

**Unit**: frontend `src/markdown/selection.test.ts` (selection/image → source lines; AC-1);
`backend/tests/unit/test_anchoring.py` (inside / overlapping / outside the diff; AC-2);
`backend/tests/unit/test_comment_provider.py` (`create_comment` payloads for GitHub, fake store; AC-3).

**Integration**: `backend/tests/integration/test_comments_create_api.py` (`POST .../comments` through the app with the
fake provider and with `github_client`, asserting the exact request sent to GitHub, 422 empty body, 409 `pr_updated`,
GitHub error mapping, no comment text in records; AC-4, AC-5); Playwright `e2e/comment.spec.ts` (select → compose →
post → right pane and highlight, image comment; AC-6, AC-7).

All tests are **hermetic** (AGENTS.md rule 3: offline, any order, no `backend/.env`, no leftovers; e2e specs import from `./hermetic`) and the code is **lint-clean** (rule 9).

## 8. Out of scope

Pending/batched reviews and Approve / Request changes; suggestions (```` ```suggestion ````); loading existing
comments (WO-006); reply/edit/delete (WO-007).

## 9. Open questions

None.
