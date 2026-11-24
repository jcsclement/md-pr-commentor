"""PR lookup, Markdown file listing, and file fetch — GET /api/prs and GET /api/prs/.../file."""

from __future__ import annotations

from pathlib import PurePosixPath

from fastapi import APIRouter, Depends
from fastapi.responses import Response
from pydantic import BaseModel

from app.auth.dependencies import get_session_provider
from app.diff import parse_patch
from app.providers import ProviderError, PullRequestRef
from app.providers.base import CodeHostProvider
from app.raw import IMAGE_TYPES, RAW_HEADERS, RAW_SIZE_LIMIT, image_media_type, normalize_repo_path

router = APIRouter(prefix="/api", tags=["prs"])

_MARKDOWN_EXTS = {".md", ".markdown"}


def _is_markdown(path: str) -> bool:
    return PurePosixPath(path).suffix.lower() in _MARKDOWN_EXTS


class ChangedFileOut(BaseModel):
    path: str
    previous_path: str | None
    status: str
    additions: int
    deletions: int
    comment_count: int


class PROut(BaseModel):
    number: int
    title: str
    state: str
    author: str
    base_sha: str
    head_sha: str
    html_url: str
    markdown_files: list[ChangedFileOut]
    truncated: bool


class FileOut(BaseModel):
    path: str
    sha: str
    text: str
    changed_lines: list[int]
    commentable_lines: list[int]
    has_patch: bool


@router.get("/prs", response_model=PROut, summary="Load a PR and list its changed Markdown files")
def get_prs(url: str, provider: CodeHostProvider = Depends(get_session_provider)) -> PROut:
    ref = provider.parse_url(url)
    pr = provider.get_pull_request(ref)
    files, truncated = provider.list_changed_files(ref)
    # One call for all comment threads; count root threads per path for the badge.
    all_threads = provider.list_comments(ref)
    counts: dict[str, int] = {}
    for thread in all_threads:
        counts[thread.path] = counts.get(thread.path, 0) + 1
    md_files = [
        ChangedFileOut(
            path=f.path,
            previous_path=f.previous_path,
            status=f.status,
            additions=f.additions,
            deletions=f.deletions,
            comment_count=counts.get(f.path, 0),
        )
        for f in files
        if _is_markdown(f.path)
    ]
    return PROut(
        number=pr.number,
        title=pr.title,
        state=pr.state,
        author=pr.author,
        base_sha=pr.base_sha,
        head_sha=pr.head_sha,
        html_url=pr.html_url,
        markdown_files=md_files,
        truncated=truncated,
    )


@router.get(
    "/prs/{owner}/{repo}/{number}/file",
    response_model=FileOut,
    summary="Fetch a Markdown file at the PR's head commit",
)
def get_file_view(
    owner: str, repo: str, number: int, path: str, provider: CodeHostProvider = Depends(get_session_provider)
) -> FileOut:
    ref = PullRequestRef(owner=owner, repo=repo, number=number)
    pr = provider.get_pull_request(ref)
    files, _ = provider.list_changed_files(ref)

    file_entry = next((f for f in files if f.path == path), None)
    if file_entry is None or file_entry.status == "removed" or not _is_markdown(path):
        raise ProviderError(404, "file_not_in_pr", f"'{path}' is not an active Markdown file in this PR.")

    text = provider.get_file(ref, path, pr.head_sha)

    if file_entry.patch:
        changed_lines, commentable_lines = parse_patch(file_entry.patch)
        has_patch = True
    else:
        changed_lines, commentable_lines = [], []
        has_patch = False

    return FileOut(
        path=path,
        sha=pr.head_sha,
        text=text,
        changed_lines=changed_lines,
        commentable_lines=commentable_lines,
        has_patch=has_patch,
    )


@router.get(
    "/prs/{owner}/{repo}/{number}/raw",
    summary="An image from the repository at the PR's head commit (relative images in Markdown; private repos too)",
    response_class=Response,
    responses={
        200: {"description": "The image bytes", "content": {k: {} for k in sorted(set(IMAGE_TYPES.values()))}},
        400: {"description": "invalid_path: not a path inside the repository"},
        413: {"description": "file_too_large: over 10 MB"},
        415: {"description": "unsupported_media_type: not an image"},
    },
)
def get_raw_image(
    owner: str, repo: str, number: int, path: str, provider: CodeHostProvider = Depends(get_session_provider)
) -> Response:
    clean = normalize_repo_path(path)
    media_type = image_media_type(clean)
    ref = PullRequestRef(owner=owner, repo=repo, number=number)
    pr = provider.get_pull_request(ref)
    data = provider.get_raw(ref, clean, pr.head_sha)
    if len(data) > RAW_SIZE_LIMIT:
        raise ProviderError(413, "file_too_large", "Image exceeds the 10 MB limit.")
    return Response(content=data, media_type=media_type, headers=RAW_HEADERS)
