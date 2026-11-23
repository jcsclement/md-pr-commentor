"""Unit tests: list_comments on GitHubProvider (pagination, canned HTTP) and FakeProvider (fixtures).

WO-006, AC-1.
"""

from __future__ import annotations

import httpx
import pytest

from app.observability import get_recorder
from app.providers.base import ProviderError, PullRequestRef
from app.providers.fake import FakeProvider
from app.providers.github import GitHubProvider

REF7 = PullRequestRef("octo", "handbook", 7)
REF8 = PullRequestRef("octo", "handbook", 8)
REF_MISSING = PullRequestRef("octo", "handbook", 999)


def _github(responses: list) -> tuple[GitHubProvider, list[httpx.Request]]:
    seen: list[httpx.Request] = []
    it = iter(responses)

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(req)
        answer = next(it)
        return answer(req) if callable(answer) else answer

    return GitHubProvider("tok", "https://api.example.test", httpx.MockTransport(handler)), seen


def _user_resp(login: str = "reviewer") -> httpx.Response:
    return httpx.Response(200, json={"login": login})


def _comment(id: int, *, login: str = "alice", line: int = 3, reply_to: int | None = None) -> dict:
    return {
        "id": id,
        "in_reply_to_id": reply_to,
        "user": {"login": login, "avatar_url": "https://av/u"},
        "body": f"comment {id}",
        "created_at": "2026-11-20T09:00:00Z",
        "updated_at": "2026-11-20T09:00:00Z",
        "html_url": f"https://github.com/o/r#r{id}",
        "path": "README.md",
        "subject_type": "line",
        "start_line": None,
        "line": line,
        "original_line": line,
        "position": line,
        "original_position": line,
    }


# --- GitHubProvider ---


def test_github_fetches_user_then_comments():
    """AC-1: provider calls GET /user then GET .../comments."""
    gh, reqs = _github([_user_resp(), httpx.Response(200, json=[_comment(1)]), httpx.Response(200, json=[])])
    threads = gh.list_comments(REF7)
    assert len(threads) == 1
    assert threads[0].author == "alice"
    assert reqs[0].url.path == "/user"
    assert "/comments" in reqs[1].url.path


def test_github_paginates_until_empty_page():
    """AC-1: pagination stops when a page has fewer than 100 items."""
    page1 = [_comment(i) for i in range(1, 101)]
    page2 = [_comment(101)]
    gh, reqs = _github([_user_resp(), httpx.Response(200, json=page1), httpx.Response(200, json=page2)])
    threads = gh.list_comments(REF7)
    assert len(threads) == 101


def test_github_caches_user_across_calls():
    """AC-1: /user is called only once per provider instance even with multiple list_comments calls."""
    gh, reqs = _github(
        [
            _user_resp(),
            httpx.Response(200, json=[_comment(1)]),
            httpx.Response(200, json=[_comment(2)]),
        ]
    )
    gh.list_comments(REF7)
    gh.list_comments(REF7)
    user_calls = [r for r in reqs if r.url.path == "/user"]
    assert len(user_calls) == 1


def test_github_builds_reply_thread():
    """AC-1: reply with in_reply_to_id is attached to its parent thread."""
    flat = [_comment(1), _comment(2, reply_to=1, login="reviewer")]
    gh, _ = _github([_user_resp(), httpx.Response(200, json=flat), httpx.Response(200, json=[])])
    threads = gh.list_comments(REF7)
    assert len(threads) == 1
    assert len(threads[0].replies) == 1
    assert threads[0].replies[0].author == "reviewer"


def test_github_is_own_uses_self_login():
    """AC-1: is_own=True when comment.author matches GET /user login."""
    flat = [_comment(1, login="reviewer"), _comment(2, login="alice", line=5)]
    gh, _ = _github([_user_resp("reviewer"), httpx.Response(200, json=flat), httpx.Response(200, json=[])])
    threads = gh.list_comments(REF7)
    by_id = {t.id: t for t in threads}
    assert by_id[1].is_own is True
    assert by_id[2].is_own is False


def test_github_outbound_records_route_template():
    """AC-1 (observability): route template recorded, not the filled URL."""
    gh, _ = _github(
        [
            _user_resp(),
            httpx.Response(200, json=[]),
        ]
    )
    gh.list_comments(REF7)
    routes = {r.route for r in get_recorder().recent(kind="outbound")}
    assert "/user" in routes
    assert "/repos/{owner}/{repo}/pulls/{number}/comments" in routes


# --- FakeProvider ---


def test_fake_returns_fixture_threads_for_pr7():
    """AC-1: fake fixture for PR 7 has ≥ 1 thread on README.md including a reply thread."""
    fake = FakeProvider()
    threads = fake.list_comments(REF7)
    assert len(threads) >= 1
    readme_threads = [t for t in threads if t.path == "README.md"]
    assert len(readme_threads) >= 1
    reply_threads = [t for t in readme_threads if len(t.replies) > 0]
    assert len(reply_threads) >= 1, "fixture must include at least one reply thread"


def test_fake_fixture_includes_outdated_thread():
    """AC-1: fixture for PR 7 has an outdated thread on README.md."""
    fake = FakeProvider()
    threads = fake.list_comments(REF7)
    outdated = [t for t in threads if t.outdated]
    assert len(outdated) >= 1


def test_fake_fixture_includes_file_level_thread():
    """AC-1: fixture for PR 7 has a file-level thread on README.md."""
    fake = FakeProvider()
    threads = fake.list_comments(REF7)
    file_level = [t for t in threads if t.subject_type == "file"]
    assert len(file_level) >= 1


def test_fake_fixture_includes_multi_line_thread():
    """AC-1: fixture for PR 7 has a multi-line thread (start_line set)."""
    fake = FakeProvider()
    threads = fake.list_comments(REF7)
    multi = [t for t in threads if t.start_line is not None]
    assert len(multi) >= 1


def test_fake_no_comments_for_pr8():
    """AC-1: fake returns empty list for a PR with no comment fixtures."""
    fake = FakeProvider()
    threads = fake.list_comments(REF8)
    assert threads == []


def test_fake_unknown_pr_is_404():
    """AC-1: fake raises ProviderError(404) for an unknown PR."""
    with pytest.raises(ProviderError) as exc:
        FakeProvider().list_comments(REF_MISSING)
    assert exc.value.status == 404


def test_fake_includes_in_memory_comment_in_list():
    """AC-1: comments created via create_comment appear in list_comments."""
    from app.providers.base import CommentAnchor

    fake = FakeProvider()
    anchor = CommentAnchor("line", None, 3, False, 3, 3, "line 3")
    fake.create_comment(REF7, "README.md", "head1", anchor, "in-memory comment")
    threads = fake.list_comments(REF7)
    bodies = [t.body for t in threads]
    assert "in-memory comment" in bodies


def test_fake_records_outbound_call():
    """AC-1 (observability): list_comments records a GET to the comments route."""
    fake = FakeProvider()
    fake.list_comments(REF7)
    routes = {r.route for r in get_recorder().recent(kind="outbound")}
    assert "/repos/{owner}/{repo}/pulls/{number}/comments" in routes
