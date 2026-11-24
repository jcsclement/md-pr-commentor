"""Unit tests for OAuthClient using MockTransport (no network).

AC-1: authorize URL contains client_id, redirect_uri, scope=repo, state.
AC-2: exchange_code payload, error mapping; get_user parses login/name/avatar_url.
"""

from __future__ import annotations

import httpx
import pytest

from app.auth.oauth_client import OAuthClient, get_authorize_url

# ---------------------------------------------------------------------------
# get_authorize_url — AC-1
# ---------------------------------------------------------------------------


def test_authorize_url_contains_required_params():
    """AC-1: authorize URL has client_id, redirect_uri, scope=repo, state."""
    url = get_authorize_url("my-cid", "my-state", "http://localhost:5180/api/auth/callback")
    assert "client_id=my-cid" in url
    assert "redirect_uri=" in url
    assert "scope=repo" in url
    assert "state=my-state" in url
    assert url.startswith("https://github.com/login/oauth/authorize")


def test_authorize_url_does_not_contain_secret():
    """AC-6: client secret must never appear in the authorize URL."""
    url = get_authorize_url("cid", "st", "http://localhost/callback")
    assert "secret" not in url.lower()


# ---------------------------------------------------------------------------
# OAuthClient.exchange_code — AC-2
# ---------------------------------------------------------------------------


def _make_client(responses: list) -> OAuthClient:
    it = iter(responses)

    def handler(request: httpx.Request) -> httpx.Response:
        return next(it)

    return OAuthClient("cid", "secret", transport=httpx.MockTransport(handler))


def test_exchange_code_returns_token():
    """AC-2: successful exchange returns the access token."""
    client = _make_client([httpx.Response(200, json={"access_token": "ghs_abc123"})])
    token = client.exchange_code("good-code", "http://localhost/cb")
    assert token == "ghs_abc123"


def test_exchange_code_bad_verification_code_raises_bad_code():
    """AC-2: GitHub error 'bad_verification_code' maps to ProviderError 'bad_code'."""
    from app.providers import ProviderError

    client = _make_client([httpx.Response(200, json={"error": "bad_verification_code"})])
    with pytest.raises(ProviderError) as exc_info:
        client.exchange_code("bad-code", "http://localhost/cb")
    assert exc_info.value.code == "bad_code"


def test_exchange_code_other_error_raises_oauth_error():
    """AC-2: any other GitHub OAuth error maps to ProviderError 'oauth_error'."""
    from app.providers import ProviderError

    client = _make_client([httpx.Response(200, json={"error": "redirect_uri_mismatch"})])
    with pytest.raises(ProviderError) as exc_info:
        client.exchange_code("code", "http://localhost/cb")
    assert exc_info.value.code == "oauth_error"


def test_exchange_code_non_200_raises_exchange_failed():
    """AC-2: non-200 from GitHub token endpoint raises ProviderError 'oauth_exchange_failed'."""
    from app.providers import ProviderError

    client = _make_client([httpx.Response(500)])
    with pytest.raises(ProviderError) as exc_info:
        client.exchange_code("code", "http://localhost/cb")
    assert exc_info.value.code == "oauth_exchange_failed"


def test_exchange_code_missing_token_raises_no_token():
    """AC-2: 200 response without access_token raises ProviderError 'oauth_no_token'."""
    from app.providers import ProviderError

    client = _make_client([httpx.Response(200, json={"token_type": "bearer"})])
    with pytest.raises(ProviderError) as exc_info:
        client.exchange_code("code", "http://localhost/cb")
    assert exc_info.value.code == "oauth_no_token"


def test_exchange_code_records_call():
    """AC-6: the exchange call is recorded; payload never recorded as a field."""
    from app.observability import reset_recorder

    recorder = reset_recorder()
    client = _make_client([httpx.Response(200, json={"access_token": "tok"})])
    client.exchange_code("code", "http://localhost/cb")
    records = recorder.recent(kind="outbound")
    assert any(r.route == "TokenExchange" for r in records)
    # Verify no token/code/secret in the record
    for r in records:
        import dataclasses

        d = dataclasses.asdict(r)
        for key in ("token", "code", "secret", "authorization"):
            assert key not in d, f"forbidden key {key!r} in observability record"


# ---------------------------------------------------------------------------
# OAuthClient.get_user — AC-2
# ---------------------------------------------------------------------------


def test_get_user_returns_login_name_avatar():
    """AC-2: get_user parses and returns login, name, avatar_url."""
    client = _make_client(
        [
            httpx.Response(
                200,
                json={"login": "alice", "name": "Alice Smith", "avatar_url": "https://example.com/a.png"},
            )
        ]
    )
    user = client.get_user("token")
    assert user["login"] == "alice"
    assert user["name"] == "Alice Smith"
    assert user["avatar_url"] == "https://example.com/a.png"


def test_get_user_falls_back_to_login_when_name_null():
    """AC-2: when GitHub name is null, login is used as the display name."""
    client = _make_client([httpx.Response(200, json={"login": "bob", "name": None, "avatar_url": ""})])
    user = client.get_user("token")
    assert user["name"] == "bob"


def test_get_user_non_200_raises_user_fetch_failed():
    """AC-2: a non-200 from /user raises ProviderError 'user_fetch_failed'."""
    from app.providers import ProviderError

    client = _make_client([httpx.Response(401)])
    with pytest.raises(ProviderError) as exc_info:
        client.get_user("bad-token")
    assert exc_info.value.code == "user_fetch_failed"
