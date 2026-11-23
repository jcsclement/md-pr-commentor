"""Integration tests: thread status merged into GET /api/prs/.../comments?path=.

WO-008, AC-2, AC-3.
"""

from __future__ import annotations

import httpx

COMMENTS_URL = "/api/prs/octo/handbook/7/comments"


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _pr(head: str = "head1") -> dict:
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


def _comment(id: int, *, login: str = "alice", line: int = 3, reply_to: int | None = None) -> dict:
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


def _graphql_resp(nodes: list, *, has_next: bool = False, cursor: str | None = None) -> httpx.Response:
    return httpx.Response(
        200,
        json={
            "data": {
                "repository": {
                    "pullRequest": {
                        "reviewThreads": {
                            "pageInfo": {"hasNextPage": has_next, "endCursor": cursor},
                            "nodes": nodes,
                        }
                    }
                }
            }
        },
    )


def _thread_node(db_id: int, *, resolved: bool = False, outdated: bool = False, path: str = "doc.md") -> dict:
    return {
        "isResolved": resolved,
        "isOutdated": outdated,
        "path": path,
        "comments": {
            "totalCount": 1,
            "nodes": [{"databaseId": db_id, "createdAt": "2026-11-20T09:00:00Z", "updatedAt": "2026-11-20T09:00:00Z"}],
        },
    }


# ---------------------------------------------------------------------------
# AC-2: status merged into fake-provider response
# ---------------------------------------------------------------------------


def test_fake_threads_have_status_field(client):
    """AC-2: each thread in the response has a 'status' key (fake provider)."""
    r = client.get(COMMENTS_URL, params={"path": "README.md"})
    assert r.status_code == 200
    for t in r.json()["threads"]:
        assert "status" in t, f"thread {t['id']} missing 'status'"


def test_fake_resolved_thread_has_resolved_status(client):
    """AC-2: a resolved fixture thread has status.resolved=True."""
    r = client.get(COMMENTS_URL, params={"path": "README.md"})
    threads_by_id = {t["id"]: t for t in r.json()["threads"]}
    # Thread 3 is marked resolved in pr_7_thread_status.json
    assert threads_by_id[3]["status"]["resolved"] is True


def test_fake_active_thread_has_resolved_false(client):
    """AC-2: an unresolved fixture thread has status.resolved=False."""
    r = client.get(COMMENTS_URL, params={"path": "README.md"})
    threads_by_id = {t["id"]: t for t in r.json()["threads"]}
    # Thread 1 is unresolved in fixture
    assert threads_by_id[1]["status"]["resolved"] is False


def test_fake_thread_status_has_expected_fields(client):
    """AC-2: status object has resolved, outdated, replies, last_activity."""
    r = client.get(COMMENTS_URL, params={"path": "README.md"})
    for t in r.json()["threads"]:
        s = t["status"]
        if s is None:
            continue
        for field in ("resolved", "outdated", "replies", "last_activity"):
            assert field in s, f"status missing field: {field}"


def test_fake_status_unavailable_is_null_on_success(client):
    """AC-2: status_unavailable is null when GraphQL succeeds."""
    r = client.get(COMMENTS_URL, params={"path": "README.md"})
    assert r.json()["status_unavailable"] is None


def test_fake_thread_with_replies_has_reply_count(client):
    """AC-2: a thread with replies has status.replies > 0."""
    r = client.get(COMMENTS_URL, params={"path": "README.md"})
    threads_by_id = {t["id"]: t for t in r.json()["threads"]}
    # Thread 1 has 1 reply in fixture
    assert threads_by_id[1]["status"]["replies"] == 1


def test_fake_outdated_thread_has_outdated_status(client):
    """AC-2: an outdated fixture thread has status.outdated=True."""
    r = client.get(COMMENTS_URL, params={"path": "README.md"})
    threads_by_id = {t["id"]: t for t in r.json()["threads"]}
    # Thread 5 is outdated in fixture
    assert threads_by_id[5]["status"]["outdated"] is True


# ---------------------------------------------------------------------------
# AC-2: status merged via github_client (REST + GraphQL)
# ---------------------------------------------------------------------------


def test_github_threads_include_status(github_client):
    """AC-2: github_client response includes status from GraphQL data."""
    graphql_node = _thread_node(1, resolved=True, path="doc.md")
    client = github_client(
        [
            httpx.Response(200, json={"login": "reviewer"}),  # GET /user
            httpx.Response(200, json=[_comment(1)]),
            # list_comments breaks after 1 page (< 100 items); next is GraphQL
            _graphql_resp([graphql_node]),  # POST /graphql
        ]
    )
    r = client.get("/api/prs/o/r/1/comments", params={"path": "doc.md"})
    assert r.status_code == 200
    threads = r.json()["threads"]
    assert len(threads) == 1
    assert threads[0]["status"]["resolved"] is True


def test_github_graphql_replies_count_in_status(github_client):
    """AC-2: replies count from GraphQL appears in thread status."""
    node = {
        "isResolved": False,
        "isOutdated": False,
        "path": "doc.md",
        "comments": {
            "totalCount": 3,
            "nodes": [
                {"databaseId": 10, "createdAt": "2026-11-20T09:00:00Z", "updatedAt": "2026-11-20T09:00:00Z"},
                {"databaseId": 11, "createdAt": "2026-11-20T09:30:00Z", "updatedAt": "2026-11-20T09:30:00Z"},
                {"databaseId": 12, "createdAt": "2026-11-20T10:00:00Z", "updatedAt": "2026-11-20T10:00:00Z"},
            ],
        },
    }
    client = github_client(
        [
            httpx.Response(200, json={"login": "reviewer"}),
            httpx.Response(200, json=[_comment(10)]),
            # list_comments breaks after 1 page (< 100 items); next is GraphQL
            _graphql_resp([node]),
        ]
    )
    r = client.get("/api/prs/o/r/1/comments", params={"path": "doc.md"})
    threads = r.json()["threads"]
    assert threads[0]["status"]["replies"] == 2


# ---------------------------------------------------------------------------
# AC-2: degraded mode — GraphQL failure returns threads without status
# ---------------------------------------------------------------------------


def test_graphql_error_response_causes_degraded_mode(github_client):
    """AC-2: GraphQL errors payload → threads without status and status_unavailable set."""
    client = github_client(
        [
            httpx.Response(200, json={"login": "reviewer"}),
            httpx.Response(200, json=[_comment(1)]),
            # list_comments breaks after 1 page; next is the broken GraphQL response
            httpx.Response(200, json={"errors": [{"message": "Field not found"}], "data": None}),
        ]
    )
    r = client.get("/api/prs/o/r/1/comments", params={"path": "doc.md"})
    assert r.status_code == 200
    body = r.json()
    assert body["status_unavailable"] == "graphql_error"
    for t in body["threads"]:
        assert t["status"] is None


def test_graphql_http_error_causes_degraded_mode(github_client):
    """AC-2: HTTP 403 from GraphQL → threads without status and status_unavailable set."""
    client = github_client(
        [
            httpx.Response(200, json={"login": "reviewer"}),
            httpx.Response(200, json=[_comment(1)]),
            # list_comments breaks after 1 page; next is the 403 from GraphQL
            httpx.Response(403, headers={"x-ratelimit-remaining": "0", "x-ratelimit-reset": "9999"}),
        ]
    )
    r = client.get("/api/prs/o/r/1/comments", params={"path": "doc.md"})
    assert r.status_code == 200
    body = r.json()
    assert body["status_unavailable"] is not None
    for t in body["threads"]:
        assert t["status"] is None


# ---------------------------------------------------------------------------
# AC-3: observability records for GraphQL
# ---------------------------------------------------------------------------


def test_graphql_call_recorded_in_observability(github_client):
    """AC-3: POST /graphql is recorded with route=ReviewThreadStatus."""
    from app.observability import get_recorder

    client = github_client(
        [
            httpx.Response(200, json={"login": "reviewer"}),
            httpx.Response(200, json=[_comment(1)]),
            # list_comments breaks after 1 page; next is GraphQL
            _graphql_resp([]),
        ]
    )
    client.get("/api/prs/o/r/1/comments", params={"path": "doc.md"})
    routes = {r.route for r in get_recorder().recent(kind="outbound")}
    assert "ReviewThreadStatus" in routes


def test_graphql_record_has_no_forbidden_keys(github_client):
    """AC-3: observability record for GraphQL contains no bodies, tokens or headers."""
    from app.observability import get_recorder

    client = github_client(
        [
            httpx.Response(200, json={"login": "reviewer"}),
            httpx.Response(200, json=[]),  # empty comments → breaks after 1 call
            # list_comments breaks immediately (empty page); next is GraphQL
            _graphql_resp([]),
        ]
    )
    client.get("/api/prs/o/r/1/comments", params={"path": "doc.md"})
    for rec in get_recorder().recent(kind="outbound"):
        if rec.route == "ReviewThreadStatus":
            rec_dict = vars(rec)
            for forbidden in ("body", "content", "headers", "token", "authorization"):
                assert forbidden not in rec_dict
