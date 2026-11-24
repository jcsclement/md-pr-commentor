// Selection or image in the rendered document → source lines of the Markdown file (WO-005, AC-1). Pure DOM logic.
//
// The blocks at the selection's start and end give a coarse range (their data-line-start / data-line-end). The range
// is then narrowed: if the selected text — whitespace collapsed, Markdown syntax ignored — occurs exactly once in
// those source lines, only the lines it spans are kept; otherwise the whole range stays.

export interface SourceAnchor {
  start: number;
  end: number;
  quote: string;
  kind: "text" | "image";
  /** 1-based Unicode code-point column, inclusive (WO-009). */
  startCol?: number;
  /** 1-based Unicode code-point column, exclusive (WO-009). */
  endCol?: number;
}

const SYNTAX = /[\\`*_~#>|[\]()!<]/;

export function blockOf(node: Node | null, root: Element): Element | null {
  const el = node instanceof Element ? node : (node?.parentElement ?? null);
  const block = el?.closest("[data-line-start]") ?? null;
  return block && root.contains(block) ? block : null;
}

export function rangeOf(block: Element): [number, number] {
  return [Number(block.getAttribute("data-line-start")), Number(block.getAttribute("data-line-end"))];
}

/** Collapse whitespace and treat Markdown syntax characters as spaces; keep a source-line number per character. */
function normalise(lines: readonly string[], firstLine: number): { text: string; lineAt: number[] } {
  let text = "";
  const lineAt: number[] = [];
  lines.forEach((line, i) => {
    // List, quote and heading markers at the start of a line are syntax, not text.
    const body = line.replace(/^\s*(?:>\s*)*(?:[-+*]|\d+[.)])?\s+(?=\S)/, " ");
    for (const raw of body + "\n") {
      const ch = SYNTAX.test(raw) || /\s/.test(raw) ? " " : raw.toLowerCase();
      if (ch === " " && (text.length === 0 || text.endsWith(" "))) continue;
      text += ch;
      lineAt.push(firstLine + i);
    }
  });
  return { text: text.trimEnd(), lineAt };
}

function normaliseNeedle(s: string): string {
  return normalise([s], 0).text.trim();
}

/** Narrow [start, end] to the lines that contain `text`, when it occurs exactly once there. */
export function narrowToText(sourceLines: readonly string[], start: number, end: number, text: string): [number, number] {
  const needle = normaliseNeedle(text);
  if (!needle) return [start, end];
  const hay = normalise(sourceLines.slice(start - 1, end), start);
  const first = hay.text.indexOf(needle);
  if (first < 0 || hay.text.indexOf(needle, first + 1) >= 0) return [start, end];
  return [hay.lineAt[first], hay.lineAt[first + needle.length - 1]];
}

/** The source anchor for the current text selection inside `root`, or null when there is none. */
export function anchorFromSelection(root: Element, selection: Selection | null, source: string): SourceAnchor | null {
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const a = blockOf(range.startContainer, root);
  const b = blockOf(range.endContainer, root);
  if (!a || !b) return null;
  const quote = selection.toString().replace(/\s+/g, " ").trim();
  if (!quote) return null;
  const [s1, e1] = rangeOf(a);
  const [s2, e2] = rangeOf(b);
  const [start, end] = narrowToText(source.split("\n"), Math.min(s1, s2), Math.max(e1, e2), quote);
  return { start, end, quote, kind: "text" };
}

/** The source anchor for a whole mermaid diagram: the fence's lines, quoted by diagram type (AC-6). */
export function anchorFromDiagram(lineStart: number, lineEnd: number, source: string): SourceAnchor {
  let quote = "mermaid diagram";
  for (const line of source.split("\n")) {
    const t = line.trim();
    if (t && !t.startsWith("%%")) {
      quote = t.split(/\s+/)[0] ?? "mermaid diagram";
      break;
    }
  }
  return { start: lineStart, end: lineEnd, quote, kind: "image" };
}

/** The source anchor for an image: its own line(s), quoted by alt text or file name. */
export function anchorFromImage(img: HTMLImageElement, root: Element, source: string): SourceAnchor | null {
  const block = blockOf(img, root);
  if (!block) return null;
  const original = img.getAttribute("data-source-src") ?? img.getAttribute("src") ?? "";
  const fileName = decodeURIComponent(original.split(/[?#]/)[0].split("/").pop() ?? "");
  const quote = (img.getAttribute("alt") ?? "").trim() || fileName || "image";
  const [s, e] = rangeOf(block);
  const lines = source.split("\n");
  let [start, end] = narrowToText(lines, s, e, fileName || quote);
  if (start === s && end === e && quote !== fileName) [start, end] = narrowToText(lines, s, e, quote);
  return { start, end, quote, kind: "image" };
}
