"""Picks the provider from settings (PROVIDER=github|fake)."""

from __future__ import annotations

from functools import lru_cache

from app.config import get_settings

from .base import CodeHostProvider


@lru_cache
def get_provider() -> CodeHostProvider:
    settings = get_settings()
    if settings.provider == "fake":
        from .fake import FakeProvider

        return FakeProvider()
    from .github import GitHubProvider

    return GitHubProvider(settings.github_token, settings.github_api_url)
