// @vitest-environment jsdom
// Unit tests: source word-range → <mark> DOM elements (WO-009 AC-7, AC-8).
import { beforeEach, describe, expect, it } from "vitest";
import { renderMarkdown } from "./render";
import { applyHighlights, quoteFromBody, type HighlightRange } from "./highlights";

// ---------------------------------------------------------------------------
// Source and DOM setup
// ---------------------------------------------------------------------------

const SOURCE = [
  "# Title",                                           // 1
  "",                                                  // 2
  "New intro.",                                        // 3
  "",                                                  // 4
  "Welcome to the **handbook** guide.",                // 5
  "",                                                  // 6
  "apple and apple",                                   // 7
  "",                                                  // 8
  "More content. More content.",                       // 9
  "",                                                  // 10
  "First paragraph ends here.",                        // 11
  "",                                                  // 12
  "Second paragraph starts here.",                     // 13
].join("\n");

function setup(): HTMLElement {
  const article = document.createElement("article");
  article.innerHTML = renderMarkdown(SOURCE, {});
  document.body.replaceChildren(article);
  return article;
}

function marks(article: HTMLElement): HTMLElement[] {
  return [...article.querySelectorAll("mark.md-comment-mark")] as HTMLElement[];
}

function marksFor(article: HTMLElement, id: number): HTMLElement[] {
  return [...article.querySelectorAll(`mark.md-comment-mark[data-comment-id="${id}"]`)] as HTMLElement[];
}

beforeEach(() => {
  setup();
});

// ---------------------------------------------------------------------------
// AC-7: exact word range → <mark> elements
// ---------------------------------------------------------------------------

describe("AC-7 — word range produces marks", () => {
  it("single word in plain text is wrapped in a mark (AC-7)", () => {
    const article = setup();
    const ranges: HighlightRange[] = [
      { id: 1, start: 3, end: 3, range: { start: [3, 1], end: [3, 10] } },
    ];
    applyHighlights(article, ranges, SOURCE);
    const ms = marksFor(article, 1);
    expect(ms).toHaveLength(1);
    expect(ms[0].textContent).toBe("New intro");
    // The period should be outside the mark
    expect(ms[0].nextSibling?.textContent).toMatch(/^\./);
  });

  it("word inside bold inline formatting is marked (AC-7)", () => {
    const article = setup();
    // "handbook" on line 5 — it's inside **handbook**
    // Source: "Welcome to the **handbook** guide."
    // "handbook" starts at col 17 (W=1,e=2,l=3,c=4,o=5,m=6,e=7, =8,t=9,o=10, =11,t=12,h=13,e=14, =15,*=16,*=17,h=18 → no)
    // Unicode code points: "Welcome to the **handbook** guide."
    // W(1)e(2)l(3)c(4)o(5)m(6)e(7) (8)t(9)o(10) (11)t(12)h(13)e(14) (15)*(16)*(17)h(18)a(19)n(20)d(21)b(22)o(23)o(24)k(25)*(26)*(27)
    // "handbook" = cols 18..25, endCol (exclusive) = 26
    const ranges: HighlightRange[] = [
      { id: 2, start: 5, end: 5, range: { start: [5, 18], end: [5, 26] } },
    ];
    applyHighlights(article, ranges, SOURCE);
    const ms = marksFor(article, 2);
    expect(ms).toHaveLength(1);
    expect(ms[0].textContent).toBe("handbook");
  });

  it("range spanning two blocks produces two marks with the same data-comment-id (AC-7)", () => {
    const article = setup();
    // Lines 11-13: two separate paragraphs
    // "First paragraph ends here." — 'h' of 'here' is at col 22, endCol=26
    // "Second paragraph starts here." — "Second" is cols 1-6, endCol=7
    const ranges: HighlightRange[] = [
      { id: 3, start: 11, end: 13, range: { start: [11, 22], end: [13, 7] } },
    ];
    applyHighlights(article, ranges, SOURCE);
    const ms = marksFor(article, 3);
    expect(ms.length).toBeGreaterThanOrEqual(2);
    expect(ms[0].textContent).toContain("here");
    expect(ms[ms.length - 1].textContent).toContain("Second");
  });

  it("clicking a mark data-comment-id attribute is set correctly (AC-7)", () => {
    const article = setup();
    const ranges: HighlightRange[] = [
      { id: 42, start: 3, end: 3, range: { start: [3, 1], end: [3, 10] } },
    ];
    applyHighlights(article, ranges, SOURCE);
    const ms = marksFor(article, 42);
    expect(ms[0].getAttribute("data-comment-id")).toBe("42");
  });

  it("repeated word: picks the correct occurrence (AC-7)", () => {
    const article = setup();
    // Line 7: "apple and apple"
    // First "apple": cols 1-5, endCol=6
    // Second "apple": cols 11-15, endCol=16
    const ranges: HighlightRange[] = [
      { id: 10, start: 7, end: 7, range: { start: [7, 11], end: [7, 16] } },
    ];
    applyHighlights(article, ranges, SOURCE);
    const ms = marksFor(article, 10);
    expect(ms).toHaveLength(1);
    // The mark should be the second "apple" — verify it's after "apple and "
    const p = ms[0].closest("p");
    expect(p?.textContent).toBe("apple and apple");
    // The text before the mark in the paragraph should contain "apple and "
    const precedingText = ms[0].previousSibling?.textContent ?? "";
    expect(precedingText).toContain("apple and");
  });

  it("applyHighlights clears previous marks before re-applying (AC-7)", () => {
    const article = setup();
    const r1: HighlightRange[] = [{ id: 1, start: 3, end: 3, range: { start: [3, 1], end: [3, 10] } }];
    const r2: HighlightRange[] = [{ id: 2, start: 7, end: 7, range: { start: [7, 1], end: [7, 6] } }];
    applyHighlights(article, r1, SOURCE);
    expect(marksFor(article, 1)).toHaveLength(1);
    applyHighlights(article, r2, SOURCE);
    expect(marksFor(article, 1)).toHaveLength(0);
    expect(marksFor(article, 2)).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// AC-8: comments without a marker — unique quote or block tint
// ---------------------------------------------------------------------------

describe("AC-8 — no-marker fallback: unique quote → mark; ambiguous → block tint", () => {
  it("unique quote in the commented lines produces a mark (AC-8)", () => {
    const article = setup();
    const ranges: HighlightRange[] = [
      { id: 20, start: 3, end: 3, quote: "New intro." },
    ];
    applyHighlights(article, ranges, SOURCE);
    const ms = marksFor(article, 20);
    expect(ms).toHaveLength(1);
    expect(ms[0].textContent).toBe("New intro.");
    expect(marks(article).length).toBe(1);
  });

  it("ambiguous quote (appears more than once) falls back to block tint (AC-8)", () => {
    const article = setup();
    // "More content." appears twice on line 9
    const ranges: HighlightRange[] = [
      { id: 21, start: 9, end: 9, quote: "More content." },
    ];
    applyHighlights(article, ranges, SOURCE);
    expect(marksFor(article, 21)).toHaveLength(0);
    const tinted = article.querySelectorAll('.md-commented[data-comment-id="21"]');
    expect(tinted.length).toBeGreaterThan(0);
  });

  it("quote not found in the commented lines falls back to block tint (AC-8)", () => {
    const article = setup();
    const ranges: HighlightRange[] = [
      { id: 22, start: 3, end: 3, quote: "completely absent text" },
    ];
    applyHighlights(article, ranges, SOURCE);
    expect(marksFor(article, 22)).toHaveLength(0);
    const tinted = article.querySelectorAll('.md-commented[data-comment-id="22"]');
    expect(tinted.length).toBeGreaterThan(0);
  });

  it("range without quote or word-range falls back to block tint (AC-8)", () => {
    const article = setup();
    const ranges: HighlightRange[] = [
      { id: 23, start: 3, end: 3 },
    ];
    applyHighlights(article, ranges, SOURCE);
    expect(marksFor(article, 23)).toHaveLength(0);
    const tinted = article.querySelectorAll('.md-commented[data-comment-id="23"]');
    expect(tinted.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// quoteFromBody utility
// ---------------------------------------------------------------------------

describe("quoteFromBody", () => {
  it("extracts the quote from a standard comment body", () => {
    expect(quoteFromBody("> New intro.\n\nSome comment.")).toBe("New intro.");
  });

  it("returns null when body does not start with >", () => {
    expect(quoteFromBody("Just a comment.")).toBeNull();
  });

  it("strips image prefix", () => {
    expect(quoteFromBody("> 🖼 flow.png\n\nComment.")).toBe("flow.png");
  });
});
