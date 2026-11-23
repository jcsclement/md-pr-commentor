import { FormEvent, useEffect, useMemo, useState } from "react";
import { api, ApiError, type Health, type PrOut } from "./api";
import { DocumentPane } from "./components/DocumentPane";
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
  const [health, setHealth] = useState<Health | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [url, setUrl] = useState(() => new URLSearchParams(window.location.search).get("pr") ?? "");
  const [formError, setFormError] = useState<string | null>(null);
  const [pr, setPr] = useState<PrOut | null>(null);
  const [prError, setPrError] = useState<string | null>(null);
  // A PR link in the page URL is loaded on mount, so start in the loading state.
  const [prLoading, setPrLoading] = useState(() => new URLSearchParams(window.location.search).has("pr"));
  const [selectedFile, setSelectedFile] = useState<string | null>(
    () => new URLSearchParams(window.location.search).get("file"),
  );

  useEffect(() => {
    api.health().then(setHealth, (e: Error) => setHealthError(e.message));
  }, []);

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
    const prUrl = new URLSearchParams(window.location.search).get("pr");
    if (!prUrl) return;
    let current = true;
    void fetchPr(prUrl, () => current);
    return () => {
      current = false;
    };
  }, []); // mount only; fetchPr uses only stable setters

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
    setSelectedFile(path);
    const params = new URLSearchParams(window.location.search);
    params.set("file", path);
    history.pushState(null, "", `?${params.toString()}`);
  }

  const groups = pr ? groupByFolder(pr.markdown_files) : null;
  const prRef = pr ? parsePrUrl(pr.html_url) : null;
  const openablePaths = useMemo(
    () => (pr ? pr.markdown_files.filter((f) => f.status !== "removed").map((f) => f.path) : []),
    [pr],
  );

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
        <span className="status" data-testid="backend-status">
          {healthError
            ? `Backend unreachable: ${healthError}`
            : health
              ? `${health.provider}${health.token_configured ? "" : " · no token"}`
              : "…"}
        </span>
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
          />
        ) : (
          <section className="pane pane-doc" aria-label="Rendered Markdown">
            <p className="muted">Select a file to render it here.</p>
          </section>
        )}
        <aside className="pane pane-comments" aria-label="Comments">
          <h2>Comments</h2>
          <p className="muted">Select text or an image in the document to comment.</p>
        </aside>
      </main>
    </div>
  );
}
