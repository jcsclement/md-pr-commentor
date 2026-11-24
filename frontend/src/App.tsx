import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, type CommentIn, type CommentOut, type FileOut, type PrOut, type ThreadOut, newRequestId } from "./api";
import { useAuth } from "./auth/auth";
import { useAutoRefresh } from "./hooks/useAutoRefresh";
import { CommentsPane, avatarDataUrl, type Draft, type PendingComment } from "./components/CommentsPane";
import { DocumentPane, type FocusRange } from "./components/DocumentPane";
import { LoginScreen } from "./components/LoginScreen";
import { threadRange } from "./components/threadUtils";
import { previewAnchor } from "./markdown/anchor";
import { quoteFromBody } from "./markdown/highlights";
import type { SourceAnchor } from "./markdown/selection";
import { parsePrUrl } from "./prUrl";

function groupByFolder(files: PrOut["markdown_files"]): [string, PrOut["markdown_files"]][] {
  const map = new Map<string, PrOut["markdown_files"]>();
  for (const file of files) {
    const slash = file.path.lastIndexOf("/");
    const folder = slash === -1 ? "" : file.path.slice(0, slash);
    const list = map.get(folder) ?? [];
    list.push(file);
    map.set(folder, list);
  }
  return Array.from(map.entries());
}

export default function App() {
  const { auth, signOut, handleUnauthorized } = useAuth();
  const [url, setUrl] = useState(() => new URLSearchParams(window.location.search).get("pr") ?? "");
  const [formError, setFormError] = useState<string | null>(null);
  const [pr, setPr] = useState<PrOut | null>(null);
  const [prError, setPrError] = useState<string | null>(null);
  // A PR link in the page URL is loaded on mount, so start in the loading state.
  const [prLoading, setPrLoading] = useState(() => new URLSearchParams(window.location.search).has("pr"));
  // WO-005: the open file, the comment being written, and the comments posted per file in this session.
  const [loadedFile, setLoadedFile] = useState<FileOut | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [commentsByFile, setCommentsByFile] = useState<Record<string, CommentOut[]>>({});
  // WO-006: threads loaded from the API for each file (keyed the same as commentsByFile).
  const [threadsByFile, setThreadsByFile] = useState<Record<string, ThreadOut[]>>({});
  // WO-008-2: pending comments (Posting… / Failed) keyed per file; survive file switches, not page reload.
  const [pendingComments, setPendingComments] = useState<PendingComment[]>([]);
  const [threadsRefreshing, setThreadsRefreshing] = useState(false);
  const [focus, setFocus] = useState<FocusRange | null>(null);
  const [focusedCommentId, setFocusedCommentId] = useState<number | null>(null);
  const [focusKey, setFocusKey] = useState(0);
  const [selectedFile, setSelectedFile] = useState<string | null>(
    () => new URLSearchParams(window.location.search).get("file"),
  );

  // Track whether the initial URL-driven PR load has been kicked off (avoid re-running on re-renders).
  const prUrlLoadedRef = useRef(false);

  // Helper: check for 401 and trigger sign-out with current path as the return destination.
  function onApiError(err: unknown): boolean {
    if (err instanceof ApiError && err.status === 401) {
      handleUnauthorized(window.location.pathname + window.location.search);
      return true;
    }
    return false;
  }

  // Fetches a PR; sets state only in the promise callbacks (safe to call from an effect).
  function fetchPr(prUrl: string, isCurrent: () => boolean = () => true): Promise<void> {
    return api.getPr(prUrl).then(
      (result) => {
        if (!isCurrent()) return;
        setPr(result);
        setSelectedFile((prev) => {
          if (prev === null) return null;
          return result.markdown_files.some((f) => f.path === prev && f.status !== "removed") ? prev : null;
        });
        setPrLoading(false);
      },
      (e: unknown) => {
        if (!isCurrent()) return;
        if (onApiError(e)) return;
        setPrError(e instanceof ApiError ? e.message : "An unexpected error occurred.");
        setPrLoading(false);
      },
    );
  }

  function loadPr(prUrl: string) {
    setPrLoading(true);
    setPrError(null);
    setPr(null);
    void fetchPr(prUrl);
  }

  useEffect(() => {
    if (auth.status !== "signed_in") return;
    if (prUrlLoadedRef.current) return;
    const prUrl = new URLSearchParams(window.location.search).get("pr");
    if (!prUrl) { prUrlLoadedRef.current = true; return; }
    prUrlLoadedRef.current = true;
    let current = true;
    void fetchPr(prUrl, () => current);
    return () => {
      current = false;
    };
    // fetchPr uses only stable setters; runs once after sign-in confirmed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.status]);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!parsePrUrl(url)) {
      setFormError("Not a GitHub pull request link (https://github.com/owner/repo/pull/123).");
      return;
    }
    setFormError(null);
    setSelectedFile(null);
    history.pushState(null, "", `?pr=${encodeURIComponent(url)}`);
    void loadPr(url);
  }

  function onFileSelect(path: string) {
    setDraft(null);
    setLoadedFile(null);
    setSelectedFile(path);
    const params = new URLSearchParams(window.location.search);
    params.set("file", path);
    history.pushState(null, "", `?${params.toString()}`);
  }

  const groups = pr ? groupByFolder(pr.markdown_files) : null;
  const prRef = pr ? parsePrUrl(pr.html_url) : null;
  const fileKey = prRef && selectedFile ? `${prRef.owner}/${prRef.repo}#${prRef.number}:${selectedFile}` : "";

  // Load threads from the API whenever the active file changes (WO-006, AC-4).
  // No synchronous setState here (react-hooks/set-state-in-effect); initial load is silent.
  useEffect(() => {
    if (!fileKey || !prRef || !selectedFile) return;
    let current = true;
    const key = fileKey;
    const { owner, repo, number } = prRef;
    const path = selectedFile;
    api.getThreads(owner, repo, number, path).then(
      (data) => {
        if (!current) return;
        setThreadsByFile((all) => ({ ...all, [key]: data.threads }));
      },
      () => {},
    );
    return () => {
      current = false;
    };
    // prRef and selectedFile are encoded in fileKey; reload only when the file changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileKey]);

  function refreshThreadsAsync(): Promise<void> {
    if (!fileKey || !prRef || !selectedFile) return Promise.resolve();
    const key = fileKey;
    const { owner, repo, number } = prRef;
    const path = selectedFile;
    setThreadsRefreshing(true);
    return api.getThreads(owner, repo, number, path).then(
      (data) => {
        setThreadsByFile((all) => ({ ...all, [key]: data.threads }));
        setThreadsRefreshing(false);
      },
      (err) => {
        setThreadsRefreshing(false);
        throw err;
      },
    );
  }

  function refreshThreads() {
    refreshThreadsAsync().catch(() => {});
  }

  const {
    paused: autoRefreshPaused,
    pauseReason: autoRefreshPauseReason,
    resume: resumeAutoRefresh,
  } = useAutoRefresh(refreshThreadsAsync, fileKey);
  const fileComments = useMemo(() => (fileKey ? (commentsByFile[fileKey] ?? []) : []), [commentsByFile, fileKey]);
  const fileThreads = useMemo(() => (fileKey ? (threadsByFile[fileKey] ?? []) : []), [threadsByFile, fileKey]);
  const filePendingComments = useMemo(
    () => pendingComments.filter((p) => p.fileKey === fileKey),
    [pendingComments, fileKey],
  );

  // Commented ranges: active thread ranges first, then session-only comments (not yet in thread list).
  const threadRanges = useMemo(
    () =>
      fileThreads
        .map((t) => {
          const r = threadRange(t);
          if (!r) return null;
          return {
            id: t.id,
            start: r.start,
            end: r.end,
            range: t.range ?? null,
            quote: quoteFromBody(t.body) ?? undefined,
          };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null),
    [fileThreads],
  );
  const threadIds = useMemo(() => new Set(fileThreads.map((t) => t.id)), [fileThreads]);
  const sessionRanges = useMemo(
    () =>
      fileComments
        .filter((c) => !threadIds.has(c.id))
        .map((c) => ({
          id: c.id,
          start: c.requested_start,
          end: c.requested_end,
          range: c.range ?? null,
          quote: c.kind === "text" ? c.quote : undefined,
        })),
    [fileComments, threadIds],
  );
  const commentedRanges = useMemo(
    () => [...threadRanges, ...sessionRanges],
    [threadRanges, sessionRanges],
  );

  const onCompose = useCallback(
    (anchor: SourceAnchor) =>
      setDraft({ anchor, preview: previewAnchor(anchor.start, anchor.end, loadedFile?.commentable_lines ?? [], anchor.startCol, anchor.endCol) }),
    [loadedFile],
  );

  function postComment(body: string) {
    if (!prRef || !selectedFile || !draft || !loadedFile) return;
    const localId = newRequestId();
    const capturedFileKey = fileKey;
    const commentIn: CommentIn = {
      path: selectedFile,
      start_line: draft.anchor.start,
      end_line: draft.anchor.end,
      quote: draft.anchor.quote,
      kind: draft.anchor.kind,
      body,
      head_sha: loadedFile.sha,
      start_col: draft.anchor.startCol,
      end_col: draft.anchor.endCol,
    };
    setPendingComments((prev) => [
      ...prev,
      { localId, fileKey: capturedFileKey, owner: prRef.owner, repo: prRef.repo, number: prRef.number, commentIn, state: "posting" },
    ]);
    setDraft(null);
    window.getSelection()?.removeAllRanges();
    api.createComment(prRef.owner, prRef.repo, prRef.number, commentIn).then(
      (created) => {
        setPendingComments((prev) => prev.filter((p) => p.localId !== localId));
        setCommentsByFile((all) => ({ ...all, [capturedFileKey]: [...(all[capturedFileKey] ?? []), created] }));
        setFocusedCommentId(created.id);
        setFocusKey((k) => k + 1);
        setFocus({ start: created.requested_start, end: created.requested_end, key: Date.now() });
      },
      (err: unknown) => {
        const errorMsg = err instanceof ApiError ? err.message : "Couldn't post the comment.";
        setPendingComments((prev) =>
          prev.map((p) => p.localId === localId ? { ...p, state: "failed" as const, error: errorMsg } : p),
        );
      },
    );
  }

  function retryComment(localId: string) {
    const pending = pendingComments.find((p) => p.localId === localId);
    if (!pending) return;
    setPendingComments((prev) =>
      prev.map((p) => p.localId === localId ? { ...p, state: "posting" as const, error: undefined } : p),
    );
    api.createComment(pending.owner, pending.repo, pending.number, pending.commentIn).then(
      (created) => {
        setPendingComments((prev) => prev.filter((p) => p.localId !== localId));
        setCommentsByFile((all) => ({
          ...all,
          [pending.fileKey]: [...(all[pending.fileKey] ?? []), created],
        }));
        if (pending.fileKey === fileKey) {
          setFocusedCommentId(created.id);
          setFocusKey((k) => k + 1);
          setFocus({ start: created.requested_start, end: created.requested_end, key: Date.now() });
        }
      },
      (err: unknown) => {
        const errorMsg = err instanceof ApiError ? err.message : "Couldn't post the comment.";
        setPendingComments((prev) =>
          prev.map((p) => p.localId === localId ? { ...p, state: "failed" as const, error: errorMsg } : p),
        );
      },
    );
  }

  function discardComment(localId: string) {
    setPendingComments((prev) => prev.filter((p) => p.localId !== localId));
  }
  const openablePaths = useMemo(
    () => (pr ? pr.markdown_files.filter((f) => f.status !== "removed").map((f) => f.path) : []),
    [pr],
  );

  // WO-007: reply / edit / delete go straight to GitHub, then the file's threads reload (no page reload).
  const threadActions = prRef
    ? {
        reply: async (threadId: number, body: string) => {
          await api.replyToThread(prRef.owner, prRef.repo, prRef.number, threadId, body);
          await refreshThreadsAsync();
        },
        edit: async (commentId: number, body: string, range?: import("./api").WordRangeOut | null) => {
          await api.editComment(prRef.owner, prRef.repo, prRef.number, commentId, body, range);
          await refreshThreadsAsync();
        },
        remove: async (commentId: number) => {
          await api.deleteComment(prRef.owner, prRef.repo, prRef.number, commentId);
          await refreshThreadsAsync();
        },
      }
    : undefined;

  if (auth.status === "loading") return null;
  if (auth.status === "signed_out") return <LoginScreen returnPath={auth.returnPath} />;

  const { user } = auth;

  return (
    <div className="app">
      <header className="topbar">
        <h1>Markdown PR commenter</h1>
        <form className="pr-form" onSubmit={onSubmit}>
          <input
            aria-label="Pull request link"
            placeholder="https://github.com/owner/repo/pull/123"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <button type="submit">Open</button>
        </form>
        <div className="user-info" data-testid="user-info">
          <img
            src={avatarDataUrl(user.login)}
            alt={user.login}
            width={20}
            height={20}
            className="thread-avatar"
          />
          <span className="user-login" data-testid="user-login">{user.login}</span>
          <button
            className="btn-signout"
            data-testid="sign-out"
            onClick={() => { void signOut(); }}
          >
            Sign out
          </button>
        </div>
      </header>
      {formError && (
        <div className="error" role="alert" data-testid="form-error">
          {formError}
        </div>
      )}
      {prError && (
        <div className="error" role="alert" data-testid="pr-error">
          {prError}
        </div>
      )}
      <main className="panes">
        <nav className="pane pane-files" aria-label="Changed Markdown files">
          {prLoading && <p className="muted">Loading…</p>}
          {!prLoading && !pr && !prError && (
            <>
              <h2>Files</h2>
              <p className="muted">Open a pull request to list its changed .md files.</p>
            </>
          )}
          {pr && (
            <>
              <div className="pr-header" data-testid="pr-header">
                <span className="pr-state" data-testid="pr-state" data-state={pr.state}>
                  {pr.state}
                </span>
                <a
                  className="pr-title"
                  data-testid="pr-title"
                  href={pr.html_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {pr.title} <span className="pr-number">#{pr.number}</span>
                </a>
              </div>
              {pr.markdown_files.length === 0 ? (
                <p className="muted" data-testid="no-markdown">
                  No Markdown files changed in this pull request.
                </p>
              ) : (
                <>
                  {pr.truncated && (
                    <p className="muted" data-testid="truncation-note">
                      List truncated by GitHub (more than 3000 files).
                    </p>
                  )}
                  <ul className="file-list">
                    {(groups ?? []).map(([folder, files]) => (
                      <li key={folder || "__root__"} className="folder-group">
                        {folder && <div className="folder-name">{folder}/</div>}
                        <ul>
                          {files.map((file) => {
                            const slash = file.path.lastIndexOf("/");
                            const basename = slash === -1 ? file.path : file.path.slice(slash + 1);
                            const removed = file.status === "removed";
                            const active = selectedFile === file.path;
                            const prevSlash = file.previous_path
                              ? file.previous_path.lastIndexOf("/")
                              : -1;
                            const prevBasename = file.previous_path
                              ? file.previous_path.slice(prevSlash + 1)
                              : null;
                            const label =
                              file.status === "renamed" && prevBasename
                                ? `${prevBasename} → ${basename}`
                                : basename;
                            return (
                              <li
                                key={file.path}
                                className={`file-item${removed ? " file-removed" : ""}${active ? " file-active" : ""}`}
                                data-testid={removed ? "file-removed" : undefined}
                              >
                                {removed ? (
                                  <span className="file-link">
                                    <span className={`badge badge-${file.status}`}>{file.status}</span>
                                    <span className="file-name">{label}</span>
                                  </span>
                                ) : (
                                  <button
                                    className="file-link"
                                    onClick={() => onFileSelect(file.path)}
                                    aria-label={file.path}
                                    aria-current={active ? "page" : undefined}
                                  >
                                    <span className={`badge badge-${file.status}`}>{file.status}</span>
                                    <span className="file-name">{label}</span>
                                  </button>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </nav>
        {prRef ? (
          <DocumentPane
            key={`${prRef.owner}/${prRef.repo}#${prRef.number}:${selectedFile ?? ""}`}
            owner={prRef.owner}
            repo={prRef.repo}
            number={prRef.number}
            path={selectedFile}
            prFiles={openablePaths}
            onOpenFile={onFileSelect}
            onFileLoaded={setLoadedFile}
            onCompose={onCompose}
            composing={!!draft}
            commented={commentedRanges}
            focus={focus}
            focusedCommentId={focusedCommentId}
            onCommentedBlockClick={(id) => {
              setFocusedCommentId(id);
              setFocusKey((k) => k + 1);
            }}
          />
        ) : (
          <section className="pane pane-doc" aria-label="Rendered Markdown">
            <p className="muted">Select a file to render it here.</p>
          </section>
        )}
        <CommentsPane
          draft={draft}
          comments={fileComments}
          threads={fileThreads}
          pendingComments={filePendingComments}
          focusedId={focusedCommentId}
          focusKey={focusKey}
          refreshing={threadsRefreshing}
          autoRefreshPaused={autoRefreshPaused}
          autoRefreshPauseReason={autoRefreshPauseReason}
          onSubmit={postComment}
          onCancel={() => setDraft(null)}
          onSelect={(id, range) => {
            setFocusedCommentId(id);
            if (range) setFocus({ start: range.start, end: range.end, key: Date.now() });
          }}
          onRefresh={refreshThreads}
          onResumeAutoRefresh={resumeAutoRefresh}
          onRetry={retryComment}
          onDiscard={discardComment}
          threadActions={threadActions}
        />
      </main>
    </div>
  );
}
