// WO-007: reply in a thread, edit or delete your own comments. Every action goes straight to GitHub; a failure keeps
// the text and shows the reason; on success the right pane reloads the file's threads (no full page reload).
import { createContext, type FormEvent, type KeyboardEvent, useContext, useState } from "react";
import { ApiError, type WordRangeOut } from "../api";

export interface ThreadActionHandlers {
  reply: (threadId: number, body: string) => Promise<void>;
  edit: (commentId: number, body: string, range?: WordRangeOut | null) => Promise<void>;
  remove: (commentId: number) => Promise<void>;
}

export const ThreadActionsContext = createContext<ThreadActionHandlers | null>(null);

const message = (e: unknown) => (e instanceof ApiError ? e.message : "Couldn't reach the app's backend.");

function InlineEditor({
  initial,
  label,
  submitLabel,
  testId,
  onSubmit,
  onCancel,
}: {
  initial: string;
  label: string;
  submitLabel: string;
  testId: string;
  onSubmit: (body: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [body, setBody] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(body);
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") void submit();
    if (e.key === "Escape") onCancel();
  }

  return (
    <form className="inline-editor" data-testid={testId} onSubmit={submit} onClick={(e) => e.stopPropagation()}>
      <textarea
        aria-label={label}
        autoFocus
        rows={3}
        value={body}
        disabled={busy}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={onKeyDown}
      />
      {error && (
        <div className="error composer-error" role="alert" data-testid={`${testId}-error`}>
          {error}
        </div>
      )}
      <div className="composer-actions">
        <button type="button" className="btn-secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="submit" className="btn-primary" disabled={busy || !body.trim()} data-testid={`${testId}-submit`}>
          {busy ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}

/** Edit / Delete on a comment the token's user wrote; nothing for anyone else's (AC-3). */
export function OwnCommentControls({
  commentId,
  body,
  range,
  isOwn,
  children,
}: {
  commentId: number;
  body: string;
  range?: WordRangeOut | null;
  isOwn: boolean;
  children: React.ReactNode;
}) {
  const actions = useContext(ThreadActionsContext);
  const [mode, setMode] = useState<"view" | "edit" | "confirm-delete">("view");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (mode === "edit" && actions) {
    return (
      <InlineEditor
        initial={body}
        label="Edit comment"
        submitLabel="Save"
        testId="edit-editor"
        onSubmit={async (text) => {
          await actions.edit(commentId, text, range);
          setMode("view");
        }}
        onCancel={() => setMode("view")}
      />
    );
  }

  async function confirmDelete() {
    if (!actions) return;
    setBusy(true);
    setError(null);
    try {
      await actions.remove(commentId);
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }

  return (
    <>
      {children}
      {isOwn && actions && mode === "view" && (
        <div className="comment-actions" onClick={(e) => e.stopPropagation()}>
          <button type="button" className="btn-link" data-testid="edit-comment" onClick={() => setMode("edit")}>
            Edit
          </button>
          <button type="button" className="btn-link" data-testid="delete-comment" onClick={() => setMode("confirm-delete")}>
            Delete
          </button>
        </div>
      )}
      {mode === "confirm-delete" && (
        <div className="confirm-delete" role="alertdialog" data-testid="confirm-delete" onClick={(e) => e.stopPropagation()}>
          <span>Delete this comment on GitHub?</span>
          <button type="button" className="btn-danger" disabled={busy} onClick={confirmDelete} data-testid="confirm-delete-yes">
            {busy ? "Deleting…" : "Delete"}
          </button>
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => setMode("view")}>
            Cancel
          </button>
          {error && (
            <div className="error composer-error" role="alert" data-testid="delete-error">
              {error}
            </div>
          )}
        </div>
      )}
    </>
  );
}

/** "Reply" under a thread (AC-3). */
export function ReplyBox({ threadId }: { threadId: number }) {
  const actions = useContext(ThreadActionsContext);
  const [open, setOpen] = useState(false);
  if (!actions) return null;
  if (!open) {
    return (
      <button
        type="button"
        className="btn-link"
        data-testid="reply-open"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        Reply
      </button>
    );
  }
  return (
    <InlineEditor
      initial=""
      label="Reply"
      submitLabel="Reply"
      testId="reply-editor"
      onSubmit={async (text) => {
        await actions.reply(threadId, text);
        setOpen(false);
      }}
      onCancel={() => setOpen(false)}
    />
  );
}
