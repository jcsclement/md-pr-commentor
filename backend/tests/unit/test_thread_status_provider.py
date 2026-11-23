"""Unit tests: list_thread_status on GitHubProvider (GraphQL pagination, errors) and FakeProvider.

WO-008, AC-1.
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


def _graphql_page(nodes: list, *, has_next: bool = False, cursor: str | None = None) -> httpx.Response:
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


def _thread_node(
    *,
    resolved: bool = False,
    outdated: bool = False,
    path: str = "README.md",
    db_ids: list[int],
    created: str = "2026-11-20T09:00:00Z",
    updated: str = "2026-11-20T09:00:00Z",
) -> dict:
    nodes = [{"databaseId": did, "createdAt": created, "updatedAt": updated} for did in db_ids]
    return {
        "isResolved": resolved,
        "isOutdated": outdated,
        "path": path,
        "comments": {"totalCount": len(db_ids), "nodes": nodes},
    }


# ---------------------------------------------------------------------------
# GitHubProvider — single page
# ---------------------------------------------------------------------------


def test_github_single_page_returns_statuses():
    """AC-1: single-page GraphQL response produces one ThreadStatus per node."""
    node = _thread_node(resolved=True, db_ids=[42])
    gh, _ = _github([_graphql_page([node])])
    statuses = gh.list_thread_status(REF7)
    assert len(statuses) == 1
    s = statuses[0]
    assert s.root_comment_id == 42
    assert s.resolved is True
    assert s.outdated is False
    assert s.replies == 0
    assert s.path == "README.md"


def test_github_replies_count_excludes_root():
    """AC-1: replies = totalCount - 1 (root not counted)."""
    node = _thread_node(
        db_ids=[10, 11, 12],
        updated="2026-11-20T10:00:00Z",
    )
    gh, _ = _github([_graphql_page([node])])
    statuses = gh.list_thread_status(REF7)
    assert statuses[0].replies == 2


def test_github_last_activity_is_last_node_updated_at():
    """AC-1: last_activity is the updatedAt of the last comment node."""
    node = _thread_node(
        db_ids=[1, 2],
        updated="2026-11-21T08:00:00Z",
    )
    gh, _ = _github([_graphql_page([node])])
    statuses = gh.list_thread_status(REF7)
    assert statuses[0].last_activity == "2026-11-21T08:00:00Z"


def test_github_outdated_flag_propagated():
    """AC-1: isOutdated=true maps to outdated=True on ThreadStatus."""
    node = _thread_node(outdated=True, db_ids=[7])
    gh, _ = _github([_graphql_page([node])])
    statuses = gh.list_thread_status(REF7)
    assert statuses[0].outdated is True


# ---------------------------------------------------------------------------
# GitHubProvider — pagination (two pages)
# ---------------------------------------------------------------------------


def test_github_paginates_two_pages():
    """AC-1: pagination fetches second page when hasNextPage=True."""
    page1 = _graphql_page([_thread_node(db_ids=[1])], has_next=True, cursor="cur1")
    page2 = _graphql_page([_thread_node(db_ids=[2])])
    gh, reqs = _github([page1, page2])
    statuses = gh.list_thread_status(REF7)
    assert len(statuses) == 2
    assert {s.root_comment_id for s in statuses} == {1, 2}
    # Second request should carry the cursor variable
    import json

    body2 = json.loads(reqs[1].content)
    assert body2["variables"]["after"] == "cur1"


def test_github_first_page_cursor_is_null():
    """AC-1: first request has after=None."""
    import json

    gh, reqs = _github([_graphql_page([])])
    gh.list_thread_status(REF7)
    body1 = json.loads(reqs[0].content)
    assert body1["variables"]["after"] is None


# ---------------------------------------------------------------------------
# GitHubProvider — GraphQL errors payload
# ---------------------------------------------------------------------------


def test_github_graphql_errors_raise_provider_error():
    """AC-1: GraphQL `errors` payload raises ProviderError(502, 'graphql_error')."""
    error_resp = httpx.Response(
        200,
        json={"errors": [{"message": "Field does not exist"}], "data": None},
    )
    gh, _ = _github([error_resp])
    with pytest.raises(ProviderError) as exc:
        gh.list_thread_status(REF7)
    assert exc.value.status == 502
    assert exc.value.code == "graphql_error"


def test_github_graphql_http_error_raises_provider_error():
    """AC-1: HTTP 401 from GraphQL endpoint raises ProviderError."""
    gh, _ = _github([httpx.Response(401)])
    with pytest.raises(ProviderError) as exc:
        gh.list_thread_status(REF7)
    assert exc.value.status == 502


# ---------------------------------------------------------------------------
# GitHubProvider — observability (AC-3)
# ---------------------------------------------------------------------------


def test_github_graphql_recorded_with_operation_name():
    """AC-3: GraphQL call recorded as POST with route=ReviewThreadStatus."""
    gh, _ = _github([_graphql_page([])])
    gh.list_thread_status(REF7)
    records = get_recorder().recent(kind="outbound")
    graphql_recs = [r for r in records if r.route == "ReviewThreadStatus"]
    assert len(graphql_recs) >= 1
    assert graphql_recs[0].method == "POST"


def test_github_graphql_no_body_in_records():
    """AC-3: observability records contain no query variables or comment bodies."""
    gh, _ = _github([_graphql_page([])])
    gh.list_thread_status(REF7)
    for rec in get_recorder().recent(kind="outbound"):
        rec_dict = vars(rec)
        for forbidden in ("body", "content", "headers", "token", "authorization"):
            assert forbidden not in rec_dict


def test_github_two_pages_recorded_twice():
    """AC-3: each GraphQL page produces one observability record."""
    page1 = _graphql_page([_thread_node(db_ids=[1])], has_next=True, cursor="c")
    page2 = _graphql_page([])
    gh, _ = _github([page1, page2])
    gh.list_thread_status(REF7)
    graphql_recs = [r for r in get_recorder().recent(kind="outbound") if r.route == "ReviewThreadStatus"]
    assert len(graphql_recs) == 2


# ---------------------------------------------------------------------------
# FakeProvider
# ---------------------------------------------------------------------------


def test_fake_returns_all_fixture_statuses_for_pr7():
    """AC-1: fake fixture for PR 7 returns ≥ 1 ThreadStatus."""
    fake = FakeProvider()
    statuses = fake.list_thread_status(REF7)
    assert len(statuses) >= 1


def test_fake_fixture_has_resolved_thread():
    """AC-1: fixture for PR 7 includes at least one resolved thread."""
    fake = FakeProvider()
    statuses = fake.list_thread_status(REF7)
    resolved = [s for s in statuses if s.resolved]
    assert len(resolved) >= 1, "fixture must include a resolved thread"


def test_fake_fixture_has_outdated_thread():
    """AC-1: fixture for PR 7 includes at least one outdated thread."""
    fake = FakeProvider()
    statuses = fake.list_thread_status(REF7)
    outdated = [s for s in statuses if s.outdated]
    assert len(outdated) >= 1, "fixture must include an outdated thread"


def test_fake_fixture_has_multi_reply_thread():
    """AC-1: fixture for PR 7 includes at least one thread with replies > 0."""
    fake = FakeProvider()
    statuses = fake.list_thread_status(REF7)
    with_replies = [s for s in statuses if s.replies > 0]
    assert len(with_replies) >= 1, "fixture must include a thread with replies"


def test_fake_no_status_for_pr8():
    """AC-1: fake returns empty list for a PR with no thread-status fixture."""
    fake = FakeProvider()
    statuses = fake.list_thread_status(REF8)
    assert statuses == []


def test_fake_unknown_pr_is_404():
    """AC-1: fake raises ProviderError(404) for an unknown PR."""
    with pytest.raises(ProviderError) as exc:
        FakeProvider().list_thread_status(REF_MISSING)
    assert exc.value.status == 404


def test_fake_records_outbound_call():
    """AC-3: list_thread_status on FakeProvider records a POST with route ReviewThreadStatus."""
    fake = FakeProvider()
    fake.list_thread_status(REF7)
    routes = {r.route for r in get_recorder().recent(kind="outbound")}
    assert "ReviewThreadStatus" in routes
