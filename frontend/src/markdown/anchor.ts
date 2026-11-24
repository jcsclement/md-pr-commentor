// Preview of where a comment will land on GitHub, for the composer (WO-005, AC-6). Mirrors backend/app/anchoring.py;
// the backend stays authoritative and returns the final label with the posted comment.

export interface AnchorPreview {
  kind: "line" | "file";
  startLine: number | null;
  line: number | null;
  clamped: boolean;
  label: string;
}

const lines = (a: number, b: number) => (a === b ? `line ${a}` : `lines ${a}–${b}`);

function linesWithCols(a: number, b: number, startCol?: number, endCol?: number): string {
  const linePart = lines(a, b);
  if (startCol === undefined || endCol === undefined) return linePart;
  if (a === b) return `${linePart}, columns ${startCol}–${endCol - 1}`;
  return `${linePart}, from line ${a} column ${startCol} to line ${b} column ${endCol - 1}`;
}

/** Diff hunks as contiguous runs of commentable lines. */
export function hunksFrom(commentable: readonly number[]): [number, number][] {
  const sorted = [...new Set(commentable)].sort((x, y) => x - y);
  const hunks: [number, number][] = [];
  for (const n of sorted) {
    const last = hunks[hunks.length - 1];
    if (last && n === last[1] + 1) last[1] = n;
    else hunks.push([n, n]);
  }
  return hunks;
}

export function previewAnchor(
  start: number,
  end: number,
  commentable: readonly number[],
  startCol?: number,
  endCol?: number,
): AnchorPreview {
  const hunks = hunksFrom(commentable);
  for (const [first, last] of hunks) {
    if (first <= start && end <= last)
      return { kind: "line", startLine: start, line: end, clamped: false, label: linesWithCols(start, end, startCol, endCol) };
  }
  let best: [number, number] | null = null;
  for (const [first, last] of hunks) {
    const lo = Math.max(start, first);
    const hi = Math.min(end, last);
    if (lo <= hi && (!best || hi - lo > best[1] - best[0])) best = [lo, hi];
  }
  if (best) {
    return {
      kind: "line",
      startLine: best[0],
      line: best[1],
      clamped: true,
      label: `${lines(best[0], best[1])} (the part of ${linesWithCols(start, end, startCol, endCol)} inside the diff)`,
    };
  }
  return {
    kind: "file",
    startLine: null,
    line: null,
    clamped: false,
    label:
      startCol !== undefined && endCol !== undefined
        ? `file-level: ${linesWithCols(start, end, startCol, endCol)} (outside the diff)`
        : `file-level: ${linesWithCols(start, end, startCol, endCol)} ${start === end ? "is" : "are"} outside the diff`,
  };
}

/** The quote as it will appear at the top of the comment (mirrors quote_block on the backend). */
export function quotePreview(quote: string, kind: "text" | "image"): string {
  let text = quote.replace(/\s+/g, " ").trim();
  if (text.length > 300) text = text.slice(0, 299).trimEnd() + "…";
  return kind === "image" ? `> 🖼 ${text}` : `> ${text}`;
}
