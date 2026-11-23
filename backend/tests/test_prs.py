"""Tests for GET /api/prs — PR lookup and Markdown file listing (WO-002, AC-1..AC-5)."""

from __future__ import annotations

import httpx
import pytest

from app.observability import get_recorder
from app.providers.base import ChangedFile, PullRequest, PullRequestRef, ProviderError
from app.providers.fake import FakeProvider
from app.providers.github import GitHubProvider

# ---- shared stubs -----------------------------------------------------------

_PR_PAYLOAD = {
    "number": 42,
    "title": "Fix bug",
    "state": "open",
    "merged": False,
    "user": {"login": "alice"},
    "base": {"sha": "base000"},
    "head": {"sha": "head000"},
    "html_url": "https://github.com/o/r/pull/42",
}

_FILES_PAYLOAD = [
    {"filename": "README.md", "status": "modified", "additions": 2, "deletions": 1,
     "patch": "@@ -1 +1 @@\n-old\n+new"},
    {"filename": "src/app.py", "status": "added", "additions": 10, "deletions": 0,
     "patch": "@@ -0,0 +1,10 @@\n+code"},
]


def _stub_github(monkeypatch, responses: list[httpx.Response]) -> GitHubProvider:
    """Return a GitHubProvider whose HTTP calls return the given responses in order."""
    it = iter(responses)

    def fake_req(self, method, url, headers=None, **kwargs):
        return next(it)

    monkeypatch.setattr(httpx.Client, "request", fake_req)
    return GitHubProvider("test-token", "https://api.example.test")


# ---- AC-1: both providers implement get_pull_request / list_changed_files ---

class TestFakeProvider:
    def test_get_pull_request_pr7(self):
        pr = FakeProvider().get_pull_request(PullRequestRef("octo", "handbook", 7))
        assert pr.number == 7
        assert pr.title == "Update documentation"
        assert pr.state == "open"
        assert pr.author == "alice"
        assert pr.head_sha
        assert pr.base_sha

    def test_list_changed_files_pr7_returns_all_files(self):
        files, truncated = FakeProvider().list_changed_files(PullRequestRef("octo", "handbook", 7))
        paths = {f.path for f in files}
        assert paths == {
            "README.md", "docs/guide.md", "docs/setup.markdown",
            "docs/old.md", "src/app.py", "docs/images/flow.png",
        }
        assert not truncated

    def test_list_changed_files_pr7_rename_has_previous_path(self):
        files, _ = FakeProvider().list_changed_files(PullRequestRef("octo", "handbook", 7))
        renamed = next(f for f in files if f.status == "renamed")
        assert renamed.path == "docs/setup.markdown"
        assert renamed.previous_path == "docs/install.md"

    def test_list_changed_files_pr7_removed_file_present(self):
        files, _ = FakeProvider().list_changed_files(PullRequestRef("octo", "handbook", 7))
        removed = next(f for f in files if f.status == "removed")
        assert removed.path == "docs/old.md"
        assert removed.patch is None

    def test_list_changed_files_pr8_no_markdown(self):
        files, _ = FakeProvider().list_changed_files(PullRequestRef("octo", "handbook", 8))
        md = [f for f in files if f.path.lower().endswith((".md", ".markdown"))]
        assert md == []

    def test_get_pull_request_unknown_pr_raises_404(self):
        with pytest.raises(ProviderError) as exc:
            FakeProvider().get_pull_request(PullRequestRef("octo", "handbook", 999))
        assert exc.value.status == 404 and exc.value.code == "pr_not_found"

    def test_list_changed_files_unknown_pr_raises_404(self):
        with pytest.raises(ProviderError) as exc:
            FakeProvider().list_changed_files(PullRequestRef("octo", "handbook", 999))
        assert exc.value.status == 404 and exc.value.code == "pr_not_found"


class TestGitHubProviderMethods:
    def test_get_pull_request_parses_response(self, monkeypatch):
        gh = _stub_github(monkeypatch, [httpx.Response(200, json=_PR_PAYLOAD)])
        pr = gh.get_pull_request(PullRequestRef("o", "r", 42))
        assert pr.number == 42
        assert pr.title == "Fix bug"
        assert pr.state == "open"
        assert pr.author == "alice"
        assert pr.base_sha == "base000"
        assert pr.head_sha == "head000"

    def test_get_pull_request_merged_state(self, monkeypatch):
        payload = {**_PR_PAYLOAD, "state": "closed", "merged": True}
        gh = _stub_github(monkeypatch, [httpx.Response(200, json=payload)])
        pr = gh.get_pull_request(PullRequestRef("o", "r", 42))
        assert pr.state == "merged"

    def test_list_changed_files_single_page(self, monkeypatch):
        gh = _stub_github(monkeypatch, [httpx.Response(200, json=_FILES_PAYLOAD)])
        files, truncated = gh.list_changed_files(PullRequestRef("o", "r", 42))
        assert len(files) == 2
        assert files[0].path == "README.md"
        assert files[0].previous_path is None
        assert files[1].path == "src/app.py"
        assert not truncated

    def test_list_changed_files_rename_has_previous_path(self, monkeypatch):
        payload = [{"filename": "new.md", "previous_filename": "old.md", "status": "renamed",
                    "additions": 1, "deletions": 1, "patch": "@@ .."}]
        gh = _stub_github(monkeypatch, [httpx.Response(200, json=payload)])
        files, _ = gh.list_changed_files(PullRequestRef("o", "r", 1))
        assert files[0].previous_path == "old.md"


# ---- AC-2: GET /api/prs returns PR + Markdown files only -------------------

def test_get_prs_returns_pr_summary(client):
    r = client.get("/api/prs", params={"url": "https://github.com/octo/handbook/pull/7"})
    assert r.status_code == 200
    data = r.json()
    assert data["number"] == 7
    assert data["title"] == "Update documentation"
    assert data["state"] == "open"
    assert data["author"] == "alice"
    assert "head_sha" in data and data["head_sha"]
    assert "base_sha" in data and data["base_sha"]
    assert "html_url" in data


def test_get_prs_filters_to_markdown_files_only(client):
    r = client.get("/api/prs", params={"url": "https://github.com/octo/handbook/pull/7"})
    assert r.status_code == 200
    paths = {f["path"] for f in r.json()["markdown_files"]}
    assert paths == {"README.md", "docs/guide.md", "docs/setup.markdown", "docs/old.md"}
    assert "src/app.py" not in paths
    assert "docs/images/flow.png" not in paths


def test_get_prs_includes_previous_path_for_rename(client):
    r = client.get("/api/prs", params={"url": "https://github.com/octo/handbook/pull/7"})
    files = r.json()["markdown_files"]
    renamed = next(f for f in files if f["status"] == "renamed")
    assert renamed["previous_path"] == "docs/install.md"


def test_get_prs_no_markdown_files_pr8(client):
    r = client.get("/api/prs", params={"url": "https://github.com/octo/handbook/pull/8"})
    assert r.status_code == 200
    assert r.json()["markdown_files"] == []


def test_get_prs_invalid_url_is_422(client):
    r = client.get("/api/prs", params={"url": "https://github.com/not-a-pr"})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_pr_url"


def test_get_prs_missing_url_param_is_422(client):
    r = client.get("/api/prs")
    assert r.status_code == 422


# ---- AC-3: GitHub error mapping ---------------------------------------------

def test_github_404_maps_to_pr_not_found(monkeypatch):
    gh = _stub_github(monkeypatch, [httpx.Response(404, json={"message": "Not Found"})])
    with pytest.raises(ProviderError) as exc:
        gh.get_pull_request(PullRequestRef("o", "r", 999))
    assert exc.value.status == 404 and exc.value.code == "pr_not_found"


def test_github_401_maps_to_auth_failed(monkeypatch):
    gh = _stub_github(monkeypatch, [httpx.Response(401, json={"message": "Requires authentication"})])
    with pytest.raises(ProviderError) as exc:
        gh.get_pull_request(PullRequestRef("o", "r", 1))
    assert exc.value.status == 502 and exc.value.code == "github_auth_failed"


def test_github_403_rate_limit_maps_to_429(monkeypatch):
    headers = {"x-ratelimit-remaining": "0", "x-ratelimit-reset": "1700000000"}
    gh = _stub_github(monkeypatch, [
        httpx.Response(403, headers=headers, json={"message": "API rate limit exceeded"}),
    ])
    with pytest.raises(ProviderError) as exc:
        gh.get_pull_request(PullRequestRef("o", "r", 1))
    assert exc.value.status == 429 and exc.value.code == "rate_limited"
    assert "1700000000" in exc.value.message


def test_github_network_error_maps_to_502(monkeypatch):
    def raise_network(self, method, url, headers=None, **kwargs):
        raise httpx.ConnectError("connection refused", request=httpx.Request(method, url))

    monkeypatch.setattr(httpx.Client, "request", raise_network)
    gh = GitHubProvider("token", "https://api.example.test")
    with pytest.raises(ProviderError) as exc:
        gh.get_pull_request(PullRequestRef("o", "r", 1))
    assert exc.value.status == 502 and exc.value.code == "github_unreachable"


# ---- AC-4: pagination and 3000-file truncation ------------------------------

def test_github_list_changed_files_paginates(monkeypatch):
    page1 = [
        {"filename": f"file{i}.txt", "status": "modified", "additions": 1, "deletions": 0}
        for i in range(100)
    ]
    page2 = [{"filename": "file100.txt", "status": "added", "additions": 2, "deletions": 0}]

    def paged_req(self, method, url, headers=None, params=None, **kwargs):
        page = (params or {}).get("page", 1)
        if page == 1:
            return httpx.Response(200, json=page1)
        if page == 2:
            return httpx.Response(200, json=page2)
        return httpx.Response(200, json=[])

    monkeypatch.setattr(httpx.Client, "request", paged_req)
    gh = GitHubProvider("token", "https://api.example.test")
    files, truncated = gh.list_changed_files(PullRequestRef("o", "r", 1))
    assert len(files) == 101
    assert not truncated


def test_github_list_changed_files_truncated_at_3000(monkeypatch):
    full_page = [
        {"filename": f"file{i}.txt", "status": "modified", "additions": 1, "deletions": 0}
        for i in range(100)
    ]
    call_count = [0]

    def many_pages_req(self, method, url, headers=None, params=None, **kwargs):
        call_count[0] += 1
        # Return 100 files for each of 30 calls, then nothing.
        if call_count[0] <= 30:
            return httpx.Response(200, json=full_page)
        return httpx.Response(200, json=[])

    monkeypatch.setattr(httpx.Client, "request", many_pages_req)
    gh = GitHubProvider("token", "https://api.example.test")
    files, truncated = gh.list_changed_files(PullRequestRef("o", "r", 1))
    assert len(files) == 3000
    assert truncated


# ---- AC-5: observability records for one GET /api/prs -----------------------

def test_get_prs_records_outbound_calls(client):
    client.get("/api/prs", params={"url": "https://github.com/octo/handbook/pull/7"})
    routes = {r.route for r in get_recorder().recent(kind="outbound")}
    assert "/repos/{owner}/{repo}/pulls/{number}" in routes
    assert "/repos/{owner}/{repo}/pulls/{number}/files" in routes


def test_get_prs_outbound_records_have_status_200(client):
    client.get("/api/prs", params={"url": "https://github.com/octo/handbook/pull/7"})
    outbound = get_recorder().recent(kind="outbound")
    assert all(r.status == 200 for r in outbound)
    assert all(r.target == "fake" for r in outbound)
