"""GitHub OAuth web flow: authorize URL, code exchange, GET /user. All calls recorded (WO-010)."""

from __future__ import annotations

from urllib.parse import urlencode

import httpx

from app.observability import record_call
from app.providers import ProviderError

_GITHUB_AUTHORIZE = "https://github.com/login/oauth/authorize"
_GITHUB_TOKEN_URL = "https://github.com/login/oauth/access_token"
_ROUTE_TOKEN_EXCHANGE = "TokenExchange"
_ROUTE_USER = "/user"


def get_authorize_url(client_id: str, state: str, redirect_uri: str) -> str:
    params = urlencode({"client_id": client_id, "redirect_uri": redirect_uri, "scope": "repo", "state": state})
    return f"{_GITHUB_AUTHORIZE}?{params}"


class OAuthClient:
    """Exchanges GitHub OAuth codes and fetches user info; never logs code/state/secret/token."""

    def __init__(
        self,
        client_id: str,
        client_secret: str,
        api_url: str = "https://api.github.com",
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self._client_id = client_id
        self._client_secret = client_secret
        self._api_url = api_url.rstrip("/")
        self._transport = transport

    def exchange_code(self, code: str, redirect_uri: str) -> str:
        """POST to GitHub to exchange an authorization code for an access token."""
        with record_call("github", "POST", _ROUTE_TOKEN_EXCHANGE) as rec:
            try:
                with httpx.Client(timeout=15, transport=self._transport) as client:
                    resp = client.post(
                        _GITHUB_TOKEN_URL,
                        json={
                            "client_id": self._client_id,
                            "client_secret": self._client_secret,
                            "code": code,
                            "redirect_uri": redirect_uri,
                        },
                        headers={"Accept": "application/json"},
                    )
            except httpx.RequestError as exc:
                raise ProviderError(
                    502, "github_unreachable", f"Could not reach GitHub: {type(exc).__name__}."
                ) from exc
            rec.status = resp.status_code

        if resp.status_code != 200:
            raise ProviderError(502, "oauth_exchange_failed", "GitHub token exchange failed.")

        data = resp.json()
        if "error" in data:
            gh_error = data["error"]
            if gh_error == "bad_verification_code":
                raise ProviderError(400, "bad_code", "The authorization code has expired or is invalid.")
            raise ProviderError(400, "oauth_error", f"GitHub OAuth error: {gh_error}")

        token = data.get("access_token", "")
        if not token:
            raise ProviderError(502, "oauth_no_token", "GitHub did not return an access token.")
        return token

    def get_user(self, token: str) -> dict:
        """GET /user with the token; returns {login, name, avatar_url}. Never records the token."""
        with record_call("github", "GET", _ROUTE_USER) as rec:
            try:
                with httpx.Client(timeout=15, transport=self._transport) as client:
                    resp = client.get(
                        self._api_url + "/user",
                        headers={
                            "Authorization": f"Bearer {token}",
                            "Accept": "application/vnd.github+json",
                            "X-GitHub-Api-Version": "2022-11-28",
                        },
                    )
            except httpx.RequestError as exc:
                raise ProviderError(
                    502, "github_unreachable", f"Could not reach GitHub: {type(exc).__name__}."
                ) from exc
            rec.status = resp.status_code
            remaining = resp.headers.get("x-ratelimit-remaining")
            rec.rate_limit_remaining = int(remaining) if remaining and remaining.isdigit() else None

        if resp.status_code != 200:
            raise ProviderError(502, "user_fetch_failed", "Failed to fetch user info from GitHub.")

        data = resp.json()
        return {
            "login": data.get("login", ""),
            "name": data.get("name") or data.get("login", ""),
            "avatar_url": data.get("avatar_url", ""),
        }
