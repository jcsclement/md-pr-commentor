"""Where a comment on source lines can go on GitHub, and the comment body (WO-005, AC-2).

GitHub only accepts a line comment when all its lines lie inside one diff hunk (on the RIGHT side). So:

- selection fully inside one hunk  -> line comment on exactly those lines
- selection overlapping a hunk     -> line comment on the overlapping lines (the largest overlap), marked clamped
- selection outside every hunk     -> file-level comment whose body names the lines

Word-range marker (WO-009): a hidden HTML comment appended to the body by the backend.
Format: <!-- mdprc:{"v":1,"start":[L,C],"end":[L,C]} -->  (1-based, C is Unicode code-point column)
"""

from __future__ import annotations

import json
import re

from app.providers.base import CommentAnchor

# Matches the marker only when it is the last thing in the string (not inside a code span).
_MARKER_RE = re.compile(r"\s*<!--\s*mdprc:(\{[^}]*\})\s*-->\s*\Z")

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


def encode_marker(start_line: int, start_col: int, end_line: int, end_col: int) -> str:
    """Return the hidden marker string to append to a comment body (WO-009, AC-1)."""
    payload = f'{{"v":1,"start":[{start_line},{start_col}],"end":[{end_line},{end_col}]}}'
    return f" <!-- mdprc:{payload} -->"


def strip_marker(body: str) -> str:
    """Return body with any trailing word-range marker removed (WO-009, AC-2)."""
    return _MARKER_RE.sub("", body)


def parse_marker(body: str) -> dict | None:
    """Parse the trailing word-range marker; return {start:[L,C], end:[L,C]} or None (WO-009, AC-2).

    Returns None for: absent marker, malformed JSON, wrong version, wrong shape.
    A marker that is NOT at the very end (e.g. inside a code span) is not matched by _MARKER_RE.
    """
    m = _MARKER_RE.search(body)
    if m is None:
        return None
    try:
        data = json.loads(m.group(1))
    except (json.JSONDecodeError, ValueError):
        return None
    if not isinstance(data, dict) or data.get("v") != 1:
        return None
    start = data.get("start")
    end = data.get("end")
    if (
        not isinstance(start, list)
        or len(start) != 2
        or not isinstance(end, list)
        or len(end) != 2
        or not all(isinstance(x, int) for x in [*start, *end])
    ):
        return None
    return {"start": start, "end": end}


def compose_body(quote: str, kind: str, body: str, anchor: CommentAnchor) -> str:
    """Quote, a blank line, then the comment; file-level comments also name the lines they are about."""
    parts = []
    if quote.strip():
        parts.append(quote_block(quote, kind))
    if anchor.kind == "file":
        parts.append(f"_On {_lines(anchor.requested_start, anchor.requested_end)} of the file (outside the diff)._")
    parts.append(body.strip())
    return "\n\n".join(parts)
