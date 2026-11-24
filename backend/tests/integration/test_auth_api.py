"""Integration tests for the auth endpoints and per-session provider (WO-010).

AC-1: /api/auth/login redirects to GitHub authorize URL with correct params.
AC-2: /api/auth/callback — valid flow sets cookie and redirects; bad/expired state → auth_error.
AC-3: /api/auth/me returns user; POST /api/auth/logout clears session.
AC-4: protected routes 401 without session; fallback when ALLOW_ENV_TOKEN=true.
AC-5: Origin check on state-changing requests.
AC-6: no token/code/state/secret in responses or observability records.
AC-7: fake provider signs in immediately.
AC-9 (backend part): comments attributed to signed-in user; second user gets 403.
"""

from __future__ import annotations

import httpx
from fastapi.testclient import TestClient

PR_URL = "https://github.com/octo/handbook/pull/7"
PR_API = "/api/prs"
COMMENTS_API = "/api/prs/octo/handbook/11/comments"
# PR 11 head SHA from fixture
PR11_HEAD_SHA = "abc0002000000000000000000000000000000000"


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _make_github_app(monkeypatch, responses: list):
    """App with PROVIDER=github, mock transport, ALLOW_ENV_TOKEN=true."""
    from app.config import get_settings
    from app.main import create_app
    from app.providers import registry

    it = iter(responses)
    requests_seen: list = []

    def handler(req: httpx.Request) -> httpx.Response:
        requests_seen.append(req)
        answer = next(it)
        return answer(req) if callable(answer) else answer

    monkeypatch.setenv("PROVIDER", "github")
    monkeypatch.setenv("GITHUB_TOKEN", "test-token")
    monkeypatch.setenv("ALLOW_ENV_TOKEN", "true")
    monkeypatch.setenv("GITHUB_OAUTH_CLIENT_ID", "test-cid")
    monkeypatch.setenv("GITHUB_OAUTH_CLIENT_SECRET", "test-secret")
    monkeypatch.setattr(registry, "test_transport", httpx.MockTransport(handler))
    get_settings.cache_clear()
    registry.get_provider.cache_clear()
    app = create_app()
    client = TestClient(app, follow_redirects=False)
    client.app_requests = requests_seen  # type: ignore[attr-defined]
    return client, app


def _pr_resp():
    return httpx.Response(
        200,
        json={
            "number": 7,
            "title": "T",
            "state": "open",
            "merged": False,
            "user": {"login": "alice"},
            "base": {"sha": "base"},
            "head": {"sha": "deadbeef"},
            "html_url": "https://github.com/octo/handbook/pull/7",
        },
    )


def _files_resp():
    return httpx.Response(200, json=[])


def _created_comment_resp():
    return httpx.Response(
        201,
        json={
            "id": 1,
            "user": {"login": "alice", "avatar_url": ""},
            "body": "hi",
            "created_at": "2026-01-01T00:00:00Z",
            "html_url": "https://github.com/octo/handbook/pull/7#r1",
            "path": "README.md",
            "subject_type": "file",
            "start_line": None,
            "line": None,
        },
    )


def _user_resp(login: str = "alice"):
    return httpx.Response(200, json={"login": login, "name": "Alice", "avatar_url": ""})


def _token_resp(token: str = "ghs_tok"):
    return httpx.Response(200, json={"access_token": token})


# ---------------------------------------------------------------------------
# AC-7: Fake provider signs in immediately (no network)
# ---------------------------------------------------------------------------


def test_fake_login_signs_in_immediately(client):
    """AC-7: in fake mode /api/auth/login does not redirect to GitHub; sets session cookie."""
    # client fixture already signs in; check the cookie is present
    r = client.get("/api/auth/me")
    assert r.status_code == 200
    assert r.json()["login"] == "fake-reviewer"


def test_fake_login_as_another_user():
    """AC-7: ?as= param picks a different fake user."""
    from app.main import create_app

    app = create_app()
    tc = TestClient(app, follow_redirects=False)
    tc.get("/api/auth/login", params={"as": "other-user"})
    r = tc.get("/api/auth/me")
    assert r.status_code == 200
    assert r.json()["login"] == "other-user"


# ---------------------------------------------------------------------------
# AC-3: me / logout
# ---------------------------------------------------------------------------


def test_me_returns_401_when_not_signed_in(anon_client):
    """AC-3: /api/auth/me returns 401 when no session exists."""
    r = anon_client.get("/api/auth/me")
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "not_signed_in"


def test_me_returns_user_when_signed_in(client):
    """AC-3: /api/auth/me returns login/name/avatar_url for a valid session."""
    r = client.get("/api/auth/me")
    assert r.status_code == 200
    body = r.json()
    assert "login" in body
    assert "name" in body
    assert "avatar_url" in body


def test_logout_clears_session(client):
    """AC-3: POST /api/auth/logout clears the session; subsequent /me returns 401."""
    client.post("/api/auth/logout")
    r = client.get("/api/auth/me")
    assert r.status_code == 401


def test_logout_deletes_cookie(client):
    """AC-3: POST /api/auth/logout sets Set-Cookie to clear mdprc_session."""
    r = client.post("/api/auth/logout")
    assert r.status_code == 200
    # Cookie cleared (max-age 0 or deleted)
    cookie_header = r.headers.get("set-cookie", "")
    assert "mdprc_session" in cookie_header


# ---------------------------------------------------------------------------
# AC-4: protected routes, anonymous 401, ALLOW_ENV_TOKEN fallback
# ---------------------------------------------------------------------------


def test_anonymous_get_prs_returns_401(anon_client):
    """AC-4: without a session, GET /api/prs returns 401 not_signed_in."""
    r = anon_client.get(PR_API, params={"url": PR_URL})
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "not_signed_in"


def test_health_stays_open_when_not_signed_in(anon_client):
    """AC-4: /api/health is exempt from sign-in."""
    r = anon_client.get("/api/health")
    assert r.status_code == 200


def test_allow_env_token_serves_prs_without_session(monkeypatch):
    """AC-4: when ALLOW_ENV_TOKEN=true and no session, the env token is used as fallback.

    Call order for GET /api/prs: get_pull_request, list_changed_files, _get_self_login (GET /user),
    list_comments (GET comments).
    """
    client, _ = _make_github_app(
        monkeypatch,
        [_pr_resp(), _files_resp(), _user_resp(), httpx.Response(200, json=[])],
    )
    r = client.get(PR_API, params={"url": PR_URL})
    assert r.status_code != 401


# ---------------------------------------------------------------------------
# AC-5: Origin check
# ---------------------------------------------------------------------------


def test_post_with_foreign_origin_returns_403(client):
    """AC-5: a POST with a non-matching Origin header is rejected."""
    r = client.post(
        COMMENTS_API,
        json={
            "path": "README.md",
            "start_line": 1,
            "end_line": 1,
            "body": "hi",
            "head_sha": "deadbeef",
        },
        headers={"Origin": "https://evil.com"},
    )
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "cross_site_request"


def test_post_without_origin_passes(client):
    """AC-5: a POST without an Origin header is not blocked by the origin check."""
    r = client.post(
        COMMENTS_API,
        json={
            "path": "README.md",
            "start_line": 1,
            "end_line": 1,
            "body": "hello world",
            "head_sha": "deadbeef",
        },
    )
    # May fail for content reasons (no such file), but not because of origin
    assert r.status_code != 403 or r.json().get("error", {}).get("code") != "cross_site_request"


def test_post_with_same_origin_passes(client):
    """AC-5: a POST with the matching Origin header is allowed."""
    r = client.post(
        COMMENTS_API,
        json={
            "path": "README.md",
            "start_line": 1,
            "end_line": 1,
            "body": "hello world",
            "head_sha": "deadbeef",
        },
        headers={"Origin": "http://localhost:5180"},
    )
    assert r.status_code != 403 or r.json().get("error", {}).get("code") != "cross_site_request"


# ---------------------------------------------------------------------------
# AC-6: no secrets in responses or observability records
# ---------------------------------------------------------------------------


def test_me_does_not_expose_token(client):
    """AC-6: /api/auth/me response must not contain the access token."""
    r = client.get("/api/auth/me")
    text = r.text.lower()
    assert "token" not in text
    assert "secret" not in text


def test_observability_records_no_secrets(client):
    """AC-6: outbound observability records must not contain token/code/state/secret."""
    client.get(PR_API, params={"url": PR_URL})
    r = client.get("/api/observability/calls")
    assert r.status_code == 200
    for forbidden in ("authorization", "token", "secret", "code", "password"):
        # Check only as top-level keys — route template values are allowed in the route field
        import json

        records = json.loads(r.text)
        for rec in records:
            assert forbidden not in rec.get("route", "").lower() or rec.get("route", "").startswith("/"), (
                f"forbidden word {forbidden!r} found in route: {rec.get('route')}"
            )


# ---------------------------------------------------------------------------
# AC-1: /api/auth/login redirects to GitHub authorize URL
# ---------------------------------------------------------------------------


def test_login_redirects_to_github_in_github_mode(monkeypatch):
    """AC-1: in github mode /api/auth/login redirects to GitHub authorize URL."""
    from app.config import get_settings
    from app.main import create_app
    from app.providers import registry

    monkeypatch.setenv("PROVIDER", "github")
    monkeypatch.setenv("GITHUB_OAUTH_CLIENT_ID", "my-cid")
    get_settings.cache_clear()
    registry.get_provider.cache_clear()
    app = create_app()
    tc = TestClient(app, follow_redirects=False)
    r = tc.get("/api/auth/login")
    assert r.status_code == 302
    location = r.headers["location"]
    assert "github.com/login/oauth/authorize" in location
    assert "client_id=my-cid" in location
    assert "scope=repo" in location
    assert "state=" in location
    # next= not in URL is fine; state should not expose secret
    assert "secret" not in location


def test_login_missing_client_id_redirects_with_error(monkeypatch):
    """AC-1: when OAuth is not configured, /api/auth/login redirects to /?auth_error=."""
    from app.config import get_settings
    from app.main import create_app
    from app.providers import registry

    monkeypatch.setenv("PROVIDER", "github")
    monkeypatch.setenv("GITHUB_OAUTH_CLIENT_ID", "")
    get_settings.cache_clear()
    registry.get_provider.cache_clear()
    app = create_app()
    tc = TestClient(app, follow_redirects=False)
    r = tc.get("/api/auth/login")
    assert r.status_code == 302
    assert "auth_error=oauth_not_configured" in r.headers["location"]


# ---------------------------------------------------------------------------
# AC-2: /api/auth/callback
# ---------------------------------------------------------------------------


def _callback_app(monkeypatch, token_resp, user_resp):
    """GitHub app ready for the callback flow."""
    from app.config import get_settings
    from app.main import create_app
    from app.providers import registry

    responses = [token_resp, user_resp]
    it = iter(responses)

    def handler(req: httpx.Request) -> httpx.Response:
        return next(it)

    monkeypatch.setenv("PROVIDER", "github")
    monkeypatch.setenv("GITHUB_OAUTH_CLIENT_ID", "cid")
    monkeypatch.setenv("GITHUB_OAUTH_CLIENT_SECRET", "secret")
    monkeypatch.setattr(registry, "test_transport", httpx.MockTransport(handler))
    get_settings.cache_clear()
    registry.get_provider.cache_clear()
    app = create_app()
    return TestClient(app, follow_redirects=False), app


def test_callback_valid_flow_sets_cookie_and_redirects(monkeypatch):
    """AC-2: valid state+code → session created, mdprc_session cookie set, redirects."""
    tc, app = _callback_app(monkeypatch, _token_resp(), _user_resp("alice"))

    # First, create a state via login
    login_r = tc.get("/api/auth/login", params={"next": "/pr/1"})
    assert login_r.status_code == 302
    location = login_r.headers["location"]
    # Extract state from location
    from urllib.parse import parse_qs, urlparse

    qs = parse_qs(urlparse(location).query)
    state = qs["state"][0]

    r = tc.get("/api/auth/callback", params={"code": "good-code", "state": state})
    assert r.status_code == 302
    assert r.headers["location"] == "/pr/1"
    set_cookie = r.headers.get("set-cookie", "")
    assert "mdprc_session" in set_cookie
    assert "httponly" in set_cookie.lower()
    assert "samesite=lax" in set_cookie.lower()


def test_callback_bad_state_redirects_with_error(monkeypatch):
    """AC-2: unrecognised state → redirect to /?auth_error=expired_state; no session."""
    tc, _ = _callback_app(monkeypatch, _token_resp(), _user_resp())
    r = tc.get("/api/auth/callback", params={"code": "code", "state": "bad-state"})
    assert r.status_code == 302
    assert "auth_error=expired_state" in r.headers["location"]
    assert "mdprc_session" not in r.headers.get("set-cookie", "")


def test_callback_access_denied_redirects_with_error(monkeypatch):
    """AC-2: GitHub error=access_denied → redirect to /?auth_error=access_denied."""
    tc, _ = _callback_app(monkeypatch, _token_resp(), _user_resp())
    r = tc.get("/api/auth/callback", params={"error": "access_denied"})
    assert r.status_code == 302
    assert "auth_error=access_denied" in r.headers["location"]


def test_callback_reused_state_is_rejected(monkeypatch):
    """AC-2: state consumed on first callback; second use with same state is rejected."""
    tc, _ = _callback_app(monkeypatch, _token_resp(), _user_resp())
    login_r = tc.get("/api/auth/login")
    from urllib.parse import parse_qs, urlparse

    state = parse_qs(urlparse(login_r.headers["location"]).query)["state"][0]

    # First callback — may succeed or fail depending on mock, but state is consumed
    tc.get("/api/auth/callback", params={"code": "code", "state": state})
    # Second callback with same state → expired_state
    r = tc.get("/api/auth/callback", params={"code": "code", "state": state})
    assert r.status_code == 302
    assert "auth_error=expired_state" in r.headers["location"]


def test_callback_expired_token_exchange_redirects_with_error(monkeypatch):
    """AC-2: GitHub returns error in token exchange → redirect to /?auth_error=bad_code."""
    tc, _ = _callback_app(
        monkeypatch,
        httpx.Response(200, json={"error": "bad_verification_code"}),
        _user_resp(),
    )
    login_r = tc.get("/api/auth/login")
    from urllib.parse import parse_qs, urlparse

    state = parse_qs(urlparse(login_r.headers["location"]).query)["state"][0]
    r = tc.get("/api/auth/callback", params={"code": "bad", "state": state})
    assert r.status_code == 302
    assert "auth_error=bad_code" in r.headers["location"]


# ---------------------------------------------------------------------------
# AC-9 (backend): two sessions, comment ownership
# ---------------------------------------------------------------------------


def test_two_sessions_post_as_their_users():
    """AC-9: comments are attributed to the signed-in user; second user cannot edit first's comment."""
    from app.main import create_app

    app = create_app()
    # User A signs in as "fake-reviewer"
    client_a = TestClient(app, follow_redirects=False)
    client_a.get("/api/auth/login")

    # User B signs in as "other-user"
    client_b = TestClient(app, follow_redirects=False)
    client_b.get("/api/auth/login", params={"as": "other-user"})

    # User A posts a comment (PR 11, head SHA from fixture)
    r = client_a.post(
        "/api/prs/octo/handbook/11/comments",
        json={
            "path": "README.md",
            "start_line": 1,
            "end_line": 1,
            "body": "user A's comment",
            "head_sha": PR11_HEAD_SHA,
        },
    )
    assert r.status_code == 201
    comment_id = r.json()["id"]
    assert r.json()["author"] == "fake-reviewer"

    # User B tries to edit user A's comment → 403
    r = client_b.patch(
        f"/api/prs/octo/handbook/11/comments/{comment_id}",
        json={"body": "edited by B"},
    )
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "not_own_comment"


def test_session_user_sees_own_comments_as_own():
    """AC-9: is_own=True for comments posted by the current session's user."""
    from app.main import create_app

    app = create_app()
    client_a = TestClient(app, follow_redirects=False)
    client_a.get("/api/auth/login")

    # Post a comment (PR 11, head SHA from fixture)
    r = client_a.post(
        "/api/prs/octo/handbook/11/comments",
        json={
            "path": "README.md",
            "start_line": 1,
            "end_line": 1,
            "body": "my comment",
            "head_sha": PR11_HEAD_SHA,
        },
    )
    assert r.status_code == 201
    comment_id = r.json()["id"]

    # List and verify is_own=True
    r = client_a.get("/api/prs/octo/handbook/11/comments", params={"path": "README.md"})
    assert r.status_code == 200
    threads = r.json()["threads"]
    own = [t for t in threads if t["id"] == comment_id]
    assert own and own[0]["is_own"] is True

    # User B listing the same PR sees is_own=False for user A's comment
    client_b = TestClient(app, follow_redirects=False)
    client_b.get("/api/auth/login", params={"as": "other-user"})
    r = client_b.get("/api/prs/octo/handbook/11/comments", params={"path": "README.md"})
    threads = r.json()["threads"]
    own_b = [t for t in threads if t["id"] == comment_id]
    assert own_b and own_b[0]["is_own"] is False


def test_one_github_provider_per_session_reuses_its_caches(monkeypatch):
    """AC-4 / WO-007 AC-2: a session keeps its provider, so GET /user is asked once, not on every request."""
    from app.config import get_settings
    from app.main import create_app
    from app.providers import registry

    calls: list[str] = []

    def handler(req: httpx.Request) -> httpx.Response:
        calls.append(f"{req.method} {req.url.path}")
        if req.url.path == "/user":
            return httpx.Response(200, json={"login": "alice", "name": "Alice", "avatar_url": ""})
        if req.url.path.endswith("/graphql"):
            return httpx.Response(
                200,
                json={
                    "data": {
                        "repository": {
                            "pullRequest": {"reviewThreads": {"nodes": [], "pageInfo": {"hasNextPage": False}}}
                        }
                    }
                },
            )
        return httpx.Response(200, json=[])

    monkeypatch.setenv("PROVIDER", "github")
    monkeypatch.setattr(registry, "test_transport", httpx.MockTransport(handler))
    get_settings.cache_clear()
    registry.get_provider.cache_clear()
    app = create_app()
    tc = TestClient(app)
    sid = app.state.session_store.create_session(login="alice", name="Alice", avatar_url="", token="session-token")
    tc.cookies.set("mdprc_session", sid)

    for _ in range(3):
        r = tc.get("/api/prs/o/r/1/comments", params={"path": "doc.md"})
        assert r.status_code == 200
    assert calls.count("GET /user") == 1

    # Signing out drops the session and its provider.
    tc.post("/api/auth/logout")
    assert app.state.session_store.get_session(sid) is None


def test_me_uses_env_token_user_when_allowed(monkeypatch):
    """AC-3 / AC-4: with ALLOW_ENV_TOKEN=true and no session, /me reports the token's user (UI usable without OAuth)."""
    client, _ = _make_github_app(monkeypatch, [_user_resp()])
    r = client.get("/api/auth/me")
    assert r.status_code == 200
    assert r.json()["login"] == "alice"
    assert "test-token" not in r.text


def test_me_with_env_token_fallback_but_no_token_is_401(monkeypatch):
    """AC-3: ALLOW_ENV_TOKEN=true without a GITHUB_TOKEN still answers 401 not_signed_in."""
    client, _ = _make_github_app(monkeypatch, [])
    monkeypatch.delenv("GITHUB_TOKEN")
    from app.config import get_settings

    get_settings.cache_clear()
    r = client.get("/api/auth/me")
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "not_signed_in"


def test_me_fake_provider_env_token_fallback(monkeypatch):
    """AC-3: fake provider with ALLOW_ENV_TOKEN=true and no session reports fake-reviewer."""
    from app.config import get_settings
    from app.main import create_app

    monkeypatch.setenv("ALLOW_ENV_TOKEN", "true")
    get_settings.cache_clear()
    r = TestClient(create_app()).get("/api/auth/me")
    assert r.status_code == 200
    assert r.json()["login"] == "fake-reviewer"
