"""Unit tests for session store, state store, and next-path validation.

AC-1: state single-use and expiry.
AC-2: state consumed on callback; expired state rejected.
AC-3: session TTL / expiry / logout.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from app.auth.dependencies import validate_next
from app.auth.sessions import SessionStore
from app.auth.state import StateStore

# ---------------------------------------------------------------------------
# SessionStore — AC-3
# ---------------------------------------------------------------------------


def test_create_and_get_session():
    """AC-3: creating a session returns an id that can be retrieved."""
    store = SessionStore(ttl_hours=1)
    sid = store.create_session("alice", "Alice", "", "tok")
    s = store.get_session(sid)
    assert s is not None
    assert s.login == "alice"
    assert s.name == "Alice"
    assert s.token == "tok"


def test_get_missing_session_returns_none():
    """AC-3: unknown session id returns None."""
    store = SessionStore()
    assert store.get_session("no-such-id") is None


def test_delete_session():
    """AC-3: logout clears the session so subsequent gets return None."""
    store = SessionStore()
    sid = store.create_session("bob", "Bob", "", "t")
    store.delete_session(sid)
    assert store.get_session(sid) is None


def test_expired_session_returns_none(monkeypatch):
    """AC-3: an expired session is treated as absent."""
    store = SessionStore(ttl_hours=1)
    sid = store.create_session("carol", "Carol", "", "t")

    # Monkey-patch datetime in sessions module to simulate time passing.
    from app.auth import sessions as sess_mod

    future = datetime.now(UTC) + timedelta(hours=2)

    class _FakeUTC:
        @staticmethod
        def now(tz=None):
            return future

    monkeypatch.setattr(sess_mod, "datetime", _FakeUTC)
    assert store.get_session(sid) is None


def test_delete_nonexistent_session_is_noop():
    """AC-3: deleting a session that doesn't exist doesn't raise."""
    store = SessionStore()
    store.delete_session("ghost")  # must not raise


# ---------------------------------------------------------------------------
# StateStore — AC-1, AC-2
# ---------------------------------------------------------------------------


def test_create_and_consume_state():
    """AC-1: a state token created for a next_path is consumed exactly once."""
    store = StateStore()
    state = store.create_state("/pr/1")
    next_path = store.consume_state(state)
    assert next_path == "/pr/1"


def test_state_is_single_use():
    """AC-1: consuming the same state twice returns None on the second call."""
    store = StateStore()
    state = store.create_state("/")
    store.consume_state(state)
    assert store.consume_state(state) is None


def test_unknown_state_returns_none():
    """AC-2: an unrecognised state token is rejected."""
    store = StateStore()
    assert store.consume_state("bad-state") is None


def test_expired_state_returns_none(monkeypatch):
    """AC-2: a state token that has lived past 10 minutes is rejected."""
    store = StateStore()
    state = store.create_state("/dest")

    from app.auth import state as state_mod

    future = datetime.now(UTC) + timedelta(minutes=11)

    class _FakeUTC:
        @staticmethod
        def now(tz=None):
            return future

    monkeypatch.setattr(state_mod, "datetime", _FakeUTC)
    assert store.consume_state(state) is None


# ---------------------------------------------------------------------------
# validate_next — AC-1
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "path, expected",
    [
        (None, "/"),
        ("", "/"),
        ("/", "/"),
        ("/pr/octo/handbook/7", "/pr/octo/handbook/7"),
        ("/pr/octo/handbook/7?file=README.md", "/pr/octo/handbook/7?file=README.md"),
        ("https://evil.com", "/"),
        ("//evil.com", "/"),
        ("javascript:alert(1)", "/"),
        ("relative/path", "/"),
        ("/\\evil.com", "/"),
        ("/\\\\evil.com", "/"),
        ("/\t/evil.com", "/"),
        ("/pr/1\nLocation: https://evil.com", "/"),
    ],
)
def test_validate_next(path, expected):
    """AC-1: next is kept only when it is a same-app relative path."""
    assert validate_next(path) == expected
