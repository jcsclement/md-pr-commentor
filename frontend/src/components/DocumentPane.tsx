// Middle pane (WO-003): the selected Markdown file at the PR's head commit, rendered read-only, with changed blocks
// marked in the margin, a "Changed blocks only" toggle, and the scroll position kept per file for the session.
// WO-005: selecting text (or clicking an image) shows a "Comment" button; commented blocks are highlighted, and
// clicking one brings its comment into view.
import { type MouseEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { api, ApiError, type FileOut } from "../api";
import { type LinkContext, renderMarkdown } from "../markdown/render";
import { anchorFromImage, anchorFromSelection, type SourceAnchor } from "../markdown/selection";
import { selectionToWordRange, setPendingHighlight, snapRangeToWords } from "../markdown/wordRange";
import { applyDiagramNodeHighlights, applyHighlights, flashCommentMarks, flashDiagramNode, type HighlightRange } from "../markdown/highlights";
import { MermaidDiagram } from "./MermaidDiagram";

export interface CommentedRange {
  id: number;
  start: number;
  end: number;
  range?: { start: [number, number]; end: [number, number] } | null;
  quote?: string;
}

export interface FocusRange {
  start: number;
  end: number;
  key: number;
}

export interface DocumentPaneProps {
  owner: string;
  repo: string;
  number: number;
  path: string | null;
  /** Markdown files of this PR that can be opened here (not removed). */
  prFiles?: readonly string[];
  /** Called when a link in the document points to another Markdown file of the PR (WO-004). */
  onOpenFile?: (path: string) => void;
  /** Called once the file is loaded (its head SHA and commentable lines drive the composer). */
  onFileLoaded?: (file: FileOut) => void;
  /** Called when the reviewer clicks "Comment" on a selection or an image (WO-005). */
  onCompose?: (anchor: SourceAnchor) => void;
  /** Source ranges that have comments; their blocks are highlighted. */
  commented?: readonly CommentedRange[];
  /** Scroll to and flash these lines (e.g. after posting, or when a comment card is clicked). */
  focus?: FocusRange | null;
  /** Called when a highlighted block or mark is clicked. */
  onCommentedBlockClick?: (commentId: number) => void;
  /** True while a draft comment is open; clears the pending word highlight when it becomes false. */
  composing?: boolean;
  /** Id of the currently focused thread; used to scroll to and flash its marks when focus changes. */
  focusedCommentId?: number | null;
}

type State = { kind: "idle" } | { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; file: FileOut };
type Fab = { anchor: SourceAnchor; top: number; left: number; domRange: Range | null } | null;

const scrollKey = (owner: string, repo: string, number: number, path: string) =>
  `md-pr-commenter:scroll:${owner}/${repo}#${number}:${path}`;

function blocksIn(article: Element, start: number, end: number): Element[] {
  return [...article.querySelectorAll(".md-block")].filter((el) => {
    const s = Number(el.getAttribute("data-line-start"));
    const e = Number(el.getAttribute("data-line-end"));
    return s <= end && e >= start;
  });
}

export function DocumentPane({
  owner,
  repo,
  number,
  path,
  prFiles = [],
  onOpenFile,
  onFileLoaded,
  onCompose,
  commented = [],
  focus = null,
  onCommentedBlockClick,
  composing = false,
  focusedCommentId = null,
}: DocumentPaneProps) {
  const [state, setState] = useState<State>(() => (path ? { kind: "loading" } : { kind: "idle" }));
  const [changedOnly, setChangedOnly] = useState(false);
  const [fab, setFab] = useState<Fab>(null);
  const paneRef = useRef<HTMLElement>(null);
  const articleRef = useRef<HTMLElement>(null);

  // Load the file; state is set only in the promise callbacks (react-hooks/set-state-in-effect).
  useEffect(() => {
    if (!path) return;
    let current = true;
    api.getFile(owner, repo, number, path).then(
      (file) => {
        if (!current) return;
        setState({ kind: "ready", file });
        onFileLoaded?.(file);
      },
      (e: unknown) =>
        current && setState({ kind: "error", message: e instanceof ApiError ? e.message : "Couldn't load the file." }),
    );
    return () => {
      current = false;
    };
    // onFileLoaded is a callback prop; reloading the file when its identity changes would be wrong.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per file
  }, [owner, repo, number, path]);

  // Remember the scroll position per file for this browser session (AC-7).
  useEffect(() => {
    const pane = paneRef.current;
    if (!pane || !path) return;
    const key = scrollKey(owner, repo, number, path);
    const onScroll = () => sessionStorage.setItem(key, String(pane.scrollTop));
    pane.addEventListener("scroll", onScroll, { passive: true });
    return () => pane.removeEventListener("scroll", onScroll);
  }, [owner, repo, number, path]);

  const html = useMemo(() => {
    if (state.kind !== "ready") return "";
    const { file } = state;
    const base = `/api/prs/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${number}`;
    const links: LinkContext = {
      filePath: file.path,
      isPrFile: (p) => prFiles.includes(p),
      rawUrl: (p) => `${base}/raw?path=${encodeURIComponent(p)}`,
      blobUrl: (p) =>
        `https://github.com/${owner}/${repo}/blob/${file.sha}/${p.split("/").map(encodeURIComponent).join("/")}`,
    };
    return renderMarkdown(file.text, { changedLines: file.changed_lines, links });
  }, [state, owner, repo, number, prFiles]);

  // Bumped whenever a diagram shows its SVG or its source view (WO-011), so the marks below are applied again.
  const [diagramViews, setDiagramViews] = useState(0);

  // Apply word-range marks or block tint for every commented range (AC-6, AC-7, AC-8, AC-9).
  useEffect(() => {
    const article = articleRef.current;
    if (!article || state.kind !== "ready") return;
    applyHighlights(article, commented as HighlightRange[], state.file.text);
    // Upgrade block tints on already-rendered diagrams to per-node marks where applicable.
    for (const diagDiv of article.querySelectorAll(".md-mermaid")) {
      applyDiagramNodeHighlights(diagDiv, commented as HighlightRange[]);
    }
  }, [html, commented, state, diagramViews]);

  // Scroll to and flash the focused comment's marks (or blocks as fallback).
  useEffect(() => {
    const article = articleRef.current;
    if (!article || !focus) return;
    // Try word-range marks first.
    const firstMark = focusedCommentId != null ? flashCommentMarks(article, focusedCommentId) : null;
    if (firstMark) {
      firstMark.scrollIntoView({ block: "center", behavior: "smooth" });
      const marksEls = article.querySelectorAll(`.md-comment-mark[data-comment-id="${focusedCommentId}"]`);
      const timer = window.setTimeout(() => marksEls.forEach((el) => el.classList.remove("md-flash")), 1500);
      return () => window.clearTimeout(timer);
    }
    // Try diagram node marks (AC-9).
    const firstNode = focusedCommentId != null ? flashDiagramNode(article, focusedCommentId) : null;
    if (firstNode) {
      firstNode.scrollIntoView({ block: "center", behavior: "smooth" });
      const nodeEls = article.querySelectorAll(`.md-comment-node[data-comment-id="${focusedCommentId}"]`);
      const timer = window.setTimeout(() => nodeEls.forEach((el) => el.classList.remove("md-flash")), 1500);
      return () => window.clearTimeout(timer);
    }
    // Fall back to block-level flash.
    const blocks = blocksIn(article, focus.start, focus.end);
    blocks[0]?.scrollIntoView({ block: "center", behavior: "smooth" });
    blocks.forEach((el) => el.classList.add("md-flash"));
    const timer = window.setTimeout(() => blocks.forEach((el) => el.classList.remove("md-flash")), 1500);
    return () => window.clearTimeout(timer);
  }, [focus, focusedCommentId, html]);

  // Clear the pending word highlight when the composer is closed (AC-5).
  useEffect(() => {
    if (!composing) setPendingHighlight(null);
  }, [composing]);

  function placeFab(anchor: SourceAnchor, rect: DOMRect, domRange: Range | null) {
    const pane = paneRef.current;
    if (!pane) return;
    const box = pane.getBoundingClientRect();
    const top = rect.bottom - box.top + pane.scrollTop + 6;
    const left = Math.max(8, Math.min(rect.left - box.left + rect.width / 2 - 40, box.width - 100));
    setFab({ anchor, top, left, domRange });
  }

  // A text selection inside the document offers "Comment" next to it (AC-6).
  function onMouseUp() {
    if (state.kind !== "ready" || !articleRef.current || !onCompose) return;
    const selection = window.getSelection();
    // Snap the selection itself to whole words first, so the quote, the pending highlight and the source columns
    // all describe the same words (a mid-word drag used to quote the fragment but anchor the whole word).
    if (selection && !selection.isCollapsed && selection.rangeCount > 0) {
      const snapped = snapRangeToWords(selection.getRangeAt(0), articleRef.current);
      selection.removeAllRanges();
      selection.addRange(snapped);
    }
    const anchor = anchorFromSelection(articleRef.current, selection, state.file.text);
    if (!anchor || !selection) {
      setFab(null);
      return;
    }
    // Extend anchor with column info (AC-4).
    // Skip cols when the entire source line is covered (e.g. a full-block drag),
    // so the existing "line N" label is preserved.
    const wordRange = selectionToWordRange(articleRef.current, selection, state.file.text);
    if (wordRange) {
      const srcLines = state.file.text.split("\n");
      const srcLine = srcLines[wordRange.endLine - 1] ?? "";
      const isFullLine =
        wordRange.startLine === wordRange.endLine &&
        wordRange.startCol === 1 &&
        wordRange.endCol > srcLine.trimEnd().length;
      if (!isFullLine) {
        anchor.startCol = wordRange.startCol;
        anchor.endCol = wordRange.endCol;
      }
    }
    const domRange = selection.rangeCount > 0 ? selection.getRangeAt(0).cloneRange() : null;
    placeFab(anchor, selection.getRangeAt(0).getBoundingClientRect(), domRange);
  }

  function onDocClick(e: MouseEvent<HTMLElement>) {
    const target = e.target as Element;
    // Links to other Markdown files of the PR open in this pane instead of on GitHub (WO-004).
    const link = target.closest?.("a[data-pr-file]");
    const prFile = link?.getAttribute("data-pr-file");
    if (prFile && onOpenFile && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      e.preventDefault();
      onOpenFile(prFile);
      return;
    }
    // Clicking an image offers "Comment" on it (AC-6).
    if (target instanceof HTMLImageElement && state.kind === "ready" && articleRef.current && onCompose) {
      const anchor = anchorFromImage(target, articleRef.current, state.file.text);
      if (anchor) placeFab(anchor, target.getBoundingClientRect(), null);
      return;
    }
    // Clicking a word-range mark shows its comment (AC-7).
    const mark = target.closest?.(".md-comment-mark");
    if (mark && onCommentedBlockClick) {
      onCommentedBlockClick(Number(mark.getAttribute("data-comment-id")));
      return;
    }
    // Clicking a commented block (without selecting text) shows its comment.
    const commentedBlock = target.closest?.(".md-commented");
    if (commentedBlock && window.getSelection()?.isCollapsed !== false && onCommentedBlockClick) {
      onCommentedBlockClick(Number(commentedBlock.getAttribute("data-comment-id")));
    }
  }

  // Stable ref to placeFab so the MermaidDiagram onAnchor callback always uses the current closure.
  const placeFabRef = useRef<((anchor: SourceAnchor, rect: DOMRect, domRange: Range | null) => void) | null>(null);
  useLayoutEffect(() => { placeFabRef.current = placeFab; });

  // Stable ref to onCommentedBlockClick for diagram node click callbacks (AC-9).
  const onCommentedBlockClickRef = useRef(onCommentedBlockClick);
  useLayoutEffect(() => { onCommentedBlockClickRef.current = onCommentedBlockClick; });

  // Shared ref giving MermaidDiagram access to the latest commented array without re-rendering roots.
  const diagramCommentedRef = useRef<HighlightRange[]>([]);
  useLayoutEffect(() => { diagramCommentedRef.current = commented as HighlightRange[]; });

  // WO-011: after the HTML is set, mount a MermaidDiagram React root into each .md-mermaid div.
  useLayoutEffect(() => {
    const article = articleRef.current;
    if (!article) return;
    const divs = [...article.querySelectorAll<HTMLElement>(".md-mermaid")];
    if (!divs.length) return;
    const roots = divs.map((div, i) => {
      // Source is in code.textContent (decoded HTML entities) — not a data attribute (stripped by DOMPurify).
      const src = div.querySelector("code")?.textContent ?? "";
      const lineStart = Number(div.getAttribute("data-line-start"));
      const lineEnd = Number(div.getAttribute("data-line-end"));
      const pre = div.querySelector("pre");
      const highlightedSourceHtml = pre ? pre.outerHTML : "";
      const root = createRoot(div);
      root.render(
        <MermaidDiagram
          id={`mermaid-${owner}-${repo}-${number}-${i}`}
          source={src}
          lineStart={lineStart}
          lineEnd={lineEnd}
          highlightedSourceHtml={highlightedSourceHtml}
          commentedRef={diagramCommentedRef}
          onAnchor={(anchor, rect) => { placeFabRef.current?.(anchor, rect, null); }}
          onCommentedNodeClick={(id) => { onCommentedBlockClickRef.current?.(id); }}
          onViewChange={() => setDiagramViews((v) => v + 1)}
        />,
      );
      return root;
    });
    return () => { roots.forEach((r) => r.unmount()); };
  }, [html, owner, repo, number]);

  useLayoutEffect(() => {
    const pane = paneRef.current;
    if (!pane || !path || state.kind !== "ready") return;
    pane.scrollTop = Number(sessionStorage.getItem(scrollKey(owner, repo, number, path)) ?? 0);
  }, [state, owner, repo, number, path]);

  return (
    <section className="pane pane-doc" aria-label="Rendered Markdown" ref={paneRef} data-testid="doc-pane">
      {!path && <p className="muted">Select a file to render it here.</p>}
      {path && state.kind === "loading" && (
        <p className="muted" data-testid="doc-loading">
          Loading {path}…
        </p>
      )}
      {path && state.kind === "error" && (
        <div className="error doc-error" role="alert" data-testid="doc-error">
          {state.message}
        </div>
      )}
      {path && state.kind === "ready" && (
        <>
          <div className="doc-toolbar">
            <span className="doc-path" data-testid="doc-path">
              {state.file.path}
            </span>
            {state.file.has_patch ? (
              <label className="doc-toggle">
                <input
                  type="checkbox"
                  checked={changedOnly}
                  onChange={(e) => setChangedOnly(e.target.checked)}
                  data-testid="changed-only-toggle"
                />
                Changed blocks only
              </label>
            ) : (
              <span className="doc-note" data-testid="no-patch-note">
                GitHub didn&apos;t send the diff for this file; comments will be file-level.
              </span>
            )}
          </div>
          <article
            ref={articleRef}
            className={`markdown-body${changedOnly ? " dim-unchanged" : ""}`}
            data-testid="rendered-doc"
            onClick={onDocClick}
            onMouseUp={onMouseUp}
            dangerouslySetInnerHTML={{ __html: html }}
          />
          {fab && (
            <button
              type="button"
              className="comment-fab"
              style={{ top: fab.top, left: fab.left }}
              data-testid="comment-fab"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setPendingHighlight(fab.domRange);
                onCompose?.(fab.anchor);
                setFab(null);
              }}
            >
              Comment
            </button>
          )}
        </>
      )}
    </section>
  );
}
