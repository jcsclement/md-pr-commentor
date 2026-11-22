import { FormEvent, useEffect, useState } from "react";
import { api, Health } from "./api";
import { parsePrUrl } from "./prUrl";

// Walking skeleton (WO-001): PR link form and the three panes. The panes are filled by WO-002 … WO-007.
export default function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    api.health().then(setHealth, (e: Error) => setHealthError(e.message));
  }, []);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(parsePrUrl(url) ? null : "Not a GitHub pull request link (https://github.com/owner/repo/pull/123).");
  }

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
        <div className="error" role="alert">
          {formError}
        </div>
      )}
      <main className="panes">
        <nav className="pane pane-files" aria-label="Changed Markdown files">
          <h2>Files</h2>
          <p className="muted">Open a pull request to list its changed .md files.</p>
        </nav>
        <section className="pane pane-doc" aria-label="Rendered Markdown">
          <p className="muted">Select a file to render it here.</p>
        </section>
        <aside className="pane pane-comments" aria-label="Comments">
          <h2>Comments</h2>
          <p className="muted">Select text or an image in the document to comment.</p>
        </aside>
      </main>
    </div>
  );
}
