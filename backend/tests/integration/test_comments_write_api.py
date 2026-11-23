"""Integration tests: reply / edit / delete through the app (WO-007, AC-2)."""

import json

import httpx
import pytest

from app.observability import get_recorder

BASE = "/api/prs/octo/handbook/12/comments"


def _threads(client):
    return {t["id"]: t for t in client.get(BASE, params={"path": "README.md"}).json()["threads"]}


def test_reply_appears_in_the_thread(client):
    r = client.post(f"{BASE}/303/replies", json={"body": "Agreed with Alice."})
    assert r.status_code == 201
    assert r.json()["is_own"] is True and r.json()["author"] == "fake-reviewer"
    assert _threads(client)[303]["replies"][-1]["body"] == "Agreed with Alice."


def test_edit_own_comment(client):
    r = client.patch(f"{BASE}/301", json={"body": "Reworded note."})
    assert r.status_code == 200 and r.json()["body"] == "Reworded note."
    assert _threads(client)[301]["body"] == "Reworded note."


def test_delete_own_comment(client):
    r = client.delete(f"{BASE}/305")
    assert r.status_code == 204 and r.content == b""
    assert 305 not in _threads(client)


@pytest.mark.parametrize("method", ["patch", "delete"])
def test_others_comments_are_refused_without_a_github_call(client, method):
    _threads(client)
    get_recorder().__init__()  # clear records; ownership is already known
    kwargs = {"json": {"body": "hijack"}} if method == "patch" else {}
    r = getattr(client, method)(f"{BASE}/303", **kwargs)
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "not_own_comment"
    assert get_recorder().recent(kind="outbound") == []


@pytest.mark.parametrize(
    ("method", "url"),
    [("post", f"{BASE}/303/replies"), ("patch", f"{BASE}/301")],
)
@pytest.mark.parametrize("body", ["", "   "])
def test_empty_bodies_are_422(client, method, url, body):
    r = getattr(client, method)(url, json={"body": body})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_request"


def test_unknown_comment_is_404(client):
    r = client.patch(f"{BASE}/999", json={"body": "x"})
    assert r.status_code == 404 and r.json()["error"]["code"] == "comment_not_found"


def test_github_edit_flow_checks_ownership_then_patches(github_client):
    sent = {}

    def route(request: httpx.Request) -> httpx.Response:
        if (request.method, request.url.path) == ("GET", "/user"):
            return httpx.Response(200, json={"login": "me"})
        if (request.method, request.url.path) == ("GET", "/repos/o/r/pulls/comments/7"):
            return httpx.Response(200, json={"id": 7, "user": {"login": "me"}, "body": "old"})
        if (request.method, request.url.path) == ("PATCH", "/repos/o/r/pulls/comments/7"):
            sent.update(json.loads(request.content))
            return httpx.Response(
                200,
                json={
                    "id": 7,
                    "user": {"login": "me", "avatar_url": ""},
                    "body": sent["body"],
                    "created_at": "c",
                    "updated_at": "u",
                    "html_url": "https://github.com/o/r/pull/1#discussion_r7",
                },
            )
        raise AssertionError(f"unexpected {request.method} {request.url.path}")

    client = github_client([route] * 5)
    r = client.patch("/api/prs/o/r/1/comments/7", json={"body": "new text"})
    assert r.status_code == 200 and r.json()["body"] == "new text"
    assert sent == {"body": "new text"}
    methods = [req.method for req in client.github_requests]
    assert methods.count("PATCH") == 1


def test_github_refuses_someone_elses_comment_before_patching(github_client):
    def route(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/user":
            return httpx.Response(200, json={"login": "me"})
        if request.method == "GET":
            return httpx.Response(200, json={"id": 8, "user": {"login": "alice"}})
        raise AssertionError("must not write to someone else's comment")

    client = github_client([route] * 5)
    r = client.delete("/api/prs/o/r/1/comments/8")
    assert r.status_code == 403
    assert all(req.method == "GET" for req in client.github_requests)
