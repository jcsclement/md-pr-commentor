"""Fake provider: sample pull requests from fixtures, no network. Used by every test and the e2e suite.

Fixtures live in ``app/providers/fixtures/``; WO-002 onwards add sample PRs, files and comments there. Calls are
recorded through observability exactly like the real provider's, so observability tests run against it.
"""

from __future__ import annotations

import json
from pathlib import Path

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
from .github import GitHubProvider, _build_threads  # parse_url reuse only

_FIXTURES_DIR = Path(__file__).parent / "fixtures"

# Maps (owner, repo, number) → (pr_fixture_file, files_fixture_file)
_PR_FIXTURES: dict[tuple[str, str, int], tuple[str, str]] = {
    ("octo", "handbook", 7): ("pr_7.json", "pr_7_files.json"),
    ("octo", "handbook", 8): ("pr_8.json", "pr_8_files.json"),
    ("octo", "handbook", 9): ("pr_9.json", "pr_9_files.json"),
    ("octo", "handbook", 10): ("pr_10.json", "pr_10_files.json"),
    # PR 11: PR 7's files with no existing comments — e2e specs that POST comments use it, so they never change
    # the fixture threads other specs count on PR 7 (the fake keeps posted comments for the life of the process).
    ("octo", "handbook", 11): ("pr_11.json", "pr_7_files.json"),
    # PR 12: PR 7's files with threads by the token's user and others, for reply / edit / delete (WO-007).
    ("octo", "handbook", 12): ("pr_12.json", "pr_7_files.json"),
    # PR 13: PR 7's files with unmarked quote threads for WO-009 AC-8 fallback testing.
    ("octo", "handbook", 13): ("pr_13.json", "pr_7_files.json"),
    # PR 14: clean PR for WO-009 e2e word-range comment tests (AC-5..AC-9).
    ("octo", "handbook", 14): ("pr_14.json", "pr_7_files.json"),
    # PR 15: auth flow e2e fixture (WO-010 AC-7, AC-8): sign-in / return to PR / sign-out.
    ("octo", "handbook", 15): ("pr_15.json", "pr_7_files.json"),
    # PR 16: second-user edit guard e2e fixture (WO-010 AC-9): comment by fake-reviewer.
    ("octo", "handbook", 16): ("pr_16.json", "pr_7_files.json"),
    # PR 17: docs/diagrams.md with mermaid diagrams and threads on a node, a message and a whole diagram (WO-011).
    ("octo", "handbook", 17): ("pr_17.json", "pr_17_files.json"),
    # PR 18: PR 17's file without threads — e2e specs that post on diagrams use it (WO-011).
    ("octo", "handbook", 18): ("pr_18.json", "pr_17_files.json"),
}

# Maps (owner, repo, number) → file-content fixture (path → text) or None
_FILE_CONTENT_FIXTURES: dict[tuple[str, str, int], str | None] = {
    ("octo", "handbook", 7): "pr_7_file_content.json",
    ("octo", "handbook", 8): None,
    ("octo", "handbook", 9): "pr_9_file_content.json",
    ("octo", "handbook", 10): "pr_10_file_content.json",
    ("octo", "handbook", 11): "pr_7_file_content.json",
    ("octo", "handbook", 12): "pr_7_file_content.json",
    ("octo", "handbook", 13): "pr_13_file_content.json",
    ("octo", "handbook", 14): "pr_7_file_content.json",
    ("octo", "handbook", 15): "pr_7_file_content.json",
    ("octo", "handbook", 16): "pr_7_file_content.json",
    ("octo", "handbook", 17): "pr_17_file_content.json",
    ("octo", "handbook", 18): "pr_17_file_content.json",
}

# Maps (owner, repo, number) → flat comments fixture or None (None = no existing comments)
_COMMENT_FIXTURES: dict[tuple[str, str, int], str | None] = {
    ("octo", "handbook", 7): "pr_7_comments.json",
    ("octo", "handbook", 8): None,
    ("octo", "handbook", 9): None,
    ("octo", "handbook", 10): "pr_10_comments.json",
    ("octo", "handbook", 11): None,
    ("octo", "handbook", 12): "pr_12_comments.json",
    ("octo", "handbook", 13): "pr_13_comments.json",
    ("octo", "handbook", 14): None,
    ("octo", "handbook", 15): None,
    ("octo", "handbook", 16): "pr_16_comments.json",
    ("octo", "handbook", 17): "pr_17_comments.json",
    ("octo", "handbook", 18): None,
}

# Maps (owner, repo, number) → thread status fixture or None (None = no status data)
_THREAD_STATUS_FIXTURES: dict[tuple[str, str, int], str | None] = {
    ("octo", "handbook", 7): "pr_7_thread_status.json",
    ("octo", "handbook", 8): None,
    ("octo", "handbook", 9): None,
    ("octo", "handbook", 10): "pr_10_thread_status.json",
    ("octo", "handbook", 11): None,
    ("octo", "handbook", 12): None,
    ("octo", "handbook", 13): None,
    ("octo", "handbook", 14): None,
    ("octo", "handbook", 15): None,
    ("octo", "handbook", 16): None,
    ("octo", "handbook", 17): None,
    ("octo", "handbook", 18): None,
}

_ROUTE_PR = "/repos/{owner}/{repo}/pulls/{number}"
_ROUTE_FILES = "/repos/{owner}/{repo}/pulls/{number}/files"
_ROUTE_CONTENTS = "/repos/{owner}/{repo}/contents/{path}"
_ROUTE_COMMENTS = "/repos/{owner}/{repo}/pulls/{number}/comments"
_ROUTE_REPLY = "/repos/{owner}/{repo}/pulls/{number}/comments/{comment_id}/replies"
_ROUTE_COMMENT = "/repos/{owner}/{repo}/pulls/comments/{comment_id}"

_FILE_SIZE_LIMIT = 1_048_576  # 1 MB


def _load_json(name: str):
    return json.loads((_FIXTURES_DIR / name).read_text(encoding="utf-8"))


class FakeCommentState:
    """Mutable comment state shared across FakeProvider instances within one app (WO-010)."""

    def __init__(self) -> None:
        self.comments: list = []  # (key, head_sha, ReviewComment)
        self.replies: list = []  # (key, parent_id, CommentReply)
        self.edits: dict = {}  # {(key, comment_id): new_body}
        self.deleted: set = set()  # {(key, comment_id)}


class FakeProvider(CodeHostProvider):
    name = "fake"
    configured = True

    def __init__(self, login: str = "fake-reviewer", comment_state: FakeCommentState | None = None) -> None:
        self._login = login
        self._state = comment_state if comment_state is not None else FakeCommentState()

    def parse_url(self, url: str) -> PullRequestRef:
        # The fake serves GitHub-style links, so it accepts exactly what the real provider accepts.
        return GitHubProvider.parse_url(self, url)  # type: ignore[arg-type]

    def get_pull_request(self, ref: PullRequestRef) -> PullRequest:
        key = (ref.owner, ref.repo, ref.number)
        pr_file, _ = _PR_FIXTURES.get(key, (None, None))
        with record_call(self.name, "GET", _ROUTE_PR) as rec:
            if pr_file is None:
                rec.status = 404
                raise ProviderError(404, "pr_not_found", "Pull request not found or the token can't see it.")
            data = _load_json(pr_file)
            rec.status = 200
        return PullRequest(**data)

    def list_changed_files(self, ref: PullRequestRef) -> tuple[list[ChangedFile], bool]:
        key = (ref.owner, ref.repo, ref.number)
        _, files_file = _PR_FIXTURES.get(key, (None, None))
        with record_call(self.name, "GET", _ROUTE_FILES) as rec:
            if files_file is None:
                rec.status = 404
                raise ProviderError(404, "pr_not_found", "Pull request not found or the token can't see it.")
            raw = _load_json(files_file)
            rec.status = 200
        files = [
            ChangedFile(
                path=f["path"],
                previous_path=f.get("previous_path"),
                status=f["status"],
                additions=f["additions"],
                deletions=f["deletions"],
                patch=f.get("patch"),
            )
            for f in raw
        ]
        return files, False

    def get_file(self, ref: PullRequestRef, path: str, sha: str) -> str:
        key = (ref.owner, ref.repo, ref.number)
        pr_file, _ = _PR_FIXTURES.get(key, (None, None))
        content_fixture = _FILE_CONTENT_FIXTURES.get(key)
        with record_call(self.name, "GET", _ROUTE_CONTENTS) as rec:
            if pr_file is None:
                rec.status = 404
                raise ProviderError(404, "pr_not_found", "Pull request not found or the token can't see it.")
            if content_fixture is None:
                rec.status = 404
                raise ProviderError(404, "file_not_found", f"No file content fixtures for PR {ref.number}.")
            content_map: dict[str, str] = _load_json(content_fixture)
            if path not in content_map:
                rec.status = 404
                raise ProviderError(404, "file_not_found", f"File '{path}' not in fixtures.")
            text = content_map[path]
            if len(text.encode("utf-8")) > _FILE_SIZE_LIMIT:
                rec.status = 413
                raise ProviderError(413, "file_too_large", "File exceeds the 1 MB limit and cannot be rendered.")
            rec.status = 200
        return text

    def get_raw(self, ref: PullRequestRef, path: str, sha: str) -> bytes:
        """Bytes from fixtures/raw/<owner>/<repo>/<path> (any commit)."""
        root = (_FIXTURES_DIR / "raw" / ref.owner / ref.repo).resolve()
        target = (root / path).resolve()
        with record_call(self.name, "GET", _ROUTE_CONTENTS) as rec:
            if root not in target.parents or not target.is_file():
                rec.status = 404
                raise ProviderError(404, "file_not_found", f"File '{path}' not found at the given commit.")
            rec.status = 200
            return target.read_bytes()

    def create_comment(
        self, ref: PullRequestRef, path: str, head_sha: str, anchor: CommentAnchor, body: str
    ) -> ReviewComment:
        """Kept in shared state for the life of the app (one test, or one e2e backend process)."""
        key = (ref.owner, ref.repo, ref.number)
        with record_call(self.name, "POST", _ROUTE_COMMENTS) as rec:
            if key not in _PR_FIXTURES:
                rec.status = 404
                raise ProviderError(404, "pr_not_found", "Pull request not found or the token can't see it.")
            cid = 1000 + len(self._state.comments) + 1
            comment = ReviewComment(
                id=cid,
                author=self._login,
                body=body,
                created_at="2026-11-22T12:00:00Z",
                html_url=f"https://github.com/{ref.owner}/{ref.repo}/pull/{ref.number}#discussion_r{cid}",
                path=path,
                start_line=anchor.start_line if anchor.kind == "line" and anchor.start_line != anchor.line else None,
                line=anchor.line if anchor.kind == "line" else None,
                subject_type=anchor.kind,
            )
            self._state.comments.append((key, head_sha, comment))
            rec.status = 201
            return comment

    def list_comments(self, ref: PullRequestRef) -> list[CommentThread]:
        """Return threads built from fixture + in-memory comments created by create_comment."""
        key = (ref.owner, ref.repo, ref.number)
        with record_call(self.name, "GET", _ROUTE_COMMENTS) as rec:
            if key not in _PR_FIXTURES:
                rec.status = 404
                raise ProviderError(404, "pr_not_found", "Pull request not found or the token can't see it.")
            fixture_file = _COMMENT_FIXTURES.get(key)
            flat: list[dict] = _load_json(fixture_file) if fixture_file else []
            rec.status = 200

        for mem_key, _sha, rc in self._state.comments:
            if mem_key != key:
                continue
            line = rc.line
            flat.append(
                {
                    "id": rc.id,
                    "in_reply_to_id": None,
                    "user": {"login": rc.author, "avatar_url": ""},
                    "body": rc.body,
                    "created_at": rc.created_at,
                    "updated_at": rc.created_at,
                    "html_url": rc.html_url,
                    "path": rc.path,
                    "subject_type": rc.subject_type,
                    "start_line": rc.start_line,
                    "line": line,
                    "original_line": line,
                    "position": line,
                    "original_position": line,
                }
            )

        for mem_key, parent_id, r in self._state.replies:
            if mem_key == key:
                flat.append(
                    {
                        "id": r.id,
                        "in_reply_to_id": parent_id,
                        "user": {"login": r.author, "avatar_url": ""},
                        "body": r.body,
                        "created_at": r.created_at,
                        "updated_at": r.updated_at,
                        "html_url": r.html_url,
                        "path": "",
                    }
                )
        flat = [
            dict(c, body=self._state.edits.get((key, c["id"]), c["body"]))
            for c in flat
            if (key, c["id"]) not in self._state.deleted
        ]
        return _build_threads(flat, self._login)

    # ---- WO-007 ----------------------------------------------------------------------------------------------------

    def _all_comments(self, key: tuple) -> dict[int, dict]:
        fixture_file = _COMMENT_FIXTURES.get(key)
        flat = {c["id"]: c for c in (_load_json(fixture_file) if fixture_file else [])}
        for mem_key, _sha, rc in self._state.comments:
            if mem_key == key:
                flat[rc.id] = {"id": rc.id, "user": {"login": rc.author}, "body": rc.body}
        for mem_key, _parent, r in self._state.replies:
            if mem_key == key:
                flat[r.id] = {"id": r.id, "user": {"login": r.author}, "body": r.body}
        return {cid: c for cid, c in flat.items() if (key, cid) not in self._state.deleted}

    def _existing(self, ref: PullRequestRef, comment_id: int) -> dict:
        key = (ref.owner, ref.repo, ref.number)
        if key not in _PR_FIXTURES:
            raise ProviderError(404, "pr_not_found", "Pull request not found or the token can't see it.")
        comment = self._all_comments(key).get(comment_id)
        if comment is None:
            raise ProviderError(404, "comment_not_found", "That comment no longer exists on GitHub.")
        return comment

    def current_login(self) -> str:
        return self._login

    def is_own_comment(self, ref: PullRequestRef, comment_id: int) -> bool:
        return (self._existing(ref, comment_id).get("user") or {}).get("login") == self._login

    def reply(self, ref: PullRequestRef, comment_id: int, body: str) -> CommentReply:
        key = (ref.owner, ref.repo, ref.number)
        with record_call(self.name, "POST", _ROUTE_REPLY) as rec:
            self._existing(ref, comment_id)
            rid = 5000 + len(self._state.replies) + 1
            reply = CommentReply(
                id=rid,
                author=self._login,
                author_avatar_url="",
                body=body,
                created_at="2026-11-23T12:00:00Z",
                updated_at="2026-11-23T12:00:00Z",
                html_url=f"https://github.com/{ref.owner}/{ref.repo}/pull/{ref.number}#discussion_r{rid}",
                is_own=True,
            )
            self._state.replies.append((key, comment_id, reply))
            rec.status = 201
            return reply

    def update_comment(self, ref: PullRequestRef, comment_id: int, body: str) -> CommentReply:
        key = (ref.owner, ref.repo, ref.number)
        with record_call(self.name, "PATCH", _ROUTE_COMMENT) as rec:
            comment = self._existing(ref, comment_id)
            self._state.edits[(key, comment_id)] = body
            rec.status = 200
            return CommentReply(
                id=comment_id,
                author=(comment.get("user") or {}).get("login", ""),
                author_avatar_url="",
                body=body,
                created_at=comment.get("created_at", ""),
                updated_at="2026-11-23T12:00:00Z",
                html_url=comment.get("html_url", ""),
                is_own=True,
            )

    def delete_comment(self, ref: PullRequestRef, comment_id: int) -> None:
        key = (ref.owner, ref.repo, ref.number)
        with record_call(self.name, "DELETE", _ROUTE_COMMENT) as rec:
            self._existing(ref, comment_id)
            self._state.deleted.add((key, comment_id))
            rec.status = 204

    def list_thread_status(self, ref: PullRequestRef) -> list[ThreadStatus]:
        key = (ref.owner, ref.repo, ref.number)
        with record_call(self.name, "POST", "ReviewThreadStatus") as rec:
            if key not in _PR_FIXTURES:
                rec.status = 404
                raise ProviderError(404, "pr_not_found", "Pull request not found or the token can't see it.")
            fixture_file = _THREAD_STATUS_FIXTURES.get(key)
            if fixture_file is None:
                rec.status = 200
                return []
            raw = _load_json(fixture_file)
            rec.status = 200
        return [
            ThreadStatus(
                root_comment_id=item["root_comment_id"],
                path=item["path"],
                resolved=item["resolved"],
                outdated=item["outdated"],
                replies=item["replies"],
                last_activity=item.get("last_activity"),
            )
            for item in raw
        ]
