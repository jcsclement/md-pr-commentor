"""Observability: every request into the app and every outbound call to a code host is recorded.

Rule (AGENTS.md #1): new outbound calls go through ``record_call``. Records never hold tokens, Authorization headers,
or file / comment bodies — only method, route template, status, latency, rate-limit remaining and correlation id.
"""

from .recorder import (
    CallRecord,
    correlation_id,
    get_recorder,
    record_call,
    reset_recorder,
)

__all__ = ["CallRecord", "correlation_id", "get_recorder", "record_call", "reset_recorder"]
