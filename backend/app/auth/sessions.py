"""In-memory session store with configurable TTL (WO-010)."""

from __future__ import annotations

import secrets
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta


@dataclass
class SessionData:
    login: str
    name: str
    avatar_url: str
    token: str  # never reaches browser, logs or observability records
    expires_at: datetime
    # The session's GitHub provider (created on first use, with its caches); never serialised.
    provider: object | None = field(default=None, repr=False, compare=False)


class SessionStore:
    """Thread-safe in-memory store; a backend restart signs everyone out."""

    def __init__(self, ttl_hours: float = 8.0) -> None:
        self._ttl = timedelta(hours=ttl_hours)
        self._store: dict[str, SessionData] = {}

    def create_session(self, login: str, name: str, avatar_url: str, token: str) -> str:
        """Create a new session and return the opaque session id."""
        sid = secrets.token_hex(32)
        self._store[sid] = SessionData(
            login=login,
            name=name,
            avatar_url=avatar_url,
            token=token,
            expires_at=datetime.now(UTC) + self._ttl,
        )
        return sid

    def get_session(self, session_id: str) -> SessionData | None:
        """Return the session, or None if missing or expired."""
        entry = self._store.get(session_id)
        if entry is None:
            return None
        if datetime.now(UTC) >= entry.expires_at:
            del self._store[session_id]
            return None
        return entry

    def delete_session(self, session_id: str) -> None:
        self._store.pop(session_id, None)
