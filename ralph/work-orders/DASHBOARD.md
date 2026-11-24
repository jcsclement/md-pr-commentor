# Work order dashboard

Generated 2026-11-24 13:56 UTC by `scripts/wo_dashboard.py` (offline: work order files only). Do not edit by hand; re-run `.\scripts\wo-dashboard.ps1`. Source of truth for the mapping: each work order's **Branch** and **PR** rows.

**11 in-review** · 11 work orders

## Work orders

| WO | Title | Status | Size | Priority | Open questions | Acceptance criteria | Depends on |
|---|---|---|---|---|---|---|---|
| [WO-001](WO-001-walking-skeleton.md) | Walking skeleton: FastAPI + React three-pane shell, provider interface, observability, API docs, Ralph setup | in-review | S | P1 | — | 10/10 | — |
| [WO-002](WO-002-open-pr-list-md-files.md) | Open a PR from its link and list its changed Markdown files (left pane), with the e2e harness | in-review | M | P1 | — | 10/10 | WO-001 |
| [WO-003](WO-003-render-md-at-head.md) | Render the selected Markdown file at PR head (middle pane), with source-line mapping and changed-line markers | in-review | M | P1 | — | 9/9 | WO-002 |
| [WO-004](WO-004-relative-images-and-links.md) | Relative images and links in the rendered file work, including private repositories | in-review | S | P2 | — | 7/7 | WO-003 |
| [WO-005](WO-005-comment-on-selection.md) | Select text or an image in the rendered file and post a comment to the PR on GitHub | in-review | M | P1 | — | 8/10 | WO-003, WO-004 |
| [WO-006](WO-006-load-existing-comments.md) | Load the PR's existing review comments on the selected Markdown file into the right pane | in-review | M | P2 | — | 7/7 | WO-005 |
| [WO-007](WO-007-reply-edit-delete.md) | Reply to review threads, and edit or delete your own comments | in-review | S | P2 | — | 6/6 | WO-006 |
| [WO-008](WO-008-comment-status.md) | Show each comment thread's status in the right pane, kept current automatically | in-review | M | P2 | — | 10/11 | WO-005, WO-006 |
| [WO-009](WO-009-precise-word-comments.md) | Comment on exact words — select, post and see highlighted only the words, not whole lines | in-review | M | P1 | — | 11/12 | WO-005, WO-006, WO-007 |
| [WO-010](WO-010-github-sign-in.md) | Sign in with GitHub — a login screen, per-browser sessions, comments post as the signed-in user | in-review | M | P1 | — | 12/13 | WO-001 |
| [WO-011](WO-011-mermaid-diagrams.md) | Mermaid diagrams — render ```mermaid blocks as diagrams, comment on a diagram or a single node | in-review | L | P1 | — | 12/13 | WO-003, WO-005, WO-009 |

## Branch, PR and CI

| WO | Branch | Ahead of main | Last commit | PR | PR state | Review | CI | Lead time |
|---|---|---|---|---|---|---|---|---|
| WO-001 | `main` | — | — | — | — | — | — | 2 d open |
| WO-002 | `ralph/plan-20261122` | — | — | [#1](https://github.com/Giftlin2026/md-pr-commenter/pull/1) | — | — | — | 2 d open |
| WO-003 | `ralph/20261122-wo003` | — | — | [#3](https://github.com/Giftlin2026/md-pr-commenter/pull/3) | — | — | — | 2 d open |
| WO-004 | `ralph/20261122-wo003` | — | — | [#3](https://github.com/Giftlin2026/md-pr-commenter/pull/3) | — | — | — | 2 d open |
| WO-005 | `ralph/20261122-wo005` | — | — | [#4](https://github.com/Giftlin2026/md-pr-commenter/pull/4) | — | — | — | 2 d open |
| WO-006 | `ralph/20261122-wo006-008-007` | — | — | [#5](https://github.com/Giftlin2026/md-pr-commenter/pull/5) | — | — | — | 2 d open |
| WO-007 | `ralph/20261122-wo006-008-007` | — | — | [#5](https://github.com/Giftlin2026/md-pr-commenter/pull/5) | — | — | — | 2 d open |
| WO-008 | `ralph/20261122-wo006-008-007` | — | — | [#5](https://github.com/Giftlin2026/md-pr-commenter/pull/5) | — | — | — | 2 d open |
| WO-009 | `ralph/20261123-wo009` | — | — | [#6](https://github.com/Giftlin2026/md-pr-commenter/pull/6) | — | — | — | 1 d open |
| WO-010 | `ralph/20261123-wo010` | — | — | [#8](https://github.com/Giftlin2026/md-pr-commenter/pull/8) | — | — | — | 1 d open |
| WO-011 | `ralph/20261123-wo011` | — | — | [#10](https://github.com/Giftlin2026/md-pr-commenter/pull/10) | — | — | — | 1 d open |

## Factory metrics

No Ralph metrics ledger yet (`ralph/metrics/ledger.jsonl`, written by the loop driver once it exists). Lead time above is computed from the approval date and the PR merge time.

## Mapping and consistency checks

- **WO-001**: in review but no PR
