"""Unit tests: reply / update / delete / ownership on the GitHub provider (stubbed transport) and the fake.

WO-007, AC-1.
"""

import json

import httpx
import pytest

from app.providers.base import ProviderError, PullRequestRef
from app.providers.fake import FakeProvider
from app.providers.github import GitHubProvider

REF = PullRequestRef("octo", "handbook", 12)


def _comment(cid=9, login="me", body="b"):
    return {
        "id": cid,
        "user": {"login": login, "avatar_url": ""},
        "body": body,
        "created_at": "2026-11-23T10:00:00Z",
        "updated_at": "2026-11-23T10:05:00Z",
        "html_url": f"https://github.com/octo/handbook/pull/12#discussion_r{cid}",
    }


class Recorder:
    def __init__(self, routes):
        self.routes = routes
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        key = (request.method, request.url.path)
        answer = self.routes[key]
        return answer(request) if callable(answer) else answer


def _github(routes) -> tuple[GitHubProvider, Recorder]:
    rec = Recorder({("GET", "/user"): httpx.Response(200, json={"login": "me"}), **routes})
    return GitHubProvider("t", "https://api.example.test", transport=httpx.MockTransport(rec)), rec


def test_reply_posts_to_the_thread_root():
    gh, rec = _github(
        {
            ("POST", "/repos/octo/handbook/pulls/12/comments/301/replies"): lambda r: httpx.Response(
                201, json=_comment(cid=900, body=json.loads(r.content)["body"])
            )
        }
    )
    reply = gh.reply(REF, 301, "Thanks!")
    post = next(r for r in rec.requests if r.method == "POST")
    assert json.loads(post.content) == {"body": "Thanks!"}
    assert (reply.id, reply.body, reply.is_own) == (900, "Thanks!", True)


def test_update_patches_the_comment():
    gh, rec = _github(
        {("PATCH", "/repos/octo/handbook/pulls/comments/301"): httpx.Response(200, json=_comment(cid=301, body="new"))}
    )
    updated = gh.update_comment(REF, 301, "new")
    patch = next(r for r in rec.requests if r.method == "PATCH")
    assert json.loads(patch.content) == {"body": "new"}
    assert (updated.id, updated.body, updated.updated_at) == (301, "new", "2026-11-23T10:05:00Z")


def test_delete_sends_delete_and_accepts_204():
    gh, rec = _github({("DELETE", "/repos/octo/handbook/pulls/comments/301"): httpx.Response(204)})
    assert gh.delete_comment(REF, 301) is None
    assert any(r.method == "DELETE" for r in rec.requests)


@pytest.mark.parametrize(
    ("status", "code"),
    [(404, "comment_not_found"), (422, "github_rejected")],
)
def test_write_errors_map_to_the_envelope(status, code):
    gh, _ = _github(
        {("PATCH", "/repos/octo/handbook/pulls/comments/301"): httpx.Response(status, json={"message": "Nope"})}
    )
    with pytest.raises(ProviderError) as exc:
        gh.update_comment(REF, 301, "x")
    assert exc.value.code == code


def test_ownership_uses_known_authors_without_a_call_and_fetches_unknown_ones():
    gh, rec = _github(
        {
            ("GET", "/repos/octo/handbook/pulls/12/comments"): httpx.Response(
                200, json=[_comment(cid=1, login="me"), _comment(cid=2, login="alice")]
            ),
            ("GET", "/repos/octo/handbook/pulls/comments/3"): httpx.Response(200, json=_comment(cid=3, login="bob")),
        }
    )
    gh.list_comments(REF)
    before = len(rec.requests)
    assert gh.is_own_comment(REF, 1) is True
    assert gh.is_own_comment(REF, 2) is False
    assert len(rec.requests) == before  # known authors: no call
    assert gh.is_own_comment(REF, 3) is False
    assert rec.requests[-1].url.path == "/repos/octo/handbook/pulls/comments/3"


def test_fake_reply_edit_delete_show_up_in_threads():
    fake = FakeProvider()
    fake.reply(REF, 303, "Replying to Alice")
    fake.update_comment(REF, 301, "Edited note")
    fake.delete_comment(REF, 305)
    threads = {t.id: t for t in fake.list_comments(REF)}
    assert threads[301].body == "Edited note"
    assert 305 not in threads
    assert [r.body for r in threads[303].replies][-1] == "Replying to Alice"


def test_fake_ownership_and_missing_comments():
    fake = FakeProvider()
    assert fake.is_own_comment(REF, 301) is True
    assert fake.is_own_comment(REF, 303) is False
    with pytest.raises(ProviderError) as exc:
        fake.is_own_comment(REF, 999)
    assert exc.value.code == "comment_not_found"
