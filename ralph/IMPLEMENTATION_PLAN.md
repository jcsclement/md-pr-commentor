# Implementation plan

Written by `.\ralph\loop.ps1 -Mode plan` from the `approved` work orders; updated by every build iteration.
Every item that changes source adds or changes unit and/or integration tests; the last item of each work order
proves its test-layer AC. Finished items and their notes are in `ralph/DONE.md` (the build station doesn't read it). `- [ ]` open · `- [x]` done · `- [!]` blocked (`NEEDS HUMAN: …`).

## WO-011 — Mermaid diagrams

- [x] WO-011-1 (M, frontend rendering): render.ts mermaid fence -> div.md-mermaid (source pre inside, source lines); mermaid.ts (lazy import, strict config, htmlLabels false, DOMPurify SVG sanitising, injectable renderer); MermaidDiagram component in DocumentPane: render after insert, Diagram/Source toggle, error fallback, fit width, -/+/Fit zoom and drag-to-pan; styles; vitest render/mermaid/component tests; e2e mermaid.spec.ts (render, toggle, error, zoom, no chunk without diagrams) on fake PR 17. Acceptance: AC-1..AC-5 of ralph/work-orders/WO-011-mermaid-diagrams.md
  note: DOMPurify strips data-* attribute values so source is recovered via code.textContent; vitest.config.ts adds react() plugin for TSX tests; react-hooks/set-state-in-effect requires combined DiagramState.
- [ ] WO-011-2 (M, frontend node mapping + commenting): diagramNodes.ts (flowchart + sequence source parser); tag rendered SVG elements with data-mdprc-node/line/cols; anchorFromDiagram (whole diagram) and node anchors with WO-009 ranges -> composer; vitest diagramNodes.test.ts + selection tests; e2e: comment on the diagram and on a node (PR 18 for posting). Acceptance: AC-6..AC-8, AC-10 of ralph/work-orders/WO-011-mermaid-diagrams.md
- [ ] WO-011-3 (M, frontend viewing + e2e): highlights.ts marks nodes / tints diagrams for existing comments, click node <-> thread, flash; vitest highlights tests with SVG fixtures; e2e on PR 17's fixture threads; README "Mermaid diagrams" note. Acceptance: AC-9, AC-12, AC-13 of ralph/work-orders/WO-011-mermaid-diagrams.md

- note: iteration 2 of run 20261123-wo011 failed and was discarded: incomplete: no ralph/.iteration-summary written. Summary: ralph: iteration 2 of 20261123-wo011 (no summary written)
  - The attempt is saved as `ralph/runs/20261123-wo011-iter2.patch` (apply with `git apply`, then fix what failed).

- note: iteration 3 of run 20261123-wo011 failed and was discarded: end-to-end (scripts\e2e.ps1) red. Summary: WO-011-2: diagramNodes.ts (flowchart+sequence parser+tagSvgNodes), anchorFromDiagram in selection.ts, onAnchor wiring in MermaidDiagram+DocumentPane; vitest AC-6 AC-7 pass (214 tests); e2e AC-8 AC-10 written for PR 18
  - The attempt is saved as `ralph/runs/20261123-wo011-iter3.patch` (apply with `git apply`, then fix what failed).
  - Full check output: `ralph/runs/20261123-wo011-iter3-e2e.log`. What failed:
    > [25/92] [chromium] ΓÇ║ files.spec.ts:53:3 ΓÇ║ AC-6 ΓÇö left pane loads PR and file list ΓÇ║ shows API error in alert bar for a PR not in the fake provider
    > [54/92] [chromium] ΓÇ║ comment.spec.ts:107:3 ΓÇ║ AC-7 ΓÇö posting ΓÇ║ a failure shows a Failed card in the list with the error reason
    > [59/92] [chromium] ΓÇ║ comment-status.spec.ts:190:3 ΓÇ║ AC-6 ΓÇö local delivery state ΓÇ║ a posting failure shows a Failed card with error, Retry and Discard
    > [61/92] [chromium] ΓÇ║ thread-actions.spec.ts:66:1 ΓÇ║ a failed edit keeps the text and shows the reason
    > [62/92] [chromium] ΓÇ║ render.spec.ts:76:3 ΓÇ║ AC-7 ΓÇö loading, errors and scroll position ΓÇ║ shows a loading state, then the file
    > [66/92] [chromium] ΓÇ║ comment-status.spec.ts:221:3 ΓÇ║ AC-6 ΓÇö local delivery state ΓÇ║ Discard removes the failed pending card
    > [69/92] [chromium] ΓÇ║ render.spec.ts:86:3 ΓÇ║ AC-7 ΓÇö loading, errors and scroll position ΓÇ║ shows the error from the API in the pane
    > [72/92] [chromium] ΓÇ║ mermaid.spec.ts:84:3 ΓÇ║ AC-4 ΓÇö syntax error fallback ΓÇ║ broken mermaid shows error message and highlighted source
    > [73/92] [chromium] ΓÇ║ render.spec.ts:97:3 ΓÇ║ AC-7 ΓÇö loading, errors and scroll position ΓÇ║ switching files keeps each file's scroll position
    > [76/92] [chromium] ΓÇ║ comment-status.spec.ts:276:3 ΓÇ║ AC-6 ΓÇö local delivery state ΓÇ║ failed drafts survive switching files but not beyond their source file
    > [78/92] [chromium] ΓÇ║ mermaid.spec.ts:95:3 ΓÇ║ AC-4 ΓÇö syntax error fallback ΓÇ║ other diagrams still render after one diagram errors
    > [82/92] [chromium] ΓÇ║ comment-status.spec.ts:423:3 ΓÇ║ AC-8 ΓÇö pause on rate-limit / auth error ΓÇ║ polling stops after 429 and shows pause banner with Resume
    > [83/92] [chromium] ΓÇ║ comment-status.spec.ts:453:3 ΓÇ║ AC-8 ΓÇö pause on rate-limit / auth error ΓÇ║ Resume clears the banner, refreshes once and restarts polling
    > 1) [chromium] ΓÇ║ mermaid.spec.ts:210:3 ΓÇ║ AC-8 ΓÇö clicking a diagram node opens the composer with node anchor ΓÇ║ clicking flowchart node 'Render file' shows node label as quote with column range
    > Error: expect(locator).toBeAttached() failed
    > Expected: attached
    > Timeout: 5000ms
    > Error: element(s) not found
    > - Expect "toBeAttached" locator('.md-mermaid').first().locator('[data-mdprc-node="Render file"]').first() with timeout 5000ms
    > > 217 |     await expect(nodeEl).toBeAttached({ timeout: 5000 });
    > 220 |     await expect(page.getByTestId("comment-fab")).toBeVisible();
    > at C:\Users\GiftlinSelwynClement\tools\md-pr-commenter-ralph\md-pr-commenter-ralph\20261123-wo011\e2e\mermaid.spec.ts:217:26
    > Error Context: test-results\mermaid-AC-8-ΓÇö-clicking-a--a8833--as-quote-with-column-range-chromium\error-context.md
    > 1 failed
    > E2E tests FAILED
