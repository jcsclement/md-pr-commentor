// @vitest-environment jsdom
// Unit tests: a mid-word DOM selection widens to whole words, so quote, highlight and columns agree (WO-009 AC-4, AC-5).
import { describe, expect, it } from "vitest";
import { renderMarkdown } from "./render";
import { selectionToWordRange, snapRangeToWords } from "./wordRange";

const SOURCE = [
  "# Title", // 1
  "", // 2
  "Add a comment on this section.", // 3
  "", // 4
  "A co**mm**ent with bold.", // 5
  "", // 6
  "First para ends here", // 7
  "", // 8
  "next para starts here", // 9
].join("\n");

function setup(): HTMLElement {
  const root = document.createElement("article");
  root.innerHTML = renderMarkdown(SOURCE);
  document.body.replaceChildren(root);
  return root;
}

function textNode(root: Element, needle: string): Text {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.textContent?.includes(needle)) return n as Text;
  throw new Error(`no text node with ${needle}`);
}

function rangeIn(a: Text, aOff: number, b: Text, bOff: number): Range {
  const r = document.createRange();
  r.setStart(a, aOff);
  r.setEnd(b, bOff);
  return r;
}

describe("snapRangeToWords", () => {
  it("widens a mid-word selection on both sides to whole words", () => {
    const root = setup();
    const t = textNode(root, "Add a comment");
    const i = t.data.indexOf("comment on");
    const snapped = snapRangeToWords(rangeIn(t, i + 2, t, i + 9), root); // "mment o"
    expect(snapped.toString()).toBe("comment on");
  });

  it("leaves a whole-word selection unchanged and never takes punctuation", () => {
    const root = setup();
    const t = textNode(root, "this section.");
    const i = t.data.indexOf("this section");
    expect(snapRangeToWords(rangeIn(t, i, t, i + 12), root).toString()).toBe("this section");
    const j = t.data.indexOf("sectio");
    expect(snapRangeToWords(rangeIn(t, j, t, j + 6), root).toString()).toBe("section");
  });

  it("follows a word across inline formatting (co<strong>mm</strong>ent)", () => {
    const root = setup();
    const strong = root.querySelector("strong")!.firstChild as Text; // "mm"
    expect(snapRangeToWords(rangeIn(strong, 0, strong, 2), root).toString()).toBe("comment");
  });

  it("never leaves the block it starts or ends in", () => {
    const root = setup();
    const a = textNode(root, "First para");
    const b = textNode(root, "next para");
    const snapped = snapRangeToWords(rangeIn(a, a.data.length - 2, b, 2), root); // "re" … "ne"
    expect(snapped.startContainer).toBe(a);
    expect(snapped.endContainer).toBe(b);
    expect(a.data.slice(snapped.startOffset)).toBe("here");
    expect(b.data.slice(0, snapped.endOffset)).toBe("next");
  });

  it("the snapped selection maps to the same columns as the quote", () => {
    const root = setup();
    const t = textNode(root, "Add a comment");
    const i = t.data.indexOf("comment on");
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(snapRangeToWords(rangeIn(t, i + 2, t, i + 9), root));
    expect(sel.toString()).toBe("comment on");
    const wr = selectionToWordRange(root, sel, SOURCE)!;
    const line = SOURCE.split("\n")[wr.startLine - 1];
    expect([...line].slice(wr.startCol - 1, wr.endCol - 1).join("")).toBe("comment on");
  });
});
