"""Single-use OAuth state store with 10-minute TTL (WO-010)."""

from __future__ import annotations

import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta


@dataclass
class _StateEntry:
    next_path: str
    expires_at: datetime


class StateStore:
    _TTL = timedelta(minutes=10)

    def __init__(self) -> None:
        self._store: dict[str, _StateEntry] = {}

    def create_state(self, next_path: str) -> str:
        """Return a fresh opaque state token for the given return path."""
        state = secrets.token_hex(32)
        self._store[state] = _StateEntry(
            next_path=next_path,
            expires_at=datetime.now(UTC) + self._TTL,
        )
        return state

    def consume_state(self, state: str) -> str | None:
        """Return next_path and remove the state (single-use). None if missing or expired."""
        entry = self._store.pop(state, None)
        if entry is None:
            return None
        if datetime.now(UTC) >= entry.expires_at:
            return None
        return entry.next_path
