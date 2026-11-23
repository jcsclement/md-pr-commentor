"""Rules for serving repository images through the backend (WO-004): path safety, media types, size limit."""

from __future__ import annotations

import re
from pathlib import PurePosixPath

from app.providers import ProviderError

RAW_SIZE_LIMIT = 10 * 1024 * 1024  # 10 MB

IMAGE_TYPES = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".bmp": "image/bmp",
    ".ico": "image/x-icon",
}

# Served images can't run anything: an SVG opened directly gets no scripts, and nothing is sniffed as HTML.
RAW_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
    "Cache-Control": "private, max-age=3600",
}

_URL_LIKE = re.compile(r"^[a-zA-Z][a-zA-Z0-9+.-]*:|^//")


def normalize_repo_path(path: str) -> str:
    """A repository-relative path with '.' and '..' resolved; 400 invalid_path for anything else.

    Rejects URLs (``https://...``, ``//host``, ``data:``), absolute paths, backslashes, empty paths, and paths that
    climb above the repository root.
    """
    invalid = ProviderError(400, "invalid_path", "Not a path inside the repository.")
    if not path or _URL_LIKE.match(path) or path.startswith("/") or "\\" in path or "\x00" in path:
        raise invalid
    parts: list[str] = []
    for part in PurePosixPath(path).parts:
        if part in ("", "."):
            continue
        if part == "..":
            if not parts:
                raise invalid
            parts.pop()
        else:
            parts.append(part)
    if not parts:
        raise invalid
    return "/".join(parts)


def image_media_type(path: str) -> str:
    """The Content-Type to serve, or 415 unsupported_media_type for anything that isn't an image."""
    media_type = IMAGE_TYPES.get(PurePosixPath(path).suffix.lower())
    if media_type is None:
        raise ProviderError(415, "unsupported_media_type", "Only images can be loaded from the repository.")
    return media_type
