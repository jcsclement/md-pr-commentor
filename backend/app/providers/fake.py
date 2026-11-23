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
}

# Maps (owner, repo, number) → file-content fixture (path → text) or None
_FILE_CONTENT_FIXTURES: dict[tuple[str, str, int], str | None] = {
    ("octo", "handbook", 7): "pr_7_file_content.json",
    ("octo", "handbook", 8): None,
    ("octo", "handbook", 9): "pr_9_file_content.json",
    ("octo", "handbook", 10): "pr_10_file_content.json",
    ("octo", "handbook", 11): "pr_7_file_content.json",
}

# Maps (owner, repo, number) → flat comments fixture or None (None = no existing comments)
_COMMENT_FIXTURES: dict[tuple[str, str, int], str | None] = {
    ("octo", "handbook", 7): "pr_7_comments.json",
    ("octo", "handbook", 8): None,
    ("octo", "handbook", 9): None,
    ("octo", "handbook", 10): "pr_10_comments.json",
    ("octo", "handbook", 11): None,
}

# Maps (owner, repo, number) → thread status fixture or None (None = no status data)
_THREAD_STATUS_FIXTURES: dict[tuple[str, str, int], str | None] = {
    ("octo", "handbook", 7): "pr_7_thread_status.json",
    ("octo", "handbook", 8): None,
    ("octo", "handbook", 9): None,
    ("octo", "handbook", 10): "pr_10_thread_status.json",
    ("octo", "handbook", 11): None,
}

_ROUTE_PR = "/repos/{owner}/{repo}/pulls/{number}"
_ROUTE_FILES = "/repos/{owner}/{repo}/pulls/{number}/files"
_ROUTE_CONTENTS = "/repos/{owner}/{repo}/contents/{path}"
_ROUTE_COMMENTS = "/repos/{owner}/{repo}/pulls/{number}/comments"
_FAKE_USER = "fake-reviewer"

_FILE_SIZE_LIMIT = 1_048_576  # 1 MB


def _load_json(name: str):
    return json.loads((_FIXTURES_DIR / name).read_text(encoding="utf-8"))


class FakeProvider(CodeHostProvider):
    name = "fake"
    configured = True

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
        """Kept in memory for the life of this provider (one test, or one e2e backend process)."""
        key = (ref.owner, ref.repo, ref.number)
        with record_call(self.name, "POST", _ROUTE_COMMENTS) as rec:
            if key not in _PR_FIXTURES:
                rec.status = 404
                raise ProviderError(404, "pr_not_found", "Pull request not found or the token can't see it.")
            comments = self.__dict__.setdefault("_comments", [])
            cid = 1000 + len(comments) + 1
            comment = ReviewComment(
                id=cid,
                author=_FAKE_USER,
                body=body,
                created_at="2026-11-22T12:00:00Z",
                html_url=f"https://github.com/{ref.owner}/{ref.repo}/pull/{ref.number}#discussion_r{cid}",
                path=path,
                start_line=anchor.start_line if anchor.kind == "line" and anchor.start_line != anchor.line else None,
                line=anchor.line if anchor.kind == "line" else None,
                subject_type=anchor.kind,
            )
            comments.append((key, head_sha, comment))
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

        # Append any comments created via create_comment in this session.
        in_memory: list[tuple] = self.__dict__.get("_comments", [])
        for mem_key, _sha, rc in in_memory:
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

        return _build_threads(flat, _FAKE_USER)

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
