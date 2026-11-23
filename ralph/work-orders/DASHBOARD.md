# Work order dashboard

Generated 2026-11-23 00:33 UTC by `scripts/wo_dashboard.py`. Do not edit by hand; re-run `.\scripts\wo-dashboard.ps1`. Source of truth for the mapping: each work order's **Branch** and **PR** rows.

**5 approved · 2 in-review** · 7 work orders

## Work orders

| WO | Title | Status | Size | Priority | Open questions | Acceptance criteria | Depends on |
|---|---|---|---|---|---|---|---|
| [WO-001](WO-001-walking-skeleton.md) | Walking skeleton: FastAPI + React three-pane shell, provider interface, observability, API docs, Ralph setup | in-review | S | P1 | — | 9/9 | — |
| [WO-002](WO-002-open-pr-list-md-files.md) | Open a PR from its link and list its changed Markdown files (left pane), with the e2e harness | in-review | M | P1 | — | 9/9 | WO-001 |
| [WO-003](WO-003-render-md-at-head.md) | Render the selected Markdown file at PR head (middle pane), with source-line mapping and changed-line markers | approved | M | P1 | — | 0/8 | WO-002 |
| [WO-004](WO-004-relative-images-and-links.md) | Relative images and links in the rendered file work, including private repositories | approved | S | P2 | — | 0/6 | WO-003 |
| [WO-005](WO-005-comment-on-selection.md) | Select text or an image in the rendered file and post a comment to the PR on GitHub | approved | M | P1 | — | 0/9 | WO-003, WO-004 |
| [WO-006](WO-006-load-existing-comments.md) | Load the PR's existing review comments on the selected Markdown file into the right pane | approved | M | P2 | — | 0/6 | WO-005 |
| [WO-007](WO-007-reply-edit-delete.md) | Reply to review threads, and edit or delete your own comments | approved | S | P2 | — | 0/5 | WO-006 |

## Branch, PR and CI

| WO | Branch | Ahead of main | Last commit | PR | PR state | Review | CI | Lead time |
|---|---|---|---|---|---|---|---|---|
| WO-001 | `main` | 0 | 2026-11-22 a525487 Ralph driver: discard a build iteration that ends without its summary | — | — | — | — | 1 d open |
| WO-002 | `ralph/plan-20261122` | 5 | 2026-11-22 5b1605b WO-002: fix e2e harness (Playwright flag, log redirect, 127.0.0.1, bundled Chromium); e2e 8/8 green, AC-6..AC-9 proven | [#1](https://github.com/Giftlin2026/md-pr-commenter/pull/1) | open | — | no checks | 1 d open |
| WO-003 | — | — | — | — | — | — | — | 1 d open |
| WO-004 | — | — | — | — | — | — | — | 1 d open |
| WO-005 | — | — | — | — | — | — | — | 1 d open |
| WO-006 | — | — | — | — | — | — | — | 1 d open |
| WO-007 | — | — | — | — | — | — | — | 1 d open |

## Factory metrics

No Ralph metrics ledger yet (`ralph/metrics/ledger.jsonl`, written by the loop driver once it exists). Lead time above is computed from the approval date and the PR merge time.

## Mapping and consistency checks

- **WO-001**: in review but no PR
