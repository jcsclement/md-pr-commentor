"""Integration tests: GET /api/prs/{owner}/{repo}/{number}/raw through the app (WO-004, AC-2, AC-5)."""

import httpx
import pytest

from app.observability import get_recorder

RAW = "/api/prs/octo/handbook/7/raw"


def test_serves_a_repository_image_with_safe_headers(client):
    r = client.get(RAW, params={"path": "docs/images/flow.png"})
    assert r.status_code == 200
    assert r.content.startswith(b"\x89PNG")
    assert r.headers["content-type"] == "image/png"
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["content-security-policy"] == "default-src 'none'; style-src 'unsafe-inline'"
    assert r.headers["cache-control"] == "private, max-age=3600"


def test_svg_is_served_as_svg_under_a_no_script_policy(client):
    r = client.get(RAW, params={"path": "docs/images/badge.svg"})
    assert r.status_code == 200
    assert r.headers["content-type"] == "image/svg+xml"
    assert "default-src 'none'" in r.headers["content-security-policy"]


def test_dot_segments_are_resolved(client):
    r = client.get(RAW, params={"path": "docs/sub/../images/./flow.png"})
    assert r.status_code == 200


@pytest.mark.parametrize("path", ["../pr_7.json", "/etc/passwd.png", "https://evil.example/x.png", "//evil/x.png"])
def test_paths_outside_the_repo_are_400(client, path):
    r = client.get(RAW, params={"path": path})
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "invalid_path"


def test_non_images_are_415(client):
    r = client.get(RAW, params={"path": "src/app.py"})
    assert r.status_code == 415
    assert r.json()["error"]["code"] == "unsupported_media_type"


def test_missing_image_is_404(client):
    r = client.get(RAW, params={"path": "docs/images/missing.png"})
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "file_not_found"


def _pr_payload() -> dict:
    return {
        "number": 1,
        "title": "t",
        "state": "open",
        "merged": False,
        "user": {"login": "a"},
        "base": {"sha": "base1"},
        "head": {"sha": "head1"},
        "html_url": "https://github.com/o/r/pull/1",
    }


def test_private_repo_image_is_fetched_with_the_token_at_head(github_client):
    """AC-2: the real GitHub provider fetches the image at the PR head with the backend's token."""
    client = github_client([httpx.Response(200, json=_pr_payload()), httpx.Response(200, content=b"\x89PNGprivate")])
    r = client.get("/api/prs/o/r/1/raw", params={"path": "docs/a.png"})
    assert r.status_code == 200 and r.content == b"\x89PNGprivate"
    contents = client.github_requests[1]
    assert contents.url.path == "/repos/o/r/contents/docs/a.png"
    assert contents.url.params["ref"] == "head1"
    assert contents.headers["authorization"] == "Bearer test-token"
    assert "test-token" not in r.text


def test_images_over_10_mb_are_413(github_client):
    big = b"\x89PNG" + b"0" * (10 * 1024 * 1024)
    client = github_client([httpx.Response(200, json=_pr_payload()), httpx.Response(200, content=big)])
    r = client.get("/api/prs/o/r/1/raw", params={"path": "docs/big.png"})
    assert r.status_code == 413
    assert r.json()["error"]["code"] == "file_too_large"


def test_raw_calls_are_recorded_with_templates_only(client):
    """AC-5: observability keeps the route template, never the image path."""
    client.get(RAW, params={"path": "docs/images/flow.png"})
    inbound = get_recorder().recent(kind="inbound")[0]
    outbound = [r.route for r in get_recorder().recent(kind="outbound")]
    assert inbound.route == "/api/prs/{owner}/{repo}/{number}/raw"
    assert "/repos/{owner}/{repo}/contents/{path}" in outbound
    assert not any("flow.png" in route for route in outbound + [inbound.route])
