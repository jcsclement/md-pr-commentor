"""GitHub.com provider. Every HTTP call goes through ``_request`` so it is recorded (AGENTS.md rule 1)."""

from __future__ import annotations

import re

import httpx

from app.observability import record_call

from .base import CodeHostProvider, ProviderError, PullRequestRef

_PR_URL = re.compile(r"^https?://github\.com/([\w.-]+)/([\w.-]+)/pull/(\d+)(?:[/?#].*)?$")


class GitHubProvider(CodeHostProvider):
    name = "github"

    def __init__(self, token: str, api_url: str = "https://api.github.com") -> None:
        self._token = token
        self._api_url = api_url.rstrip("/")

    @property
    def configured(self) -> bool:
        return bool(self._token)

    def parse_url(self, url: str) -> PullRequestRef:
        m = _PR_URL.match(url.strip())
        if not m:
            raise ProviderError(422, "invalid_pr_url", "Not a GitHub pull request link (https://github.com/owner/repo/pull/123).")
        return PullRequestRef(m.group(1), m.group(2), int(m.group(3)))

    def _request(self, method: str, route: str, path_params: dict[str, object], **kwargs) -> httpx.Response:
        """Call the GitHub REST API. ``route`` is the template recorded by observability; it is filled in here."""
        if not self._token:
            raise ProviderError(503, "token_missing", "GITHUB_TOKEN is not set in backend/.env.")
        url = self._api_url + route.format(**path_params)
        headers = {
            "Authorization": f"Bearer {self._token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        }
        with record_call(self.name, method, route) as rec:
            with httpx.Client(timeout=20) as client:
                resp = client.request(method, url, headers=headers, **kwargs)
            rec.status = resp.status_code
            remaining = resp.headers.get("x-ratelimit-remaining")
            rec.rate_limit_remaining = int(remaining) if remaining and remaining.isdigit() else None
        return resp
