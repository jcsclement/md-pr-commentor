# Implementation plan

Written by `.\ralph\loop.ps1 -Mode plan` from the `approved` work orders; updated by every build iteration.
Every item that changes source adds or changes unit and/or integration tests; the last item of each work order
proves its test-layer AC. Finished items and their notes are in `ralph/DONE.md` (the build station doesn't read it). `- [ ]` open · `- [x]` done · `- [!]` blocked (`NEEDS HUMAN: …`).

## WO-010 — Sign in with GitHub

- [x] WO-010-1 (M, backend auth): settings; app/auth/ (session store with TTL, state store, OAuth client recording calls via observability); /api/auth/login|callback|me|logout incl. fake-mode sign-in; provider per session (dependency replacing the global get_provider in every router), 401 not_signed_in, ALLOW_ENV_TOKEN fallback, Origin check; unit + integration tests; .env.example; API docs. Acceptance: AC-1..AC-7, AC-9 (backend part) of ralph/work-orders/WO-010-github-sign-in.md
  note: FakeCommentState in fake.py is shared per-app via app.state.fake_comment_state (passed to FakeProvider); session/state stores in app.state; WO-010-2 uses PR 15+ fixtures for e2e (must not reuse PRs 11/12 that tests use).
- [x] WO-010-2 (M, frontend + e2e): LoginScreen, auth state (me / sign-in / sign-out / 401 → login with PR link kept), header user + Sign out, OAuth-not-configured message; e2e auth.spec.ts (sign in, return to PR, sign out, expired session, second user can't edit); README setup section. Acceptance: AC-8..AC-10, AC-12, AC-13 of ralph/work-orders/WO-010-github-sign-in.md
  note: auth.ts uses AuthController class (testable, injected AuthEnv) + useAuth() hook; App renders null while loading, LoginScreen when signed_out; prUrlLoadedRef guards one-shot URL-driven PR load; PR 15/16 fixtures for e2e; avatarDataUrl exported from CommentsPane.
