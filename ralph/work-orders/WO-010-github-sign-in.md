# WO-010: Sign in with GitHub — a login screen, per-browser sessions, comments post as the signed-in user

| Field | Value |
|---|---|
| **Id** | WO-010 |
| **Status** | in-review |
| **Branch** | `ralph/20261123-wo010` |
| **PR** | Giftlin2026/md-pr-commenter#8 |
| **Priority** | P1 |
| **Size** | M |
| **Source** | Product owner request in chat, 2026-11-23 ("implement a login screen with github credentials"); design answers below |
| **Stage** | feature line · depends on WO-001 (provider interface) · replaces WO-001's "single user, token in backend/.env" |
| **Areas** | `backend/app/config.py` · `backend/app/auth/` (new) · `backend/app/api/auth.py` (new) · `backend/app/providers/registry.py` · `backend/app/api/*.py` (provider per request) · `backend/app/main.py` · `frontend/src/` (new `auth/`, `components/LoginScreen.tsx`) · `e2e/` · `README.md` · `backend/.env.example` · `docs/apis/` |
| **Drafted by / on** | agent (setup session) · 2026-11-23 |
| **Approved by / on** | product owner, in chat · 2026-11-23 (design answers; "work order + Ralph loop, I review") |

## 1. Goal

Anyone opening the app sees a login screen and signs in with their GitHub account. Each browser has its own session,
so comments, replies and edits are posted as whoever signed in — no personal token in a config file. The app can later
be hosted for a team without changing how sign-in works.

## 2. Current behaviour (evidence)

Verified 2026-11-23 on `main` (`85776ee`):

- One token for everyone: `GITHUB_TOKEN` in `backend/.env` (`backend/app/config.py`); `get_provider()`
  (`backend/app/providers/registry.py`) builds one process-wide `GitHubProvider` with it; all 9 routers call it.
- No sign-in, no sessions, no cookies; `is_own` compares against the token owner (`GET /user`).

## 3. Decisions (product owner, 2026-11-23)

| Question | Decision |
|---|---|
| Method | **GitHub OAuth App, web flow.** "Sign in with GitHub" → `GET /api/auth/login` redirects to `https://github.com/login/oauth/authorize` (`client_id`, `redirect_uri`, `scope=repo`, `state`) → GitHub redirects to `GET /api/auth/callback?code&state` → backend exchanges the code at `https://github.com/login/oauth/access_token`, reads `GET /user`, starts a session, redirects to the app |
| Who | **Multi-user**: every browser has its own session; comments post as that user; `is_own` uses the session's login |
| Token storage | **Server-side only.** Session store in backend memory (a restart signs everyone out — acceptable locally); the browser gets only an opaque random session id in a cookie `mdprc_session`: `HttpOnly`, `SameSite=Lax`, `Secure` when the app URL is https, `Path=/`, 8 h lifetime (`SESSION_TTL_HOURS`). Tokens never reach the browser, logs, observability records or API responses |
| `GITHUB_TOKEN` in `.env` | **Dev/test fallback only, off by default**: used when there is no session only if `ALLOW_ENV_TOKEN=true` |
| Configuration | `GITHUB_OAUTH_CLIENT_ID`, `GITHUB_OAUTH_CLIENT_SECRET`, `APP_BASE_URL` (default `http://localhost:5180`; callback = `{APP_BASE_URL}/api/auth/callback`), `SESSION_TTL_HOURS` (8), `ALLOW_ENV_TOKEN` (false). If the OAuth app isn't configured, the login screen says so and links the setup steps |
| CSRF / redirects | `state` is random, single-use, expires in 10 min; `next` (where to return after sign-in) must be a same-app relative path (else `/`); state-changing requests (`POST`/`PATCH`/`DELETE` under `/api`) are refused (403 `cross_site_request`) when an `Origin` header is present and differs from `APP_BASE_URL` |
| What needs sign-in | Everything under `/api` except `/api/health`, `/api/auth/*` and `/api/observability/*`. Not signed in → 401 `not_signed_in` |
| Fake provider (tests, e2e) | Same routes, no GitHub: in `PROVIDER=fake`, `/api/auth/login` signs in as `fake-reviewer` immediately (no external call) and redirects to `next`; `/api/auth/login?as=<login>` may pick another fake user so e2e can test "not your comment" |
| Login screen | Full-page card: app name, one line on what it does, **Sign in with GitHub** button, and an error line for `?auth_error=` (denied, expired state, GitHub unreachable). After sign-in the user returns to where they were (the PR link and file stay in the URL) |
| Signed in | Header shows avatar + login + **Sign out** (POST `/api/auth/logout`, clears the session and cookie, back to the login screen). A 401 `not_signed_in` from any call (expired session) shows the login screen with the current PR link kept for after sign-in |
| Avatars | Header avatar is drawn locally (initials, like WO-006) — no request to avatars.githubusercontent.com |
| Observability | The token exchange and `GET /user` are recorded (route templates only); never record `code`, `state`, tokens or the client secret |

## 4. Acceptance criteria

| Id | Criterion | How it is checked | Done |
|---|---|---|---|
| AC-1 | `/api/auth/login` redirects to GitHub's authorize URL with `client_id`, the callback `redirect_uri`, `scope=repo` and a fresh `state`; `next` is kept only when it is a same-app relative path | unit + integration (`github_client` / MockTransport for github.com) | ✅ |
| AC-2 | `/api/auth/callback`: valid `state` + `code` → token exchanged, `GET /user` read, session created, `mdprc_session` cookie set with HttpOnly, SameSite=Lax, Path=/, Max-Age 8 h (Secure for https), redirect to `next`; bad / reused / expired `state`, `error=access_denied`, or a failed exchange → redirect to `/?auth_error=<code>` and no session | integration | ✅ |
| AC-3 | `GET /api/auth/me` returns `{login, name, avatar_url}` for a session, 401 `not_signed_in` otherwise; `POST /api/auth/logout` ends the session and clears the cookie; an expired session is 401 | integration | ✅ |
| AC-4 | Every other `/api` route uses the signed-in user's token (provider per session, its own author cache); without a session they return 401 `not_signed_in` — unless `ALLOW_ENV_TOKEN=true`, then the `.env` token is used; `/api/health` stays open | integration (two sessions post as two users; anonymous 401; fallback) | ✅ |
| AC-5 | State-changing requests with a foreign `Origin` are 403 `cross_site_request`; same-origin and no-Origin requests pass | integration | ✅ |
| AC-6 | No token, code, state or client secret appears in any API response, log line, observability record or the HTML/JS sent to the browser | integration (assert across responses + recorder) | ✅ |
| AC-7 | Fake provider: `/api/auth/login` signs in as `fake-reviewer` (or `?as=`) without any network call | integration + e2e | ✅ |
| AC-8 | Login screen when signed out (and the OAuth-not-configured message when it isn't set up); after sign-in the user lands back on the same PR link and file; header shows the user and Sign out; Sign out returns to the login screen; an expired session (401) brings the login screen back with the PR link kept | vitest (auth state) + e2e `e2e/auth.spec.ts` | ✅ |
| AC-9 | Comments, replies, edits and deletes are attributed to the signed-in user (`is_own` per session); a second fake user can't edit the first user's comment (403) | integration + e2e | ✅ |
| AC-10 | `README.md` and `backend/.env.example` explain registering the OAuth App (homepage + callback URL, scopes) and the new settings | review | ✅ |
| AC-11 | Manual check (product owner): register the OAuth App, sign in with GitHub, post a comment on a real PR — it is attributed to the signed-in account; Sign out works | checklist in the PR description | |
| AC-12 | Fast checks and e2e green; API docs regenerated | standard checks | ✅ |
| AC-13 | Unit and integration tests listed in §7 exist, name the ACs they prove, are hermetic (AGENTS.md rule 3) and pass; lint is clean (rule 9) | `scripts\test.ps1` + `scripts\e2e.ps1` | ✅ |

## 5. Plan items for the Ralph loop

```text
- [ ] WO-010-1 (M, backend auth): settings; app/auth/ (session store with TTL, state store, OAuth client recording calls
      via observability); /api/auth/login|callback|me|logout incl. fake-mode sign-in; provider per session (dependency
      replacing the global get_provider in every router), 401 not_signed_in, ALLOW_ENV_TOKEN fallback, Origin check;
      unit + integration tests; .env.example; API docs. Acceptance: AC-1..AC-7, AC-9 (backend part)
- [ ] WO-010-2 (M, frontend + e2e): LoginScreen, auth state (me / sign-in / sign-out / 401 → login with PR link kept),
      header user + Sign out, OAuth-not-configured message; e2e auth.spec.ts (sign in, return to PR, sign out, expired
      session, second user can't edit); README setup section. Acceptance: AC-8..AC-10, AC-12, AC-13
```

## 6. Constraints

- AGENTS.md rules. The test fixtures already sign in: `client` (backend integration) signs in through the fake
  `/api/auth/login`; `anon_client` stays signed out; `github_client` sets `ALLOW_ENV_TOKEN=true`; the e2e `page` fixture
  (`e2e/hermetic.ts`) signs in as `fake-reviewer` unless a test uses `signedOut`. Use them; don't edit `conftest.py`.
- github.com OAuth endpoints are outbound calls like the API: through `record_call`, through the injectable transport in
  tests, never the network.
- Don't log request URLs that contain `code` or `state`.

## 7. Test expectations

**Unit**: `backend/tests/unit/test_auth_sessions.py` (session TTL / expiry / logout, state single-use and expiry,
`next` validation; AC-1, AC-2, AC-3), `backend/tests/unit/test_oauth_client.py` (authorize URL, token exchange
payload and error mapping on MockTransport; AC-1, AC-2); frontend `src/auth/auth.test.ts` (auth state transitions,
401 → signed-out with return path; AC-8).

**Integration**: `backend/tests/integration/test_auth_api.py` (full web flow with `github_client` answering
github.com + api.github.com, cookie flags, me / logout, anonymous 401, `ALLOW_ENV_TOKEN`, Origin check, no secrets in
responses or records, two sessions posting as two users; AC-1..AC-7, AC-9); Playwright `e2e/auth.spec.ts`
(AC-7..AC-9).

All tests are **hermetic** (AGENTS.md rule 3) and the code is **lint-clean** (rule 9).

## 8. Out of scope

- Hosting / HTTPS deployment, persistent session storage, GitHub App installation flow, organisation SSO enforcement.
- Refresh tokens (OAuth App tokens don't expire); revoking the token at GitHub on sign-out (sign-out ends the app session).

## 9. Open questions

None. One step only the product owner can do: register the OAuth App on GitHub and put its client id and secret in
`backend/.env` (AC-11).
