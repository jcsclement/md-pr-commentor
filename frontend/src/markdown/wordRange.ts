// WO-009 AC-4, AC-5: selection → (line, col) with word snapping; pending CSS Custom Highlight.
//
// Selection → source: build a per-character map from normalised source text to (line, col), find the
// selection text in that map, snap to whole-word boundaries.  Repeated words: pick the occurrence
// whose normalised-text position is closest to the normalised DOM-text prefix.

import { blockOf, rangeOf } from "./selection";

export interface WordRange {
  startLine: number;
  startCol: number;
  endLine: number;
  endCol: number;
}

const SYNTAX = /[\\`*_~#>|[\]()!<]/;
const WORD_CHAR = /[\p{L}\p{N}_\-']/u;

interface CharPos {
  line: number;
  col: number;
}

function addChar(raw: string, col: number, line: number, text: string, posAt: CharPos[]): string {
  const ch = SYNTAX.test(raw) || /\s/.test(raw) ? " " : raw.toLowerCase();
  if (ch === " " && (text.length === 0 || text.endsWith(" "))) return text;
  posAt.push({ line, col });
  return text + ch;
}

/** Builds a normalised text and per-char source position map, mirroring selection.ts normalise. */
function buildCharMap(srcLines: readonly string[], firstLine: number): { text: string; posAt: CharPos[] } {
  let text = "";
  const posAt: CharPos[] = [];

  for (let i = 0; i < srcLines.length; i++) {
    const line = srcLines[i];
    const srcLine = firstLine + i;

    // Strip the leading list/quote/heading marker (same regex as selection.ts normalise).
    const prefixMatch = /^(\s*(?:>\s*)*(?:[-+*]|\d+[.)])?\s+)(?=\S)/.exec(line);
    const prefixLen = prefixMatch ? prefixMatch[1].length : 0;

    if (prefixMatch) {
      // Synthetic space replacing the stripped prefix; will be collapsed.
      text = addChar(" ", prefixLen + 1, srcLine, text, posAt);
    }

    // Iterate source chars after the prefix in Unicode code-point order.
    let col = prefixLen + 1;
    for (const cp of line.slice(prefixLen)) {
      text = addChar(cp, col, srcLine, text, posAt);
      col++;
    }
    // End-of-line newline treated as whitespace.
    text = addChar("\n", col, srcLine, text, posAt);
  }

  // trimEnd equivalent (keeps posAt in sync with text).
  while (text.endsWith(" ")) {
    text = text.slice(0, -1);
    posAt.pop();
  }
  return { text, posAt };
}

/** Normalise raw text to the same form used for the char map needle search. */
function normaliseNeedle(s: string): string {
  let out = "";
  for (const raw of s) {
    const ch = SYNTAX.test(raw) || /\s/.test(raw) ? " " : raw.toLowerCase();
    if (ch === " " && (out.length === 0 || out.endsWith(" "))) continue;
    out += ch;
  }
  return out.trimEnd();
}

/** Extend col leftward in sourceLine to the nearest word boundary (1-based, inclusive). */
function snapLeft(sourceLine: string, col: number): number {
  const cps = [...sourceLine];
  let i = col - 1;
  while (i > 0 && WORD_CHAR.test(cps[i - 1])) i--;
  return i + 1;
}

/** Extend col rightward in sourceLine to the nearest word boundary (1-based, exclusive). */
function snapRight(sourceLine: string, col: number): number {
  const cps = [...sourceLine];
  let i = col - 1;
  while (i < cps.length && WORD_CHAR.test(cps[i])) i++;
  return i + 1;
}

/** The text nodes of the block (the nearest element with a source-line range) that holds `node`, in order. */
function blockTextNodes(node: Node, root: Element): Text[] {
  const el = node instanceof Element ? node : node.parentElement;
  const block = el?.closest("[data-line-start]") ?? root;
  const scope = root.contains(block) ? block : root;
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
  return nodes;
}

/**
 * The DOM range widened to whole words, so the quote, the pending highlight and the source columns all describe the
 * same text (AC-4: "a selection that starts or ends mid-word extends to whole words"). Words may span inline elements
 * (`co<strong>mm</strong>ent`); the range never leaves the block it starts / ends in.
 */
export function snapRangeToWords(range: Range, root: Element): Range {
  const r = range.cloneRange();
  if (r.startContainer.nodeType === Node.TEXT_NODE) {
    const nodes = blockTextNodes(r.startContainer, root);
    let i = nodes.indexOf(r.startContainer as Text);
    let off = r.startOffset;
    while (i >= 0) {
      const data = nodes[i].data;
      while (off > 0 && WORD_CHAR.test(data[off - 1])) off--;
      const prev = nodes[i - 1];
      if (off > 0 || !prev || !prev.data.length || !WORD_CHAR.test(prev.data[prev.data.length - 1])) break;
      i -= 1;
      off = prev.data.length;
    }
    if (i >= 0) r.setStart(nodes[i], off);
  }
  if (r.endContainer.nodeType === Node.TEXT_NODE) {
    const nodes = blockTextNodes(r.endContainer, root);
    let i = nodes.indexOf(r.endContainer as Text);
    let off = r.endOffset;
    while (i >= 0 && i < nodes.length) {
      const data = nodes[i].data;
      while (off < data.length && WORD_CHAR.test(data[off])) off++;
      const next = nodes[i + 1];
      if (off < data.length || !next || !next.data.length || !WORD_CHAR.test(next.data[0])) break;
      i += 1;
      off = 0;
    }
    if (i >= 0 && i < nodes.length) r.setEnd(nodes[i], off);
  }
  return r;
}

/** Rendered text content of block from its start up to (node, offset). */
function textBefore(block: Element, node: Node, offset: number): string {
  let text = "";
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n === node) {
      text += (n.textContent ?? "").slice(0, offset);
      break;
    }
    text += n.textContent ?? "";
  }
  return text;
}

/**
 * Map a DOM text selection to its source (line, col) range, snapped to whole words (AC-4).
 * Returns null when the selection is collapsed, outside the document, or unmappable.
 */
export function selectionToWordRange(
  root: Element,
  selection: Selection | null,
  source: string,
): WordRange | null {
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const domRange = selection.getRangeAt(0);

  const a = blockOf(domRange.startContainer, root);
  const b = blockOf(domRange.endContainer, root);
  if (!a || !b) return null;

  const [s1, e1] = rangeOf(a);
  const [s2, e2] = rangeOf(b);
  const lineStart = Math.min(s1, s2);
  const lineEnd = Math.max(e1, e2);

  const sourceLines = source.split("\n");
  const srcLines = sourceLines.slice(lineStart - 1, lineEnd);
  const { text: normText, posAt } = buildCharMap(srcLines, lineStart);

  const needle = normaliseNeedle(selection.toString());
  if (!needle) return null;

  // Find all occurrences of needle in the normalised source text.
  const occurrences: number[] = [];
  let from = 0;
  for (;;) {
    const idx = normText.indexOf(needle, from);
    if (idx < 0) break;
    occurrences.push(idx);
    from = idx + 1;
  }
  if (occurrences.length === 0) return null;

  // Pick the occurrence: when multiple exist and selection is within one block, use the
  // normalised DOM-text prefix length to find which occurrence was selected.
  let pick = 0;
  if (occurrences.length > 1 && a === b) {
    const prefix = textBefore(a, domRange.startContainer, domRange.startOffset);
    const normPrefixLen = normaliseNeedle(prefix).length;
    pick = occurrences.length - 1;
    for (let i = 0; i < occurrences.length; i++) {
      if (occurrences[i] >= normPrefixLen) {
        pick = i;
        break;
      }
    }
  }

  const startNormIdx = occurrences[pick];
  const endNormIdx = startNormIdx + needle.length - 1;
  if (endNormIdx >= posAt.length) return null;

  const rawStart = posAt[startNormIdx];
  const rawEnd = posAt[endNormIdx];

  // Snap to whole-word boundaries in the source line.
  const startLine = rawStart.line;
  const endLine = rawEnd.line;
  const startCol = snapLeft(sourceLines[startLine - 1], rawStart.col);
  const endCol = snapRight(sourceLines[endLine - 1], rawEnd.col + 1);

  return { startLine, startCol, endLine, endCol };
}

interface HighlightRegistry {
  set(name: string, highlight: unknown): void;
  delete(name: string): void;
}

/**
 * Set or clear the CSS Custom Highlight `mdprc-pending` (AC-5).
 * No-ops gracefully when the CSS Highlight API is unavailable (e.g. jsdom).
 */
export function setPendingHighlight(domRange: Range | null): void {
  const highlights = (CSS as unknown as { highlights?: HighlightRegistry }).highlights;
  if (!highlights) return;
  if (!domRange) {
    highlights.delete("mdprc-pending");
    return;
  }
  const HighlightCtor = (window as unknown as { Highlight?: new (...r: AbstractRange[]) => unknown }).Highlight;
  if (!HighlightCtor) return;
  highlights.set("mdprc-pending", new HighlightCtor(domRange));
}
