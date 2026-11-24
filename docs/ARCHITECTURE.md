# md-pr-commenter architecture

## Security: login

Sign-in uses GitHub's OAuth web flow (WO-010). Each browser has its own session, so comments, replies and edits are
posted as whoever signed in. No personal token has to live in a config file.

### Why a GitHub OAuth App is required

**1. Register an OAuth App** (GitHub → Settings → Developer settings → OAuth Apps → New OAuth App). GitHub only shows
its "Sign in with GitHub" screen to apps it knows. Registering one gives three things:

| Item | What it is | Why it matters |
|---|---|---|
| Client ID | The app's public name | GitHub shows it on the approval screen ("md-pr-commenter wants access to your repositories") |
| Client secret | The app's password | Only the backend uses it, to prove to GitHub that it really is your app before GitHub hands over a user's token |
| Callback URL | The only address GitHub sends people back to | A copied Client ID on a fake site is useless: GitHub never redirects there |

**2. Put the ID and secret in `backend/.env`** (`GITHUB_OAUTH_CLIENT_ID`, `GITHUB_OAUTH_CLIENT_SECRET`). The backend
reads its settings from there. The secret stays on the server and never reaches the browser, logs or git: `.env` is
gitignored, and a test checks that no token is ever committed. If the secret leaked, anyone could pretend to be the app.

Without these two steps, "Sign in with GitHub" stops with `oauth_not_configured`. `APP_BASE_URL` must match the address
the app is opened at: the callback URL is `{APP_BASE_URL}/api/auth/callback`, and the same origin is used for the
cross-site check.

### What happens during sign-in

```mermaid
sequenceDiagram
    autonumber
    actor U as You (browser)
    participant App as md-pr-commenter backend
    participant GH as github.com
    participant API as api.github.com

    U->>App: Open the app (no session cookie)
    App-->>U: 401 not_signed_in, so the login screen shows
    U->>App: Click "Sign in with GitHub" (GET /api/auth/login?next=/pr/...)
    Note over App: Create a random one-time "state" (valid 10 min)<br/>and remember the "next" page (same-site paths only)
    App-->>U: Redirect to github.com/login/oauth/authorize<br/>(client_id, callback URL, scope=repo, state)
    U->>GH: Sign in to GitHub (if needed) and click "Authorize"
    GH-->>U: Redirect to /api/auth/callback?code=...&state=...
    U->>App: GET /api/auth/callback (code, state)
    Note over App: Check the state: it must match, be unused and unexpired,<br/>otherwise stop (protects against forged sign-ins)
    App->>GH: Exchange the code for a token<br/>(client_id + client SECRET + code)
    GH-->>App: Your access token
    App->>API: GET /user with the token
    API-->>App: Your login, name, avatar
    Note over App: Store the session on the server (token stays here, 8 h)<br/>The browser gets only a random session id
    App-->>U: Set cookie mdprc_session (HttpOnly, SameSite=Lax)<br/>and redirect back to the PR page you were on
    U->>App: GET /api/auth/me (cookie)
    App-->>U: You are signed in: header shows your name and Sign out
    U->>App: Open PR, post comments (cookie)
    App->>API: GitHub calls made with YOUR token, so comments post as you
    U->>App: Click "Sign out" (POST /api/auth/logout)
    Note over App: Delete the session and its token, clear the cookie
    App-->>U: Back to the login screen
```

### Key points

- **The one-time "state" (step 4).** The backend checks it when GitHub sends the browser back. It stops another site
  from slipping its own sign-in result into your browser. Each state can be used once and expires after 10 minutes.
- **The code exchange needs the client secret (steps 10–11).** Only the backend can turn GitHub's short-lived code into
  a token. Anyone who intercepts the code can't use it without the secret.
- **The token never reaches the browser.** The browser only holds a random session id, in a cookie page scripts can't
  read (`HttpOnly`, `SameSite=Lax`, and `Secure` when served over https). The token lives in the backend's memory and is
  deleted on sign-out or after 8 hours (`SESSION_TTL_HOURS`). A backend restart signs everyone out.
- **`scope=repo`** is the permission requested. It lets the app read PR files and post review comments on the repos
  the user can access, including private ones.
- **No open redirect.** After sign-in the app only returns to a same-site path: absolute URLs, `//host`, backslashes
  and control characters fall back to `/`.
- **Cross-site requests are refused.** State-changing requests whose `Origin` is not `APP_BASE_URL` get
  `403 cross_site_request`.
- **Nothing secret is recorded.** Observability records hold route templates and status codes only, never tokens,
  codes, states or comment bodies.

### Local fallback without an OAuth App

`ALLOW_ENV_TOKEN=true` (off by default) lets a browser without a session use the `GITHUB_TOKEN` from `backend/.env`.
`/api/auth/me` then reports that token's user, so the UI opens signed in. It is for local use only: every visitor acts
as the token's owner, and Sign out only lasts until the next page load. With `PROVIDER=fake` (used by all tests) sign-in
is instant and never contacts GitHub.
