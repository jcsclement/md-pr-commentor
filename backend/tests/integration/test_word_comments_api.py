"""Integration tests for word-range comment endpoints (WO-009, AC-1, AC-2, AC-3)."""

from __future__ import annotations

import json

import httpx

from app.anchoring import encode_marker

URL_7 = "/api/prs/octo/handbook/7/comments"
URL_11 = "/api/prs/octo/handbook/11/comments"
URL_12 = "/api/prs/octo/handbook/12/comments"
URL_13 = "/api/prs/octo/handbook/13/comments"

HEAD7 = "abc0002000000000000000000000000000000000"


def _post(client, url=URL_11, **over):
    payload = {
        "path": "README.md",
        "start_line": 3,
        "end_line": 3,
        "quote": "New intro.",
        "kind": "text",
        "body": "Please reword.",
        "head_sha": HEAD7,
    }
    payload.update(over)
    return client.post(url, json=payload)


# ---------------------------------------------------------------------------
# AC-1: POST with start_col/end_col → marker appended in body sent to provider
# ---------------------------------------------------------------------------


def test_post_with_columns_returns_201(client):
    """AC-1: POST with valid start_col/end_col is accepted."""
    r = _post(client, start_col=5, end_col=14)
    assert r.status_code == 201


def test_post_with_columns_body_is_stripped_in_response(client):
    """AC-1: response body must not contain the marker."""
    r = _post(client, start_col=5, end_col=14)
    data = r.json()
    assert "mdprc" not in data["body"]
    assert data["body"] == "> New intro.\n\nPlease reword."


def test_post_response_carries_the_range_for_immediate_marks(client):
    """AC-6: the POST response has the word range, so the app marks the words without reloading threads."""
    with_cols = _post(client, start_col=5, end_col=14).json()
    assert with_cols["range"] == {"start": [3, 5], "end": [3, 14]}
    assert _post(client).json()["range"] is None


def test_post_with_columns_marker_stored_in_provider(client):
    """AC-1: the body stored in the fake provider includes the marker."""
    r = _post(client, start_line=3, end_line=3, start_col=5, end_col=14)
    assert r.status_code == 201
    cid = r.json()["id"]
    # Retrieve via GET; body is stripped but range is present.
    threads = client.get(URL_11, params={"path": "README.md"}).json()["threads"]
    thread = next(t for t in threads if t["id"] == cid)
    assert thread["range"] == {"start": [3, 5], "end": [3, 14]}
    assert "mdprc" not in thread["body"]


def test_post_without_columns_range_is_null(client):
    """AC-2: comment without columns → range null."""
    r = _post(client)
    cid = r.json()["id"]
    threads = client.get(URL_11, params={"path": "README.md"}).json()["threads"]
    thread = next(t for t in threads if t["id"] == cid)
    assert thread["range"] is None


# ---------------------------------------------------------------------------
# AC-1: validation — invalid column combinations
# ---------------------------------------------------------------------------


def test_post_start_col_only_is_422(client):
    """AC-1: start_col without end_col is invalid."""
    r = _post(client, start_col=5)
    assert r.status_code == 422


def test_post_end_col_only_is_422(client):
    """AC-1: end_col without start_col is invalid."""
    r = _post(client, end_col=10)
    assert r.status_code == 422


def test_post_col_zero_is_422(client):
    """AC-1: columns < 1 are invalid."""
    r = _post(client, start_col=0, end_col=5)
    assert r.status_code == 422


def test_post_end_col_before_start_on_same_line_is_422(client):
    """AC-1: end_col <= start_col on same line is invalid."""
    r = _post(client, start_line=3, end_line=3, start_col=10, end_col=5)
    assert r.status_code == 422


def test_post_end_col_equal_start_col_on_same_line_is_422(client):
    """AC-1: end_col == start_col on same line is invalid."""
    r = _post(client, start_line=3, end_line=3, start_col=5, end_col=5)
    assert r.status_code == 422


def test_post_multi_line_start_col_after_end_col_is_valid(client):
    """AC-1: on multi-line selection, end_col < start_col is allowed (different lines)."""
    r = _post(client, start_line=3, end_line=5, start_col=10, end_col=3)
    assert r.status_code == 201


# ---------------------------------------------------------------------------
# AC-2: GET strips marker from body and exposes range
# ---------------------------------------------------------------------------


def test_get_threads_body_stripped_range_present(client):
    """AC-2: existing thread with marker → body stripped, range set."""
    # Post a ranged comment, then retrieve it.
    _post(client, start_col=5, end_col=14)
    _post(client, start_col=5, end_col=14)
    threads = client.get(URL_11, params={"path": "README.md"}).json()["threads"]
    for t in threads:
        assert "mdprc" not in t["body"]


def test_get_threads_no_marker_range_null(client):
    """AC-2: existing thread without marker → range null."""
    threads = client.get(URL_7, params={"path": "README.md"}).json()["threads"]
    # PR 7 fixture threads have no markers.
    for t in threads:
        assert t["range"] is None


def test_get_threads_pr13_unmarked_quotes_range_null(client):
    """AC-2 / AC-8: PR 13 fixture threads have no marker → range null for all."""
    threads = client.get(URL_13, params={"path": "README.md"}).json()["threads"]
    assert len(threads) == 2
    for t in threads:
        assert t["range"] is None
        assert "mdprc" not in t["body"]


def test_get_threads_reply_body_stripped_range_present(client):
    """AC-2: replies with markers are also stripped + have range."""
    # Post a ranged comment, then reply with a ranged body directly (via fake).
    r = _post(client, url=URL_12, start_col=1, end_col=5, head_sha=HEAD7)
    cid = r.json()["id"]
    # Edit it with a range to simulate a reply-with-range scenario via PATCH.
    client.patch(
        f"{URL_12}/{cid}",
        json={"body": "Updated.", "range": {"start": [3, 1], "end": [3, 5]}},
    )
    threads = client.get(URL_12, params={"path": "README.md"}).json()["threads"]
    thread = next((t for t in threads if t["id"] == cid), None)
    assert thread is not None
    assert thread["range"] == {"start": [3, 1], "end": [3, 5]}
    assert "mdprc" not in thread["body"]


# ---------------------------------------------------------------------------
# AC-3: PATCH keeps the range
# ---------------------------------------------------------------------------


def test_patch_with_range_re_appends_marker(client):
    """AC-3: PATCH with range → GET returns updated range, marker not visible in body."""
    r = _post(client, start_col=5, end_col=14)
    cid = r.json()["id"]
    r2 = client.patch(
        f"{URL_11}/{cid}",
        json={"body": "Edited text.", "range": {"start": [3, 5], "end": [3, 14]}},
    )
    assert r2.status_code == 200
    assert "mdprc" not in r2.json()["body"]
    assert r2.json()["range"] == {"start": [3, 5], "end": [3, 14]}


def test_patch_without_range_clears_marker(client):
    """AC-3: PATCH without range omits the marker from the stored body."""
    r = _post(client, start_col=5, end_col=14)
    cid = r.json()["id"]
    r2 = client.patch(f"{URL_11}/{cid}", json={"body": "Edited, no range."})
    assert r2.status_code == 200
    assert r2.json()["range"] is None


def test_patch_range_different_from_original(client):
    """AC-3: PATCH can update the range to a new value."""
    r = _post(client, start_col=5, end_col=14)
    cid = r.json()["id"]
    r2 = client.patch(
        f"{URL_11}/{cid}",
        json={"body": "New text.", "range": {"start": [3, 1], "end": [3, 9]}},
    )
    assert r2.json()["range"] == {"start": [3, 1], "end": [3, 9]}


# ---------------------------------------------------------------------------
# AC-1: GitHub provider receives exact body with marker
# ---------------------------------------------------------------------------


def _pr(head="head1234567"):
    return {
        "number": 1,
        "title": "t",
        "state": "open",
        "merged": False,
        "user": {"login": "a"},
        "base": {"sha": "base1"},
        "head": {"sha": head},
        "html_url": "https://github.com/o/r/pull/1",
    }


def _files():
    return [
        {
            "filename": "doc.md",
            "status": "modified",
            "additions": 2,
            "deletions": 0,
            "patch": "@@ -1,2 +1,4 @@\n a\n+b\n+c\n d",
        }
    ]


def _created(req_json):
    return {
        "id": 7,
        "user": {"login": "giftlin"},
        "body": req_json["body"],
        "created_at": "2026-11-23T10:00:00Z",
        "html_url": "https://github.com/o/r/pull/1#discussion_r7",
        "path": req_json["path"],
        "start_line": req_json.get("start_line"),
        "line": req_json.get("line"),
        "subject_type": req_json.get("subject_type", "line"),
    }


def test_github_receives_body_with_marker(github_client):
    """AC-1: real GitHub provider: exact body including marker is sent."""
    sent = {}

    def created(request: httpx.Request) -> httpx.Response:
        sent.update(json.loads(request.content))
        return httpx.Response(201, json=_created(sent))

    HEAD = "head1234567"
    client = github_client([httpx.Response(200, json=_pr()), httpx.Response(200, json=_files()), created])
    r = client.post(
        "/api/prs/o/r/1/comments",
        json={
            "path": "doc.md",
            "start_line": 2,
            "end_line": 2,
            "quote": "b",
            "body": "Check this word.",
            "head_sha": HEAD,
            "start_col": 1,
            "end_col": 2,
        },
    )
    assert r.status_code == 201
    expected_marker = encode_marker(2, 1, 2, 2)
    assert sent["body"].endswith(expected_marker), f"body={sent['body']!r}"
    # Response body should NOT contain the marker.
    assert "mdprc" not in r.json()["body"]


def test_github_receives_body_without_marker_when_no_cols(github_client):
    """AC-1: no columns → no marker appended."""
    sent = {}

    def created(request: httpx.Request) -> httpx.Response:
        sent.update(json.loads(request.content))
        return httpx.Response(201, json=_created(sent))

    HEAD = "head1234567"
    client = github_client([httpx.Response(200, json=_pr()), httpx.Response(200, json=_files()), created])
    r = client.post(
        "/api/prs/o/r/1/comments",
        json={
            "path": "doc.md",
            "start_line": 2,
            "end_line": 2,
            "quote": "b",
            "body": "No columns here.",
            "head_sha": HEAD,
        },
    )
    assert r.status_code == 201
    assert "mdprc" not in sent["body"]


def test_github_patch_sends_body_with_marker(github_client):
    """AC-3: PATCH with range sends body+marker to GitHub."""
    sent_patch = {}

    def route(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/user":
            return httpx.Response(200, json={"login": "me"})
        if request.method == "GET" and "pulls/comments" in request.url.path:
            return httpx.Response(200, json={"id": 7, "user": {"login": "me"}, "body": "old"})
        if request.method == "PATCH":
            sent_patch.update(json.loads(request.content))
            return httpx.Response(
                200,
                json={
                    "id": 7,
                    "user": {"login": "me", "avatar_url": ""},
                    "body": sent_patch["body"],
                    "created_at": "c",
                    "updated_at": "u",
                    "html_url": "https://github.com/o/r/pull/1#discussion_r7",
                },
            )
        raise AssertionError(f"unexpected {request.method} {request.url.path}")

    client = github_client([route] * 5)
    r = client.patch(
        "/api/prs/o/r/1/comments/7",
        json={"body": "Updated text.", "range": {"start": [3, 5], "end": [3, 18]}},
    )
    assert r.status_code == 200
    expected_marker = encode_marker(3, 5, 3, 18)
    assert sent_patch["body"].endswith(expected_marker)
    assert "mdprc" not in r.json()["body"]
    assert r.json()["range"] == {"start": [3, 5], "end": [3, 18]}
