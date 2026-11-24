// @vitest-environment jsdom
// Unit tests for diagramNodes.ts (WO-011 AC-7).
import { describe, expect, it } from "vitest";
import { diagramType, parseDiagramNodes, tagSvgNodes } from "./diagramNodes";

// Matches the flowchart fence in docs/diagrams.md (lineStart=5, body starts at line 6).
const FLOWCHART_SOURCE = [
  "flowchart LR",
  "    A[Open PR] --> B{Has .md files?}",
  "    B -->|yes| C[Render file]",
  "    B -->|no| D[Show empty state]",
  "    C --> E((Comment))",
].join("\n");

// Matches the sequenceDiagram fence in docs/diagrams.md (lineStart=15, body starts at line 16).
const SEQ_SOURCE = [
  "sequenceDiagram",
  "    participant R as Reviewer",
  "    participant App",
  "    participant GH as GitHub",
  "    R->>App: Select a node",
  "    App->>GH: Post review comment",
  "    GH-->>App: 201 Created",
  "    App-->>R: Show thread",
].join("\n");

// -------------------------------------------------------------------------
// diagramType
// -------------------------------------------------------------------------
describe("diagramType", () => {
  it("extracts the first keyword", () => {
    expect(diagramType("flowchart LR\n    A --> B")).toBe("flowchart");
    expect(diagramType("sequenceDiagram\n    A->>B: msg")).toBe("sequenceDiagram");
    expect(diagramType("classDiagram\n    class Foo")).toBe("classDiagram");
  });

  it("skips leading %% comment lines", () => {
    expect(diagramType("%% comment\nflowchart TD")).toBe("flowchart");
  });

  it("returns empty string for empty source", () => {
    expect(diagramType("")).toBe("");
  });
});

// -------------------------------------------------------------------------
// parseDiagramNodes — flowchart (AC-7)
// -------------------------------------------------------------------------
describe("parseDiagramNodes — flowchart (AC-7)", () => {
  it("parses all 5 shaped nodes from the flowchart", () => {
    const nodes = parseDiagramNodes(FLOWCHART_SOURCE, 5);
    expect(nodes).toHaveLength(5);
    expect(nodes.map((n) => n.id)).toEqual(["A", "B", "C", "D", "E"]);
  });

  it("all nodes have kind='flowchart'", () => {
    const nodes = parseDiagramNodes(FLOWCHART_SOURCE, 5);
    expect(nodes.every((n) => n.kind === "flowchart")).toBe(true);
  });

  it("A[Open PR] — line 7, startCol 5, endCol 15, label 'Open PR'", () => {
    // Source line 1 ("    A[Open PR] --> B{...}") → file line 5+1+1=7
    const A = parseDiagramNodes(FLOWCHART_SOURCE, 5).find((n) => n.id === "A")!;
    expect(A.line).toBe(7);
    expect(A.startCol).toBe(5);
    expect(A.endCol).toBe(15);  // "A[Open PR]" = 10 chars; 5+10=15
    expect(A.label).toBe("Open PR");
  });

  it("C[Render file] — line 8, startCol 16, endCol 30 (matches fixture comment 1701)", () => {
    // Source line 2 → file line 8; fixture comment: start:[8,16], end:[8,30]
    const C = parseDiagramNodes(FLOWCHART_SOURCE, 5).find((n) => n.id === "C")!;
    expect(C.line).toBe(8);
    expect(C.startCol).toBe(16);
    expect(C.endCol).toBe(30);  // "C[Render file]" = 14 chars; 16+14=30
    expect(C.label).toBe("Render file");
  });

  it("B{Has .md files?} — line 7, label 'Has .md files?'", () => {
    const B = parseDiagramNodes(FLOWCHART_SOURCE, 5).find((n) => n.id === "B")!;
    expect(B.line).toBe(7);
    expect(B.label).toBe("Has .md files?");
  });

  it("D[Show empty state] — line 9", () => {
    const D = parseDiagramNodes(FLOWCHART_SOURCE, 5).find((n) => n.id === "D")!;
    expect(D.line).toBe(9);
    expect(D.label).toBe("Show empty state");
  });

  it("E((Comment)) — double-circle shape, line 10, label 'Comment'", () => {
    const E = parseDiagramNodes(FLOWCHART_SOURCE, 5).find((n) => n.id === "E")!;
    expect(E.line).toBe(10);
    expect(E.label).toBe("Comment");
  });

  it("skips %% comment lines", () => {
    const src = "flowchart LR\n%% a comment\n    A[Node A]";
    const ids = parseDiagramNodes(src, 1).map((n) => n.id);
    expect(ids).toContain("A");
    expect(ids).not.toContain("%");
  });

  it("skips subgraph keyword itself but includes nodes inside", () => {
    const src = "flowchart LR\n    subgraph SG\n        B[Node B]\n    end";
    const ids = parseDiagramNodes(src, 1).map((n) => n.id);
    expect(ids).not.toContain("SG");
    expect(ids).toContain("B");
  });

  it("chained edges: each shaped definition parsed from first occurrence", () => {
    const src = "flowchart LR\n    S1[Step one] --> S2[Step two] --> S3[Step three]";
    const nodes = parseDiagramNodes(src, 1);
    expect(nodes.map((n) => n.id)).toEqual(["S1", "S2", "S3"]);
    expect(nodes.map((n) => n.label)).toEqual(["Step one", "Step two", "Step three"]);
  });

  it("ignores edge-label text |yes| as a node id", () => {
    const nodes = parseDiagramNodes(FLOWCHART_SOURCE, 5);
    expect(nodes.map((n) => n.id)).not.toContain("yes");
    expect(nodes.map((n) => n.id)).not.toContain("no");
  });

  it("each node id appears only once (first shaped definition wins)", () => {
    // B appears on line 7 (shaped) and again on lines 8 and 9 (bare)
    const nodes = parseDiagramNodes(FLOWCHART_SOURCE, 5);
    const bNodes = nodes.filter((n) => n.id === "B");
    expect(bNodes).toHaveLength(1);
    expect(bNodes[0].line).toBe(7);
  });
});

// -------------------------------------------------------------------------
// parseDiagramNodes — sequence (AC-7)
// -------------------------------------------------------------------------
describe("parseDiagramNodes — sequence (AC-7)", () => {
  it("parses 3 explicit participants and 4 messages", () => {
    const nodes = parseDiagramNodes(SEQ_SOURCE, 15);
    expect(nodes.filter((n) => !n.id.startsWith("msg-"))).toHaveLength(3);
    expect(nodes.filter((n) => n.id.startsWith("msg-"))).toHaveLength(4);
  });

  it("all nodes have kind='sequence'", () => {
    const nodes = parseDiagramNodes(SEQ_SOURCE, 15);
    expect(nodes.every((n) => n.kind === "sequence")).toBe(true);
  });

  it("participant R as Reviewer — line 17, label 'Reviewer'", () => {
    // Source line 1 → file line 15+1+1=17
    const R = parseDiagramNodes(SEQ_SOURCE, 15).find((n) => n.id === "R")!;
    expect(R.line).toBe(17);
    expect(R.label).toBe("Reviewer");
  });

  it("participant App — line 18, label 'App'", () => {
    const App = parseDiagramNodes(SEQ_SOURCE, 15).find((n) => n.id === "App")!;
    expect(App.line).toBe(18);
    expect(App.label).toBe("App");
  });

  it("participant GH as GitHub — label 'GitHub'", () => {
    const GH = parseDiagramNodes(SEQ_SOURCE, 15).find((n) => n.id === "GH")!;
    expect(GH.label).toBe("GitHub");
    expect(GH.line).toBe(19);
  });

  it("message R->>App: Select a node is msg-0, line 20", () => {
    // Source line 4 → file line 15+1+4=20
    const msg0 = parseDiagramNodes(SEQ_SOURCE, 15).find((n) => n.id === "msg-0")!;
    expect(msg0.label).toBe("Select a node");
    expect(msg0.line).toBe(20);
  });

  it("message App->>GH: Post review comment is msg-1, line 21", () => {
    const msg1 = parseDiagramNodes(SEQ_SOURCE, 15).find((n) => n.id === "msg-1")!;
    expect(msg1.label).toBe("Post review comment");
    expect(msg1.line).toBe(21);
  });

  it("message GH-->>App: 201 Created is msg-2, line 22", () => {
    const msg2 = parseDiagramNodes(SEQ_SOURCE, 15).find((n) => n.id === "msg-2")!;
    expect(msg2.label).toBe("201 Created");
    expect(msg2.line).toBe(22);
  });

  it("implicit participants are detected from message lines", () => {
    const src = "sequenceDiagram\n    Alice->>Bob: Hello";
    const nodes = parseDiagramNodes(src, 1);
    const ids = nodes.map((n) => n.id);
    expect(ids).toContain("Alice");
    expect(ids).toContain("Bob");
    expect(ids).toContain("msg-0");
  });
});

// -------------------------------------------------------------------------
// tagSvgNodes — flowchart (AC-7)
// -------------------------------------------------------------------------
describe("tagSvgNodes — flowchart (AC-7)", () => {
  it("tags g elements matching flowchart-{id}-{n} pattern with node attrs", () => {
    const svg = document.createElement("svg");
    svg.innerHTML = [
      '<g class="node default" id="flowchart-C-2"><text>Render file</text></g>',
      '<g class="node default" id="flowchart-A-0"><text>Open PR</text></g>',
    ].join("");
    const nodes = parseDiagramNodes(FLOWCHART_SOURCE, 5);
    tagSvgNodes(svg, nodes);

    const gC = svg.querySelector('[id="flowchart-C-2"]')!;
    expect(gC.getAttribute("data-mdprc-node")).toBe("Render file");
    expect(gC.getAttribute("data-line")).toBe("8");
    expect(gC.getAttribute("data-start-col")).toBe("16");
    expect(gC.getAttribute("data-end-col")).toBe("30");

    const gA = svg.querySelector('[id="flowchart-A-0"]')!;
    expect(gA.getAttribute("data-mdprc-node")).toBe("Open PR");
    expect(gA.getAttribute("data-line")).toBe("7");
  });

  it("tags g elements with diagramId-prefixed ids (mermaid adds renderId prefix when diagramId is set)", () => {
    const svg = document.createElement("svg");
    // Simulate mermaid's "{renderId}-flowchart-{nodeId}-{n}" id format
    svg.innerHTML = [
      '<g class="node default" id="mermaid-octo-handbook-18-0-flowchart-C-2"><text>Render file</text></g>',
      '<g class="node default" id="mermaid-octo-handbook-18-0-flowchart-A-0"><text>Open PR</text></g>',
    ].join("");
    const nodes = parseDiagramNodes(FLOWCHART_SOURCE, 5);
    tagSvgNodes(svg, nodes);

    const gC = svg.querySelector('[id="mermaid-octo-handbook-18-0-flowchart-C-2"]')!;
    expect(gC.getAttribute("data-mdprc-node")).toBe("Render file");
    expect(gC.getAttribute("data-line")).toBe("8");

    const gA = svg.querySelector('[id="mermaid-octo-handbook-18-0-flowchart-A-0"]')!;
    expect(gA.getAttribute("data-mdprc-node")).toBe("Open PR");
  });

  it("does nothing when nodes list is empty", () => {
    const svg = document.createElement("svg");
    svg.innerHTML = '<g class="node" id="flowchart-X-0"><text>X</text></g>';
    tagSvgNodes(svg, []);
    expect(svg.querySelector("[data-mdprc-node]")).toBeNull();
  });
});

// -------------------------------------------------------------------------
// tagSvgNodes — sequence (AC-7)
// -------------------------------------------------------------------------
describe("tagSvgNodes — sequence (AC-7)", () => {
  it("tags g.actor elements by participant label", () => {
    const svg = document.createElement("svg");
    svg.innerHTML = [
      '<g class="actor"><text>Reviewer</text></g>',
      '<g class="actor"><text>App</text></g>',
      '<g class="actor"><text>GitHub</text></g>',
    ].join("");
    const nodes = parseDiagramNodes(SEQ_SOURCE, 15);
    tagSvgNodes(svg, nodes);

    const reviewerActor = svg.querySelector('.actor[data-mdprc-node="Reviewer"]');
    expect(reviewerActor).not.toBeNull();
    expect(reviewerActor!.getAttribute("data-line")).toBe("17");

    const appActor = svg.querySelector('.actor[data-mdprc-node="App"]');
    expect(appActor).not.toBeNull();
    expect(appActor!.getAttribute("data-line")).toBe("18");
  });

  it("tags text.messageText elements in declaration order", () => {
    const svg = document.createElement("svg");
    svg.innerHTML = [
      '<text class="messageText"><tspan>Select a node</tspan></text>',
      '<text class="messageText"><tspan>Post review comment</tspan></text>',
      '<text class="messageText"><tspan>201 Created</tspan></text>',
      '<text class="messageText"><tspan>Show thread</tspan></text>',
    ].join("");
    const nodes = parseDiagramNodes(SEQ_SOURCE, 15);
    tagSvgNodes(svg, nodes);

    const msgEls = svg.querySelectorAll("text.messageText[data-mdprc-node]");
    expect(msgEls[0]?.getAttribute("data-mdprc-node")).toBe("Select a node");
    expect(msgEls[0]?.getAttribute("data-line")).toBe("20");
    expect(msgEls[1]?.getAttribute("data-mdprc-node")).toBe("Post review comment");
    expect(msgEls[2]?.getAttribute("data-mdprc-node")).toBe("201 Created");
    expect(msgEls[3]?.getAttribute("data-mdprc-node")).toBe("Show thread");
  });

  it("matches actor by label alias (not id)", () => {
    const svg = document.createElement("svg");
    // Actor text shows "GitHub" (the alias), not "GH" (the id)
    svg.innerHTML = '<g class="actor"><text>GitHub</text></g>';
    const nodes = parseDiagramNodes(SEQ_SOURCE, 15);
    tagSvgNodes(svg, nodes);
    const actor = svg.querySelector('.actor[data-mdprc-node="GitHub"]');
    expect(actor).not.toBeNull();
  });
});

// -------------------------------------------------------------------------
// Unsupported diagram types (AC-10)
// -------------------------------------------------------------------------
describe("parseDiagramNodes — unsupported types (AC-10)", () => {
  it("classDiagram returns empty nodes", () => {
    const src = "classDiagram\n    class Foo\n    Foo : +bar()";
    expect(parseDiagramNodes(src, 1)).toHaveLength(0);
  });

  it("pie chart returns empty nodes", () => {
    const src = 'pie title A pie\n    "A" : 42';
    expect(parseDiagramNodes(src, 1)).toHaveLength(0);
  });

  it("gitGraph returns empty nodes", () => {
    const src = "gitGraph\n    commit";
    expect(parseDiagramNodes(src, 1)).toHaveLength(0);
  });
});
