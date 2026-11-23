"""Integration tests: GET /api/prs through the app, fake and (canned-HTTP) GitHub provider.

WO-002, AC-2, AC-3, AC-5.
"""

from __future__ import annotations

import httpx

from app.observability import get_recorder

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


# ---- AC-3 end to end: GitHub errors reach the client as the envelope -------


def test_github_404_reaches_client_as_envelope(github_client):
    client = github_client([httpx.Response(404, json={"message": "Not Found"})])
    r = client.get("/api/prs", params={"url": "https://github.com/o/r/pull/9"})
    assert r.status_code == 404
    assert r.json() == {
        "error": {"code": "pr_not_found", "message": "Pull request not found or the token can't see it."}
    }


def test_github_rate_limit_reaches_client_as_429(github_client):
    client = github_client(
        [httpx.Response(403, headers={"x-ratelimit-remaining": "0", "x-ratelimit-reset": "1700000000"})]
    )
    r = client.get("/api/prs", params={"url": "https://github.com/o/r/pull/9"})
    assert r.status_code == 429 and r.json()["error"]["code"] == "rate_limited"
    out = get_recorder().recent(kind="outbound")
    assert out and out[0].target == "github" and out[0].status == 403
