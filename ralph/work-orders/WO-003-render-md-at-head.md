# WO-003: Render the selected Markdown file at PR head (middle pane), with source-line mapping and changed-line markers

| Field | Value |
|---|---|
| **Id** | WO-003 |
| **Status** | in-review |
| **Branch** | `ralph/20261122-wo003` |
| **PR** | Giftlin2026/md-pr-commenter#3 |
| **Priority** | P1 |
| **Size** | M |
| **Source** | Product owner request in chat, 2026-11-22 (feature 5: "middle pane renders the selected .md read-only"; decision: PR head + changed-line highlight) |
| **Stage** | feature line · depends on WO-002 |
| **Areas** | `backend/app/providers/` · `backend/app/api/prs.py` · `backend/app/diff.py` (new) · `frontend/src/markdown/` (new) · `frontend/src/components/` · `e2e/` · `docs/apis/` |
| **Drafted by / on** | agent (setup session) · 2026-11-22 |
| **Approved by / on** | product owner, in chat · 2026-11-22 |

## 1. Goal

Clicking a file in the left pane renders it, read-only, as the reader will see it, at the PR's head commit. Each
rendered block knows which source lines it came from (the basis for anchoring comments in WO-005), and blocks the PR
changed are marked in the margin.

## 2. Current behaviour (evidence)

After WO-002: the left pane lists files; the middle pane is a placeholder (`frontend/src/App.tsx`).

## 3. Decisions

| Question | Decision |
|---|---|
| Version rendered | PR head SHA only (no base view) |
| Renderer | `markdown-it` in the browser with GFM features (tables, strikethrough, task lists, autolinks, footnotes), syntax highlighting for fenced code (`highlight.js`, common languages). Raw HTML in the Markdown is allowed and sanitised with `DOMPurify` |
| Source-line mapping | A markdown-it plugin puts `data-line-start` / `data-line-end` (1-based, inclusive) on every block element from the token's `map`; list items, table rows and code blocks carry their own ranges |
| Changed lines | The backend parses the file's diff `patch`: `changed_lines` = lines added on the RIGHT side; `commentable_lines` = every RIGHT-side line inside a hunk (used by WO-005) |
| Marker | A block whose range contains a changed line gets a green bar in the left margin (like GitHub's rich diff), plus a "Changed blocks only" toggle that dims unchanged blocks |
| No patch | GitHub omits `patch` for large diffs: render without markers and show a note "GitHub didn't send the diff for this file; comments will be file-level" |
| Not rendered | Mermaid, math, front-matter rendering — front matter is shown as a YAML code block |

## 4. Acceptance criteria

| Id | Criterion | How it is checked | Done |
|---|---|---|---|
| AC-1 | Provider method `get_file(ref, path, sha)` returns the file text at a commit (GitHub contents API with the raw media type; fake from fixtures); files over 1 MB are refused with 413 `file_too_large` | provider tests | ✅ |
| AC-2 | `GET /api/prs/{owner}/{repo}/{number}/file?path=` returns `{path, sha, text, changed_lines, commentable_lines, has_patch}` at head; a removed or non-Markdown path is 404 `file_not_in_pr` | API tests | ✅ |
| AC-3 | Patch parsing: added and context lines on the RIGHT side are computed correctly for several hunks, a new file, a rename with changes, and "\ No newline at end of file" | unit tests `tests/unit/test_diff.py` | ✅ |
| AC-4 | The middle pane renders headings, lists, task lists, tables, code with highlighting, block quotes, footnotes, inline HTML (sanitised: no `<script>`, no `on*=` handlers, no `javascript:` URLs) | vitest on the renderer + e2e on the sample `README.md` | ✅ |
| AC-5 | Every rendered block element has `data-line-start` / `data-line-end` matching its source lines | vitest: for a fixture document, each block's range covers the expected source lines | ✅ |
| AC-6 | Blocks containing changed lines carry the changed marker; the toggle dims unchanged blocks; no markers and the note when there is no patch | vitest + e2e | ✅ |
| AC-7 | Loading and error states in the middle pane; switching files keeps the scroll position per file for the session | e2e | ✅ |
| AC-8 | Fast checks and e2e green; API docs regenerated; GitHub calls recorded | standard checks | ✅ |
| AC-9 | Unit and integration tests listed in §7 exist, name the ACs they prove, are hermetic (AGENTS.md rule 3) and pass; lint is clean (rule 9) | `scripts\test.ps1` (lint, hermetic guardrails, unit, integration) + `scripts\e2e.ps1` (hermetic fixture) | ✅ |

## 5. Plan items for the Ralph loop

```text
- [ ] WO-003-1 (S, backend): get_file for GitHub + fake, diff parser, GET .../file, API docs. Acceptance: AC-1..AC-3
- [ ] WO-003-2 (M, frontend): markdown-it renderer with source-line plugin + DOMPurify + highlight; middle pane;
      changed markers and toggle; vitest + e2e. Acceptance: AC-4..AC-8
```

## 6. Constraints

- AGENTS.md rules. Rendering stays read-only (no editing of the document).
- The renderer is a pure module (`frontend/src/markdown/`) so WO-005 can test selection mapping without the DOM app.

## 7. Test expectations

**Unit**: `backend/tests/unit/test_diff.py` (patch parsing: hunks, new file, rename, no-newline; AC-3),
`backend/tests/unit/test_file_provider.py` (`get_file` on GitHub with stubbed responses and on the fake, 1 MB guard;
AC-1); frontend `src/markdown/render.test.ts` (GFM features, sanitising, source-line attributes, changed markers;
AC-4, AC-5, AC-6).

**Integration**: `backend/tests/integration/test_file_api.py` (`GET .../file` through the app with the fake provider and
with `github_client`: text, `changed_lines`, `commentable_lines`, 404 `file_not_in_pr`, 413, recorded calls; AC-1,
AC-2, AC-8); Playwright `e2e/render.spec.ts` (rendered sample README, markers, toggle, loading/error, scroll; AC-4,
AC-6, AC-7).

All tests are **hermetic** (AGENTS.md rule 3: offline, any order, no `backend/.env`, no leftovers; e2e specs import from `./hermetic`) and the code is **lint-clean** (rule 9).

## 8. Out of scope

Relative images and links (WO-004); base-version view; Mermaid/math.

## 9. Open questions

None.
