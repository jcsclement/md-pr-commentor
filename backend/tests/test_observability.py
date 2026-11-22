import json
from dataclasses import asdict

import httpx
import pytest

from app.observability import get_recorder, record_call, reset_recorder
from app.observability.recorder import FORBIDDEN_KEYS
from app.providers.base import ProviderError
from app.providers.github import GitHubProvider


def test_inbound_requests_are_recorded_with_route_template(client):
    client.get("/api/health", headers={"X-Request-ID": "cid-1"})
    rec = get_recorder().recent(kind="inbound")[0]
    assert (rec.method, rec.route, rec.status, rec.correlation_id) == ("GET", "/api/health", 200, "cid-1")
    assert rec.duration_ms is not None


def test_calls_endpoint_lists_records_newest_first(client):
    client.get("/api/health")
    r = client.get("/api/observability/calls", params={"kind": "inbound"})
    assert r.status_code == 200
    assert r.json()[0]["route"] == "/api/health"


def test_record_call_records_errors_by_class_name_only():
    with pytest.raises(ValueError):
        with record_call("github", "get", "/x"):
            raise ValueError("secret detail")
    rec = get_recorder().recent()[0]
    assert rec.error == "ValueError"
    assert "secret" not in json.dumps(asdict(rec))


def test_records_never_carry_forbidden_keys():
    with record_call("github", "get", "/repos/{owner}/{repo}"):
        pass
    assert not FORBIDDEN_KEYS & set(asdict(get_recorder().recent()[0]))


def test_github_calls_are_recorded_without_the_token(monkeypatch, tmp_path):
    log = tmp_path / "calls.jsonl"
    reset_recorder(str(log))

    def fake_request(self, method, url, headers=None, **kwargs):
        assert headers["Authorization"] == "Bearer s3cr3t-token"
        return httpx.Response(200, headers={"x-ratelimit-remaining": "4999"}, json={})

    monkeypatch.setattr(httpx.Client, "request", fake_request)
    gh = GitHubProvider("s3cr3t-token", "https://api.example.test")
    gh._request("GET", "/repos/{owner}/{repo}/pulls/{number}", {"owner": "o", "repo": "r", "number": 1})

    rec = get_recorder().recent(kind="outbound")[0]
    assert (rec.target, rec.route, rec.status, rec.rate_limit_remaining) == (
        "github", "/repos/{owner}/{repo}/pulls/{number}", 200, 4999)
    assert "s3cr3t-token" not in log.read_text(encoding="utf-8")


def test_github_without_token_is_a_503_envelope():
    with pytest.raises(ProviderError) as exc:
        GitHubProvider("")._request("GET", "/user", {})
    assert exc.value.status == 503 and exc.value.code == "token_missing"
