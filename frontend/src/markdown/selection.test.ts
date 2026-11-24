// @vitest-environment jsdom
// Unit tests: selection / image → source lines (WO-005, AC-1), on real rendered HTML.
import { describe, expect, it } from "vitest";
import { renderMarkdown } from "./render";
import { anchorFromDiagram, anchorFromImage, anchorFromSelection, narrowToText } from "./selection";

const SOURCE = [
  "# Title", // 1
  "", // 2
  "The first sentence is here.", // 3
  "The **second** sentence follows.", // 4
  "", // 5
  "- apple pie", // 6
  "- banana split", // 7
  "", // 8
  "| Name | Role |", // 9
  "|------|------|", // 10
  "| Ada | Author |", // 11
  "", // 12
  "```python", // 13
  "x = 1", // 14
  "y = 2", // 15
  "```", // 16
  "", // 17
  "Echo once, echo twice.", // 18
  "", // 19
  "![Flow chart](images/flow.png)", // 20
].join("\n");

function setup() {
  const root = document.createElement("article");
  root.innerHTML = renderMarkdown(SOURCE, {
    links: {
      filePath: "docs/guide.md",
      isPrFile: () => false,
      rawUrl: (p) => `/raw?path=${encodeURIComponent(p)}`,
      blobUrl: (p) => `https://github.com/o/r/blob/h/${p}`,
    },
  });
  document.body.replaceChildren(root);
  return root;
}

/** Select from (startNode, startOffset) to (endNode, endOffset) in text nodes found by their content. */
function select(root: Element, startText: string, startOffset: number, endText: string, endOffset: number) {
  const find = (needle: string) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.textContent?.includes(needle)) return n;
    throw new Error(`no text node with ${needle}`);
  };
  const a = find(startText);
  const b = find(endText);
  const range = document.createRange();
  range.setStart(a, a.textContent!.indexOf(startText) + startOffset);
  range.setEnd(b, b.textContent!.indexOf(endText) + endOffset);
  const sel = window.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(range);
  return sel;
}

describe("anchorFromSelection (AC-1)", () => {
  it("a word in a paragraph → the line it is on", () => {
    const root = setup();
    expect(anchorFromSelection(root, select(root, "first", 0, "first", 5), SOURCE)).toEqual({
      start: 3,
      end: 3,
      quote: "first",
      kind: "text",
    });
  });

  it("a multi-line paragraph is narrowed to the line holding the selection, ignoring Markdown syntax", () => {
    const root = setup();
    const a = anchorFromSelection(root, select(root, "second", 0, " sentence follows", 17), SOURCE)!;
    expect([a.start, a.end, a.quote]).toEqual([4, 4, "second sentence follows"]);
  });

  it("a selection across two blocks spans both", () => {
    const root = setup();
    const a = anchorFromSelection(root, select(root, "follows", 0, "apple", 5), SOURCE)!;
    expect([a.start, a.end]).toEqual([4, 6]);
  });

  it("a list item → its own line", () => {
    const root = setup();
    const a = anchorFromSelection(root, select(root, "banana", 0, "banana", 6), SOURCE)!;
    expect([a.start, a.end]).toEqual([7, 7]);
  });

  it("a table cell → its row's line", () => {
    const root = setup();
    const a = anchorFromSelection(root, select(root, "Author", 0, "Author", 6), SOURCE)!;
    expect([a.start, a.end]).toEqual([11, 11]);
  });

  it("a line of code → that line inside the fence", () => {
    const root = setup();
    // Highlighting splits "y = 2" into spans, so select from "y = " to the "2" after it.
    const a = anchorFromSelection(root, select(root, "y = ", 0, "2", 1), SOURCE)!;
    expect([a.start, a.end]).toEqual([15, 15]);
  });

  it("text that occurs twice falls back to the whole block", () => {
    const root = setup();
    const a = anchorFromSelection(root, select(root, "echo", 0, "echo", 4), SOURCE)!;
    expect([a.start, a.end]).toEqual([18, 18]);
    expect(narrowToText(["Echo one", "echo two"], 1, 2, "echo")).toEqual([1, 2]);
  });

  it("nothing selected, or a selection outside the document → null", () => {
    const root = setup();
    window.getSelection()!.removeAllRanges();
    expect(anchorFromSelection(root, window.getSelection(), SOURCE)).toBeNull();
    const outside = document.createElement("p");
    outside.textContent = "outside";
    document.body.append(outside);
    const range = document.createRange();
    range.selectNodeContents(outside);
    window.getSelection()!.addRange(range);
    expect(anchorFromSelection(root, window.getSelection(), SOURCE)).toBeNull();
  });
});

describe("anchorFromDiagram (AC-6)", () => {
  it("returns fence line range with diagram type as quote, kind='image'", () => {
    const anchor = anchorFromDiagram(5, 11, "flowchart LR\n    A --> B");
    expect(anchor).toEqual({ start: 5, end: 11, quote: "flowchart", kind: "image" });
  });

  it("preserves the original type keyword case", () => {
    const anchor = anchorFromDiagram(15, 24, "sequenceDiagram\n    A->>B: msg");
    expect(anchor.quote).toBe("sequenceDiagram");
  });

  it("skips leading %% comment lines to find the type", () => {
    const anchor = anchorFromDiagram(1, 5, "%% comment\nflowchart TD");
    expect(anchor.quote).toBe("flowchart");
  });

  it("falls back to 'mermaid diagram' for empty source", () => {
    const anchor = anchorFromDiagram(1, 2, "");
    expect(anchor.quote).toBe("mermaid diagram");
    expect(anchor.kind).toBe("image");
  });

  it("classDiagram keyword preserved as-is", () => {
    const anchor = anchorFromDiagram(28, 35, "classDiagram\n    class Foo");
    expect(anchor.quote).toBe("classDiagram");
    expect(anchor.start).toBe(28);
    expect(anchor.end).toBe(35);
  });
});

describe("anchorFromImage (AC-1)", () => {
  it("an image → its own line, quoted by its alt text", () => {
    const root = setup();
    const img = root.querySelector("img")!;
    expect(anchorFromImage(img, root, SOURCE)).toEqual({ start: 20, end: 20, quote: "Flow chart", kind: "image" });
  });

  it("an image without alt text is quoted by its file name", () => {
    const source = "Intro.\n\n<img src=\"images/badge.svg\">";
    const root = document.createElement("article");
    root.innerHTML = renderMarkdown(source);
    const a = anchorFromImage(root.querySelector("img")!, root, source)!;
    expect([a.start, a.end, a.quote]).toEqual([3, 3, "badge.svg"]);
  });
});
