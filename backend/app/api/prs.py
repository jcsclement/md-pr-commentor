"""PR lookup, Markdown file listing, and file fetch — GET /api/prs and GET /api/prs/.../file."""

from __future__ import annotations

from pathlib import PurePosixPath

from fastapi import APIRouter
from pydantic import BaseModel

from app.diff import parse_patch
from app.providers import ProviderError, PullRequestRef, get_provider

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
def get_prs(url: str) -> PROut:
    provider = get_provider()
    ref = provider.parse_url(url)
    pr = provider.get_pull_request(ref)
    files, truncated = provider.list_changed_files(ref)
    md_files = [
        ChangedFileOut(
            path=f.path,
            previous_path=f.previous_path,
            status=f.status,
            additions=f.additions,
            deletions=f.deletions,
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
def get_file_view(owner: str, repo: str, number: int, path: str) -> FileOut:
    provider = get_provider()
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
