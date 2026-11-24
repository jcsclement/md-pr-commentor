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
