"""PR lookup and Markdown file listing — GET /api/prs?url=<link>."""

from __future__ import annotations

from pathlib import PurePosixPath

from fastapi import APIRouter
from pydantic import BaseModel

from app.providers import get_provider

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
