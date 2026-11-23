"""Where a comment on source lines can go on GitHub, and the comment body (WO-005, AC-2).

GitHub only accepts a line comment when all its lines lie inside one diff hunk (on the RIGHT side). So:

- selection fully inside one hunk  -> line comment on exactly those lines
- selection overlapping a hunk     -> line comment on the overlapping lines (the largest overlap), marked clamped
- selection outside every hunk     -> file-level comment whose body names the lines
"""

from __future__ import annotations

import re

from app.providers.base import CommentAnchor

QUOTE_LIMIT = 300


def _lines(start: int, end: int) -> str:
    return f"line {start}" if start == end else f"lines {start}–{end}"


def compute_anchor(start: int, end: int, hunks: list[tuple[int, int]]) -> CommentAnchor:
    """The anchor for source lines start..end (1-based, inclusive) given the file's diff hunks."""
    for first, last in hunks:
        if first <= start and end <= last:
            return CommentAnchor("line", start, end, False, start, end, _lines(start, end))
    best: tuple[int, int] | None = None
    for first, last in hunks:
        lo, hi = max(start, first), min(end, last)
        if lo <= hi and (best is None or hi - lo > best[1] - best[0]):
            best = (lo, hi)
    if best:
        lo, hi = best
        label = f"{_lines(lo, hi)} (the part of {_lines(start, end)} inside the diff)"
        return CommentAnchor("line", lo, hi, True, start, end, label)
    verb = "is" if start == end else "are"
    label = f"file-level: {_lines(start, end)} {verb} outside the diff"
    return CommentAnchor("file", None, None, False, start, end, label)


def quote_block(quote: str, kind: str) -> str:
    """The selection as a Markdown quote: whitespace collapsed, at most 300 characters ("…" when cut)."""
    text = re.sub(r"\s+", " ", quote).strip()
    if len(text) > QUOTE_LIMIT:
        text = text[: QUOTE_LIMIT - 1].rstrip() + "…"
    return f"> 🖼 {text}" if kind == "image" else f"> {text}"


def compose_body(quote: str, kind: str, body: str, anchor: CommentAnchor) -> str:
    """Quote, a blank line, then the comment; file-level comments also name the lines they are about."""
    parts = []
    if quote.strip():
        parts.append(quote_block(quote, kind))
    if anchor.kind == "file":
        parts.append(f"_On {_lines(anchor.requested_start, anchor.requested_end)} of the file (outside the diff)._")
    parts.append(body.strip())
    return "\n\n".join(parts)
