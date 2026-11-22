"""The provider interface every code host implements.

WO-001 defines the shape; the methods are filled in by the feature work orders:

| Method | Work order |
|---|---|
| ``parse_url``, ``get_pull_request``, ``list_changed_files`` | WO-002 |
| ``get_file``, ``get_raw`` | WO-003, WO-004 |
| ``create_comment`` | WO-005 |
| ``list_comments`` | WO-006 |
| ``reply``, ``update_comment``, ``delete_comment`` | WO-007 |

Each work order adds the data classes it needs to this module.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass


class ProviderError(Exception):
    """A code-host failure mapped to an HTTP status and a user-facing message (no secrets, no bodies)."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


@dataclass(frozen=True)
class PullRequestRef:
    owner: str
    repo: str
    number: int


class CodeHostProvider(ABC):
    #: short provider name, used in observability records ("github", "fake", ...)
    name: str

    @abstractmethod
    def parse_url(self, url: str) -> PullRequestRef:
        """Turn a pull request link into a reference; raise ProviderError(422, 'invalid_pr_url', ...) if it isn't one."""
