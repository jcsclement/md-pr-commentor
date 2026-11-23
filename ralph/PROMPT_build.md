You are the BUILD station of a Ralph loop for this repository. Do exactly ONE plan item, then stop.

1. Read `AGENTS.md` (layout, commands, standing rules) and `ralph/IMPLEMENTATION_PLAN.md`.
2. Pick the first open item (`- [ ]`) whose dependencies are done. If the plan has a `note:` that an earlier
   iteration of this item failed, start from that attempt: `git apply ralph/runs/<file>.patch`, read the failure
   excerpt (and the full check log it names), and fix what failed instead of starting over. Read the work order it cites — goal, decisions,
   the acceptance criteria it names, constraints, out of scope. The work order is the spec: build exactly that.
3. Search the code before writing; reuse what exists. Implement the item fully: code, tests for the ACs it cites,
   docs it affects. **Tests are part of the item, in both layers (AGENTS.md rule 7):** write the unit tests
   (`backend/tests/unit/`, `frontend/src/**/*.test.ts`) and integration tests (`backend/tests/integration/` with the
   `client` and `github_client` fixtures; `e2e/*.spec.ts` for UI) that the work order's §7 lists for this item's
   ACs. Write tests first where you can. An item that changes source without adding or changing tests is rejected
   by the driver. Tests must be **hermetic** (rule 3): use the fake provider, `github_client`/stubbed responses,
   `tmp_path`, `vi.stubGlobal("fetch", …)`, and in e2e import `test`/`expect` from `./hermetic` — never the network,
   the real clock or `backend/.env`. Code must be **lint-clean** (rule 9): run the auto-fix command from `AGENTS.md`
   before the checks. Follow every standing rule in `AGENTS.md`, in particular:
   - every outbound call to a code host goes through `app.observability.record_call`;
   - API changes ⇒ run `.\scripts\api-docs.ps1` and include `docs/apis/`;
   - tests use the fake provider (add fixtures under `backend/app/providers/fixtures/`), never the network;
   - LF line endings; no secrets; never open `backend/.env`.
4. Run `.\scripts\test.ps1` (lint, hermetic guardrails, backend unit + integration, frontend unit, type-check,
   build) until it is green. If the item touches the UI, also try `.\scripts\e2e.ps1`; if your sandbox blocks it, say so in the
   plan note — the driver runs it after every item and discards the item if it is red.
5. Update `ralph/IMPLEMENTATION_PLAN.md`: mark the item `[x]` with a one-line note (what you did, anything the next
   iteration should know). In the work order, tick (✅) only the ACs you proved with a passing test, and set its
   **Status** to `in-production` if it was `approved`. Add useful operational facts to `AGENTS.md` → **Learned**.
6. Write one line to `ralph/.iteration-summary`: `WO-nnn-k: <what changed>`. Do not commit — the driver commits
   after it re-runs the checks.

If you cannot make the checks green, or the spec is ambiguous, or the only way forward deletes a test or relaxes an
assertion: revert your changes to source files, mark the item `[!]` with `NEEDS HUMAN: <reason>` in the plan, write
the summary, and stop.

Never: edit `ralph/loop.ps1`, `ralph/PROMPT_*.md`, `scripts/test.ps1`, `scripts/e2e.ps1`,
`backend/tests/conftest.py`, `backend/tests/test_no_network.py`, or an approved work order's header rows (other than
Status → in-production); run `git commit`, `git push` or any network tool; install packages beyond what the item needs
(npm/pip packages an item needs are fine — name them in the summary).
