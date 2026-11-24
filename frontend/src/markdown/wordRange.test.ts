// @vitest-environment jsdom
// Unit tests: selection → (line, col) with word snapping (WO-009 AC-4); label format and pending
// highlight (AC-5).
import { describe, expect, it, vi } from "vitest";
import { previewAnchor } from "./anchor";
import { renderMarkdown } from "./render";
import { selectionToWordRange, setPendingHighlight } from "./wordRange";

// ---------------------------------------------------------------------------
// Source and DOM setup
// ---------------------------------------------------------------------------

const SOURCE = [
  "# Title",                              // 1
  "",                                     // 2
  "The first sentence is here.",          // 3
  "The **second** sentence follows.",     // 4
  "",                                     // 5
  "- apple pie",                          // 6
  "- banana split",                       // 7
  "",                                     // 8
  "| Name | Role |",                      // 9
  "|------|------|",                      // 10
  "| Ada | Author |",                     // 11
  "",                                     // 12
  "```python",                            // 13
  "x = 1",                               // 14
  "y = 2",                               // 15
  "```",                                  // 16
  "",                                     // 17
  "apple and apple",                      // 18
  "",                                     // 19
  "Print `hello world`.",                 // 20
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

/** Collect all text nodes under root. */
function textNodes(root: Element): Text[] {
  const result: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) result.push(n as Text);
  return result;
}

/** Select from (startText+startOffset) to (endText+endOffset) using the first matching text nodes. */
function select(root: Element, startText: string, startOffset: number, endText: string, endOffset: number) {
  const find = (needle: string) => {
    for (const n of textNodes(root)) if (n.textContent?.includes(needle)) return n;
    throw new Error(`no text node containing "${needle}"`);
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

// ---------------------------------------------------------------------------
// AC-4: selection → (line, col) mapping
// ---------------------------------------------------------------------------

describe("selectionToWordRange — AC-4", () => {
  it("plain text in a paragraph → exact (line, col)", () => {
    const root = setup();
    // "first" in line 3: "The first sentence is here." — 'f' is at col 5
    const sel = select(root, "first", 0, "first", 5);
    const wr = selectionToWordRange(root, sel, SOURCE)!;
    expect(wr).not.toBeNull();
    expect(wr.startLine).toBe(3);
    expect(wr.startCol).toBe(5);   // 'f' is at column 5 (1-based)
    expect(wr.endLine).toBe(3);
    expect(wr.endCol).toBe(10);    // exclusive: 5 + 5 chars = 10
  });

  it("bold text: col maps to source position before the ** markers", () => {
    const root = setup();
    // "second" in line 4: "The **second** sentence follows." — 's' is at col 7
    const sel = select(root, "second", 0, "second", 6);
    const wr = selectionToWordRange(root, sel, SOURCE)!;
    expect(wr.startLine).toBe(4);
    expect(wr.startCol).toBe(7);   // 'T','h','e',' ','*','*','s' — col 7
    expect(wr.endCol).toBe(13);    // exclusive: 7 + 6 chars = 13
  });

  it("list item: col accounts for the list marker", () => {
    const root = setup();
    // "apple" in line 6: "- apple pie" — 'a' is at col 3
    const sel = select(root, "apple", 0, "apple", 5);
    const wr = selectionToWordRange(root, sel, SOURCE)!;
    expect(wr.startLine).toBe(6);
    expect(wr.startCol).toBe(3);   // '-',' ','a' — 'a' at col 3
    expect(wr.endCol).toBe(8);     // exclusive
  });

  it("table cell: col within the cell content", () => {
    const root = setup();
    // "Ada" in line 11: "| Ada | Author |" — 'A' is at col 3
    const sel = select(root, "Ada", 0, "Ada", 3);
    const wr = selectionToWordRange(root, sel, SOURCE)!;
    expect(wr.startLine).toBe(11);
    expect(wr.startCol).toBe(3);   // '|',' ','A' — col 3
    expect(wr.endCol).toBe(6);
  });

  it("code block line: col within the code line", () => {
    const root = setup();
    // "y = 2" in line 15: 'y' at col 1 — select just 'y'
    const sel = select(root, "y = ", 0, "y = ", 1);
    const wr = selectionToWordRange(root, sel, SOURCE)!;
    expect(wr.startLine).toBe(15);
    expect(wr.startCol).toBe(1);
    // snap extends right: 'y' is a word char but '=' is not, so snap stops at col 2
    expect(wr.endCol).toBe(2);
  });

  it("inline code: col maps through the backtick markers", () => {
    const root = setup();
    // "hello" in line 20: "Print `hello world`." — 'h' at col 8 (after "Print `")
    const sel = select(root, "hello", 0, "hello", 5);
    const wr = selectionToWordRange(root, sel, SOURCE)!;
    expect(wr.startLine).toBe(20);
    expect(wr.startCol).toBe(8);   // P(1)r(2)i(3)n(4)t(5) (6)`(7)h(8)
    expect(wr.endCol).toBe(13);
  });

  it("selection spanning two source lines within a block gives start/end cols on their respective lines", () => {
    const root = setup();
    // Lines 3-4 are in the same paragraph block.
    // "here." is unique to line 3; "second" is in <strong> in line 4.
    const sel = select(root, "here.", 0, "second", 6);
    const wr = selectionToWordRange(root, sel, SOURCE)!;
    expect(wr).not.toBeNull();
    expect(wr.startLine).toBe(3);
    expect(wr.endLine).toBe(4);
    // "here." in line 3: "The first sentence is here." → 'h' is at col 23
    expect(wr.startCol).toBe(23);
    // "second" in line 4: "The **second** sentence follows." → 's' at col 7
    expect(wr.endCol).toBe(13);  // exclusive: col 7 + 6 = 13
  });

  it("word snap: selecting partial word extends to whole word", () => {
    const root = setup();
    // select "irst" (middle of "first") — snap should extend to "first"
    const textNode = textNodes(root).find((n) => n.textContent?.includes("first sentence"))!;
    const range = document.createRange();
    range.setStart(textNode, textNode.textContent!.indexOf("first") + 1); // 'i' (second char)
    range.setEnd(textNode, textNode.textContent!.indexOf("first") + 5);   // after 't'
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    const wr = selectionToWordRange(root, sel, SOURCE)!;
    expect(wr.startCol).toBe(5);   // snapped left to include 'f'
    expect(wr.endCol).toBe(10);    // snapped right: space after 'st' stops snap
  });

  it("repeated word in a line: maps to the selected occurrence (AC-4)", () => {
    const root = setup();
    // Line 18: "apple and apple" — 'a' of first 'apple' is col 1, 'a' of second is col 11
    const textNode = textNodes(root).find((n) => n.textContent?.trim() === "apple and apple")!;

    // Select the second "apple" (offset 10..15 in "apple and apple")
    const range2 = document.createRange();
    range2.setStart(textNode, 10);
    range2.setEnd(textNode, 15);
    const sel2 = window.getSelection()!;
    sel2.removeAllRanges();
    sel2.addRange(range2);
    const wr2 = selectionToWordRange(root, sel2, SOURCE)!;
    expect(wr2.startLine).toBe(18);
    expect(wr2.startCol).toBe(11); // second "apple" starts at col 11

    // Select the first "apple" (offset 0..5)
    const range1 = document.createRange();
    range1.setStart(textNode, 0);
    range1.setEnd(textNode, 5);
    const sel1 = window.getSelection()!;
    sel1.removeAllRanges();
    sel1.addRange(range1);
    const wr1 = selectionToWordRange(root, sel1, SOURCE)!;
    expect(wr1.startLine).toBe(18);
    expect(wr1.startCol).toBe(1);  // first "apple" starts at col 1
  });

  it("collapsed selection → null", () => {
    const root = setup();
    window.getSelection()!.removeAllRanges();
    expect(selectionToWordRange(root, window.getSelection(), SOURCE)).toBeNull();
  });

  it("selection outside the document → null", () => {
    const outside = document.createElement("p");
    outside.textContent = "outside";
    document.body.append(outside);
    const range = document.createRange();
    range.selectNodeContents(outside);
    window.getSelection()!.addRange(range);
    const root = setup();
    expect(selectionToWordRange(root, window.getSelection(), SOURCE)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// AC-5: composer label format
// ---------------------------------------------------------------------------

const COMMENTABLE = [1, 2, 3, 4, 11, 12, 13];

describe("previewAnchor with column info — AC-5", () => {
  it("single line with cols: 'line N, columns S–E'", () => {
    // startCol=5, endCol=10 (exclusive) → display 5–9
    const p = previewAnchor(12, 12, COMMENTABLE, 5, 10);
    expect(p.label).toBe("line 12, columns 5–9");
    expect(p.kind).toBe("line");
  });

  it("multi-line with cols: 'lines N–M, from line N column S to line M column E'", () => {
    const p = previewAnchor(2, 4, COMMENTABLE, 3, 15);
    expect(p.label).toBe("lines 2–4, from line 2 column 3 to line 4 column 14");
  });

  it("clamped with cols: col info appears inside the 'part inside diff' note", () => {
    const p = previewAnchor(3, 7, COMMENTABLE, 2, 6);
    // best = [3,4]; label = "lines 3–4 (the part of lines 3–7, from line 3 col 2 to line 7 col 5 inside the diff)"
    expect(p.label).toContain("lines 3–4");
    expect(p.label).toContain("inside the diff");
    expect(p.label).toContain("column 2");
  });

  it("file-level with cols includes the col info", () => {
    const p = previewAnchor(6, 8, COMMENTABLE, 1, 5);
    expect(p.label).toContain("file-level");
    expect(p.label).toContain("column 1");
    expect(p.label).toContain("outside the diff");
  });

  it("without cols: label is unchanged from the original format", () => {
    expect(previewAnchor(12, 12, COMMENTABLE).label).toBe("line 12");
    expect(previewAnchor(2, 3, COMMENTABLE).label).toBe("lines 2–3");
  });
});

// ---------------------------------------------------------------------------
// AC-5: pending CSS highlight
// ---------------------------------------------------------------------------

describe("setPendingHighlight — AC-5", () => {
  it("calls CSS.highlights.set when given a range", () => {
    const range = document.createRange();
    const mockSet = vi.fn();
    const mockDelete = vi.fn();
    class MockHighlight {
      constructor(..._r: AbstractRange[]) {}
    }
    vi.stubGlobal("Highlight", MockHighlight);
    vi.stubGlobal("CSS", { highlights: { set: mockSet, delete: mockDelete } });

    setPendingHighlight(range);
    expect(mockSet).toHaveBeenCalledWith("mdprc-pending", expect.any(MockHighlight));
  });

  it("calls CSS.highlights.delete when given null", () => {
    const mockDelete = vi.fn();
    vi.stubGlobal("CSS", { highlights: { set: vi.fn(), delete: mockDelete } });

    setPendingHighlight(null);
    expect(mockDelete).toHaveBeenCalledWith("mdprc-pending");
  });

  it("is a no-op when CSS.highlights is unavailable", () => {
    vi.stubGlobal("CSS", {});
    expect(() => setPendingHighlight(null)).not.toThrow();
    expect(() => setPendingHighlight(document.createRange())).not.toThrow();
  });
});
