// WO-009 AC-6, AC-7, AC-8: source word-range → <mark> elements in rendered DOM; quote fallback; block-tint fallback.

import { rangeOf } from "./selection";

export interface HighlightRange {
  id: number;
  start: number;
  end: number;
  range?: { start: [number, number]; end: [number, number] } | null;
  quote?: string;
}

const SYNTAX_RE = /[\\`*_~#>|[\]()!<]/;

function normCh(ch: string): string {
  return SYNTAX_RE.test(ch) || /\s/.test(ch) ? " " : ch.toLowerCase();
}

function normalise(s: string): string {
  let out = "";
  for (const ch of s) {
    const n = normCh(ch);
    if (n === " ") {
      if (out.length > 0 && !out.endsWith(" ")) out += " ";
    } else {
      out += n;
    }
  }
  return out.trimEnd();
}

interface DomPos {
  node: Text;
  offset: number;
}

function buildCharMap(block: Element): { text: string; charAt: Array<DomPos | null> } {
  let text = "";
  const charAt: Array<DomPos | null> = [];
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    const raw = n.textContent ?? "";
    for (let i = 0; i < raw.length; i++) {
      const ch = normCh(raw[i]);
      if (ch === " ") {
        if (text.length > 0 && !text.endsWith(" ")) {
          text += " ";
          charAt.push(null);
        }
      } else {
        text += ch;
        charAt.push({ node: n, offset: i });
      }
    }
  }
  while (text.endsWith(" ")) {
    text = text.slice(0, -1);
    charAt.pop();
  }
  return { text, charAt };
}

function blocksIn(article: Element, start: number, end: number): Element[] {
  return [...article.querySelectorAll(".md-block")].filter((el) => {
    const s = Number(el.getAttribute("data-line-start"));
    const e = Number(el.getAttribute("data-line-end"));
    return s <= end && e >= start;
  });
}

/** Blocks whose text may get word / quote marks. A diagram box (`.md-mermaid`, WO-011) is never one: its toolbar
 *  and SVG are React-owned, so marks go only into its source view's <pre> (itself a block) and the box is tinted. */
function markableBlocksIn(article: Element, start: number, end: number): Element[] {
  return blocksIn(article, start, end).filter((el) => !el.classList.contains("md-mermaid"));
}

function wrapRange(r: Range, commentId: number): void {
  const mark = document.createElement("mark");
  mark.className = "md-comment-mark";
  mark.setAttribute("data-comment-id", String(commentId));
  mark.appendChild(r.extractContents());
  r.insertNode(mark);
}

function unwrapMark(mark: Element): void {
  const parent = mark.parentNode;
  if (!parent) return;
  while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
  parent.removeChild(mark);
}

function findOccurrence(text: string, needle: string, occurrence: number): number {
  let count = 0;
  let from = 0;
  for (;;) {
    const idx = text.indexOf(needle, from);
    if (idx < 0) return -1;
    if (count === occurrence) return idx;
    count++;
    from = idx + 1;
  }
}

function countBefore(haystack: string, needle: string): number {
  let count = 0;
  let from = 0;
  for (;;) {
    const idx = haystack.indexOf(needle, from);
    if (idx < 0) break;
    count++;
    from = idx + 1;
  }
  return count;
}

function buildNeedle(srcLines: string[], fromLine: number, fromCol: number, toLine: number, toColExcl: number): string {
  if (fromLine === toLine) {
    const cps = [...(srcLines[fromLine - 1] ?? "")];
    const end = toColExcl === Infinity ? cps.length : toColExcl - 1;
    return normalise(cps.slice(fromCol - 1, end).join(""));
  }
  const parts: string[] = [];
  for (let l = fromLine; l <= toLine; l++) {
    const line = srcLines[l - 1] ?? "";
    const cps = [...line];
    if (l === fromLine) parts.push(cps.slice(fromCol - 1).join(""));
    else if (l === toLine && toColExcl !== Infinity) parts.push(cps.slice(0, toColExcl - 1).join(""));
    else parts.push(line);
  }
  return normalise(parts.join("\n"));
}

function applyMark(commentId: number, charAt: Array<DomPos | null>, startIdx: number, endIdx: number): boolean {
  const startPos = charAt[startIdx];
  const endPos = charAt[endIdx];
  if (!startPos || !endPos) return false;
  const r = document.createRange();
  r.setStart(startPos.node, startPos.offset);
  const endStr = endPos.node.textContent ?? "";
  const cpLen = (endStr.codePointAt(endPos.offset) ?? 0) > 0xffff ? 2 : 1;
  r.setEnd(endPos.node, Math.min(endPos.offset + cpLen, endStr.length));
  if (r.collapsed) return false;
  wrapRange(r, commentId);
  return true;
}

function markSingleBlock(
  block: Element,
  commentId: number,
  srcLines: string[],
  startLine: number,
  startCol: number,
  endLine: number,
  endCol: number,
): boolean {
  const { text, charAt } = buildCharMap(block);
  if (!text) return false;
  const needle = buildNeedle(srcLines, startLine, startCol, endLine, endCol);
  if (!needle) return false;
  const linePrefix = normalise([...(srcLines[startLine - 1] ?? "")].slice(0, startCol - 1).join(""));
  const occIdx = startLine === endLine ? countBefore(linePrefix, needle) : 0;
  let startIdx = findOccurrence(text, needle, occIdx);
  if (startIdx < 0) startIdx = text.indexOf(needle);
  if (startIdx < 0) return false;
  return applyMark(commentId, charAt, startIdx, startIdx + needle.length - 1);
}

function markFirstBlock(
  block: Element,
  commentId: number,
  srcLines: string[],
  startLine: number,
  startCol: number,
  firstBlockEnd: number,
): boolean {
  const { text, charAt } = buildCharMap(block);
  if (!text) return false;
  const needle = buildNeedle(srcLines, startLine, startCol, firstBlockEnd, Infinity);
  if (!needle) return false;
  const idx = text.indexOf(needle);
  if (idx < 0) return false;
  const startPos = charAt[idx];
  if (!startPos) return false;
  const r = document.createRange();
  r.setStart(startPos.node, startPos.offset);
  const blockR = document.createRange();
  blockR.selectNodeContents(block);
  r.setEnd(blockR.endContainer, blockR.endOffset);
  if (r.collapsed) return false;
  wrapRange(r, commentId);
  return true;
}

function markLastBlock(
  block: Element,
  commentId: number,
  srcLines: string[],
  lastBlockStart: number,
  endLine: number,
  endCol: number,
): boolean {
  const { text, charAt } = buildCharMap(block);
  if (!text) return false;
  const needle = buildNeedle(srcLines, lastBlockStart, 1, endLine, endCol);
  if (!needle) return false;
  const idx = text.indexOf(needle);
  if (idx < 0) return false;
  const endNormIdx = idx + needle.length - 1;
  const endPos = charAt[endNormIdx];
  if (!endPos) return false;
  const r = document.createRange();
  const blockR = document.createRange();
  blockR.selectNodeContents(block);
  r.setStart(blockR.startContainer, blockR.startOffset);
  const endStr = endPos.node.textContent ?? "";
  const cpLen = (endStr.codePointAt(endPos.offset) ?? 0) > 0xffff ? 2 : 1;
  r.setEnd(endPos.node, Math.min(endPos.offset + cpLen, endStr.length));
  if (r.collapsed) return false;
  wrapRange(r, commentId);
  return true;
}

function insertWordMarks(
  article: Element,
  commentId: number,
  startLine: number,
  startCol: number,
  endLine: number,
  endCol: number,
  source: string,
): boolean {
  const srcLines = source.split("\n");
  const blocks = markableBlocksIn(article, startLine, endLine);
  if (!blocks.length) return false;

  if (blocks.length === 1) {
    return markSingleBlock(blocks[0], commentId, srcLines, startLine, startCol, endLine, endCol);
  }

  let success = false;
  const [, firstBlockEnd] = rangeOf(blocks[0]);
  if (markFirstBlock(blocks[0], commentId, srcLines, startLine, startCol, firstBlockEnd)) success = true;

  for (const block of blocks.slice(1, -1)) {
    const r = document.createRange();
    r.selectNodeContents(block);
    if (!r.collapsed) {
      wrapRange(r, commentId);
      success = true;
    }
  }

  const [lastBlockStart] = rangeOf(blocks[blocks.length - 1]);
  if (markLastBlock(blocks[blocks.length - 1], commentId, srcLines, lastBlockStart, endLine, endCol)) success = true;

  return success;
}

function insertQuoteMarks(
  article: Element,
  commentId: number,
  startLine: number,
  endLine: number,
  quote: string,
): boolean {
  const blocks = markableBlocksIn(article, startLine, endLine);
  if (!blocks.length) return false;
  const needle = normalise(quote);
  if (!needle) return false;

  // Count occurrences across all blocks combined to check uniqueness.
  let total = 0;
  const maps: Array<{ text: string; charAt: Array<DomPos | null>; block: Element }> = [];
  for (const block of blocks) {
    const m = buildCharMap(block);
    maps.push({ ...m, block });
    total += countBefore(m.text, needle);
  }
  if (total !== 1) return false;

  for (const { text, charAt } of maps) {
    const idx = text.indexOf(needle);
    if (idx < 0) continue;
    return applyMark(commentId, charAt, idx, idx + needle.length - 1);
  }
  return false;
}

/** Extract the leading `> quote` text from a comment body, or null if none. */
export function quoteFromBody(body: string): string | null {
  if (!body.startsWith("> ")) return null;
  const end = body.indexOf("\n\n");
  const text = end >= 0 ? body.slice(2, end) : body.slice(2);
  // Strip image prefix added by quotePreview
  return text.replace(/^🖼 /, "").trim() || null;
}

/** Apply word marks or block tint for every highlight in `ranges`. Clears previous state first. */
export function applyHighlights(article: Element, ranges: HighlightRange[], source: string): void {
  // Merge text only where a mark was removed: normalising the whole article would also merge text nodes React
  // owns (e.g. a diagram toolbar's "125" + "%", WO-011), and React would then update a detached node.
  const touched = new Set<Node>();
  for (const mark of [...article.querySelectorAll(".md-comment-mark")]) {
    if (mark.parentNode) touched.add(mark.parentNode);
    unwrapMark(mark);
  }
  for (const parent of touched) parent.normalize();
  for (const el of article.querySelectorAll(".md-commented")) {
    el.classList.remove("md-commented");
    el.removeAttribute("data-comment-id");
  }

  for (const c of ranges) {
    if (c.range) {
      const [startLine, startCol] = c.range.start;
      const [endLine, endCol] = c.range.end;
      if (!insertWordMarks(article, c.id, startLine, startCol, endLine, endCol, source)) {
        for (const el of blocksIn(article, c.start, c.end)) {
          el.classList.add("md-commented");
          el.setAttribute("data-comment-id", String(c.id));
        }
      }
    } else if (c.quote) {
      if (!insertQuoteMarks(article, c.id, c.start, c.end, c.quote)) {
        for (const el of blocksIn(article, c.start, c.end)) {
          el.classList.add("md-commented");
          el.setAttribute("data-comment-id", String(c.id));
        }
      }
    } else {
      for (const el of blocksIn(article, c.start, c.end)) {
        el.classList.add("md-commented");
        el.setAttribute("data-comment-id", String(c.id));
      }
    }
  }
}

/**
 * Flash marks for `commentId` and return the first one for scrolling.
 * Returns null when no marks exist (fall back to block logic).
 */
export function flashCommentMarks(article: Element, commentId: number): Element | null {
  const marks = article.querySelectorAll(`.md-comment-mark[data-comment-id="${commentId}"]`);
  if (!marks.length) return null;
  marks.forEach((m) => m.classList.add("md-flash"));
  return marks[0] as Element;
}

/**
 * Apply `md-comment-node` marks to SVG nodes inside a `.md-mermaid` div (AC-9).
 * Ranged comments mark the overlapping node; unranged comments mark all nodes on
 * matching lines. When a node is marked, the block-tint (`md-commented`) is removed.
 * Call this AFTER `tagSvgNodes` has tagged the SVG with `data-mdprc-node` attributes.
 */
export function applyDiagramNodeHighlights(diagDiv: Element, ranges: HighlightRange[]): void {
  for (const el of diagDiv.querySelectorAll(".md-comment-node")) {
    el.classList.remove("md-comment-node");
    el.removeAttribute("data-comment-id");
  }

  const lineStart = Number(diagDiv.getAttribute("data-line-start"));
  const lineEnd = Number(diagDiv.getAttribute("data-line-end"));
  const markedIds = new Set<number>();

  for (const r of ranges) {
    if (r.end < lineStart || r.start > lineEnd) continue;

    if (r.range) {
      const [startLine, startCol] = r.range.start;
      const [, endCol] = r.range.end;
      for (const el of diagDiv.querySelectorAll("[data-mdprc-node]")) {
        const nodeLine = Number(el.getAttribute("data-line"));
        const nsc = Number(el.getAttribute("data-start-col"));
        const nec = Number(el.getAttribute("data-end-col"));
        if (nodeLine === startLine && nsc < endCol && nec > startCol) {
          el.classList.add("md-comment-node");
          el.setAttribute("data-comment-id", String(r.id));
          markedIds.add(r.id);
        }
      }
    } else {
      for (const el of diagDiv.querySelectorAll("[data-mdprc-node]")) {
        const nodeLine = Number(el.getAttribute("data-line"));
        if (nodeLine >= r.start && nodeLine <= r.end) {
          el.classList.add("md-comment-node");
          el.setAttribute("data-comment-id", String(r.id));
          markedIds.add(r.id);
        }
      }
    }
  }

  // Remove block tint when the comment was node-marked (node mark takes precedence).
  const divCommentId = Number(diagDiv.getAttribute("data-comment-id"));
  if (markedIds.has(divCommentId)) {
    diagDiv.classList.remove("md-commented");
    diagDiv.removeAttribute("data-comment-id");
  }
}

/** Flash `md-comment-node` marks for `commentId` and return the first for scrolling. */
export function flashDiagramNode(article: Element, commentId: number): Element | null {
  const nodes = article.querySelectorAll(`.md-comment-node[data-comment-id="${commentId}"]`);
  if (!nodes.length) return null;
  nodes.forEach((n) => n.classList.add("md-flash"));
  return nodes[0] as Element;
}
