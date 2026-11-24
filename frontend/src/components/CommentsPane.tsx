// Right pane (WO-005): composer for new comments on the current selection; (WO-006) existing thread list;
// (WO-008-2) status badges, resolved collapse, summary filters, local delivery state.
import { type FormEvent, type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { type CommentIn, type CommentOut, type ThreadOut } from "../api";
import { type AnchorPreview, quotePreview } from "../markdown/anchor";
import { renderMarkdown } from "../markdown/render";
import type { SourceAnchor } from "../markdown/selection";
import { OwnCommentControls, ReplyBox, type ThreadActionHandlers, ThreadActionsContext } from "./ThreadActions";
import { groupThreads, threadRange } from "./threadUtils";
import { applyFilter, formatRelativeTime, statusBadges, summaryCounts } from "./threadStatus";

export interface Draft {
  anchor: SourceAnchor;
  preview: AnchorPreview;
}

/** A comment submitted in this session that has not yet been confirmed by the server. */
export interface PendingComment {
  localId: string;
  fileKey: string;
  owner: string;
  repo: string;
  number: number;
  commentIn: CommentIn;
  state: "posting" | "failed";
  error?: string;
}

export interface CommentsPaneProps {
  draft: Draft | null;
  comments: readonly CommentOut[];
  threads: readonly ThreadOut[];
  pendingComments: readonly PendingComment[];
  focusedId: number | null;
  focusKey: number;
  refreshing: boolean;
  autoRefreshPaused: boolean;
  autoRefreshPauseReason: string | null;
  onSubmit: (body: string) => void;
  onCancel: () => void;
  onSelect: (id: number, range: { start: number; end: number } | null) => void;
  onRefresh: () => void;
  onResumeAutoRefresh: () => void;
  onRetry: (localId: string) => void;
  onDiscard: (localId: string) => void;
  /** WO-007: reply, edit, delete (omit for a read-only pane). */
  threadActions?: ThreadActionHandlers;
}

/** Deterministic initials-based avatar — no external requests. */
export function avatarDataUrl(login: string): string {
  const initials = login.slice(0, 2).toUpperCase();
  const hue = [...login].reduce((h, c) => h + c.charCodeAt(0), 0) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="8" fill="hsl(${hue},45%,55%)"/><text x="8" y="12" text-anchor="middle" font-family="sans-serif" font-size="8" fill="white">${initials}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function Composer({
  draft,
  onSubmit,
  onCancel,
}: Pick<CommentsPaneProps, "onSubmit" | "onCancel"> & { draft: Draft }) {
  const [body, setBody] = useState("");

  function post(e?: FormEvent) {
    e?.preventDefault();
    if (!body.trim()) return;
    onSubmit(body);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") post();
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
      />
      <div className="composer-actions">
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="submit"
          className="btn-primary"
          disabled={!body.trim()}
          data-testid="post-comment"
        >
          Comment
        </button>
      </div>
    </form>
  );
}

function PendingCommentCard({
  pending,
  onRetry,
  onDiscard,
}: {
  pending: PendingComment;
  onRetry: () => void;
  onDiscard: () => void;
}) {
  const html = useMemo(() => renderMarkdown(pending.commentIn.body), [pending.commentIn.body]);
  return (
    <li
      className={`comment-card pending-card ${pending.state === "failed" ? "is-failed" : "is-posting"}`}
      data-testid="pending-card"
    >
      <div className="comment-meta">
        <span
          className={`thread-badge ${pending.state === "failed" ? "badge-failed" : "badge-posting"}`}
        >
          {pending.state === "failed" ? "Failed" : "Posting…"}
        </span>
      </div>
      <div className="comment-body markdown-body" dangerouslySetInnerHTML={{ __html: html }} />
      {pending.state === "failed" && (
        <>
          {pending.error && (
            <div className="error pending-error" role="alert" data-testid="pending-error">
              {pending.error}
            </div>
          )}
          <div className="pending-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={onRetry}
              data-testid="retry-comment"
            >
              Retry
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={onDiscard}
              data-testid="discard-comment"
            >
              Discard
            </button>
          </div>
        </>
      )}
    </li>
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
      <OwnCommentControls commentId={reply.id} body={reply.body} range={reply.range} isOwn={reply.is_own}>
        <div className="comment-body markdown-body" dangerouslySetInnerHTML={{ __html: html }} />
      </OwnCommentControls>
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
  const [expanded, setExpanded] = useState(false);
  const isResolved = thread.status?.resolved === true;
  const html = useMemo(() => renderMarkdown(thread.body), [thread.body]);
  const badges = useMemo(() => statusBadges(thread.status, thread.outdated), [thread.status, thread.outdated]);

  return (
    <li
      className={`comment-card thread-card${focused ? " is-focused" : ""}${isResolved ? " is-resolved" : ""}`}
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
          {formatRelativeTime(thread.created_at)}
        </span>
        {thread.subject_type === "file" && <span className="thread-label">file-level</span>}
        {thread.outdated && thread.original_line !== null && (
          <span className="thread-label thread-outdated">
            outdated · was line {thread.original_line}
          </span>
        )}
        {badges.map((b) => (
          <span key={b.kind} className={`thread-badge badge-${b.kind}`} data-testid={`badge-${b.kind}`}>
            {b.label}
          </span>
        ))}
        {thread.status?.replies !== undefined && thread.status.replies > 0 && (
          <span className="thread-badge badge-replies" data-testid="badge-replies">
            {thread.status.replies} {thread.status.replies === 1 ? "reply" : "replies"}
          </span>
        )}
        {thread.status?.last_activity && (
          <span
            className="comment-time"
            title={new Date(thread.status.last_activity).toLocaleString()}
          >
            {formatRelativeTime(thread.status.last_activity)}
          </span>
        )}
      </div>
      {isResolved && !expanded ? (
        <div className="thread-body-collapsed" data-testid="thread-body-collapsed">
          <span className="thread-preview">{thread.body.split("\n")[0].slice(0, 120)}</span>
          <button
            type="button"
            className="btn-expand"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded(true);
            }}
            data-testid="expand-thread"
          >
            Expand
          </button>
        </div>
      ) : (
        <>
          <OwnCommentControls commentId={thread.id} body={thread.body} range={thread.range} isOwn={thread.is_own}>
            <div className="comment-body markdown-body" dangerouslySetInnerHTML={{ __html: html }} />
          </OwnCommentControls>
          {thread.replies.length > 0 && (
            <ul className="thread-replies">
              {thread.replies.map((r) => (
                <ReplyCard key={r.id} reply={r} />
              ))}
            </ul>
          )}
          <ReplyBox threadId={thread.id} />
          {isResolved && (
            <button
              type="button"
              className="btn-collapse"
              onClick={(e) => {
                e.stopPropagation();
                setExpanded(false);
              }}
              data-testid="collapse-thread"
            >
              Collapse
            </button>
          )}
        </>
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
  pendingComments,
  focusedId,
  focusKey,
  refreshing,
  autoRefreshPaused,
  autoRefreshPauseReason,
  onSubmit,
  onCancel,
  onSelect,
  onRefresh,
  onResumeAutoRefresh,
  onRetry,
  onDiscard,
  threadActions,
}: CommentsPaneProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const outdatedRef = useRef<HTMLDetailsElement>(null);
  const [filter, setFilter] = useState<"open" | "resolved" | "outdated" | null>(null);

  function handleFilter(f: "open" | "resolved" | "outdated") {
    setFilter((prev) => (prev === f ? null : f));
  }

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

  const counts = useMemo(() => summaryCounts(threads), [threads]);
  const filteredThreads = useMemo(() => applyFilter(threads, filter), [threads, filter]);
  const { fileLevel, active, outdated } = useMemo(() => groupThreads(filteredThreads), [filteredThreads]);

  const threadIds = useMemo(() => new Set(threads.map((t) => t.id)), [threads]);
  const sessionOnly = useMemo(
    () => comments.filter((c) => !threadIds.has(c.id)),
    [comments, threadIds],
  );

  const isEmpty = threads.length === 0 && sessionOnly.length === 0 && pendingComments.length === 0;

  return (
    <ThreadActionsContext.Provider value={threadActions ?? null}>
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
      {autoRefreshPaused && (
        <div className="auto-refresh-paused" role="alert" data-testid="auto-refresh-paused">
          Auto-refresh paused{autoRefreshPauseReason ? `: ${autoRefreshPauseReason}` : ""}
          <button
            type="button"
            className="btn-secondary"
            onClick={onResumeAutoRefresh}
            data-testid="resume-auto-refresh"
          >
            Resume
          </button>
        </div>
      )}
      {threads.length > 0 && (
        <div className="thread-summary" data-testid="thread-summary">
          <button
            type="button"
            className={`thread-summary-btn${filter === "open" ? " is-active" : ""}`}
            onClick={() => handleFilter("open")}
          >
            {counts.open} open
          </button>
          <span className="thread-summary-sep">·</span>
          <button
            type="button"
            className={`thread-summary-btn${filter === "resolved" ? " is-active" : ""}`}
            onClick={() => handleFilter("resolved")}
          >
            {counts.resolved} resolved
          </button>
          <span className="thread-summary-sep">·</span>
          <button
            type="button"
            className={`thread-summary-btn${filter === "outdated" ? " is-active" : ""}`}
            onClick={() => handleFilter("outdated")}
          >
            {counts.outdated} outdated
          </button>
        </div>
      )}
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
      {filter !== null ? (
        <ul className="comment-list" ref={listRef}>
          {filteredThreads.map((t) => (
            <ThreadCard
              key={t.id}
              thread={t}
              focused={t.id === focusedId}
              onSelect={() => onSelect(t.id, threadRange(t))}
            />
          ))}
        </ul>
      ) : (
        <>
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
            {pendingComments.map((p) => (
              <PendingCommentCard
                key={p.localId}
                pending={p}
                onRetry={() => onRetry(p.localId)}
                onDiscard={() => onDiscard(p.localId)}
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
        </>
      )}
    </aside>
    </ThreadActionsContext.Provider>
  );
}
