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
