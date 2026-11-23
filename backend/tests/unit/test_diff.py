"""Unit tests: unified-diff patch parsing (WO-003, AC-3)."""
from __future__ import annotations

import pytest

from app.diff import parse_patch


def test_simple_hunk():
    """AC-3: basic hunk with context and added lines."""
    patch = "@@ -1,2 +1,5 @@\n # Handbook\n \n-Old intro.\n+New intro.\n+\n+More content."
    changed, commentable = parse_patch(patch)
    assert changed == [3, 4, 5]
    assert commentable == [1, 2, 3, 4, 5]


def test_new_file():
    """AC-3: new file (all added, starts at -0,0)."""
    patch = "@@ -0,0 +1,20 @@\n+# Guide\n+\n+Content here."
    changed, commentable = parse_patch(patch)
    assert changed == [1, 2, 3]
    assert commentable == [1, 2, 3]
    assert changed == commentable


def test_rename_with_change():
    """AC-3: rename with one substituted line."""
    patch = "@@ -1 +1 @@\n-old line\n+new line"
    changed, commentable = parse_patch(patch)
    assert changed == [1]
    assert commentable == [1]


def test_no_newline_at_end_of_file():
    """AC-3: \\ No newline at end of file indicator is not counted as a line."""
    patch = "@@ -1 +1 @@\n-old\n\\ No newline at end of file\n+new\n\\ No newline at end of file"
    changed, commentable = parse_patch(patch)
    assert changed == [1]
    assert commentable == [1]


def test_multiple_hunks():
    """AC-3: multiple hunks track right-side line numbers independently."""
    patch = (
        "@@ -1,3 +1,3 @@\n line1\n-removed\n+added\n line3\n"
        "@@ -10,2 +10,2 @@\n context\n-old\n+new"
    )
    changed, commentable = parse_patch(patch)
    assert changed == [2, 11]
    assert commentable == [1, 2, 3, 10, 11]


def test_context_only_hunk():
    """AC-3: hunk with only context lines has no changed_lines."""
    patch = "@@ -1,3 +1,3 @@\n line1\n line2\n line3"
    changed, commentable = parse_patch(patch)
    assert changed == []
    assert commentable == [1, 2, 3]


def test_empty_patch():
    """AC-3: empty patch string returns empty lists."""
    changed, commentable = parse_patch("")
    assert changed == []
    assert commentable == []


def test_changed_lines_subset_of_commentable():
    """AC-3: changed_lines is always a subset of commentable_lines."""
    patch = "@@ -1,4 +1,4 @@\n context\n-removed\n+added\n another context"
    changed, commentable = parse_patch(patch)
    assert set(changed).issubset(set(commentable))
    assert changed == [2]
    assert commentable == [1, 2, 3]
