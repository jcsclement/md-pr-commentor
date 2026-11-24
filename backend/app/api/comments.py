"""Review comment endpoints: POST (create) and GET (list threads) — WO-005, WO-006, WO-008, WO-009."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends
from fastapi.responses import Response
from pydantic import BaseModel, Field, field_validator, model_validator

from app.anchoring import compose_body, compute_anchor, encode_marker, parse_marker, strip_marker
from app.api.prs import _is_markdown
from app.auth.dependencies import get_session_provider
from app.diff import parse_hunks
from app.providers import ProviderError, PullRequestRef
from app.providers.base import CodeHostProvider

router = APIRouter(prefix="/api", tags=["comments"])


class WordRange(BaseModel):
    start: tuple[int, int]
    end: tuple[int, int]


class CommentIn(BaseModel):
    path: str = Field(min_length=1, description="Repository path of the Markdown file")
    start_line: int = Field(ge=1, description="First selected source line (1-based)")
    end_line: int = Field(ge=1, description="Last selected source line (inclusive)")
    quote: str = Field(default="", max_length=10_000, description="The selected text, or the image's alt / file name")
    kind: Literal["text", "image"] = "text"
    body: str = Field(max_length=65_000, description="The comment")
    head_sha: str = Field(min_length=7, description="Head commit the file was loaded at")
    start_col: int | None = Field(None, ge=1, description="First selected column (1-based Unicode code points)")
    end_col: int | None = Field(None, ge=1, description="Last selected column (1-based, exclusive)")

    @field_validator("body")
    @classmethod
    def body_not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Write a comment first.")
        return v

    @model_validator(mode="after")
    def range_in_order(self) -> CommentIn:
        if self.end_line < self.start_line:
            raise ValueError("end_line must not be before start_line.")
        # Both columns must be provided together or both absent.
        if (self.start_col is None) != (self.end_col is None):
            raise ValueError("start_col and end_col must both be provided or both omitted.")
        # On a single line, end_col must be after start_col.
        if (
            self.start_col is not None
            and self.end_col is not None
            and self.start_line == self.end_line
            and self.end_col <= self.start_col
        ):
            raise ValueError("end_col must be after start_col on a single line.")
        return self


class CommentOut(BaseModel):
    id: int
    author: str
    body: str
    created_at: str
    html_url: str
    path: str
    start_line: int | None
    line: int | None
    subject_type: Literal["line", "file"]
    requested_start: int
    requested_end: int
    anchor_label: str
    clamped: bool
    quote: str
    kind: Literal["text", "image"]
    range: WordRange | None = None  # WO-009: exact words, when columns were given


class ReplyOut(BaseModel):
    id: int
    author: str
    author_avatar_url: str
    body: str
    created_at: str
    updated_at: str
    html_url: str
    is_own: bool
    range: WordRange | None = None


class ThreadStatusOut(BaseModel):
    resolved: bool
    outdated: bool
    replies: int
    last_activity: str | None


class ThreadOut(BaseModel):
    id: int
    path: str
    subject_type: Literal["line", "file"]
    start_line: int | None
    line: int | None
    original_line: int | None
    outdated: bool
    author: str
    author_avatar_url: str
    body: str
    created_at: str
    updated_at: str
    html_url: str
    is_own: bool
    replies: list[ReplyOut]
    status: ThreadStatusOut | None = None
    range: WordRange | None = None


class ThreadsResponse(BaseModel):
    threads: list[ThreadOut]
    status_unavailable: str | None = None


@router.post(
    "/prs/{owner}/{repo}/{number}/comments",
    response_model=CommentOut,
    status_code=201,
    summary="Post a review comment on selected source lines (line comment inside the diff, file-level outside)",
)
def create_comment(
    owner: str, repo: str, number: int, comment: CommentIn, provider: CodeHostProvider = Depends(get_session_provider)
) -> CommentOut:
    ref = PullRequestRef(owner=owner, repo=repo, number=number)
    pr = provider.get_pull_request(ref)
    if comment.head_sha != pr.head_sha:
        raise ProviderError(
            409, "pr_updated", "The pull request has new commits since you opened this file. Reload the file."
        )
    files, _ = provider.list_changed_files(ref)
    entry = next((f for f in files if f.path == comment.path), None)
    if entry is None or entry.status == "removed" or not _is_markdown(comment.path):
        raise ProviderError(404, "file_not_in_pr", f"'{comment.path}' is not an active Markdown file in this PR.")

    hunks = parse_hunks(entry.patch) if entry.patch else []
    anchor = compute_anchor(comment.start_line, comment.end_line, hunks)
    text = compose_body(comment.quote, comment.kind, comment.body, anchor)
    if comment.start_col is not None and comment.end_col is not None:
        text += encode_marker(comment.start_line, comment.start_col, comment.end_line, comment.end_col)
    created = provider.create_comment(ref, comment.path, pr.head_sha, anchor, text)
    return CommentOut(
        id=created.id,
        author=created.author,
        body=strip_marker(created.body),
        created_at=created.created_at,
        html_url=created.html_url,
        path=created.path,
        start_line=created.start_line,
        line=created.line,
        subject_type="file" if created.subject_type == "file" else "line",
        requested_start=comment.start_line,
        requested_end=comment.end_line,
        anchor_label=anchor.label,
        clamped=anchor.clamped,
        quote=comment.quote,
        kind=comment.kind,
        range=_word_range(created.body),
    )


def _word_range(body: str) -> WordRange | None:
    parsed = parse_marker(body)
    if parsed is None:
        return None
    s, e = parsed["start"], parsed["end"]
    return WordRange(start=(s[0], s[1]), end=(e[0], e[1]))


def _thread_sort_key(t: ThreadOut) -> tuple:
    """file-level first (0), then active line threads (1), outdated last (2); within group sort by line."""
    if t.subject_type == "file":
        priority = 0
    elif t.outdated:
        priority = 2
    else:
        priority = 1
    line = t.line if t.line is not None else (t.original_line or 0)
    return (priority, line)


@router.get(
    "/prs/{owner}/{repo}/{number}/comments",
    response_model=ThreadsResponse,
    summary="List existing review comment threads on a Markdown file (WO-006 AC-2, WO-008 AC-2)",
)
def list_comment_threads(
    owner: str, repo: str, number: int, path: str, provider: CodeHostProvider = Depends(get_session_provider)
) -> ThreadsResponse:
    ref = PullRequestRef(owner=owner, repo=repo, number=number)
    all_threads = provider.list_comments(ref)

    # Fetch GraphQL thread status; degrade gracefully on failure (AC-2 WO-008).
    status_unavailable: str | None = None
    status_map: dict[int, ThreadStatusOut] = {}
    try:
        for s in provider.list_thread_status(ref):
            status_map[s.root_comment_id] = ThreadStatusOut(
                resolved=s.resolved,
                outdated=s.outdated,
                replies=s.replies,
                last_activity=s.last_activity,
            )
    except ProviderError as exc:
        status_unavailable = exc.code

    threads = [
        ThreadOut(
            id=t.id,
            path=t.path,
            subject_type="file" if t.subject_type == "file" else "line",
            start_line=t.start_line,
            line=t.line,
            original_line=t.original_line,
            outdated=t.outdated,
            author=t.author,
            author_avatar_url=t.author_avatar_url,
            body=strip_marker(t.body),
            created_at=t.created_at,
            updated_at=t.updated_at,
            html_url=t.html_url,
            is_own=t.is_own,
            replies=[
                ReplyOut(
                    id=r.id,
                    author=r.author,
                    author_avatar_url=r.author_avatar_url,
                    body=strip_marker(r.body),
                    created_at=r.created_at,
                    updated_at=r.updated_at,
                    html_url=r.html_url,
                    is_own=r.is_own,
                    range=_word_range(r.body),
                )
                for r in t.replies
            ],
            status=status_map.get(t.id),
            range=_word_range(t.body),
        )
        for t in all_threads
        if t.path == path
    ]
    threads.sort(key=_thread_sort_key)
    return ThreadsResponse(threads=threads, status_unavailable=status_unavailable)


# ---- WO-007: reply, edit, delete -------------------------------------------------------------------------------------


class CommentBodyIn(BaseModel):
    body: str = Field(max_length=65_000, description="The reply or the new comment text")

    @field_validator("body")
    @classmethod
    def body_not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Write a comment first.")
        return v


class CommentEditIn(CommentBodyIn):
    range: WordRange | None = Field(None, description="Word range to re-attach to the edited comment (WO-009)")


def _reply_out(r) -> ReplyOut:
    return ReplyOut(
        id=r.id,
        author=r.author,
        author_avatar_url=r.author_avatar_url,
        body=strip_marker(r.body),
        created_at=r.created_at,
        updated_at=r.updated_at,
        html_url=r.html_url,
        is_own=r.is_own,
        range=_word_range(r.body),
    )


def _require_own(provider, ref: PullRequestRef, comment_id: int) -> None:
    if not provider.is_own_comment(ref, comment_id):
        raise ProviderError(403, "not_own_comment", "You can only edit or delete your own comments.")


@router.post(
    "/prs/{owner}/{repo}/{number}/comments/{comment_id}/replies",
    response_model=ReplyOut,
    status_code=201,
    summary="Reply in a review thread (comment_id = the thread's root comment) (WO-007)",
)
def reply_to_thread(
    owner: str,
    repo: str,
    number: int,
    comment_id: int,
    reply: CommentBodyIn,
    provider: CodeHostProvider = Depends(get_session_provider),
) -> ReplyOut:
    ref = PullRequestRef(owner=owner, repo=repo, number=number)
    return _reply_out(provider.reply(ref, comment_id, reply.body))


@router.patch(
    "/prs/{owner}/{repo}/{number}/comments/{comment_id}",
    response_model=ReplyOut,
    summary="Edit your own review comment; 403 not_own_comment for anyone else's, without calling GitHub (WO-007)",
)
def edit_comment(
    owner: str,
    repo: str,
    number: int,
    comment_id: int,
    change: CommentEditIn,
    provider: CodeHostProvider = Depends(get_session_provider),
) -> ReplyOut:
    ref = PullRequestRef(owner=owner, repo=repo, number=number)
    _require_own(provider, ref, comment_id)
    new_body = change.body
    if change.range is not None:
        s, e = change.range.start, change.range.end
        new_body += encode_marker(s[0], s[1], e[0], e[1])
    return _reply_out(provider.update_comment(ref, comment_id, new_body))


@router.delete(
    "/prs/{owner}/{repo}/{number}/comments/{comment_id}",
    status_code=204,
    response_class=Response,
    summary="Delete your own review comment; its replies stay, as on GitHub (WO-007)",
)
def delete_comment(
    owner: str,
    repo: str,
    number: int,
    comment_id: int,
    provider: CodeHostProvider = Depends(get_session_provider),
) -> Response:
    ref = PullRequestRef(owner=owner, repo=repo, number=number)
    _require_own(provider, ref, comment_id)
    provider.delete_comment(ref, comment_id)
    return Response(status_code=204)
