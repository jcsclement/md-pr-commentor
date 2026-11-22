"""Fake provider: sample pull requests from fixtures, no network. Used by every test and the e2e suite.

Fixtures live in ``app/providers/fixtures/``; WO-002 onwards add sample PRs, files and comments there. Calls are
recorded through observability exactly like the real provider's, so observability tests run against it.
"""

from __future__ import annotations

from .base import CodeHostProvider, PullRequestRef
from .github import GitHubProvider


class FakeProvider(CodeHostProvider):
    name = "fake"
    configured = True

    def parse_url(self, url: str) -> PullRequestRef:
        # The fake serves GitHub-style links, so it accepts exactly what the real provider accepts.
        return GitHubProvider.parse_url(self, url)  # type: ignore[arg-type]
