"""FastAPI dependency: per-session CodeHostProvider and next-path validation (WO-010)."""

from __future__ import annotations

from fastapi import Request

from app.config import get_settings
from app.providers import ProviderError
from app.providers.base import CodeHostProvider


def validate_next(next_path: str | None) -> str:
    """Return next_path only when it is a safe same-app relative path; otherwise '/'."""
    if not next_path:
        return "/"
    # Browsers treat "\\" like "/" ("/\\evil.com" -> "//evil.com") and drop tabs / newlines in URLs, so any of them
    # could turn a relative path into another site: refuse them outright (open redirect after sign-in).
    if any(c == "\\" or ord(c) < 0x20 or ord(c) == 0x7F for c in next_path):
        return "/"
    if next_path.startswith("/") and "://" not in next_path and not next_path.startswith("//"):
        return next_path
    return "/"


def get_session_provider(request: Request) -> CodeHostProvider:
    """Dependency injected into every protected route (replaces the global get_provider call).

    For fake provider: returns a FakeProvider bound to the session's login, sharing the app's
    comment state so all sessions see the same in-memory comments.
    For github provider: returns a GitHubProvider initialised with the session's access token.
    Falls back to the env token when ALLOW_ENV_TOKEN=true and no session exists.
    Raises ProviderError(401, 'not_signed_in') when no valid auth source is available.
    """
    from app.providers import registry

    settings = get_settings()

    session_id = request.cookies.get("mdprc_session")
    session = request.app.state.session_store.get_session(session_id) if session_id else None

    if settings.provider == "fake":
        if session:
            from app.providers.fake import FakeProvider

            return FakeProvider(login=session.login, comment_state=request.app.state.fake_comment_state)
        if settings.allow_env_token:
            from app.providers.fake import FakeProvider

            return FakeProvider(login="fake-reviewer", comment_state=request.app.state.fake_comment_state)
        raise ProviderError(401, "not_signed_in", "Sign in to use this feature.")

    # GitHub provider
    if session:
        from app.providers.github import GitHubProvider

        # One provider per session: it caches the user's login and comment authors, so ownership checks (WO-007)
        # don't call GitHub again on every request. Dropped with the session on sign-out or expiry.
        if session.provider is None:
            session.provider = GitHubProvider(session.token, settings.github_api_url, transport=registry.test_transport)
        return session.provider

    if settings.allow_env_token and settings.github_token:
        return registry.get_provider()

    raise ProviderError(401, "not_signed_in", "Sign in to use this feature.")
