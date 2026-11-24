# WO-011: Mermaid diagrams — render ```mermaid blocks as diagrams, comment on a diagram or a single node

| Field | Value |
|---|---|
| **Id** | WO-011 |
| **Status** | in-review |
| **Branch** | `ralph/20261123-wo011` |
| **PR** | Giftlin2026/md-pr-commenter#10 |
| **Priority** | P1 |
| **Size** | L |
| **Source** | Product owner request in chat, 2026-11-23 ("the middle pane being able to show mermaid diagrams as diagrams and not as text"); design answers below |
| **Stage** | feature line · depends on WO-003 (rendering), WO-005 (commenting, images), WO-009 (word ranges) |
| **Areas** | `frontend/src/markdown/render.ts` · `frontend/src/markdown/` (new `mermaid.ts`, `diagramNodes.ts`) · `frontend/src/markdown/selection.ts` · `frontend/src/markdown/highlights.ts` · `frontend/src/components/DocumentPane.tsx` (new `MermaidDiagram.tsx`) · `frontend/src/styles.css` · `e2e/` |
| **Drafted by / on** | agent (setup session) · 2026-11-23 |
| **Approved by / on** | product owner, in chat · 2026-11-23 (design answers; "create a workorder for it and execute") |

## 1. Goal

A ```` ```mermaid ```` block in the middle pane shows as a diagram instead of code. A reviewer can comment on the whole
diagram (like an image) or on a single node or message, see where comments are on the diagram, switch to the source to
comment on exact words, and zoom and pan large diagrams. A broken diagram still shows its source.

## 2. Current behaviour (evidence)

Verified 2026-11-23 on `main` (`25e0765`):

- `frontend/src/markdown/render.ts` renders every fence with highlight.js; `mermaid` is just a language name, so the
  block shows as highlighted code. WO-003 §"Not rendered" deferred Mermaid.
- Images can be clicked to comment (`anchorFromImage` in `selection.ts`, WO-005 AC-6); word ranges (WO-009) mark exact
  source columns.
- `mermaid` is not a dependency yet (added to `frontend/package.json` with this work order, before the loop).

## 3. Decisions (product owner, 2026-11-23)

| Question | Decision |
|---|---|
| Rendering | The `mermaid` package, **bundled** (no CDN) and **lazy-loaded** with `import("mermaid")` only when the file has a mermaid block. `securityLevel: "strict"`, `startOnLoad: false`, `flowchart.htmlLabels: false` (pure SVG text, no `foreignObject`). The SVG is sanitised with DOMPurify's SVG profile before it is inserted: no `<script>`, event handlers, `foreignObject` or `javascript:` links |
| Where | `render.ts` turns a ```` ```mermaid ```` fence into `<div class="md-mermaid" data-line-start data-line-end>` holding the highlighted source `<pre>` (so selection, changed-line marks and the source view keep working); `DocumentPane` renders the diagrams after inserting the HTML. Other fences are unchanged |
| Comment on the whole diagram | **Like an image**: clicking the diagram background offers "Comment"; the anchor is the block's lines (the fence, `data-line-start`..`data-line-end`), quote "mermaid diagram" (or the diagram type, e.g. "flowchart") |
| Comment on one node | **Per node** for `flowchart` / `graph` (nodes) and `sequenceDiagram` (participants and messages). Clicking a node offers "Comment" on it: the anchor is the **source line that defines it**, with a WO-009 word range covering its definition text (e.g. `C[Render file]`, `participant GH as GitHub`, `App->>GH: Post review comment`); the quote is its label. Other diagram types: whole-diagram comments only |
| Node ↔ source mapping | `diagramNodes.ts` parses the mermaid source (pure, unit-tested): flowchart node ids with their first shaped definition (`id[..]`, `id(..)`, `id{..}`, `id((..))`, `id>..]`, …; else first mention) → (line, start col, end col, label); sequence participants (`participant` / `actor` lines, else first mention) and messages in order. After rendering, SVG elements are matched by mermaid's ids/classes (flowchart `g.node` ids contain the node id; sequence actors by name, `messageText` in order) and get `data-mdprc-node`, `data-line`, `data-start-col`, `data-end-col`. Anything that can't be matched stays whole-diagram only |
| Showing comments on a diagram | A comment whose word range falls inside a node's definition marks **that node** (outline class `md-comment-node`, `data-comment-id`); a comment on a node line without a range marks all nodes defined on that line; other comments inside the block (whole-diagram, or lines without nodes) tint the diagram (`md-commented`, as images). Clicking a marked node focuses its thread; clicking a thread card scrolls to and flashes the node or diagram |
| Source toggle | Each diagram has a toolbar: **Source** / **Diagram** toggle. Source shows today's highlighted code, where text selection and WO-009 word marks work as for any code block. The choice is per diagram and kept while the file is open |
| Syntax errors | Show the highlighted source with a note above it: "Diagram could not be rendered: <first line of mermaid's error>". Still commentable like any code block. One bad diagram never stops the others |
| Size, zoom, pan | Fit to the pane width (scale down, never up). Toolbar: **−**, **+**, **Fit** (zoom 50 %–400 %, 25 % steps); when zoomed beyond the pane, drag to pan (a drag of more than 4 px is a pan, not a click). Zoom is per diagram, reset by Fit |
| Theme | Mermaid's `default` theme (the app has no dark mode yet) |

## 4. Acceptance criteria

| Id | Criterion | How it is checked | Done |
|---|---|---|---|
| AC-1 | A ```` ```mermaid ```` fence renders as `div.md-mermaid` with its source lines and the highlighted source inside; other fences (incl. ```` ```python ````) are unchanged; changed-line marks still apply | vitest `src/markdown/render.test.ts` | ✅ |
| AC-2 | The renderer (lazy `import("mermaid")`, strict config, injectable for tests) turns each block into a sanitised SVG: a label containing `<img src=x onerror=…>` or `<script>` yields no script, handler or `foreignObject`; files without mermaid never load the module | vitest `src/markdown/mermaid.test.ts` (fake renderer) + e2e (no mermaid chunk requested for a file without diagrams) | ✅ |
| AC-3 | Diagram / Source toggle per diagram; Source shows the highlighted code, selectable, with WO-009 word marks; toggling back shows the same diagram | vitest (component) + e2e | ✅ |
| AC-4 | A syntax error shows the source with "Diagram could not be rendered: …"; the other diagrams in the file still render | vitest + e2e | ✅ |
| AC-5 | Diagrams fit the pane width; −/+/Fit change the zoom in 25 % steps within 50 %–400 %; when zoomed, dragging pans and does not open the composer | vitest (zoom state) + e2e | ✅ |
| AC-6 | Clicking the diagram background opens the composer anchored to the fence's lines with the diagram quote; posting creates a comment on those lines | vitest `selection.test.ts` (`anchorFromDiagram`) + e2e | ✅ |
| AC-7 | `diagramNodes.ts` maps flowchart nodes (all shapes, chained edges `A --> B --> C`, edge labels, `subgraph`, comments `%%`) and sequence participants (`participant X as Y`, `actor`, implicit) and messages to (line, columns, label) | vitest `src/markdown/diagramNodes.test.ts` | ✅ |
| AC-8 | Clicking a flowchart node or a sequence participant/message opens the composer with "line N, columns a–b" and the node label as quote; the posted comment carries the WO-009 range | e2e | ✅ |
| AC-9 | Existing comments show on the diagram: a ranged comment marks exactly its node; an unranged comment on a node line marks that line's nodes; others tint the diagram; clicking a marked node focuses the thread and a thread card scrolls to and flashes its node | vitest `highlights.test.ts` (SVG fixtures) + e2e on the fixture PR | ✅ |
| AC-10 | Unsupported diagram types (e.g. `classDiagram`) render and take whole-diagram comments only | e2e | ✅ |
| AC-11 | Manual check (product owner): open a real PR with a mermaid diagram; it shows as a diagram; comment on one node; GitHub shows a normal line comment on that node's line | checklist in the PR description | |
| AC-12 | Fast checks and e2e green; no new network calls (mermaid is bundled; the e2e network guard stays on); production build ok with mermaid in its own chunk | standard checks | ✅ |
| AC-13 | Unit and integration tests listed in §7 exist, name the ACs they prove, are hermetic (AGENTS.md rule 3) and pass; lint is clean (rule 9) | `scripts\test.ps1` + `scripts\e2e.ps1` (hermetic fixture) | ✅ |

## 5. Plan items for the Ralph loop

```text
- [ ] WO-011-1 (M, frontend rendering): render.ts mermaid fence -> div.md-mermaid (source pre inside, source lines);
      mermaid.ts (lazy import, strict config, htmlLabels false, DOMPurify SVG sanitising, injectable renderer);
      MermaidDiagram component in DocumentPane: render after insert, Diagram/Source toggle, error fallback, fit width,
      -/+/Fit zoom and drag-to-pan; styles; vitest render/mermaid/component tests; e2e mermaid.spec.ts (render,
      toggle, error, zoom, no chunk without diagrams) on fake PR 17. Acceptance: AC-1..AC-5
- [ ] WO-011-2 (M, frontend node mapping + commenting): diagramNodes.ts (flowchart + sequence source parser);
      tag rendered SVG elements with data-mdprc-node/line/cols; anchorFromDiagram (whole diagram) and node anchors
      with WO-009 ranges -> composer; vitest diagramNodes.test.ts + selection tests; e2e: comment on the diagram and
      on a node (PR 18 for posting). Acceptance: AC-6..AC-8, AC-10
- [ ] WO-011-3 (M, frontend viewing + e2e): highlights.ts marks nodes / tints diagrams for existing comments, click
      node <-> thread, flash; vitest highlights tests with SVG fixtures; e2e on PR 17's fixture threads; README
      "Mermaid diagrams" note. Acceptance: AC-9, AC-12, AC-13
```

## 6. Constraints

- AGENTS.md rules (observability, hermetic tests, lint, API docs, LF). No new backend routes; no new network calls —
  mermaid is a bundled dependency (already added to `frontend/package.json`), never a CDN.
- Mermaid's SVG is untrusted output from untrusted Markdown: strict security level plus DOMPurify before insertion.
- jsdom can't lay out SVG: unit tests inject a fake renderer that returns fixed SVG; real rendering is proven in e2e.
- e2e specs that post comments use fake PR 18 (PR 17's file, no threads) so PR 17's fixture threads never change.
- Fixtures (prepared before the loop): fake PR 17 `docs/diagrams.md` — flowchart, sequence diagram, class diagram, a
  broken diagram, a wide flowchart, a python fence — with three threads: a ranged comment on node `C`, an unranged
  comment on a sequence message line, a comment on the whole class diagram; fake PR 18: the same file, no threads.

## 7. Test expectations

**Unit** (vitest, jsdom): `src/markdown/render.test.ts` (AC-1), `src/markdown/mermaid.test.ts` (AC-2, sanitising,
lazy load, error), `src/components/MermaidDiagram.test.tsx` (AC-3..AC-5, fake renderer), `src/markdown/diagramNodes.test.ts`
(AC-7), `src/markdown/selection.test.ts` (AC-6, node anchors), `src/markdown/highlights.test.ts` (AC-9, SVG fixtures).

**Integration**: Playwright `e2e/mermaid.spec.ts` on fake PRs 17 and 18 with real mermaid in Chromium (AC-2..AC-6,
AC-8..AC-10), plus the existing backend integration suite unchanged (no backend changes expected beyond fixtures).

All tests are **hermetic** (AGENTS.md rule 3; e2e specs import from `./hermetic`) and the code is **lint-clean** (rule 9).

## 8. Out of scope

- Per-element comments for diagram types other than flowchart and sequence (class, state, ER, gantt, pie, …).
- Comments on flowchart edges (an edge's line can still be commented in the Source view).
- Math (KaTeX), PlantUML, dark theme.
- Editing diagrams.

## 9. Open questions

None.
