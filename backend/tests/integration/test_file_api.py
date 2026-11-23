"""Integration tests: GET /api/prs/{owner}/{repo}/{number}/file (WO-003, AC-1, AC-2, AC-8)."""

from __future__ import annotations

import httpx

from app.observability import get_recorder

# ---- AC-2: file fetch returns expected shape --------------------------------


def test_get_file_returns_text_and_metadata(client):
    """AC-2: response has path, sha, text, changed_lines, commentable_lines, has_patch."""
    r = client.get("/api/prs/octo/handbook/7/file", params={"path": "README.md"})
    assert r.status_code == 200
    data = r.json()
    assert data["path"] == "README.md"
    assert data["sha"]
    assert "Handbook" in data["text"]
    assert data["has_patch"] is True
    assert isinstance(data["changed_lines"], list)
    assert isinstance(data["commentable_lines"], list)


def test_get_file_changed_lines_correct(client):
    """AC-2 / AC-3: changed_lines for README.md are the added lines from the patch."""
    r = client.get("/api/prs/octo/handbook/7/file", params={"path": "README.md"})
    data = r.json()
    # Patch adds lines 3, 4, 5 on the right side; context lines 1-2 are commentable only
    assert data["changed_lines"] == [3, 4, 5]
    assert data["commentable_lines"] == [1, 2, 3, 4, 5]


def test_get_file_new_file_all_changed(client):
    """AC-2: new file has all commentable lines also marked as changed."""
    r = client.get("/api/prs/octo/handbook/7/file", params={"path": "docs/guide.md"})
    assert r.status_code == 200
    data = r.json()
    assert data["changed_lines"] == data["commentable_lines"]
    assert data["has_patch"] is True


def test_get_file_renamed_file(client):
    """AC-2: renamed file (docs/setup.markdown) is fetchable."""
    r = client.get("/api/prs/octo/handbook/7/file", params={"path": "docs/setup.markdown"})
    assert r.status_code == 200
    data = r.json()
    assert data["path"] == "docs/setup.markdown"
    assert data["changed_lines"] == [1]


def test_get_file_removed_file_is_404(client):
    """AC-2: removed file returns 404 with code file_not_in_pr."""
    r = client.get("/api/prs/octo/handbook/7/file", params={"path": "docs/old.md"})
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "file_not_in_pr"


def test_get_file_non_markdown_is_404(client):
    """AC-2: non-Markdown file (src/app.py) returns 404 with code file_not_in_pr."""
    r = client.get("/api/prs/octo/handbook/7/file", params={"path": "src/app.py"})
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "file_not_in_pr"


def test_get_file_path_not_in_pr_is_404(client):
    """AC-2: path not in this PR at all returns 404 with code file_not_in_pr."""
    r = client.get("/api/prs/octo/handbook/7/file", params={"path": "not/in/pr.md"})
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "file_not_in_pr"


def test_get_file_unknown_pr_propagates_404(client):
    """AC-2: unknown PR propagates provider 404 to the client."""
    r = client.get("/api/prs/octo/handbook/999/file", params={"path": "README.md"})
    assert r.status_code == 404


# ---- AC-2: has_patch=False for file without patch via github_client ---------


def test_get_file_no_patch_has_patch_false(github_client):
    """AC-2: file with null patch returns has_patch=False and empty line lists."""
    pr_resp = httpx.Response(
        200,
        json={
            "number": 1,
            "title": "T",
            "state": "open",
            "merged": False,
            "user": {"login": "alice"},
            "base": {"sha": "base0"},
            "head": {"sha": "head0"},
            "html_url": "https://github.com/o/r/pull/1",
        },
    )
    # Single file, no patch key → ChangedFile.patch will be None
    files_resp = httpx.Response(
        200,
        json=[
            {
                "filename": "README.md",
                "status": "modified",
                "additions": 0,
                "deletions": 0,
            }
        ],
    )
    content_resp = httpx.Response(200, text="# Hello\n")

    client = github_client([pr_resp, files_resp, content_resp])
    r = client.get("/api/prs/o/r/1/file", params={"path": "README.md"})
    assert r.status_code == 200
    data = r.json()
    assert data["has_patch"] is False
    assert data["changed_lines"] == []
    assert data["commentable_lines"] == []
    assert data["text"] == "# Hello\n"


# ---- AC-1: 1 MB guard propagates through the app ---------------------------


def test_get_file_too_large_413(github_client):
    """AC-1: file over 1 MB returns 413 file_too_large."""
    pr_resp = httpx.Response(
        200,
        json={
            "number": 1,
            "title": "T",
            "state": "open",
            "merged": False,
            "user": {"login": "alice"},
            "base": {"sha": "base0"},
            "head": {"sha": "head0"},
            "html_url": "https://github.com/o/r/pull/1",
        },
    )
    files_resp = httpx.Response(
        200,
        json=[
            {
                "filename": "big.md",
                "status": "modified",
                "additions": 1,
                "deletions": 0,
                "patch": "@@ -0,0 +1 @@\n+line",
            }
        ],
    )
    content_resp = httpx.Response(200, text="x" * (1_048_576 + 1))

    client = github_client([pr_resp, files_resp, content_resp])
    r = client.get("/api/prs/o/r/1/file", params={"path": "big.md"})
    assert r.status_code == 413
    assert r.json()["error"]["code"] == "file_too_large"


# ---- AC-8: observability records GitHub calls --------------------------------


def test_get_file_records_all_outbound_calls(client):
    """AC-8: get_file records PR, files, and contents outbound calls."""
    client.get("/api/prs/octo/handbook/7/file", params={"path": "README.md"})
    routes = {r.route for r in get_recorder().recent(kind="outbound")}
    assert "/repos/{owner}/{repo}/pulls/{number}" in routes
    assert "/repos/{owner}/{repo}/pulls/{number}/files" in routes
    assert "/repos/{owner}/{repo}/contents/{path}" in routes


def test_get_file_outbound_calls_all_200(client):
    """AC-8: all outbound records for a successful get_file have status 200."""
    client.get("/api/prs/octo/handbook/7/file", params={"path": "README.md"})
    outbound = get_recorder().recent(kind="outbound")
    assert all(r.status == 200 for r in outbound)


def test_file_without_patch_has_no_changed_lines(client):
    """AC-2 / AC-6: GitHub sent no diff (PR 9) -> has_patch false, no changed or commentable lines."""
    r = client.get("/api/prs/octo/handbook/9/file", params={"path": "docs/reference.md"})
    assert r.status_code == 200
    data = r.json()
    assert data["has_patch"] is False
    assert data["changed_lines"] == [] and data["commentable_lines"] == []
    assert data["text"].startswith("# Reference")


def test_guide_fixture_changed_lines_cover_every_line(client):
    """AC-2: an added file (docs/guide.md) has every line changed, matching its text."""
    r = client.get("/api/prs/octo/handbook/7/file", params={"path": "docs/guide.md"})
    data = r.json()
    lines = data["text"].rstrip("\n").split("\n")
    assert data["changed_lines"] == list(range(1, len(lines) + 1))
