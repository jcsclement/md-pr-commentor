# Manual E2E Markdown Comment Test

This file is for manually testing Markdown rendering and PR comment placement. It mixes prose, lists, tables,
code in several languages and Mermaid diagrams, so every kind of block can be selected and commented on.

## Sample section

Add a comment on this section to verify the end-to-end flow.

## How to use this file

1. Open pull request #2 in the Markdown PR commenter.
2. Pick `manual-comment-test.md` in the left pane.
3. Select a sentence, a list item, a table cell, a line of code or a diagram, and add a comment.
4. Check on GitHub's **Files changed** tab that the comment sits on the matching source lines.

> Tip: comments on lines outside the diff become file-level comments. Everything in this file is new in the PR,
> so every line can carry a line comment.

## Contents

- [Architecture overview](#architecture-overview)
- [Request flow](#request-flow)
- [Comment anchoring](#comment-anchoring)
- [Backend code samples](#backend-code-samples)
- [Frontend code samples](#frontend-code-samples)
- [Data model](#data-model)
- [Operations](#operations)
- [Glossary](#glossary)
- [Frequently asked questions](#frequently-asked-questions)
- [Long reading section](#long-reading-section)

## Architecture overview

The app has three parts: a React frontend with three panes, a FastAPI backend that holds the GitHub token, and
GitHub itself. The browser never sees the token; every GitHub call goes through the backend and is recorded by
the observability module with its route template, status and latency.

```mermaid
flowchart LR
    U[Reviewer] -->|PR link| FE[React frontend]
    FE -->|/api/prs| BE[FastAPI backend]
    BE -->|REST + token| GH[(GitHub)]
    BE --> OBS[Observability recorder]
    FE -->|select text| C[Comment composer]
    C -->|POST comment| BE
```

Key properties:

- **Read-only rendering.** The middle pane never edits the document.
- **Line mapping.** Every rendered block knows its source lines.
- **Hermetic tests.** Tests run against a fake GitHub and never touch the network.
- **Single user.** The app runs locally with one fine-grained token.

| Layer | Technology | Responsibility |
|---|---|---|
| Frontend | React, Vite, TypeScript | Three panes, rendering, selection |
| Backend | FastAPI, httpx | GitHub calls, image proxy, anchoring |
| Tests | pytest, vitest, Playwright | Unit, integration, end-to-end |
| Factory | Ralph loop | Work orders to reviewed commits |

## Request flow

Opening a file is three calls: the pull request, its changed files, and the file content at the head commit.

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as Backend
    participant G as GitHub
    B->>A: GET /api/prs?url=...
    A->>G: GET /repos/{owner}/{repo}/pulls/{number}
    G-->>A: 200 PR (head SHA)
    A->>G: GET /repos/{owner}/{repo}/pulls/{number}/files
    G-->>A: 200 changed files + patches
    A-->>B: PR summary + Markdown files
    B->>A: GET /api/prs/{owner}/{repo}/{number}/file?path=...
    A->>G: GET /repos/{owner}/{repo}/contents/{path}?ref=head
    G-->>A: 200 raw Markdown
    A-->>B: text + changed_lines + commentable_lines
```

If the token lacks **Contents: Read-only**, the last GitHub call returns 403 and the middle pane shows the error.

## Comment anchoring

A selection maps to source lines; the backend then decides how GitHub can accept the comment.

```mermaid
stateDiagram-v2
    [*] --> Selected
    Selected --> InsideHunk: all lines in one hunk
    Selected --> Overlapping: some lines in a hunk
    Selected --> Outside: no lines in any hunk
    InsideHunk --> LineComment
    Overlapping --> ClampedLineComment
    Outside --> FileLevelComment
    LineComment --> [*]
    ClampedLineComment --> [*]
    FileLevelComment --> [*]
```

Rules in plain words:

1. If every selected line is inside one diff hunk, post a line comment on exactly those lines.
2. If the selection overlaps a hunk, keep only the overlapping lines and say so in the composer.
3. If no selected line is in the diff, post a file-level comment that names the lines.

- [x] Text selections
- [x] Image selections
- [ ] Suggestions (```` ```suggestion ```` blocks) — not planned yet
- [ ] Pending reviews — comments post immediately

## Backend code samples

The anchoring rule in Python:

```python
from dataclasses import dataclass


@dataclass(frozen=True)
class Anchor:
    kind: str  # "line" or "file"
    start_line: int | None
    line: int | None
    clamped: bool


def compute_anchor(start: int, end: int, hunks: list[tuple[int, int]]) -> Anchor:
    """Pick how GitHub can accept a comment on source lines start..end."""
    for first, last in hunks:
        if first <= start and end <= last:
            return Anchor("line", start if start != end else None, end, clamped=False)
    best = None
    for first, last in hunks:
        lo, hi = max(start, first), min(end, last)
        if lo <= hi and (best is None or hi - lo > best[1] - best[0]):
            best = (lo, hi)
    if best:
        lo, hi = best
        return Anchor("line", lo if lo != hi else None, hi, clamped=True)
    return Anchor("file", None, None, clamped=False)
```

A request to GitHub, recorded by observability:

```python
with record_call("github", "POST", "/repos/{owner}/{repo}/pulls/{number}/comments") as rec:
    resp = client.post(url, json=payload, headers=headers)
    rec.status = resp.status_code
    rec.rate_limit_remaining = int(resp.headers.get("x-ratelimit-remaining", 0))
```

The payload GitHub expects for a multi-line comment:

```json
{
  "body": "> quoted selection\n\nPlease reword this sentence.",
  "commit_id": "6dcb09b5b57875f334f61aebed695e2e4193db5e",
  "path": "manual-comment-test.md",
  "start_line": 12,
  "start_side": "RIGHT",
  "line": 14,
  "side": "RIGHT"
}
```

Running the checks locally:

```powershell
.\scripts\test.ps1          # lint, hermetic guards, unit and integration tests, build
.\scripts\e2e.ps1 -Watch    # end-to-end in a visible browser, with videos
```

## Frontend code samples

Mapping a selection to source lines (simplified):

```typescript
export function blockRange(node: Node): [number, number] | null {
  const el = (node instanceof Element ? node : node.parentElement)?.closest("[data-line-start]");
  if (!el) return null;
  return [Number(el.getAttribute("data-line-start")), Number(el.getAttribute("data-line-end"))];
}

export function selectionRange(sel: Selection): [number, number] | null {
  if (sel.isCollapsed || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  const a = blockRange(range.startContainer);
  const b = blockRange(range.endContainer);
  if (!a || !b) return null;
  return [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
}
```

A React component for the comment button:

```tsx
export function CommentButton({ top, left, onClick }: { top: number; left: number; onClick: () => void }) {
  return (
    <button className="comment-fab" style={{ top, left }} onClick={onClick}>
      Comment
    </button>
  );
}
```

Styles for changed blocks:

```css
.markdown-body .md-changed {
  box-shadow: -16px 0 0 -12px #1a7f37;
}
.markdown-body.dim-unchanged .md-block:not(.md-changed) {
  opacity: 0.35;
}
```

A shell snippet that counts Markdown files in a PR with the GitHub CLI:

```bash
gh pr view 2 --repo Giftlin2026/md-pr-commenter --json files \
  --jq '[.files[].path | select(endswith(".md"))] | length'
```

## Data model

```mermaid
classDiagram
    class PullRequest {
        +int number
        +string title
        +string state
        +string head_sha
    }
    class ChangedFile {
        +string path
        +string status
        +string patch
    }
    class ReviewComment {
        +int id
        +string body
        +int line
        +int start_line
        +string subject_type
    }
    PullRequest "1" --> "*" ChangedFile
    ChangedFile "1" --> "*" ReviewComment
```

The same model as SQL, for a future cache:

```sql
CREATE TABLE review_comment (
    id            BIGINT PRIMARY KEY,
    pr_number     INTEGER NOT NULL,
    path          TEXT    NOT NULL,
    start_line    INTEGER,
    line          INTEGER,
    subject_type  TEXT    NOT NULL CHECK (subject_type IN ('line', 'file')),
    body          TEXT    NOT NULL,
    created_at    TIMESTAMP NOT NULL
);
```

| Field | Type | Notes |
|---|---|---|
| `id` | integer | GitHub's comment id |
| `path` | text | Repository path of the Markdown file |
| `start_line` | integer or null | First line of a multi-line comment |
| `line` | integer or null | Last line; null for file-level comments |
| `subject_type` | `line` or `file` | File-level when outside the diff |
| `body` | text | Quote of the selection, then the comment |

## Operations

```mermaid
gantt
    title Work orders
    dateFormat  YYYY-MM-DD
    section Reader
    WO-002 Open PR, list files      :done,    w2, 2026-11-22, 1d
    WO-003 Render at head           :done,    w3, 2026-11-22, 1d
    WO-004 Images and links         :done,    w4, 2026-11-22, 1d
    section Comments
    WO-005 Comment on selection     :active,  w5, 2026-11-23, 2d
    WO-006 Load existing comments   :         w6, after w5, 2d
    WO-007 Reply, edit, delete      :         w7, after w6, 1d
```

Run book:

1. Start the app with `scripts\dev.ps1`.
2. If the middle pane shows a 403, give the token **Contents: Read-only**.
3. If comments fail with 403, give the token **Pull requests: Read and write**.
4. Recorded calls are at `/api/observability/calls`.

## Glossary

| Term | Meaning |
|---|---|
| Anchor | The source lines a comment is attached to. |
| Base | The commit the pull request merges into. |
| Block | A rendered element such as a paragraph, heading or table row. |
| Changed line | A line the pull request added or modified. |
| Commentable line | A line inside a diff hunk; GitHub accepts line comments there. |
| Composer | The form in the right pane where a comment is written. |
| Diff hunk | A contiguous part of the diff, introduced by an @@ header. |
| Fake provider | The in-memory GitHub used by every test. |
| File-level comment | A review comment on the whole file instead of on lines. |
| Fine-grained token | A GitHub personal access token scoped to repositories and permissions. |
| Head | The latest commit of the pull request branch. |
| Hermetic test | A test that is offline, order-independent and leaves nothing behind. |
| Line mapping | data-line-start and data-line-end on every rendered block. |
| Observability | The record of every inbound request and outbound GitHub call. |
| Patch | The unified diff GitHub sends for a changed file. |
| Provider | An implementation of the code-host interface, such as GitHub. |
| Quote | The selected text, repeated at the top of the comment body. |
| Ralph loop | The agent loop that builds approved work orders one item at a time. |
| Review comment | A comment on a file in a pull request, shown on Files changed. |
| Right side | The new version of the file in a diff. |
| Sanitising | Removing scripts, event handlers and unsafe links from rendered HTML. |
| Work order | A specification with acceptance criteria that the loop builds. |

## Frequently asked questions

### Why does the middle pane say 403?

The token can read the pull request but not file contents. Add Contents: Read-only.

### Why is my comment file-level?

The selected lines are outside every diff hunk, and GitHub only accepts line comments inside hunks.

### Can I comment on an image?

Yes. Click the image; the comment anchors to the image's source line.

### Are comments batched into a review?

No. Each comment is posted immediately.

### Does the app change my files?

No. It only reads files and posts review comments.

### Where is my token stored?

In backend/.env on your machine. It never reaches the browser.

### Can I use GitLab?

Not yet. The provider interface allows adding it later.

### Why are Mermaid diagrams shown as code?

Mermaid rendering is not part of the current work orders.

### How do I see what the app sent to GitHub?

Open /api/observability/calls; bodies and tokens are never recorded.

### What happens if the PR gets new commits?

Posting returns 409 and asks you to reload the file.

## Long reading section

Paragraph 1 is about anchoring. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 2 is about rendering. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 3 is about sanitising. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 4 is about observability. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 5 is about testing. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 6 is about tokens. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 7 is about images. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 8 is about links. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 9 is about threads. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 10 is about selection. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 11 is about anchoring. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 12 is about rendering. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 13 is about sanitising. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 14 is about observability. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 15 is about testing. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 16 is about tokens. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 17 is about images. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 18 is about links. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 19 is about threads. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 20 is about selection. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 21 is about anchoring. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 22 is about rendering. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 23 is about sanitising. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 24 is about observability. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 25 is about testing. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 26 is about tokens. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 27 is about images. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 28 is about links. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 29 is about threads. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 30 is about selection. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 31 is about anchoring. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 32 is about rendering. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 33 is about sanitising. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 34 is about observability. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 35 is about testing. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 36 is about tokens. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 37 is about images. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 38 is about links. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 39 is about threads. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 40 is about selection. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 41 is about anchoring. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 42 is about rendering. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 43 is about sanitising. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 44 is about observability. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 45 is about testing. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 46 is about tokens. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 47 is about images. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 48 is about links. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 49 is about threads. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

Paragraph 50 is about selection. It is long enough to wrap in the middle pane, so a selection can start in one
line and end in another, which exercises the narrowing of a selection to the exact source lines.

---

End of the manual test document.
