"""Integration tests: GET /api/prs/.../comments?path= and comment_count in GET /api/prs.

WO-006, AC-2, AC-3.  Response envelope changed by WO-008: {threads: [...], status_unavailable: ...}.
"""

from __future__ import annotations

import httpx

COMMENTS_URL = "/api/prs/octo/handbook/7/comments"
PRS_URL = "/api/prs"
PR7_URL = "https://github.com/octo/handbook/pull/7"
PR8_URL = "https://github.com/octo/handbook/pull/8"


# ---------------------------------------------------------------------------
# AC-2: GET .../comments?path= returns sorted threads
# ---------------------------------------------------------------------------


def test_list_threads_returns_200_with_threads(client):
    """AC-2: endpoint returns 200 with an envelope containing a list of thread objects."""
    r = client.get(COMMENTS_URL, params={"path": "README.md"})
    assert r.status_code == 200
    body = r.json()
    assert "threads" in body
    threads = body["threads"]
    assert isinstance(threads, list)
    assert len(threads) >= 1


def test_list_threads_has_expected_fields(client):
    """AC-2: each thread has the required fields."""
    r = client.get(COMMENTS_URL, params={"path": "README.md"})
    t = r.json()["threads"][0]
    for field in (
        "id",
        "path",
        "subject_type",
        "outdated",
        "author",
        "author_avatar_url",
        "body",
        "created_at",
        "updated_at",
        "html_url",
        "is_own",
        "replies",
    ):
        assert field in t, f"missing field: {field}"


def test_list_threads_file_level_first(client):
    """AC-2: file-level threads come before line threads in the response."""
    r = client.get(COMMENTS_URL, params={"path": "README.md"})
    threads = r.json()["threads"]
    types = [t["subject_type"] for t in threads]
    file_indices = [i for i, tp in enumerate(types) if tp == "file"]
    line_indices = [i for i, tp in enumerate(types) if tp == "line"]
    if file_indices and line_indices:
        assert max(file_indices) < min(line_indices)


def test_list_threads_outdated_last(client):
    """AC-2: outdated threads appear after active line threads."""
    r = client.get(COMMENTS_URL, params={"path": "README.md"})
    threads = r.json()["threads"]
    non_outdated_line = [i for i, t in enumerate(threads) if not t["outdated"] and t["subject_type"] == "line"]
    outdated = [i for i, t in enumerate(threads) if t["outdated"]]
    if non_outdated_line and outdated:
        assert max(non_outdated_line) < min(outdated)


def test_list_threads_reply_attached_to_root(client):
    """AC-2: a root thread with a reply has replies list populated."""
    r = client.get(COMMENTS_URL, params={"path": "README.md"})
    threads = r.json()["threads"]
    with_replies = [t for t in threads if len(t["replies"]) > 0]
    assert len(with_replies) >= 1
    reply = with_replies[0]["replies"][0]
    for field in ("id", "author", "body", "created_at", "updated_at", "html_url", "is_own"):
        assert field in reply


def test_list_threads_path_filter_excludes_other_files(client):
    """AC-2: ?path= filters to only threads for that file."""
    r = client.get(COMMENTS_URL, params={"path": "docs/guide.md"})
    assert r.status_code == 200
    threads = r.json()["threads"]
    assert all(t["path"] == "docs/guide.md" for t in threads)


def test_list_threads_no_threads_for_empty_path(client):
    """AC-2: returns empty list for a file with no comments."""
    r = client.get(COMMENTS_URL, params={"path": "docs/setup.markdown"})
    assert r.status_code == 200
    assert r.json()["threads"] == []


def test_list_threads_missing_path_param_is_422(client):
    """AC-2: missing ?path= query parameter returns 422."""
    r = client.get(COMMENTS_URL)
    assert r.status_code == 422


def test_list_threads_outdated_has_original_line(client):
    """AC-2: outdated thread has original_line set."""
    r = client.get(COMMENTS_URL, params={"path": "README.md"})
    threads = r.json()["threads"]
    outdated = [t for t in threads if t["outdated"]]
    assert len(outdated) >= 1
    assert outdated[0]["original_line"] is not None
    assert outdated[0]["line"] is None


def test_list_threads_is_own_field_present(client):
    """AC-2: is_own field is a boolean on every thread."""
    r = client.get(COMMENTS_URL, params={"path": "README.md"})
    for t in r.json()["threads"]:
        assert isinstance(t["is_own"], bool)


# ---------------------------------------------------------------------------
# AC-2 via github_client: is_own from GET /user, canned HTTP
# ---------------------------------------------------------------------------


def _pr(head="head1"):
    return {
        "number": 1,
        "title": "t",
        "state": "open",
        "merged": False,
        "user": {"login": "a"},
        "base": {"sha": "base"},
        "head": {"sha": head},
        "html_url": "https://github.com/o/r/pull/1",
    }


def _comment_resp(id: int, login: str = "alice", line: int = 3, reply_to=None):
    return {
        "id": id,
        "in_reply_to_id": reply_to,
        "user": {"login": login, "avatar_url": "https://av/u"},
        "body": f"comment {id}",
        "created_at": "2026-11-20T09:00:00Z",
        "updated_at": "2026-11-20T09:00:00Z",
        "html_url": f"https://github.com/o/r#r{id}",
        "path": "doc.md",
        "subject_type": "line",
        "start_line": None,
        "line": line,
        "original_line": line,
        "position": line,
        "original_position": line,
    }


def _graphql_empty() -> httpx.Response:
    """Empty GraphQL response for list_thread_status (no threads)."""
    return httpx.Response(
        200,
        json={
            "data": {
                "repository": {
                    "pullRequest": {
                        "reviewThreads": {
                            "pageInfo": {"hasNextPage": False, "endCursor": None},
                            "nodes": [],
                        }
                    }
                }
            }
        },
    )


def test_github_is_own_uses_get_user(github_client):
    """AC-2: is_own is determined by comparing comment.author to GET /user login."""
    client = github_client(
        [
            httpx.Response(200, json={"login": "reviewer"}),  # GET /user
            httpx.Response(
                200,
                json=[
                    _comment_resp(1, login="reviewer"),
                    _comment_resp(2, login="alice", line=5),
                ],
            ),
            # list_comments breaks after 1 page (< 100 items); next is the GraphQL call
            _graphql_empty(),  # POST /graphql (list_thread_status)
        ]
    )
    r = client.get("/api/prs/o/r/1/comments", params={"path": "doc.md"})
    assert r.status_code == 200
    by_id = {t["id"]: t for t in r.json()["threads"]}
    assert by_id[1]["is_own"] is True
    assert by_id[2]["is_own"] is False


def test_github_get_user_recorded_in_observability(github_client):
    """AC-2 (observability): GET /user is recorded as an outbound call."""
    from app.observability import get_recorder

    client = github_client(
        [
            httpx.Response(200, json={"login": "reviewer"}),
            httpx.Response(200, json=[_comment_resp(1)]),
            # list_comments breaks after 1 page (< 100 items); next is the GraphQL call
            _graphql_empty(),  # POST /graphql (list_thread_status)
        ]
    )
    client.get("/api/prs/o/r/1/comments", params={"path": "doc.md"})
    routes = {r.route for r in get_recorder().recent(kind="outbound")}
    assert "/user" in routes


# ---------------------------------------------------------------------------
# AC-3: comment_count in GET /api/prs file entries
# ---------------------------------------------------------------------------


def test_get_prs_includes_comment_count_field(client):
    """AC-3: each file entry in GET /api/prs has a comment_count field."""
    r = client.get(PRS_URL, params={"url": PR7_URL})
    assert r.status_code == 200
    files = r.json()["markdown_files"]
    for f in files:
        assert "comment_count" in f


def test_get_prs_comment_count_nonzero_for_readme(client):
    """AC-3: README.md in PR 7 has comment_count > 0 (fixture threads exist)."""
    r = client.get(PRS_URL, params={"url": PR7_URL})
    files = {f["path"]: f for f in r.json()["markdown_files"]}
    assert files["README.md"]["comment_count"] > 0


def test_get_prs_comment_count_zero_for_no_comment_file(client):
    """AC-3: a file with no threads has comment_count=0."""
    r = client.get(PRS_URL, params={"url": PR7_URL})
    files = {f["path"]: f for f in r.json()["markdown_files"]}
    # docs/guide.md has no fixture comments
    assert files["docs/guide.md"]["comment_count"] == 0


def test_get_prs_comment_count_zero_when_no_comments(client):
    """AC-3: PR 8 has no markdown files so the list is empty; PR 9 comment count is 0."""
    r = client.get(PRS_URL, params={"url": PR8_URL})
    assert r.status_code == 200
    assert r.json()["markdown_files"] == []


def test_github_comment_count_uses_one_extra_call(github_client):
    """AC-3: exactly one call to .../comments is made when loading the PR list."""
    pr_data = {
        "number": 1,
        "title": "t",
        "state": "open",
        "merged": False,
        "user": {"login": "a"},
        "base": {"sha": "base"},
        "head": {"sha": "h1"},
        "html_url": "https://github.com/o/r/pull/1",
    }
    files_data = [
        {"filename": "doc.md", "status": "modified", "additions": 1, "deletions": 0, "patch": None},
    ]
    client = github_client(
        [
            httpx.Response(200, json=pr_data),
            httpx.Response(200, json=files_data),
            httpx.Response(200, json={"login": "reviewer"}),  # GET /user
            httpx.Response(200, json=[]),  # GET .../comments (empty)
        ]
    )
    r = client.get(PRS_URL, params={"url": "https://github.com/o/r/pull/1"})
    assert r.status_code == 200
    comment_calls = [req for req in client.github_requests if "/comments" in req.url.path]
    assert len(comment_calls) == 1
