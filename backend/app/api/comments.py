"""Review comment endpoints: POST (create) and GET (list threads) — WO-005, WO-006, WO-008."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field, field_validator, model_validator

from app.anchoring import compose_body, compute_anchor
from app.api.prs import _is_markdown
from app.diff import parse_hunks
from app.providers import ProviderError, PullRequestRef, get_provider

router = APIRouter(prefix="/api", tags=["comments"])


class CommentIn(BaseModel):
    path: str = Field(min_length=1, description="Repository path of the Markdown file")
    start_line: int = Field(ge=1, description="First selected source line (1-based)")
    end_line: int = Field(ge=1, description="Last selected source line (inclusive)")
    quote: str = Field(default="", max_length=10_000, description="The selected text, or the image's alt / file name")
    kind: Literal["text", "image"] = "text"
    body: str = Field(max_length=65_000, description="The comment")
    head_sha: str = Field(min_length=7, description="Head commit the file was loaded at")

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


class ReplyOut(BaseModel):
    id: int
    author: str
    author_avatar_url: str
    body: str
    created_at: str
    updated_at: str
    html_url: str
    is_own: bool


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


class ThreadsResponse(BaseModel):
    threads: list[ThreadOut]
    status_unavailable: str | None = None


@router.post(
    "/prs/{owner}/{repo}/{number}/comments",
    response_model=CommentOut,
    status_code=201,
    summary="Post a review comment on selected source lines (line comment inside the diff, file-level outside)",
)
def create_comment(owner: str, repo: str, number: int, comment: CommentIn) -> CommentOut:
    provider = get_provider()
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
    created = provider.create_comment(ref, comment.path, pr.head_sha, anchor, text)
    return CommentOut(
        id=created.id,
        author=created.author,
        body=created.body,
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
    )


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
def list_comment_threads(owner: str, repo: str, number: int, path: str) -> ThreadsResponse:
    provider = get_provider()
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
            body=t.body,
            created_at=t.created_at,
            updated_at=t.updated_at,
            html_url=t.html_url,
            is_own=t.is_own,
            replies=[
                ReplyOut(
                    id=r.id,
                    author=r.author,
                    author_avatar_url=r.author_avatar_url,
                    body=r.body,
                    created_at=r.created_at,
                    updated_at=r.updated_at,
                    html_url=r.html_url,
                    is_own=r.is_own,
                )
                for r in t.replies
            ],
            status=status_map.get(t.id),
        )
        for t in all_threads
        if t.path == path
    ]
    threads.sort(key=_thread_sort_key)
    return ThreadsResponse(threads=threads, status_unavailable=status_unavailable)
