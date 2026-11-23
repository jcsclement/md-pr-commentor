// Unit tests: the composer's anchor preview mirrors the backend rules (WO-005, AC-2, AC-6).
import { describe, expect, it } from "vitest";
import { hunksFrom, previewAnchor, quotePreview } from "./anchor";

const COMMENTABLE = [1, 2, 3, 4, 11, 12, 13];

describe("previewAnchor", () => {
  it("builds hunks from runs of commentable lines", () => {
    expect(hunksFrom(COMMENTABLE)).toEqual([
      [1, 4],
      [11, 13],
    ]);
  });

  it("inside one hunk → line comment", () => {
    expect(previewAnchor(2, 3, COMMENTABLE)).toMatchObject({ kind: "line", startLine: 2, line: 3, label: "lines 2–3" });
    expect(previewAnchor(12, 12, COMMENTABLE).label).toBe("line 12");
  });

  it("overlapping → clamped to the overlap", () => {
    expect(previewAnchor(3, 7, COMMENTABLE)).toMatchObject({
      kind: "line",
      startLine: 3,
      line: 4,
      clamped: true,
      label: "lines 3–4 (the part of lines 3–7 inside the diff)",
    });
  });

  it("outside → file-level", () => {
    expect(previewAnchor(6, 8, COMMENTABLE).label).toBe("file-level: lines 6–8 are outside the diff");
    expect(previewAnchor(1, 1, []).label).toBe("file-level: line 1 is outside the diff");
  });
});

describe("quotePreview", () => {
  it("collapses whitespace, cuts at 300 characters and marks images", () => {
    expect(quotePreview("a\n b", "text")).toBe("> a b");
    expect(quotePreview("x".repeat(400), "text")).toHaveLength(2 + 300);
    expect(quotePreview("Flow chart", "image")).toBe("> 🖼 Flow chart");
  });
});
