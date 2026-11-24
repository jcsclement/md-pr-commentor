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
    CommentReply,
    CommentThread,
    ProviderError,
    PullRequest,
    PullRequestRef,
    ReviewComment,
    ThreadStatus,
)

_PR_URL = re.compile(r"^https?://github\.com/([\w.-]+)/([\w.-]+)/pull/(\d+)(?:[/?#].*)?$")

_ROUTE_PR = "/repos/{owner}/{repo}/pulls/{number}"
_ROUTE_GRAPHQL = "ReviewThreadStatus"  # operation name used as the observability route for GraphQL

_REVIEW_THREAD_STATUS_QUERY = """
query ReviewThreadStatus($owner: String!, $repo: String!, $number: Int!, $after: String) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $number) {
      reviewThreads(first: 100, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes {
          isResolved
          isOutdated
          path
          comments(first: 100) {
            totalCount
            nodes { databaseId createdAt updatedAt }
          }
        }
      }
    }
  }
}
"""
_ROUTE_FILES = "/repos/{owner}/{repo}/pulls/{number}/files"
_ROUTE_CONTENTS = "/repos/{owner}/{repo}/contents/{path}"
_ROUTE_COMMENTS = "/repos/{owner}/{repo}/pulls/{number}/comments"
_ROUTE_USER = "/user"
_ROUTE_REPLY = "/repos/{owner}/{repo}/pulls/{number}/comments/{comment_id}/replies"
_ROUTE_COMMENT = "/repos/{owner}/{repo}/pulls/comments/{comment_id}"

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

    def list_comments(self, ref: PullRequestRef) -> list[CommentThread]:
        self_login = self._get_self_login()
        path_params = {"owner": ref.owner, "repo": ref.repo, "number": ref.number}
        flat: list[dict] = []
        page = 1
        while True:
            try:
                resp = self._request("GET", _ROUTE_COMMENTS, path_params, params={"per_page": 100, "page": page})
            except httpx.RequestError as exc:
                raise ProviderError(
                    502, "github_unreachable", f"Could not reach GitHub: {type(exc).__name__}."
                ) from exc
            self._raise_for_status(resp)
            page_data = resp.json()
            if not page_data:
                break
            flat.extend(page_data)
            # Remember who wrote each comment, so edit/delete can refuse others' comments without a call (WO-007).
            self._authors.update({c["id"]: (c.get("user") or {}).get("login", "") for c in page_data})
            if len(page_data) < 100:
                break
            page += 1
        return _build_threads(flat, self_login)

    def list_thread_status(self, ref: PullRequestRef) -> list[ThreadStatus]:
        statuses: list[ThreadStatus] = []
        after: str | None = None
        while True:
            variables: dict = {
                "owner": ref.owner,
                "repo": ref.repo,
                "number": ref.number,
                "after": after,
            }
            data = self._graphql_query(_REVIEW_THREAD_STATUS_QUERY, variables)
            review_threads = (data.get("repository") or {}).get("pullRequest") or {}
            review_threads = (review_threads.get("reviewThreads")) or {}
            nodes = review_threads.get("nodes") or []
            page_info = review_threads.get("pageInfo") or {}
            for node in nodes:
                comments = node.get("comments") or {}
                comment_nodes = comments.get("nodes") or []
                total = comments.get("totalCount", 0)
                if not comment_nodes:
                    continue
                root = comment_nodes[0]
                last = comment_nodes[-1]
                statuses.append(
                    ThreadStatus(
                        root_comment_id=root["databaseId"],
                        path=node.get("path", ""),
                        resolved=bool(node.get("isResolved")),
                        outdated=bool(node.get("isOutdated")),
                        replies=max(0, total - 1),
                        last_activity=last.get("updatedAt"),
                    )
                )
            if not page_info.get("hasNextPage"):
                break
            after = page_info.get("endCursor")
        return statuses

    def _graphql_query(self, query: str, variables: dict) -> dict:
        """POST a GraphQL query; records each call with the operation name as route."""
        if not self._token:
            raise ProviderError(503, "token_missing", "GITHUB_TOKEN is not set in backend/.env.")
        with record_call(self.name, "POST", _ROUTE_GRAPHQL) as rec:
            try:
                with httpx.Client(timeout=20, transport=self._transport) as client:
                    resp = client.post(
                        self._api_url + "/graphql",
                        json={"query": query, "variables": variables},
                        headers={
                            "Authorization": f"Bearer {self._token}",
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
            self._raise_for_status(resp)
        body = resp.json()
        if body.get("errors"):
            err = body["errors"][0]
            raise ProviderError(502, "graphql_error", f"GraphQL error: {err.get('message', 'unknown')}")
        return body.get("data") or {}

    @property
    def _authors(self) -> dict[int, str]:
        if "_author_cache" not in self.__dict__:
            self.__dict__["_author_cache"] = {}
        return self.__dict__["_author_cache"]

    def current_login(self) -> str:
        return self._get_self_login()

    def is_own_comment(self, ref: PullRequestRef, comment_id: int) -> bool:
        login = self._get_self_login()
        if comment_id not in self._authors:
            params = {"owner": ref.owner, "repo": ref.repo, "comment_id": comment_id}
            resp = self._call("GET", _ROUTE_COMMENT, params)
            if resp.status_code == 404:
                raise ProviderError(404, "comment_not_found", "That comment no longer exists on GitHub.")
            self._raise_for_status(resp)
            self._authors[comment_id] = (resp.json().get("user") or {}).get("login", "")
        return self._authors[comment_id] == login

    def reply(self, ref: PullRequestRef, comment_id: int, body: str) -> CommentReply:
        params = {"owner": ref.owner, "repo": ref.repo, "number": ref.number, "comment_id": comment_id}
        resp = self._call("POST", _ROUTE_REPLY, params, json={"body": body})
        self._comment_errors(resp, ok=201)
        return self._as_reply(resp.json())

    def update_comment(self, ref: PullRequestRef, comment_id: int, body: str) -> CommentReply:
        params = {"owner": ref.owner, "repo": ref.repo, "comment_id": comment_id}
        resp = self._call("PATCH", _ROUTE_COMMENT, params, json={"body": body})
        self._comment_errors(resp, ok=200)
        return self._as_reply(resp.json())

    def delete_comment(self, ref: PullRequestRef, comment_id: int) -> None:
        params = {"owner": ref.owner, "repo": ref.repo, "comment_id": comment_id}
        resp = self._call("DELETE", _ROUTE_COMMENT, params)
        self._comment_errors(resp, ok=204)
        self._authors.pop(comment_id, None)

    def _call(self, method: str, route: str, params: dict[str, object], **kwargs) -> httpx.Response:
        try:
            return self._request(method, route, params, **kwargs)
        except httpx.RequestError as exc:
            raise ProviderError(502, "github_unreachable", f"Could not reach GitHub: {type(exc).__name__}.") from exc

    def _comment_errors(self, resp: httpx.Response, ok: int) -> None:
        if resp.status_code == ok:
            return
        if resp.status_code == 404:
            raise ProviderError(404, "comment_not_found", "That comment no longer exists on GitHub.")
        if resp.status_code == 422:
            message = resp.json().get("message", "Validation failed") if resp.content else "Validation failed"
            raise ProviderError(422, "github_rejected", f"GitHub rejected the change: {message}")
        self._raise_for_status(resp)

    def _as_reply(self, data: dict) -> CommentReply:
        user = data.get("user") or {}
        login = user.get("login", "")
        self._authors[data["id"]] = login
        return CommentReply(
            id=data["id"],
            author=login,
            author_avatar_url=user.get("avatar_url", ""),
            body=data.get("body", ""),
            created_at=data.get("created_at", ""),
            updated_at=data.get("updated_at", ""),
            html_url=data.get("html_url", ""),
            is_own=login == self._get_self_login(),
        )

    def _get_self_login(self) -> str:
        if not hasattr(self, "_self_login"):
            try:
                resp = self._request("GET", _ROUTE_USER, {})
            except httpx.RequestError as exc:
                raise ProviderError(
                    502, "github_unreachable", f"Could not reach GitHub: {type(exc).__name__}."
                ) from exc
            self._raise_for_status(resp)
            self._self_login: str = resp.json()["login"]
        return self._self_login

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


def _build_threads(flat: list[dict], self_login: str) -> list[CommentThread]:
    """Build a list of CommentThread from the flat GitHub comment list (two-pass: roots, then replies)."""
    roots: dict[int, CommentThread] = {}
    for c in flat:
        if c.get("in_reply_to_id") is not None:
            continue
        line = c.get("line")
        original_line = c.get("original_line")
        # GitHub marks a comment outdated when its diff position is gone (position is None).
        outdated = c.get("position") is None and c.get("original_position") is not None
        user = c.get("user") or {}
        roots[c["id"]] = CommentThread(
            id=c["id"],
            path=c.get("path", ""),
            subject_type=c.get("subject_type") or ("line" if line is not None else "file"),
            start_line=c.get("start_line"),
            line=line,
            original_line=original_line,
            outdated=outdated,
            author=user.get("login", ""),
            author_avatar_url=user.get("avatar_url", ""),
            body=c.get("body", ""),
            created_at=c.get("created_at", ""),
            updated_at=c.get("updated_at", ""),
            html_url=c.get("html_url", ""),
            is_own=user.get("login", "") == self_login,
            replies=[],
        )
    for c in flat:
        reply_to = c.get("in_reply_to_id")
        if reply_to is None:
            continue
        parent = roots.get(reply_to)
        if parent is None:
            continue
        user = c.get("user") or {}
        parent.replies.append(
            CommentReply(
                id=c["id"],
                author=user.get("login", ""),
                author_avatar_url=user.get("avatar_url", ""),
                body=c.get("body", ""),
                created_at=c.get("created_at", ""),
                updated_at=c.get("updated_at", ""),
                html_url=c.get("html_url", ""),
                is_own=user.get("login", "") == self_login,
            )
        )
    return list(roots.values())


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
