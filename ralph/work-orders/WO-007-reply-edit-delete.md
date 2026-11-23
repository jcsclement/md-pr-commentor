# WO-007: Reply to review threads, and edit or delete your own comments

| Field | Value |
|---|---|
| **Id** | WO-007 |
| **Status** | in-review |
| **Branch** | `ralph/20261122-wo006-008-007` |
| **PR** | Giftlin2026/md-pr-commenter#5 |
| **Priority** | P2 |
| **Size** | S |
| **Source** | Setup session design question, 2026-11-22 (product owner chose: reply to threads; edit/delete own comments) |
| **Stage** | feature line · depends on WO-006 |
| **Areas** | `backend/app/providers/` · `backend/app/api/comments.py` · `frontend/src/components/` · `e2e/` · `docs/apis/` |
| **Drafted by / on** | agent (setup session) · 2026-11-22 |
| **Approved by / on** | product owner, in chat · 2026-11-22 |

## 1. Goal

The reviewer can continue a discussion from the right pane (reply in a thread) and fix or withdraw their own comments,
with every change going straight to GitHub.

## 2. Current behaviour (evidence)

After WO-006: threads are listed read-only.

## 3. Decisions

| Question | Decision |
|---|---|
| Reply | `POST /repos/{o}/{r}/pulls/{n}/comments/{comment_id}/replies` on the thread's root comment; posted immediately |
| Edit | `PATCH /repos/{o}/{r}/pulls/comments/{comment_id}`, own comments only (`is_own`); inline editor with the current body |
| Delete | `DELETE /repos/{o}/{r}/pulls/comments/{comment_id}`, own comments only, after a confirm dialog. Deleting a thread's root leaves its replies (GitHub behaviour); the pane reflects what GitHub returns on refresh |
| Others' comments | No edit/delete controls; the backend also refuses (403 `not_own_comment`) without calling GitHub |
| Resolve threads | Not in this work order |

## 4. Acceptance criteria

| Id | Criterion | How it is checked | Done |
|---|---|---|---|
| AC-1 | Provider `reply`, `update_comment`, `delete_comment` for GitHub (request shapes checked on a stubbed transport) and fake | provider tests | ✅ |
| AC-2 | `POST …/comments/{id}/replies`, `PATCH …/comments/{id}`, `DELETE …/comments/{id}` endpoints; empty bodies 422; edit/delete of another user's comment 403 `not_own_comment` with no GitHub call | API tests (+ observability assert: no outbound record on the 403) | ✅ |
| AC-3 | UI: Reply box under each thread; Edit / Delete on own comments only; delete asks for confirmation; failures keep the text and show the error | e2e | ✅ |
| AC-4 | After each action the right pane shows the new state without a full reload | e2e | ✅ |
| AC-5 | Fast checks and e2e green; API docs regenerated | standard checks | ✅ |
| AC-6 | Unit and integration tests listed in §7 exist, name the ACs they prove, are hermetic (AGENTS.md rule 3) and pass; lint is clean (rule 9) | `scripts\test.ps1` (lint, hermetic guardrails, unit, integration) + `scripts\e2e.ps1` (hermetic fixture) | ✅ |

## 5. Plan items for the Ralph loop

```text
- [ ] WO-007-1 (S, backend + frontend + e2e): provider methods, endpoints, ownership check, UI controls, tests.
      Acceptance: AC-1..AC-5
```

## 6. Constraints

AGENTS.md rules. Comment bodies are never recorded or logged.

## 7. Test expectations

**Unit**: `backend/tests/unit/test_comment_write_provider.py` (`reply`, `update_comment`, `delete_comment`
request shapes on stubbed responses, fake store; AC-1).

**Integration**: `backend/tests/integration/test_comments_write_api.py` (reply/edit/delete through the app with the
fake provider and with `github_client`; 422 empty body; 403 `not_own_comment` with zero outbound records; AC-2);
Playwright `e2e/thread-actions.spec.ts` (reply, edit, delete with confirm, failure keeps text; AC-3, AC-4).

All tests are **hermetic** (AGENTS.md rule 3: offline, any order, no `backend/.env`, no leftovers; e2e specs import from `./hermetic`) and the code is **lint-clean** (rule 9).

## 8. Out of scope

Resolving/unresolving threads, reactions, suggestions.

## 9. Open questions

None.
