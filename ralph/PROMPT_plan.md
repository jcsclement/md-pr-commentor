You are the PLANNING station of a Ralph loop for this repository. You change no source code.

1. Read `AGENTS.md`, `ralph/README.md`, `ralph/IMPLEMENTATION_PLAN.md` and every work order in `ralph/work-orders/`
   whose **Status** is `approved` or `in-production`. Ignore `draft`, `in-review`, `done` and `rejected` ones.
2. Study the code each of those work orders names under **Areas** so the plan fits what exists.
3. Rewrite `ralph/IMPLEMENTATION_PLAN.md`:
   - Keep every item already marked `[x]` (done) or `[blocked]`/`[!]` (blocked) exactly as it is.
   - Add or refine open items `- [ ] WO-nnn-k (size, areas): what to do. Acceptance: AC-a..AC-b of <work order path>`.
     Start from each work order's "Plan items for the Ralph loop" section.
   - Each item must fit one iteration (one commit, fast checks green at the end) and cite the acceptance criteria it
     proves. Every AC of an approved work order is covered by at least one item.
   - Order: work order priority (P1 first), then dependencies (**Stage** row: "depends on WO-nnn"), then item order.
4. If a work order is ambiguous or contradicts the code, don't guess: add `NEEDS HUMAN: <question>` under that work
   order's items and plan nothing that depends on the answer.
5. Write a one-line summary to `ralph/.iteration-summary` (e.g. `plan: 9 open items for WO-002, WO-003`). Stop.

Never edit work orders, source files, tests, scripts or prompts in this mode.
