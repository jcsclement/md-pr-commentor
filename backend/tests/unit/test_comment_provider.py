"""Unit tests: create_comment on the GitHub provider (exact payloads, stubbed transport) and the fake.

WO-005, AC-3, AC-5.
"""

import json

import httpx
import pytest

from app.observability import get_recorder
from app.providers.base import CommentAnchor, ProviderError, PullRequestRef
from app.providers.fake import FakeProvider
from app.providers.github import GitHubProvider

REF = PullRequestRef("octo", "handbook", 7)
SECRET_BODY = "> quoted\n\nsecret comment text"


def _anchor(kind="line", start=None, line=None):
    return CommentAnchor(kind, start, line, False, start or line or 1, line or 1, "label")


def _created(**over):
    data = {
        "id": 42,
        "user": {"login": "giftlin"},
        "body": SECRET_BODY,
        "created_at": "2026-11-22T10:00:00Z",
        "html_url": "https://github.com/octo/handbook/pull/7#discussion_r42",
        "path": "README.md",
        "start_line": None,
        "line": 3,
        "subject_type": "line",
    }
    data.update(over)
    return data


def _github(response: httpx.Response, seen: dict) -> GitHubProvider:
    def handler(request: httpx.Request) -> httpx.Response:
        seen["method"] = request.method
        seen["url"] = str(request.url)
        seen["json"] = json.loads(request.content)
        return response

    return GitHubProvider("test-token", "https://api.example.test", transport=httpx.MockTransport(handler))


def test_single_line_payload():
    seen: dict = {}
    c = _github(httpx.Response(201, json=_created()), seen).create_comment(
        REF, "README.md", "head1", _anchor(line=3), SECRET_BODY
    )
    assert seen["method"] == "POST"
    assert seen["url"] == "https://api.example.test/repos/octo/handbook/pulls/7/comments"
    assert seen["json"] == {"body": SECRET_BODY, "commit_id": "head1", "path": "README.md", "line": 3, "side": "RIGHT"}
    assert (c.id, c.author, c.line, c.subject_type) == (42, "giftlin", 3, "line")


def test_multi_line_payload():
    seen: dict = {}
    _github(httpx.Response(201, json=_created(start_line=3, line=5)), seen).create_comment(
        REF, "README.md", "head1", _anchor(start=3, line=5), SECRET_BODY
    )
    assert seen["json"] == {
        "body": SECRET_BODY,
        "commit_id": "head1",
        "path": "README.md",
        "line": 5,
        "side": "RIGHT",
        "start_line": 3,
        "start_side": "RIGHT",
    }


def test_file_level_payload():
    seen: dict = {}
    c = _github(httpx.Response(201, json=_created(line=None, subject_type="file")), seen).create_comment(
        REF, "README.md", "head1", _anchor(kind="file"), SECRET_BODY
    )
    assert seen["json"] == {"body": SECRET_BODY, "commit_id": "head1", "path": "README.md", "subject_type": "file"}
    assert c.subject_type == "file" and c.line is None


def test_github_422_is_a_readable_rejection():
    seen: dict = {}
    resp = httpx.Response(
        422,
        json={"message": "Validation Failed", "errors": [{"message": "pull_request_review_thread.line is invalid"}]},
    )
    with pytest.raises(ProviderError) as exc:
        _github(resp, seen).create_comment(REF, "README.md", "head1", _anchor(line=99), SECRET_BODY)
    assert exc.value.status == 422 and exc.value.code == "github_rejected"
    assert "line is invalid" in exc.value.message


def test_github_403_names_the_missing_permission():
    seen: dict = {}
    resp = httpx.Response(403, headers={"x-accepted-github-permissions": "pull_requests=write"}, json={})
    with pytest.raises(ProviderError) as exc:
        _github(resp, seen).create_comment(REF, "README.md", "head1", _anchor(line=3), SECRET_BODY)
    assert exc.value.code == "github_permission_missing"
    assert "Pull requests" in exc.value.message


def test_github_404_is_pr_not_found():
    seen: dict = {}
    with pytest.raises(ProviderError) as exc:
        _github(httpx.Response(404, json={"message": "Not Found"}), seen).create_comment(
            REF, "README.md", "head1", _anchor(line=3), SECRET_BODY
        )
    assert exc.value.status == 404


def test_comment_text_is_never_recorded():
    seen: dict = {}
    _github(httpx.Response(201, json=_created()), seen).create_comment(
        REF, "README.md", "head1", _anchor(line=3), SECRET_BODY
    )
    record = get_recorder().recent(kind="outbound")[0]
    assert record.route == "/repos/{owner}/{repo}/pulls/{number}/comments"
    assert "secret" not in str(vars(record))


def test_fake_keeps_comments_in_memory():
    fake = FakeProvider()
    a = fake.create_comment(REF, "README.md", "h", _anchor(start=3, line=4), "one")
    b = fake.create_comment(REF, "README.md", "h", _anchor(kind="file"), "two")
    assert (a.start_line, a.line, a.subject_type) == (3, 4, "line")
    assert (b.line, b.subject_type) == (None, "file")
    assert b.id == a.id + 1
    assert len(fake._state.comments) == 2


def test_fake_unknown_pr_is_404():
    with pytest.raises(ProviderError) as exc:
        FakeProvider().create_comment(PullRequestRef("octo", "handbook", 999), "README.md", "h", _anchor(line=1), "x")
    assert exc.value.status == 404
