"""Unit tests for word-range marker encode/parse/strip in app/anchoring.py (WO-009, AC-1, AC-2)."""

import pytest

from app.anchoring import encode_marker, parse_marker, strip_marker

# ---------------------------------------------------------------------------
# encode_marker
# ---------------------------------------------------------------------------


def test_encode_marker_single_line():
    """AC-1: marker is a valid HTML comment with correct JSON payload."""
    marker = encode_marker(3, 5, 3, 18)
    assert marker == ' <!-- mdprc:{"v":1,"start":[3,5],"end":[3,18]} -->'


def test_encode_marker_multi_line():
    marker = encode_marker(2, 1, 4, 10)
    assert marker == ' <!-- mdprc:{"v":1,"start":[2,1],"end":[4,10]} -->'


# ---------------------------------------------------------------------------
# strip_marker
# ---------------------------------------------------------------------------


def test_strip_marker_removes_trailing_marker():
    """AC-2: strip_marker returns body without the marker."""
    body = '> quote\n\nMy comment <!-- mdprc:{"v":1,"start":[1,1],"end":[1,5]} -->'
    assert strip_marker(body) == "> quote\n\nMy comment"


def test_strip_marker_body_without_marker_is_unchanged():
    body = "> quote\n\nPlain comment."
    assert strip_marker(body) == "> quote\n\nPlain comment."


def test_strip_marker_removes_trailing_whitespace_after_strip():
    body = '> q\n\nText <!-- mdprc:{"v":1,"start":[1,1],"end":[1,3]} -->  '
    result = strip_marker(body)
    assert result == "> q\n\nText"


# ---------------------------------------------------------------------------
# parse_marker — valid cases
# ---------------------------------------------------------------------------


def test_parse_marker_valid_single_line():
    """AC-2: valid marker → {start:[L,C], end:[L,C]}."""
    body = '> q\n\nText <!-- mdprc:{"v":1,"start":[3,5],"end":[3,18]} -->'
    result = parse_marker(body)
    assert result == {"start": [3, 5], "end": [3, 18]}


def test_parse_marker_valid_multi_line():
    body = '> q\n\nText <!-- mdprc:{"v":1,"start":[2,1],"end":[4,10]} -->'
    result = parse_marker(body)
    assert result == {"start": [2, 1], "end": [4, 10]}


def test_parse_marker_extra_keys_are_accepted():
    """AC-2: extra JSON keys are tolerated (forward-compatibility)."""
    body = '> q\n\nText <!-- mdprc:{"v":1,"start":[1,1],"end":[1,5],"extra":"ignored"} -->'
    result = parse_marker(body)
    assert result == {"start": [1, 1], "end": [1, 5]}


def test_parse_marker_whitespace_around_json_is_ok():
    body = '> q\n\nText <!--  mdprc:{"v":1,"start":[1,1],"end":[1,5]}  -->'
    result = parse_marker(body)
    assert result == {"start": [1, 1], "end": [1, 5]}


# ---------------------------------------------------------------------------
# parse_marker — rejected / ignored cases (all return None)
# ---------------------------------------------------------------------------


def test_parse_marker_absent_returns_none():
    """AC-2: comment without a marker → range null."""
    assert parse_marker("> quote\n\nPlain comment.") is None


def test_parse_marker_malformed_json_returns_none():
    """AC-2: malformed JSON → ignored."""
    body = "> q\n\nText <!-- mdprc:{bad json} -->"
    assert parse_marker(body) is None


def test_parse_marker_wrong_version_returns_none():
    """AC-2: wrong v → ignored (future-proofing)."""
    body = '> q\n\nText <!-- mdprc:{"v":2,"start":[1,1],"end":[1,5]} -->'
    assert parse_marker(body) is None


def test_parse_marker_missing_start_returns_none():
    body = '> q\n\nText <!-- mdprc:{"v":1,"end":[1,5]} -->'
    assert parse_marker(body) is None


def test_parse_marker_missing_end_returns_none():
    body = '> q\n\nText <!-- mdprc:{"v":1,"start":[1,1]} -->'
    assert parse_marker(body) is None


def test_parse_marker_non_integer_coords_returns_none():
    body = '> q\n\nText <!-- mdprc:{"v":1,"start":[1,"a"],"end":[1,5]} -->'
    assert parse_marker(body) is None


def test_parse_marker_wrong_array_length_returns_none():
    body = '> q\n\nText <!-- mdprc:{"v":1,"start":[1],"end":[1,5]} -->'
    assert parse_marker(body) is None


def test_parse_marker_inside_backtick_code_span_returns_none():
    """AC-2: marker inside a backtick code span is not at the end → ignored."""
    body = 'See `<!-- mdprc:{"v":1,"start":[1,1],"end":[1,5]} -->` for details.'
    assert parse_marker(body) is None


def test_parse_marker_inside_code_span_at_end_returns_none():
    """AC-2: marker wrapped in backticks at the end of body → body ends with backtick, not -->."""
    body = 'Text `<!-- mdprc:{"v":1,"start":[1,1],"end":[1,5]} -->`'
    assert parse_marker(body) is None


# ---------------------------------------------------------------------------
# Round-trip: encode then strip/parse
# ---------------------------------------------------------------------------


def test_round_trip_encode_parse():
    """encode_marker + parse_marker is a round-trip."""
    base = "> quote\n\nMy comment"
    body = base + encode_marker(5, 3, 5, 12)
    assert parse_marker(body) == {"start": [5, 3], "end": [5, 12]}
    assert strip_marker(body) == base


def test_round_trip_encode_strip():
    """encode_marker + strip_marker restores the original body."""
    base = "> quote\n\nAnother comment"
    body = base + encode_marker(1, 1, 2, 7)
    assert strip_marker(body) == base


@pytest.mark.parametrize(
    ("sl", "sc", "el", "ec"),
    [
        (1, 1, 1, 5),
        (3, 5, 3, 18),
        (2, 1, 4, 10),
        (10, 100, 20, 200),
    ],
)
def test_encode_parse_parametrized(sl, sc, el, ec):
    """AC-1 + AC-2: encode → append → parse recovers coordinates."""
    body = "text" + encode_marker(sl, sc, el, ec)
    result = parse_marker(body)
    assert result == {"start": [sl, sc], "end": [el, ec]}
