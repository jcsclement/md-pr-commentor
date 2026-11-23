"""Unit tests: diff hunks, anchoring rules and the comment body (WO-005, AC-2)."""

import pytest

from app.anchoring import compose_body, compute_anchor, quote_block
from app.diff import parse_hunks

PATCH = "\n".join(
    [
        "@@ -1,3 +1,4 @@",
        " a",  # right 1
        "+b",  # 2
        " c",  # 3
        " d",  # 4
        "@@ -10,2 +11,3 @@",
        " x",  # 11
        "-old",
        "+y",  # 12
        "+z",  # 13
        "\\ No newline at end of file",
    ]
)
HUNKS = [(1, 4), (11, 13)]


def test_parse_hunks_returns_right_side_ranges():
    assert parse_hunks(PATCH) == HUNKS


def test_parse_hunks_new_file_and_deletion_only_hunk():
    assert parse_hunks("@@ -0,0 +1,3 @@\n+a\n+b\n+c") == [(1, 3)]
    assert parse_hunks("@@ -5,2 +4,0 @@\n-gone\n-gone") == []


@pytest.mark.parametrize(("start", "end"), [(2, 2), (1, 4), (11, 13), (12, 13)])
def test_inside_one_hunk_is_a_line_comment_on_exactly_those_lines(start, end):
    a = compute_anchor(start, end, HUNKS)
    assert (a.kind, a.start_line, a.line, a.clamped) == ("line", start, end, False)


def test_overlapping_a_hunk_is_clamped_to_the_overlap():
    a = compute_anchor(3, 7, HUNKS)
    assert (a.kind, a.start_line, a.line, a.clamped) == ("line", 3, 4, True)
    assert a.label == "lines 3–4 (the part of lines 3–7 inside the diff)"


def test_spanning_two_hunks_keeps_the_larger_overlap():
    a = compute_anchor(4, 13, HUNKS)
    assert (a.start_line, a.line, a.clamped) == (11, 13, True)


def test_outside_every_hunk_is_file_level_naming_the_lines():
    a = compute_anchor(6, 8, HUNKS)
    assert (a.kind, a.start_line, a.line) == ("file", None, None)
    assert a.label == "file-level: lines 6–8 are outside the diff"
    assert compute_anchor(7, 7, HUNKS).label == "file-level: line 7 is outside the diff"


def test_no_patch_means_file_level():
    assert compute_anchor(1, 1, []).kind == "file"


def test_quote_is_collapsed_and_cut_at_300_characters():
    assert quote_block("a\n  b\tc", "text") == "> a b c"
    long = quote_block("x" * 400, "text")
    assert long.endswith("…") and len(long) == len("> ") + 300
    assert quote_block("Flow chart", "image") == "> 🖼 Flow chart"


def test_body_is_quote_then_comment_and_file_level_names_the_lines():
    line = compose_body("selected", "text", "  Please fix.  ", compute_anchor(2, 2, HUNKS))
    assert line == "> selected\n\nPlease fix."
    file_level = compose_body("selected", "text", "Please fix.", compute_anchor(6, 8, HUNKS))
    assert file_level == "> selected\n\n_On lines 6–8 of the file (outside the diff)._\n\nPlease fix."
    assert compose_body("", "text", "No quote.", compute_anchor(2, 2, HUNKS)) == "No quote."
