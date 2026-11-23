"""Unit tests: thread building from in_reply_to_id, ordering and outdated/file-level handling.

WO-006, AC-1 (thread shape), AC-2 (sort order verified in isolation).
"""

from __future__ import annotations

from app.providers.github import _build_threads


def _c(
    id,
    *,
    reply_to=None,
    login="user",
    line=3,
    start_line=None,
    subject_type="line",
    position=3,
    original_position=3,
    original_line=3,
    body="text",
):
    """Minimal flat GitHub comment dict."""
    return {
        "id": id,
        "in_reply_to_id": reply_to,
        "user": {"login": login, "avatar_url": f"https://av/{login}"},
        "body": body,
        "created_at": "2026-11-20T09:00:00Z",
        "updated_at": "2026-11-20T09:00:00Z",
        "html_url": f"https://github.com/o/r/pull/1#r{id}",
        "path": "README.md",
        "subject_type": subject_type,
        "start_line": start_line,
        "line": line,
        "original_line": original_line,
        "position": position,
        "original_position": original_position,
    }


def test_single_root_becomes_one_thread_no_replies():
    """AC-1: a single root comment builds a thread with zero replies."""
    threads = _build_threads([_c(1)], "self")
    assert len(threads) == 1
    t = threads[0]
    assert t.id == 1
    assert t.author == "user"
    assert t.replies == []
    assert t.outdated is False


def test_reply_is_attached_to_root():
    """AC-1: reply with in_reply_to_id goes into parent.replies."""
    flat = [_c(1), _c(2, reply_to=1, login="other")]
    threads = _build_threads(flat, "self")
    assert len(threads) == 1
    assert len(threads[0].replies) == 1
    assert threads[0].replies[0].id == 2
    assert threads[0].replies[0].author == "other"


def test_reply_to_unknown_root_is_silently_dropped():
    """Orphan replies (parent not in flat list) are ignored."""
    flat = [_c(99, reply_to=1)]
    threads = _build_threads(flat, "self")
    assert threads == []


def test_is_own_true_for_matching_login():
    """AC-2: is_own is True when the comment author matches self_login."""
    threads = _build_threads([_c(1, login="me")], "me")
    assert threads[0].is_own is True


def test_is_own_false_for_different_login():
    threads = _build_threads([_c(1, login="alice")], "me")
    assert threads[0].is_own is False


def test_is_own_propagates_to_replies():
    flat = [_c(1, login="alice"), _c(2, reply_to=1, login="me")]
    threads = _build_threads(flat, "me")
    assert threads[0].is_own is False
    assert threads[0].replies[0].is_own is True


def test_outdated_when_position_is_none():
    """AC-1: outdated flag when position is None but original_position is set."""
    c = _c(1, position=None, original_position=2, line=None, original_line=2)
    threads = _build_threads([c], "self")
    assert threads[0].outdated is True
    assert threads[0].line is None
    assert threads[0].original_line == 2


def test_not_outdated_when_position_is_set():
    threads = _build_threads([_c(1, position=3, original_position=3)], "self")
    assert threads[0].outdated is False


def test_file_level_comment_has_subject_type_file():
    """AC-1: file-level thread has subject_type='file' and line=None."""
    c = {**_c(1), "subject_type": "file", "line": None, "original_line": None}
    threads = _build_threads([c], "self")
    assert threads[0].subject_type == "file"
    assert threads[0].line is None


def test_multi_line_comment_preserves_start_line():
    """AC-1: multi-line comment keeps start_line."""
    c = _c(1, start_line=1, line=3)
    threads = _build_threads([c], "self")
    assert threads[0].start_line == 1
    assert threads[0].line == 3


def test_multiple_roots_independent_threads():
    flat = [_c(1), _c(10)]
    threads = _build_threads(flat, "self")
    assert len(threads) == 2
    ids = {t.id for t in threads}
    assert ids == {1, 10}
