# WO-004: Relative images and links in the rendered file work, including private repositories

| Field | Value |
|---|---|
| **Id** | WO-004 |
| **Status** | in-review |
| **Branch** | `ralph/20261122-wo003` |
| **PR** | Giftlin2026/md-pr-commenter#3 |
| **Priority** | P2 |
| **Size** | S |
| **Source** | Setup session design question, 2026-11-22 (default accepted: backend proxy at PR head) |
| **Stage** | feature line · depends on WO-003 |
| **Areas** | `backend/app/api/prs.py` · `backend/app/providers/` · `frontend/src/markdown/` · `e2e/` · `docs/apis/` |
| **Drafted by / on** | agent (setup session) · 2026-11-22 |
| **Approved by / on** | product owner, in chat · 2026-11-22 |

## 1. Goal

Images and links written with relative paths (`![](images/flow.png)`, `[setup](setup.md)`) work in the rendered view
for private repositories too, so the reviewer sees the document as it will appear on GitHub and can select images to
comment on (WO-005).

## 2. Current behaviour (evidence)

After WO-003: relative image URLs resolve against the app's own origin and break; relative links navigate the app away.

## 3. Decisions

| Question | Decision |
|---|---|
| Images | Relative `src` (Markdown and inline HTML `<img>`) is resolved against the file's folder at the head SHA and loaded through `GET /api/prs/{owner}/{repo}/{number}/raw?path=` (token stays in the backend) |
| What the proxy serves | Image types only (png, jpg/jpeg, gif, webp, svg, bmp, ico), ≤ 10 MB, with `Content-Type` from the extension, `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'` (an SVG can't run scripts). Cached in the browser per SHA (`Cache-Control: private, max-age=3600`) |
| Path safety | Paths are normalised; anything escaping the repo root, absolute paths, or URLs are 400 `invalid_path` |
| Links | `#anchor` scrolls within the document (headings get GitHub-style slug ids). A relative link to a Markdown file in the PR opens it in the middle pane; any other relative link opens `https://github.com/{owner}/{repo}/blob/{head_sha}/{path}` in a new tab. Absolute links open in a new tab with `rel="noopener noreferrer"` |
| Absolute image URLs | Loaded directly by the browser (no proxy) |

## 4. Acceptance criteria

| Id | Criterion | How it is checked | Done |
|---|---|---|---|
| AC-1 | Provider method `get_raw(ref, path, sha)` returns bytes (GitHub contents API, raw media type; fake from fixtures) | provider tests | ✅ |
| AC-2 | The raw endpoint serves fixture images with the right headers; non-image types are 415 `unsupported_media_type`; > 10 MB is 413; `../` escapes, absolute paths and URLs are 400 `invalid_path` | API tests | ✅ |
| AC-3 | The renderer rewrites relative image `src` (Markdown and HTML) to the proxy URL, resolved against the file's folder | vitest | ✅ |
| AC-4 | Link handling as in the decisions table (anchor, Markdown in PR, other relative, absolute) | vitest + e2e (sample `README.md` links to `docs/guide.md` and shows `docs/images/flow.png`) | ✅ |
| AC-5 | Proxy calls are recorded by observability with the route template only (no path in the record's route) | observability test | ✅ |
| AC-6 | Fast checks and e2e green; API docs regenerated | standard checks | ✅ |
| AC-7 | Unit and integration tests listed in §7 exist, name the ACs they prove, are hermetic (AGENTS.md rule 3) and pass; lint is clean (rule 9) | `scripts\test.ps1` (lint, hermetic guardrails, unit, integration) + `scripts\e2e.ps1` (hermetic fixture) | ✅ |

## 5. Plan items for the Ralph loop

```text
- [ ] WO-004-1 (S, backend + frontend): get_raw, raw endpoint with path safety and headers, renderer rewrites, link
      handling, tests and e2e. Acceptance: AC-1..AC-6
```

## 6. Constraints

AGENTS.md rules. The token is never put in a URL or sent to the browser.

## 7. Test expectations

**Unit**: `backend/tests/unit/test_raw_paths.py` (path normalisation and escape rejection, media-type and size
rules), `backend/tests/unit/test_raw_provider.py` (`get_raw` on GitHub with stubbed responses and on the fake; AC-1);
frontend `src/markdown/links.test.ts` (image `src` rewriting, link classification; AC-3, AC-4).

**Integration**: `backend/tests/integration/test_raw_api.py` (raw endpoint through the app: headers, 400/413/415, a
private-repo image fetched through `github_client`, route-template-only records; AC-2, AC-5); Playwright
`e2e/links.spec.ts` (image shown, links navigate as decided; AC-4).

All tests are **hermetic** (AGENTS.md rule 3: offline, any order, no `backend/.env`, no leftovers; e2e specs import from `./hermetic`) and the code is **lint-clean** (rule 9).

## 8. Out of scope

Git LFS objects (shown as broken images with a tooltip); images in other repositories.

## 9. Open questions

None.
