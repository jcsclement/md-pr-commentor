# Implementation plan

Written by `.\ralph\loop.ps1 -Mode plan` from the `approved` work orders; updated by every build iteration.
Every item that changes source adds or changes unit and/or integration tests; the last item of each work order
proves its test-layer AC. Finished items and their notes are in `ralph/DONE.md` (the build station doesn't read it). `- [ ]` open · `- [x]` done · `- [blocked]` blocked (`NEEDS HUMAN: …`; older items may show `[!]`).

## WO-011 — Mermaid diagrams

- [x] WO-011-1 (M, frontend rendering): render.ts mermaid fence -> div.md-mermaid (source pre inside, source lines); mermaid.ts (lazy import, strict config, htmlLabels false, DOMPurify SVG sanitising, injectable renderer); MermaidDiagram component in DocumentPane: render after insert, Diagram/Source toggle, error fallback, fit width, -/+/Fit zoom and drag-to-pan; styles; vitest render/mermaid/component tests; e2e mermaid.spec.ts (render, toggle, error, zoom, no chunk without diagrams) on fake PR 17. Acceptance: AC-1..AC-5 of ralph/work-orders/WO-011-mermaid-diagrams.md
  note: DOMPurify strips data-* attribute values so source is recovered via code.textContent; vitest.config.ts adds react() plugin for TSX tests; react-hooks/set-state-in-effect requires combined DiagramState.
- [x] WO-011-2 (M, frontend node mapping + commenting): diagramNodes.ts (flowchart + sequence source parser); tag rendered SVG elements with data-mdprc-node/line/cols; anchorFromDiagram (whole diagram) and node anchors with WO-009 ranges -> composer; vitest diagramNodes.test.ts + selection tests; e2e: comment on the diagram and on a node (PR 18 for posting). Acceptance: AC-6..AC-8, AC-10 of ralph/work-orders/WO-011-mermaid-diagrams.md
  note: mermaid prefixes SVG g ids with renderId when diagramId set — `{renderId}-flowchart-{nodeId}-{n}`; fixed tagFlowchartSvgNodes with suffix regex `(?:^|-)flowchart-{id}-\d+$`; 215 vitest tests pass.
- [x] WO-011-3 (M, frontend viewing + e2e): highlights.ts marks nodes / tints diagrams for existing comments, click node <-> thread, flash; vitest highlights tests with SVG fixtures; e2e on PR 17's fixture threads; README "Mermaid diagrams" note. Acceptance: AC-9, AC-12, AC-13 of ralph/work-orders/WO-011-mermaid-diagrams.md

- note: iteration 5 of run 20261123-wo011 failed and was discarded: end-to-end (scripts\e2e.ps1) red. Summary: WO-011-3: applyDiagramNodeHighlights+flashDiagramNode; MermaidDiagram commented/onCommentedNodeClick; DocumentPane diagramRootsRef+renderAllDiagramsRef; 9 new highlights tests (AC-9); 4 new e2e tests; README Mermaid section; 224 vitest pass, build green.
  - The attempt is saved as `ralph/runs/20261123-wo011-iter5.patch` (apply with `git apply`, then fix what failed).
  - Full check output: `ralph/runs/20261123-wo011-iter5-e2e.log`. What failed:
    > [75/96] [chromium] ΓÇ║ comment-status.spec.ts:423:3 ΓÇ║ AC-8 ΓÇö pause on rate-limit / auth error ΓÇ║ polling stops after 429 and shows pause banner with Resume
    > [76/96] [chromium] ΓÇ║ comment-status.spec.ts:453:3 ΓÇ║ AC-8 ΓÇö pause on rate-limit / auth error ΓÇ║ Resume clears the banner, refreshes once and restarts polling
    > 1) [chromium] ΓÇ║ mermaid.spec.ts:13:3 ΓÇ║ AC-2 ΓÇö mermaid renders as SVG (not code) ΓÇ║ flowchart renders as an SVG diagram
    > Error: expect(locator).toBeVisible() failed
    > Expected: visible
    > Timeout: 15000ms
    > Error: element(s) not found
    > - Expect "toBeVisible" locator('.md-mermaid').first().locator('[data-testid="mermaid-diagram"] svg') with timeout 15000ms
    > > 17 |     await expect(wrapper.locator('[data-testid="mermaid-diagram"] svg')).toBeVisible({ timeout: 15000 });
    > 19 |     await expect(wrapper.locator("> pre")).toBeHidden();
    > at C:\Users\GiftlinSelwynClement\tools\md-pr-commenter-ralph\md-pr-commenter-ralph\20261123-wo011\e2e\mermaid.spec.ts:17:74
    > Error Context: test-results\mermaid-AC-2-ΓÇö-mermaid-ren-ea54c-t-renders-as-an-SVG-diagram-chromium\error-context.md
    > 2) [chromium] ΓÇ║ mermaid.spec.ts:42:3 ΓÇ║ AC-3 ΓÇö Diagram / Source toggle ΓÇ║ Source button shows the highlighted code, Diagram button shows the SVG
    > Error: expect(locator).toBeVisible() failed
    > Expected: visible
    > Timeout: 15000ms
    > Error: element(s) not found
    > - Expect "toBeVisible" locator('.md-mermaid').first().locator('[data-testid="mermaid-diagram"] svg') with timeout 15000ms
    > > 46 |     await expect(wrapper.locator('[data-testid="mermaid-diagram"] svg')).toBeVisible({ timeout: 15000 });
    > at C:\Users\GiftlinSelwynClement\tools\md-pr-commenter-ralph\md-pr-commenter-ralph\20261123-wo011\e2e\mermaid.spec.ts:46:74
    > Error Context: test-results\mermaid-AC-3-ΓÇö-Diagram-Sou-6cd9a-iagram-button-shows-the-SVG-chromium\error-context.md
    > [82/96] [chromium] ΓÇ║ mermaid.spec.ts:84:3 ΓÇ║ AC-4 ΓÇö syntax error fallback ΓÇ║ broken mermaid shows error message and highlighted source
    > [83/96] [chromium] ΓÇ║ mermaid.spec.ts:95:3 ΓÇ║ AC-4 ΓÇö syntax error fallback ΓÇ║ other diagrams still render after one diagram errors
    > 2 failed
    > E2E tests FAILED

- note: iteration 6 of run 20261123-wo011 failed and was discarded: end-to-end (scripts\e2e.ps1) red. Summary: WO-011-3: applyDiagramNodeHighlights+flashDiagramNode in highlights.ts; MermaidDiagram commentedRef+onCommentedNodeClick; DocumentPane stable diagramCommentedRef avoids root re-render; 9 new vitest AC-9 tests; 4 new e2e AC-9 tests; README Mermaid section; 224 vitest pass, build green.
  - The attempt is saved as `ralph/runs/20261123-wo011-iter6.patch` (apply with `git apply`, then fix what failed).
  - Full check output: `ralph/runs/20261123-wo011-iter6-e2e.log`. What failed:
    > [16/96] [chromium] ΓÇ║ auth.spec.ts:47:3 ΓÇ║ AC-7 / AC-8 ΓÇö login screen (signed out) ΓÇ║ AC-8: ?auth_error=oauth_not_configured shows the not-configured message
    > [19/96] [chromium] ΓÇ║ auth.spec.ts:53:3 ΓÇ║ AC-7 / AC-8 ΓÇö login screen (signed out) ΓÇ║ AC-8: ?auth_error=access_denied shows an error message
    > [21/96] [chromium] ΓÇ║ files.spec.ts:44:3 ΓÇ║ AC-6 ΓÇö left pane loads PR and file list ΓÇ║ shows form error in alert bar for invalid URL
    > [25/96] [chromium] ΓÇ║ files.spec.ts:53:3 ΓÇ║ AC-6 ΓÇö left pane loads PR and file list ΓÇ║ shows API error in alert bar for a PR not in the fake provider
    > [53/96] [chromium] ΓÇ║ comment.spec.ts:107:3 ΓÇ║ AC-7 ΓÇö posting ΓÇ║ a failure shows a Failed card in the list with the error reason
    > [57/96] [chromium] ΓÇ║ comment-status.spec.ts:190:3 ΓÇ║ AC-6 ΓÇö local delivery state ΓÇ║ a posting failure shows a Failed card with error, Retry and Discard
    > [61/96] [chromium] ΓÇ║ thread-actions.spec.ts:66:1 ΓÇ║ a failed edit keeps the text and shows the reason
    > [62/96] [chromium] ΓÇ║ render.spec.ts:76:3 ΓÇ║ AC-7 ΓÇö loading, errors and scroll position ΓÇ║ shows a loading state, then the file
    > [64/96] [chromium] ΓÇ║ comment-status.spec.ts:221:3 ΓÇ║ AC-6 ΓÇö local delivery state ΓÇ║ Discard removes the failed pending card
    > [71/96] [chromium] ΓÇ║ render.spec.ts:86:3 ΓÇ║ AC-7 ΓÇö loading, errors and scroll position ΓÇ║ shows the error from the API in the pane
    > [73/96] [chromium] ΓÇ║ render.spec.ts:97:3 ΓÇ║ AC-7 ΓÇö loading, errors and scroll position ΓÇ║ switching files keeps each file's scroll position
    > [74/96] [chromium] ΓÇ║ comment-status.spec.ts:276:3 ΓÇ║ AC-6 ΓÇö local delivery state ΓÇ║ failed drafts survive switching files but not beyond their source file
    > [76/96] [chromium] ΓÇ║ mermaid.spec.ts:84:3 ΓÇ║ AC-4 ΓÇö syntax error fallback ΓÇ║ broken mermaid shows error message and highlighted source
    > [80/96] [chromium] ΓÇ║ comment-status.spec.ts:423:3 ΓÇ║ AC-8 ΓÇö pause on rate-limit / auth error ΓÇ║ polling stops after 429 and shows pause banner with Resume
    > [82/96] [chromium] ΓÇ║ mermaid.spec.ts:95:3 ΓÇ║ AC-4 ΓÇö syntax error fallback ΓÇ║ other diagrams still render after one diagram errors
    > [83/96] [chromium] ΓÇ║ comment-status.spec.ts:453:3 ΓÇ║ AC-8 ΓÇö pause on rate-limit / auth error ΓÇ║ Resume clears the banner, refreshes once and restarts polling
    > 1) [chromium] ΓÇ║ mermaid.spec.ts:308:3 ΓÇ║ AC-10 ΓÇö unsupported diagram types take whole-diagram comments only ΓÇ║ clicking classDiagram gives whole-diagram image-style anchor
    > Error: page.evaluate: Error: classDiagram outer not found
    > at C:\Users\GiftlinSelwynClement\tools\md-pr-commenter-ralph\md-pr-commenter-ralph\20261123-wo011\e2e\mermaid.spec.ts:313:16
    > Error Context: test-results\mermaid-AC-10-ΓÇö-unsupporte-3d375--diagram-image-style-anchor-chromium\error-context.md
    > 1 failed
    > E2E tests FAILED
  note: finished in review from iteration 6's attempt (95/96 e2e): class-diagram click test now waits for the diagram; review fixes — top-level htmlLabels:false (node labels were blank), mermaid scratch container removed on errors, safe unique render ids, zoomed box grows, marks re-applied after Diagram/Source switches and never wrap the diagram box, highlight pass no longer normalises React-owned text nodes.
