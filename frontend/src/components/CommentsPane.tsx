// Right pane (WO-005): the composer for a new comment on the current selection, and the comments posted on this
// file. Posting is immediate (no pending review); a failure keeps the text and shows the error.
import { type FormEvent, type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, type CommentOut } from "../api";
import { type AnchorPreview, quotePreview } from "../markdown/anchor";
import { renderMarkdown } from "../markdown/render";
import type { SourceAnchor } from "../markdown/selection";

export interface Draft {
  anchor: SourceAnchor;
  preview: AnchorPreview;
}

export interface CommentsPaneProps {
  draft: Draft | null;
  comments: readonly CommentOut[];
  focusedId: number | null;
  focusKey: number;
  onSubmit: (body: string) => Promise<void>;
  onCancel: () => void;
  onSelect: (comment: CommentOut) => void;
}

function Composer({ draft, onSubmit, onCancel }: Pick<CommentsPaneProps, "onSubmit" | "onCancel"> & { draft: Draft }) {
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
      <div className={`composer-anchor${draft.preview.kind === "file" ? " is-file" : ""}`} data-testid="composer-anchor">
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
        <button type="submit" className="btn-primary" disabled={posting || !body.trim()} data-testid="post-comment">
          {posting ? "Posting…" : "Comment"}
        </button>
      </div>
    </form>
  );
}

function CommentCard({ comment, focused, onSelect }: { comment: CommentOut; focused: boolean; onSelect: () => void }) {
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

export function CommentsPane({ draft, comments, focusedId, focusKey, onSubmit, onCancel, onSelect }: CommentsPaneProps) {
  const listRef = useRef<HTMLUListElement>(null);

  // A block clicked in the document brings its comment into view (AC-7: clicking either side shows the other).
  useEffect(() => {
    if (focusedId === null) return;
    listRef.current
      ?.querySelector(`[data-comment-id="${focusedId}"]`)
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [focusedId, focusKey]);

  return (
    <aside className="pane pane-comments" aria-label="Comments">
      <h2>Comments</h2>
      {draft && (
        <Composer
          key={`${draft.anchor.start}-${draft.anchor.end}-${draft.anchor.quote}`}
          draft={draft}
          onSubmit={onSubmit}
          onCancel={onCancel}
        />
      )}
      {!draft && comments.length === 0 && (
        <p className="muted">Select text or an image in the document to comment.</p>
      )}
      <ul className="comment-list" ref={listRef}>
        {comments.map((c) => (
          <CommentCard key={c.id} comment={c} focused={c.id === focusedId} onSelect={() => onSelect(c)} />
        ))}
      </ul>
    </aside>
  );
}
