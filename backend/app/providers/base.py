"""The provider interface every code host implements.

WO-001 defines the shape; the methods are filled in by the feature work orders:

| Method | Work order |
|---|---|
| ``parse_url``, ``get_pull_request``, ``list_changed_files`` | WO-002 |
| ``get_file``, ``get_raw`` | WO-003, WO-004 |
| ``create_comment`` | WO-005 |
| ``list_comments`` | WO-006 |
| ``list_thread_status`` | WO-008 |
| ``reply``, ``update_comment``, ``delete_comment`` | WO-007 |

Each work order adds the data classes it needs to this module.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass


class ProviderError(Exception):
    """A code-host failure mapped to an HTTP status and a user-facing message (no secrets, no bodies)."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


@dataclass(frozen=True)
class PullRequestRef:
    owner: str
    repo: str
    number: int


@dataclass(frozen=True)
class PullRequest:
    number: int
    title: str
    state: str  # "open" | "closed" | "merged"
    author: str
    base_sha: str
    head_sha: str
    html_url: str


@dataclass(frozen=True)
class ChangedFile:
    path: str
    previous_path: str | None
    status: str  # "added" | "modified" | "renamed" | "removed"
    additions: int
    deletions: int
    patch: str | None


@dataclass(frozen=True)
class CommentAnchor:
    """Where a review comment goes (WO-005). kind "line": start_line..line; kind "file": the whole file."""

    kind: str  # "line" | "file"
    start_line: int | None
    line: int | None
    clamped: bool
    requested_start: int
    requested_end: int
    label: str


@dataclass(frozen=True)
class ReviewComment:
    id: int
    author: str
    body: str
    created_at: str
    html_url: str
    path: str
    start_line: int | None
    line: int | None
    subject_type: str  # "line" | "file"


@dataclass(frozen=True)
class CommentReply:
    id: int
    author: str
    author_avatar_url: str
    body: str
    created_at: str
    updated_at: str
    html_url: str
    is_own: bool


@dataclass
class CommentThread:
    id: int
    path: str
    subject_type: str  # "line" | "file"
    start_line: int | None  # current position start (None when outdated)
    line: int | None  # current position end (None when outdated)
    original_line: int | None  # original end position (set for outdated threads)
    outdated: bool
    author: str
    author_avatar_url: str
    body: str
    created_at: str
    updated_at: str
    html_url: str
    is_own: bool
    replies: list[CommentReply]


class CodeHostProvider(ABC):
    #: short provider name, used in observability records ("github", "fake", ...)
    name: str

    @abstractmethod
    def parse_url(self, url: str) -> PullRequestRef:
        """Turn a pull request link into a reference.

        Raises ProviderError(422, 'invalid_pr_url', ...) if it isn't one.
        """

    @abstractmethod
    def get_pull_request(self, ref: PullRequestRef) -> PullRequest:
        """Fetch PR metadata. Raises ProviderError on failure."""

    @abstractmethod
    def list_changed_files(self, ref: PullRequestRef) -> tuple[list[ChangedFile], bool]:
        """Return (files, truncated). truncated=True when GitHub capped the list at 3000."""

    @abstractmethod
    def get_file(self, ref: PullRequestRef, path: str, sha: str) -> str:
        """Return file text at a commit SHA. Raises ProviderError(413, 'file_too_large', ...) if over 1 MB."""

    @abstractmethod
    def get_raw(self, ref: PullRequestRef, path: str, sha: str) -> bytes:
        """Return a file's bytes at a commit SHA (WO-004: images). 404 'file_not_found' if it doesn't exist."""

    @abstractmethod
    def create_comment(
        self, ref: PullRequestRef, path: str, head_sha: str, anchor: CommentAnchor, body: str
    ) -> ReviewComment:
        """Post a review comment on the PR at head_sha (WO-005)."""

    @abstractmethod
    def list_comments(self, ref: PullRequestRef) -> list[CommentThread]:
        """Return all review comment threads on the PR across all files (WO-006)."""

    @abstractmethod
    def list_thread_status(self, ref: PullRequestRef) -> list[ThreadStatus]:
        """Return thread status for all review threads via GraphQL (WO-008)."""


@dataclass(frozen=True)
class ThreadStatus:
    """GraphQL-sourced status for a single review thread (WO-008)."""

    root_comment_id: int
    path: str
    resolved: bool
    outdated: bool
    replies: int
    last_activity: str | None  # ISO-8601 datetime of the latest comment's updatedAt

    # ---- WO-007: reply, edit, delete ------------------------------------------------------------------------------

    @abstractmethod
    def current_login(self) -> str:
        """The login of the user whose token this provider uses (WO-010: who is signed in via the env token)."""

    @abstractmethod
    def is_own_comment(self, ref: PullRequestRef, comment_id: int) -> bool:
        """Whether the token's user wrote this review comment. 404 'comment_not_found' if it doesn't exist."""

    @abstractmethod
    def reply(self, ref: PullRequestRef, comment_id: int, body: str) -> CommentReply:
        """Reply in the thread whose root comment is comment_id."""

    @abstractmethod
    def update_comment(self, ref: PullRequestRef, comment_id: int, body: str) -> CommentReply:
        """Replace the body of a review comment."""

    @abstractmethod
    def delete_comment(self, ref: PullRequestRef, comment_id: int) -> None:
        """Delete a review comment (its replies stay, as on GitHub)."""
