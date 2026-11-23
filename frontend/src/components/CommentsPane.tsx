// Right pane (WO-005): composer for new comments on the current selection; (WO-006) existing thread list.
// Posting is immediate (no pending review); a failure keeps the text and shows the error.
import { type FormEvent, type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, type CommentOut, type ThreadOut } from "../api";
import { type AnchorPreview, quotePreview } from "../markdown/anchor";
import { renderMarkdown } from "../markdown/render";
import type { SourceAnchor } from "../markdown/selection";
import { groupThreads, threadRange } from "./threadUtils";

export interface Draft {
  anchor: SourceAnchor;
  preview: AnchorPreview;
}

export interface CommentsPaneProps {
  draft: Draft | null;
  comments: readonly CommentOut[];
  threads: readonly ThreadOut[];
  focusedId: number | null;
  focusKey: number;
  refreshing: boolean;
  onSubmit: (body: string) => Promise<void>;
  onCancel: () => void;
  onSelect: (id: number, range: { start: number; end: number } | null) => void;
  onRefresh: () => void;
}

/** Deterministic initials-based avatar — no external requests. */
function avatarDataUrl(login: string): string {
  const initials = login.slice(0, 2).toUpperCase();
  const hue = [...login].reduce((h, c) => h + c.charCodeAt(0), 0) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="8" fill="hsl(${hue},45%,55%)"/><text x="8" y="12" text-anchor="middle" font-family="sans-serif" font-size="8" fill="white">${initials}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function formatRelativeTime(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function Composer({
  draft,
  onSubmit,
  onCancel,
}: Pick<CommentsPaneProps, "onSubmit" | "onCancel"> & { draft: Draft }) {
  const [body, setBody] = useState("");
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function post(e?: FormEvent) {
    e?.preventDefault();
    if (!body.trim() || posting) return;
    setPosting(true);
    setError(null);
    try {
      await onSubmit(body);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't post the comment.");
      setPosting(false);
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") void post();
    if (e.key === "Escape") onCancel();
  }

  return (
    <form className="composer" onSubmit={post} data-testid="composer">
      <div className="composer-title">New comment</div>
      <blockquote className="composer-quote" data-testid="composer-quote">
        {quotePreview(draft.anchor.quote, draft.anchor.kind)}
      </blockquote>
      <div
        className={`composer-anchor${draft.preview.kind === "file" ? " is-file" : ""}`}
        data-testid="composer-anchor"
      >
        {draft.preview.label}
      </div>
      <textarea
        aria-label="Comment"
        autoFocus
        rows={4}
        value={body}
        placeholder="Write a comment (Ctrl+Enter to post)"
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={onKeyDown}
        disabled={posting}
      />
      {error && (
        <div className="error composer-error" role="alert" data-testid="composer-error">
          {error}
        </div>
      )}
      <div className="composer-actions">
        <button type="button" className="btn-secondary" onClick={onCancel} disabled={posting}>
          Cancel
        </button>
        <button
          type="submit"
          className="btn-primary"
          disabled={posting || !body.trim()}
          data-testid="post-comment"
        >
          {posting ? "Posting…" : "Comment"}
        </button>
      </div>
    </form>
  );
}

function ReplyCard({ reply }: { reply: ThreadOut["replies"][number] }) {
  const html = useMemo(() => renderMarkdown(reply.body), [reply.body]);
  return (
    <li className="thread-reply">
      <div className="comment-meta">
        <img
          src={avatarDataUrl(reply.author)}
          alt={reply.author}
          className="thread-avatar"
          width={16}
          height={16}
        />
        <span className="comment-author">{reply.author}</span>
        <span className="comment-time" title={reply.created_at}>
          {formatRelativeTime(reply.created_at)}
        </span>
      </div>
      <div className="comment-body markdown-body" dangerouslySetInnerHTML={{ __html: html }} />
      <a
        className="comment-link"
        href={reply.html_url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
      >
        View on GitHub
      </a>
    </li>
  );
}

function ThreadCard({
  thread,
  focused,
  onSelect,
}: {
  thread: ThreadOut;
  focused: boolean;
  onSelect: () => void;
}) {
  const html = useMemo(() => renderMarkdown(thread.body), [thread.body]);
  const relTime = useMemo(() => formatRelativeTime(thread.created_at), [thread.created_at]);
  return (
    <li
      className={`comment-card thread-card${focused ? " is-focused" : ""}`}
      data-testid="thread-card"
      data-comment-id={thread.id}
      onClick={onSelect}
    >
      <div className="comment-meta">
        <img
          src={avatarDataUrl(thread.author)}
          alt={thread.author}
          className="thread-avatar"
          width={16}
          height={16}
        />
        <span className="comment-author">{thread.author}</span>
        <span className="comment-time" title={thread.created_at}>
          {relTime}
        </span>
        {thread.subject_type === "file" && <span className="thread-label">file-level</span>}
        {thread.outdated && thread.original_line !== null && (
          <span className="thread-label thread-outdated">
            outdated · was line {thread.original_line}
          </span>
        )}
      </div>
      <div className="comment-body markdown-body" dangerouslySetInnerHTML={{ __html: html }} />
      {thread.replies.length > 0 && (
        <ul className="thread-replies">
          {thread.replies.map((r) => (
            <ReplyCard key={r.id} reply={r} />
          ))}
        </ul>
      )}
      <a
        className="comment-link"
        href={thread.html_url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
      >
        View on GitHub
      </a>
    </li>
  );
}

function CommentCard({
  comment,
  focused,
  onSelect,
}: {
  comment: CommentOut;
  focused: boolean;
  onSelect: () => void;
}) {
  const html = useMemo(() => renderMarkdown(comment.body), [comment.body]);
  return (
    <li
      className={`comment-card${focused ? " is-focused" : ""}`}
      data-testid="comment-card"
      data-comment-id={comment.id}
      onClick={onSelect}
    >
      <div className="comment-meta">
        <span className="comment-author">{comment.author}</span>
        <span className="comment-anchor">{comment.anchor_label}</span>
      </div>
      <div className="comment-body markdown-body" dangerouslySetInnerHTML={{ __html: html }} />
      <a
        className="comment-link"
        href={comment.html_url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
      >
        View on GitHub
      </a>
    </li>
  );
}

export function CommentsPane({
  draft,
  comments,
  threads,
  focusedId,
  focusKey,
  refreshing,
  onSubmit,
  onCancel,
  onSelect,
  onRefresh,
}: CommentsPaneProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const outdatedRef = useRef<HTMLDetailsElement>(null);

  // Scroll the focused card into view — checking both the main list and the outdated section.
  useEffect(() => {
    if (focusedId === null) return;
    const el = listRef.current?.querySelector(`[data-comment-id="${focusedId}"]`);
    if (el) {
      el.scrollIntoView({ block: "nearest", behavior: "smooth" });
      return;
    }
    const outdatedEl = outdatedRef.current?.querySelector(`[data-comment-id="${focusedId}"]`);
    if (outdatedEl && outdatedRef.current) {
      outdatedRef.current.open = true;
      outdatedEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [focusedId, focusKey]);

  const { fileLevel, active, outdated } = useMemo(() => groupThreads(threads), [threads]);

  const threadIds = useMemo(() => new Set(threads.map((t) => t.id)), [threads]);
  const sessionOnly = useMemo(
    () => comments.filter((c) => !threadIds.has(c.id)),
    [comments, threadIds],
  );

  const isEmpty = threads.length === 0 && sessionOnly.length === 0;

  return (
    <aside className="pane pane-comments" aria-label="Comments">
      <div className="comments-header">
        <h2>Comments</h2>
        <button
          type="button"
          className="btn-refresh"
          onClick={onRefresh}
          disabled={refreshing}
          aria-label="Refresh comments"
          data-testid="refresh-threads"
        >
          {refreshing ? "…" : "↻"}
        </button>
      </div>
      {draft && (
        <Composer
          key={`${draft.anchor.start}-${draft.anchor.end}-${draft.anchor.quote}`}
          draft={draft}
          onSubmit={onSubmit}
          onCancel={onCancel}
        />
      )}
      {!draft && isEmpty && (
        <p className="muted">Select text or an image in the document to comment.</p>
      )}
      <ul className="comment-list" ref={listRef}>
        {fileLevel.map((t) => (
          <ThreadCard
            key={t.id}
            thread={t}
            focused={t.id === focusedId}
            onSelect={() => onSelect(t.id, null)}
          />
        ))}
        {active.map((t) => (
          <ThreadCard
            key={t.id}
            thread={t}
            focused={t.id === focusedId}
            onSelect={() => onSelect(t.id, threadRange(t))}
          />
        ))}
        {sessionOnly.map((c) => (
          <CommentCard
            key={c.id}
            comment={c}
            focused={c.id === focusedId}
            onSelect={() => onSelect(c.id, { start: c.requested_start, end: c.requested_end })}
          />
        ))}
      </ul>
      {outdated.length > 0 && (
        <details className="outdated-section" ref={outdatedRef}>
          <summary className="outdated-summary">Outdated ({outdated.length})</summary>
          <ul className="comment-list">
            {outdated.map((t) => (
              <ThreadCard
                key={t.id}
                thread={t}
                focused={t.id === focusedId}
                onSelect={() => onSelect(t.id, null)}
              />
            ))}
          </ul>
        </details>
      )}
    </aside>
  );
}
