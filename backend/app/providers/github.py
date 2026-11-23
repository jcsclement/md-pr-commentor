"""GitHub.com provider. Every HTTP call goes through ``_request`` so it is recorded (AGENTS.md rule 1)."""

from __future__ import annotations

import re
from urllib.parse import quote

import httpx

from app.observability import record_call

from .base import (
    ChangedFile,
    CodeHostProvider,
    CommentAnchor,
    ProviderError,
    PullRequest,
    PullRequestRef,
    ReviewComment,
)

_PR_URL = re.compile(r"^https?://github\.com/([\w.-]+)/([\w.-]+)/pull/(\d+)(?:[/?#].*)?$")

_ROUTE_PR = "/repos/{owner}/{repo}/pulls/{number}"
_ROUTE_FILES = "/repos/{owner}/{repo}/pulls/{number}/files"
_ROUTE_CONTENTS = "/repos/{owner}/{repo}/contents/{path}"
_ROUTE_COMMENTS = "/repos/{owner}/{repo}/pulls/{number}/comments"

_FILE_SIZE_LIMIT = 1_048_576  # 1 MB


class GitHubProvider(CodeHostProvider):
    name = "github"

    def __init__(
        self, token: str, api_url: str = "https://api.github.com", transport: httpx.BaseTransport | None = None
    ) -> None:
        self._token = token
        self._api_url = api_url.rstrip("/")
        self._transport = transport  # tests inject httpx.MockTransport; None = real network

    @property
    def configured(self) -> bool:
        return bool(self._token)

    def parse_url(self, url: str) -> PullRequestRef:
        m = _PR_URL.match(url.strip())
        if not m:
            raise ProviderError(
                422, "invalid_pr_url", "Not a GitHub pull request link (https://github.com/owner/repo/pull/123)."
            )
        return PullRequestRef(m.group(1), m.group(2), int(m.group(3)))

    def get_pull_request(self, ref: PullRequestRef) -> PullRequest:
        path_params = {"owner": ref.owner, "repo": ref.repo, "number": ref.number}
        try:
            resp = self._request("GET", _ROUTE_PR, path_params)
        except httpx.RequestError as exc:
            raise ProviderError(502, "github_unreachable", f"Could not reach GitHub: {type(exc).__name__}.") from exc
        self._raise_for_status(resp)
        data = resp.json()
        state = "merged" if data.get("merged") else data["state"]
        return PullRequest(
            number=data["number"],
            title=data["title"],
            state=state,
            author=data["user"]["login"],
            base_sha=data["base"]["sha"],
            head_sha=data["head"]["sha"],
            html_url=data["html_url"],
        )

    def list_changed_files(self, ref: PullRequestRef) -> tuple[list[ChangedFile], bool]:
        path_params = {"owner": ref.owner, "repo": ref.repo, "number": ref.number}
        files: list[ChangedFile] = []
        page = 1
        while True:
            try:
                resp = self._request("GET", _ROUTE_FILES, path_params, params={"per_page": 100, "page": page})
            except httpx.RequestError as exc:
                raise ProviderError(
                    502, "github_unreachable", f"Could not reach GitHub: {type(exc).__name__}."
                ) from exc
            self._raise_for_status(resp)
            page_files = resp.json()
            if not page_files:
                break
            for f in page_files:
                files.append(
                    ChangedFile(
                        path=f["filename"],
                        previous_path=f.get("previous_filename"),
                        status=f["status"],
                        additions=f["additions"],
                        deletions=f["deletions"],
                        patch=f.get("patch"),
                    )
                )
            if len(page_files) < 100:
                break
            if len(files) >= 3000:
                return files[:3000], True
            page += 1
        return files, len(files) >= 3000

    def get_file(self, ref: PullRequestRef, path: str, sha: str) -> str:
        path_params = {"owner": ref.owner, "repo": ref.repo, "path": path}
        try:
            resp = self._request(
                "GET",
                _ROUTE_CONTENTS,
                path_params,
                extra_headers={"Accept": "application/vnd.github.raw+json"},
                params={"ref": sha},
            )
        except httpx.RequestError as exc:
            raise ProviderError(502, "github_unreachable", f"Could not reach GitHub: {type(exc).__name__}.") from exc
        if resp.status_code == 404:
            raise ProviderError(404, "file_not_found", f"File '{path}' not found at the given commit.")
        self._raise_for_status(resp)
        if len(resp.content) > _FILE_SIZE_LIMIT:
            raise ProviderError(413, "file_too_large", "File exceeds the 1 MB limit and cannot be rendered.")
        return resp.text

    def get_raw(self, ref: PullRequestRef, path: str, sha: str) -> bytes:
        path_params = {"owner": ref.owner, "repo": ref.repo, "path": quote(path, safe="/")}
        try:
            resp = self._request(
                "GET",
                _ROUTE_CONTENTS,
                path_params,
                extra_headers={"Accept": "application/vnd.github.raw+json"},
                params={"ref": sha},
            )
        except httpx.RequestError as exc:
            raise ProviderError(502, "github_unreachable", f"Could not reach GitHub: {type(exc).__name__}.") from exc
        if resp.status_code == 404:
            raise ProviderError(404, "file_not_found", f"File '{path}' not found at the given commit.")
        self._raise_for_status(resp)
        return resp.content

    def create_comment(
        self, ref: PullRequestRef, path: str, head_sha: str, anchor: CommentAnchor, body: str
    ) -> ReviewComment:
        payload: dict[str, object] = {"body": body, "commit_id": head_sha, "path": path}
        if anchor.kind == "file":
            payload["subject_type"] = "file"
        else:
            payload["line"] = anchor.line
            payload["side"] = "RIGHT"
            if anchor.start_line is not None and anchor.start_line != anchor.line:
                payload["start_line"] = anchor.start_line
                payload["start_side"] = "RIGHT"
        path_params = {"owner": ref.owner, "repo": ref.repo, "number": ref.number}
        try:
            resp = self._request("POST", _ROUTE_COMMENTS, path_params, json=payload)
        except httpx.RequestError as exc:
            raise ProviderError(502, "github_unreachable", f"Could not reach GitHub: {type(exc).__name__}.") from exc
        if resp.status_code == 422:
            message = resp.json().get("message", "Validation failed") if resp.content else "Validation failed"
            details = (
                "; ".join(
                    str(e.get("message") or e.get("code"))
                    for e in (resp.json().get("errors") or [])
                    if isinstance(e, dict)
                )
                if resp.content
                else ""
            )
            raise ProviderError(
                422, "github_rejected", f"GitHub rejected the comment: {message}" + (f" ({details})" if details else "")
            )
        if resp.status_code != 201:
            self._raise_for_status(resp)
        return _review_comment(resp.json())

    def _raise_for_status(self, resp: httpx.Response) -> None:
        if resp.status_code == 200:
            return
        if resp.status_code == 401:
            raise ProviderError(
                502, "github_auth_failed", "GitHub returned 401 Unauthorized — check your GITHUB_TOKEN."
            )
        if resp.status_code == 403:
            remaining = resp.headers.get("x-ratelimit-remaining", "1")
            if remaining == "0":
                reset = resp.headers.get("x-ratelimit-reset", "unknown")
                raise ProviderError(429, "rate_limited", f"GitHub rate limit exceeded; resets at {reset}.")
            needed = resp.headers.get("x-accepted-github-permissions", "")
            if needed:
                names = ", ".join(_PERMISSION_NAMES.get(p.split("=")[0].strip(), p) for p in needed.split(";"))
                raise ProviderError(
                    502, "github_permission_missing", f"Your GitHub token is missing a permission this needs: {names}."
                )
            raise ProviderError(502, "github_auth_failed", "GitHub returned 403 — the token may lack permissions.")
        if resp.status_code == 404:
            raise ProviderError(404, "pr_not_found", "Pull request not found or the token can't see it.")
        raise ProviderError(502, "github_unreachable", f"Unexpected GitHub response: {resp.status_code}.")

    def _request(
        self,
        method: str,
        route: str,
        path_params: dict[str, object],
        extra_headers: dict | None = None,
        **kwargs,
    ) -> httpx.Response:
        """Call the GitHub REST API. ``route`` is the template recorded by observability; it is filled in here."""
        if not self._token:
            raise ProviderError(503, "token_missing", "GITHUB_TOKEN is not set in backend/.env.")
        url = self._api_url + route.format(**path_params)
        headers = {
            "Authorization": f"Bearer {self._token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        }
        if extra_headers:
            headers.update(extra_headers)
        with record_call(self.name, method, route) as rec:
            with httpx.Client(timeout=20, transport=self._transport) as client:
                resp = client.request(method, url, headers=headers, **kwargs)
            rec.status = resp.status_code
            remaining = resp.headers.get("x-ratelimit-remaining")
            rec.rate_limit_remaining = int(remaining) if remaining and remaining.isdigit() else None
        return resp


_PERMISSION_NAMES = {
    "contents": "Contents (Read-only)",
    "pull_requests": "Pull requests (Read and write to comment)",
    "metadata": "Metadata (Read-only)",
}


def _review_comment(data: dict) -> ReviewComment:
    return ReviewComment(
        id=data["id"],
        author=(data.get("user") or {}).get("login", ""),
        body=data.get("body", ""),
        created_at=data.get("created_at", ""),
        html_url=data.get("html_url", ""),
        path=data.get("path", ""),
        start_line=data.get("start_line"),
        line=data.get("line"),
        subject_type=data.get("subject_type") or ("line" if data.get("line") else "file"),
    )
