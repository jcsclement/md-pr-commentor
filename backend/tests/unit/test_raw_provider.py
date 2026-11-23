"""Unit tests: get_raw on the GitHub provider (stubbed responses) and the fake provider (WO-004, AC-1)."""

import httpx
import pytest

from app.observability import get_recorder
from app.providers.base import ProviderError, PullRequestRef
from app.providers.fake import FakeProvider
from app.providers.github import GitHubProvider

REF = PullRequestRef("octo", "handbook", 7)


def _github(handler) -> GitHubProvider:
    return GitHubProvider("test-token", "https://api.example.test", transport=httpx.MockTransport(handler))


def test_github_get_raw_requests_raw_media_type_at_the_commit():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["accept"] = request.headers["accept"]
        return httpx.Response(200, content=b"\x89PNG-bytes")

    data = _github(handler).get_raw(REF, "docs/images/my flow.png", "abc123")
    assert data == b"\x89PNG-bytes"
    assert seen["url"] == "https://api.example.test/repos/octo/handbook/contents/docs/images/my%20flow.png?ref=abc123"
    assert seen["accept"] == "application/vnd.github.raw+json"


def test_github_get_raw_404_is_file_not_found():
    with pytest.raises(ProviderError) as exc:
        _github(lambda r: httpx.Response(404, json={"message": "Not Found"})).get_raw(REF, "missing.png", "abc")
    assert exc.value.status == 404 and exc.value.code == "file_not_found"


def test_github_get_raw_records_route_template_only():
    _github(lambda r: httpx.Response(200, content=b"x")).get_raw(REF, "docs/images/flow.png", "abc")
    rec = get_recorder().recent(kind="outbound")[0]
    assert rec.route == "/repos/{owner}/{repo}/contents/{path}"
    assert "flow.png" not in rec.route


def test_fake_get_raw_returns_fixture_bytes():
    data = FakeProvider().get_raw(REF, "docs/images/flow.png", "any")
    assert data.startswith(b"\x89PNG\r\n\x1a\n")


@pytest.mark.parametrize("path", ["docs/images/missing.png", "../../pr_7.json"])
def test_fake_get_raw_missing_or_outside_fixtures_is_404(path):
    with pytest.raises(ProviderError) as exc:
        FakeProvider().get_raw(REF, path, "any")
    assert exc.value.status == 404
