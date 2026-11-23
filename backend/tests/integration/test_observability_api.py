"""Integration tests: inbound requests recorded by the middleware and listed by the API (WO-001, AC-2)."""

from app.observability import get_recorder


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
