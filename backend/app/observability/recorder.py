"""In-memory ring buffer of call records, optionally appended to a JSON-lines file."""

from __future__ import annotations

import json
import threading
import time
import uuid
from collections import deque
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal

_correlation_id: ContextVar[str | None] = ContextVar("correlation_id", default=None)

# Keys that must never appear in a record (guarded in tests/test_observability.py).
FORBIDDEN_KEYS = {"authorization", "token", "body", "content", "headers"}


def correlation_id() -> str:
    """The current request's correlation id (one is created outside a request)."""
    cid = _correlation_id.get()
    if cid is None:
        cid = uuid.uuid4().hex[:16]
        _correlation_id.set(cid)
    return cid


def set_correlation_id(cid: str | None) -> object:
    return _correlation_id.set(cid)


@dataclass
class CallRecord:
    kind: Literal["inbound", "outbound"]
    target: str  # "app" for inbound, provider name ("github", "fake") for outbound
    method: str
    route: str  # route template, e.g. "/repos/{owner}/{repo}/pulls/{number}" — never a filled-in URL with secrets
    correlation_id: str
    started_at: str = field(default_factory=lambda: datetime.now(UTC).isoformat())
    status: int | None = None
    duration_ms: float | None = None
    rate_limit_remaining: int | None = None
    error: str | None = None  # exception class name only


class Recorder:
    def __init__(self, log_path: str = "", maxlen: int = 2000) -> None:
        self._records: deque[CallRecord] = deque(maxlen=maxlen)
        self._lock = threading.Lock()
        self._log_path = Path(log_path) if log_path else None

    def add(self, record: CallRecord) -> None:
        with self._lock:
            self._records.append(record)
            if self._log_path:
                self._log_path.parent.mkdir(parents=True, exist_ok=True)
                with self._log_path.open("a", encoding="utf-8") as fh:
                    fh.write(json.dumps(asdict(record)) + "\n")

    def recent(self, limit: int = 100, kind: str | None = None) -> list[CallRecord]:
        with self._lock:
            items = [r for r in self._records if kind is None or r.kind == kind]
        return items[-limit:][::-1]


_recorder: Recorder | None = None


def get_recorder() -> Recorder:
    global _recorder
    if _recorder is None:
        from app.config import get_settings

        _recorder = Recorder(get_settings().observability_log)
    return _recorder


def reset_recorder(log_path: str = "") -> Recorder:
    global _recorder
    _recorder = Recorder(log_path)
    return _recorder


@contextmanager
def record_call(
    target: str, method: str, route: str, kind: Literal["inbound", "outbound"] = "outbound"
) -> Iterator[CallRecord]:
    """Time a call and record it. Set ``rec.status`` / ``rec.rate_limit_remaining`` inside the block."""
    rec = CallRecord(kind=kind, target=target, method=method.upper(), route=route, correlation_id=correlation_id())
    start = time.perf_counter()
    try:
        yield rec
    except Exception as exc:
        rec.error = type(exc).__name__
        raise
    finally:
        rec.duration_ms = round((time.perf_counter() - start) * 1000, 2)
        get_recorder().add(rec)
