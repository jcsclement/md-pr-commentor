"""Code-host providers. API code depends on ``CodeHostProvider`` only (AGENTS.md rule 5)."""

from .base import CodeHostProvider, PullRequestRef, ProviderError
from .registry import get_provider

__all__ = ["CodeHostProvider", "PullRequestRef", "ProviderError", "get_provider"]
