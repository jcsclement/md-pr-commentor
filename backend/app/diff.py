"""Unified-diff patch → right-side line sets (WO-003, AC-3)."""

from __future__ import annotations

import re

_HUNK_HEADER = re.compile(r"^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@")


def parse_patch(patch: str) -> tuple[list[int], list[int]]:
    """Return (changed_lines, commentable_lines) for a unified-diff patch string.

    changed_lines: right-side line numbers of added lines (+).
    commentable_lines: right-side line numbers of every line inside a hunk (+ or context).
    """
    changed: list[int] = []
    commentable: list[int] = []
    right = 0  # 0 = outside any hunk

    for line in patch.splitlines():
        m = _HUNK_HEADER.match(line)
        if m:
            right = int(m.group(1))
            continue
        if right == 0:
            continue
        if line.startswith("\\ "):  # "\ No newline at end of file"
            continue
        if line.startswith("-"):
            continue  # left-side only; right counter unchanged
        if line.startswith("+"):
            changed.append(right)
            commentable.append(right)
            right += 1
        elif line.startswith(" "):
            commentable.append(right)
            right += 1

    return changed, commentable


def parse_hunks(patch: str) -> list[tuple[int, int]]:
    """Right-side line ranges (first, last; inclusive) of each hunk that has right-side lines.

    GitHub accepts a line comment only when all its lines lie inside one of these ranges (WO-005).
    """
    hunks: list[tuple[int, int]] = []
    first = last = 0
    right = 0
    for line in patch.splitlines():
        m = _HUNK_HEADER.match(line)
        if m:
            if first:
                hunks.append((first, last))
            first = last = 0
            right = int(m.group(1))
            continue
        if right == 0 or line.startswith((r"\ ", "-")):
            continue
        if line.startswith(("+", " ")):
            first = first or right
            last = right
            right += 1
    if first:
        hunks.append((first, last))
    return hunks
