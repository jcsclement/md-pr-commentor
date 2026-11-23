"""Integration tests: POST /api/prs/{owner}/{repo}/{number}/comments through the app (WO-005, AC-4, AC-5)."""

import json

import httpx
import pytest

from app.observability import get_recorder

URL = "/api/prs/octo/handbook/7/comments"
HEAD7 = "abc0002000000000000000000000000000000000"
HEAD9 = "abc0006000000000000000000000000000000000"


def _post(client, url=URL, **over):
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


def test_line_comment_inside_the_diff(client):
    r = _post(client)
    assert r.status_code == 201
    data = r.json()
    assert (data["subject_type"], data["line"], data["start_line"]) == ("line", 3, None)
    assert data["anchor_label"] == "line 3" and data["clamped"] is False
    assert data["body"] == "> New intro.\n\nPlease reword."
    assert data["author"] == "fake-reviewer" and data["html_url"].startswith("https://github.com/octo/handbook/pull/7")


def test_selection_partly_outside_the_diff_is_clamped(client):
    # README.md patch: hunk covers right lines 1-5.
    data = _post(client, start_line=4, end_line=9).json()
    assert (data["start_line"], data["line"], data["clamped"]) == (4, 5, True)


def test_file_without_a_diff_gets_a_file_level_comment(client):
    r = _post(
        client,
        url="/api/prs/octo/handbook/9/comments",
        path="docs/reference.md",
        start_line=3,
        end_line=3,
        head_sha=HEAD9,
    )
    data = r.json()
    assert r.status_code == 201
    assert (data["subject_type"], data["line"]) == ("file", None)
    assert data["anchor_label"] == "file-level: line 3 is outside the diff"
    assert "_On line 3 of the file (outside the diff)._" in data["body"]


def test_image_comment_quotes_the_image(client):
    data = _post(client, path="docs/guide.md", start_line=67, end_line=67, quote="Flow chart", kind="image").json()
    assert data["body"].startswith("> 🖼 Flow chart")


@pytest.mark.parametrize(
    ("over", "field"),
    [
        ({"body": "   "}, "body"),
        ({"body": ""}, "body"),
        ({"start_line": 0}, "start_line"),
        ({"start_line": 5, "end_line": 4}, ""),
        ({"kind": "video"}, "kind"),
    ],
)
def test_invalid_requests_are_422_envelopes(client, over, field):
    r = _post(client, **over)
    assert r.status_code == 422
    err = r.json()["error"]
    assert err["code"] == "invalid_request"
    assert field in err["message"]


def test_new_commits_since_loading_is_409(client):
    r = _post(client, head_sha="0" * 40)
    assert r.status_code == 409 and r.json()["error"]["code"] == "pr_updated"


@pytest.mark.parametrize("path", ["docs/old.md", "src/app.py", "nope.md"])
def test_removed_non_markdown_or_unknown_files_are_404(client, path):
    r = _post(client, path=path)
    assert r.status_code == 404 and r.json()["error"]["code"] == "file_not_in_pr"


HEAD = "head1234567"


def _pr(head=HEAD):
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
        "created_at": "2026-11-22T10:00:00Z",
        "html_url": "https://github.com/o/r/pull/1#discussion_r7",
        "path": req_json["path"],
        "start_line": req_json.get("start_line"),
        "line": req_json.get("line"),
        "subject_type": req_json.get("subject_type", "line"),
    }


def test_github_receives_the_exact_review_comment(github_client):
    """AC-4 end to end: the real GitHub provider posts a multi-line RIGHT-side comment at the head commit."""
    sent = {}

    def created(request: httpx.Request) -> httpx.Response:
        sent.update(json.loads(request.content))
        return httpx.Response(201, json=_created(sent))

    client = github_client([httpx.Response(200, json=_pr()), httpx.Response(200, json=_files()), created])
    r = client.post(
        "/api/prs/o/r/1/comments",
        json={
            "path": "doc.md",
            "start_line": 2,
            "end_line": 3,
            "quote": "b c",
            "body": "Merge these.",
            "head_sha": HEAD,
        },
    )
    assert r.status_code == 201
    post = client.github_requests[2]
    assert (post.method, post.url.path) == ("POST", "/repos/o/r/pulls/1/comments")
    assert sent == {
        "body": "> b c\n\nMerge these.",
        "commit_id": HEAD,
        "path": "doc.md",
        "line": 3,
        "side": "RIGHT",
        "start_line": 2,
        "start_side": "RIGHT",
    }
    assert r.json()["author"] == "giftlin"


def test_github_rejection_reaches_the_client_as_a_readable_422(github_client):
    client = github_client(
        [
            httpx.Response(200, json=_pr()),
            httpx.Response(200, json=_files()),
            httpx.Response(422, json={"message": "Validation Failed", "errors": [{"message": "line is invalid"}]}),
        ]
    )
    r = client.post(
        "/api/prs/o/r/1/comments",
        json={"path": "doc.md", "start_line": 2, "end_line": 2, "body": "x", "head_sha": HEAD},
    )
    assert r.status_code == 422
    assert r.json()["error"] == {
        "code": "github_rejected",
        "message": "GitHub rejected the comment: Validation Failed (line is invalid)",
    }


def test_github_403_names_the_missing_permission(github_client):
    client = github_client(
        [
            httpx.Response(200, json=_pr()),
            httpx.Response(200, json=_files()),
            httpx.Response(403, headers={"x-accepted-github-permissions": "pull_requests=write"}, json={}),
        ]
    )
    r = client.post(
        "/api/prs/o/r/1/comments",
        json={"path": "doc.md", "start_line": 2, "end_line": 2, "body": "x", "head_sha": HEAD},
    )
    assert r.json()["error"]["code"] == "github_permission_missing"


def test_comment_text_never_reaches_observability(client):
    _post(client, body="TOP-SECRET-REMARK", quote="SECRET-QUOTE")
    records = get_recorder().recent()
    assert any(r.route == "/repos/{owner}/{repo}/pulls/{number}/comments" for r in records)
    dumped = str([vars(r) for r in records])
    assert "TOP-SECRET" not in dumped and "SECRET-QUOTE" not in dumped
