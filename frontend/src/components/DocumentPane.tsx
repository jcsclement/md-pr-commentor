// Middle pane (WO-003): the selected Markdown file at the PR's head commit, rendered read-only, with changed blocks
// marked in the margin, a "Changed blocks only" toggle, and the scroll position kept per file for the session.
import { type MouseEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, type FileOut } from "../api";
import { type LinkContext, renderMarkdown } from "../markdown/render";

export interface DocumentPaneProps {
  owner: string;
  repo: string;
  number: number;
  path: string | null;
  /** Markdown files of this PR that can be opened here (not removed). */
  prFiles?: readonly string[];
  /** Called when a link in the document points to another Markdown file of the PR (WO-004). */
  onOpenFile?: (path: string) => void;
}

type State = { kind: "idle" } | { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; file: FileOut };

const scrollKey = (owner: string, repo: string, number: number, path: string) =>
  `md-pr-commenter:scroll:${owner}/${repo}#${number}:${path}`;

export function DocumentPane({ owner, repo, number, path, prFiles = [], onOpenFile }: DocumentPaneProps) {
  const [state, setState] = useState<State>(() => (path ? { kind: "loading" } : { kind: "idle" }));
  const [changedOnly, setChangedOnly] = useState(false);
  const paneRef = useRef<HTMLElement>(null);

  // Load the file; state is set only in the promise callbacks (react-hooks/set-state-in-effect).
  useEffect(() => {
    if (!path) return;
    let current = true;
    api.getFile(owner, repo, number, path).then(
      (file) => current && setState({ kind: "ready", file }),
      (e: unknown) =>
        current && setState({ kind: "error", message: e instanceof ApiError ? e.message : "Couldn't load the file." }),
    );
    return () => {
      current = false;
    };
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

  // Links to other Markdown files of the PR open in this pane instead of on GitHub.
  function onDocClick(e: MouseEvent<HTMLElement>) {
    const link = (e.target as Element).closest?.("a[data-pr-file]");
    const target = link?.getAttribute("data-pr-file");
    if (!target || !onOpenFile || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    onOpenFile(target);
  }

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
            className={`markdown-body${changedOnly ? " dim-unchanged" : ""}`}
            data-testid="rendered-doc"
            onClick={onDocClick}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </>
      )}
    </section>
  );
}
