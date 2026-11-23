"""Unit tests: get_file on GitHub (stubbed HTTP) and FakeProvider; 1 MB guard (WO-003, AC-1)."""

from __future__ import annotations

import httpx
import pytest

from app.observability import get_recorder, reset_recorder
from app.providers.base import ProviderError, PullRequestRef
from app.providers.fake import FakeProvider
from app.providers.github import GitHubProvider

_REF7 = PullRequestRef("octo", "handbook", 7)


def _stub_github(monkeypatch, responses) -> GitHubProvider:
    it = iter(responses)

    def fake_req(self, method, url, headers=None, **kwargs):
        return next(it)

    monkeypatch.setattr(httpx.Client, "request", fake_req)
    return GitHubProvider("test-token", "https://api.example.test")


# --- FakeProvider ---


class TestFakeProviderGetFile:
    def test_returns_readme_text(self):
        """AC-1: fake provider returns fixture text for README.md."""
        text = FakeProvider().get_file(_REF7, "README.md", "abc0002")
        assert "Handbook" in text

    def test_returns_guide_text(self):
        """AC-1: fake provider returns fixture text for docs/guide.md."""
        text = FakeProvider().get_file(_REF7, "docs/guide.md", "abc0002")
        assert "Guide" in text

    def test_returns_setup_markdown_text(self):
        """AC-1: fake provider returns fixture text for docs/setup.markdown."""
        text = FakeProvider().get_file(_REF7, "docs/setup.markdown", "abc0002")
        assert text  # non-empty

    def test_unknown_path_raises_404(self):
        """AC-1: fake raises 404 for a path not in the fixture."""
        with pytest.raises(ProviderError) as exc:
            FakeProvider().get_file(_REF7, "nonexistent.md", "abc0002")
        assert exc.value.status == 404

    def test_unknown_pr_raises_404(self):
        """AC-1: fake raises 404 for an unknown PR number."""
        with pytest.raises(ProviderError) as exc:
            FakeProvider().get_file(PullRequestRef("octo", "handbook", 999), "README.md", "abc0002")
        assert exc.value.status == 404

    def test_records_outbound_call(self):
        """AC-1: fake records get_file outbound call via observability."""
        reset_recorder()
        FakeProvider().get_file(_REF7, "README.md", "abc0002")
        routes = {r.route for r in get_recorder().recent(kind="outbound")}
        assert "/repos/{owner}/{repo}/contents/{path}" in routes

    def test_outbound_record_has_status_200(self):
        """AC-1: successful get_file records status 200."""
        reset_recorder()
        FakeProvider().get_file(_REF7, "README.md", "abc0002")
        records = get_recorder().recent(kind="outbound")
        assert records and records[0].status == 200


# --- GitHubProvider ---


class TestGitHubProviderGetFile:
    def test_returns_file_text(self, monkeypatch):
        """AC-1: GitHub provider returns raw text from response body."""
        gh = _stub_github(monkeypatch, [httpx.Response(200, text="# Hello\n")])
        text = gh.get_file(_REF7, "README.md", "abc0002")
        assert text == "# Hello\n"

    def test_1mb_guard_raises_413(self, monkeypatch):
        """AC-1: file over 1 MB raises file_too_large (413)."""
        big = "x" * (1_048_576 + 1)
        gh = _stub_github(monkeypatch, [httpx.Response(200, text=big)])
        with pytest.raises(ProviderError) as exc:
            gh.get_file(_REF7, "big.md", "abc0002")
        assert exc.value.status == 413 and exc.value.code == "file_too_large"

    def test_exactly_1mb_is_allowed(self, monkeypatch):
        """AC-1: file of exactly 1 MB (not over) is accepted."""
        exactly = "x" * 1_048_576
        gh = _stub_github(monkeypatch, [httpx.Response(200, text=exactly)])
        text = gh.get_file(_REF7, "README.md", "abc0002")
        assert len(text) == 1_048_576

    def test_404_raises_provider_error(self, monkeypatch):
        """AC-1: GitHub 404 → ProviderError with status 404."""
        gh = _stub_github(monkeypatch, [httpx.Response(404, json={"message": "Not Found"})])
        with pytest.raises(ProviderError) as exc:
            gh.get_file(_REF7, "gone.md", "abc0002")
        assert exc.value.status == 404

    def test_records_outbound_call(self, monkeypatch):
        """AC-1: GitHub provider records get_file outbound call."""
        reset_recorder()
        gh = _stub_github(monkeypatch, [httpx.Response(200, text="# Hi")])
        gh.get_file(_REF7, "README.md", "abc0002")
        routes = {r.route for r in get_recorder().recent(kind="outbound")}
        assert "/repos/{owner}/{repo}/contents/{path}" in routes
