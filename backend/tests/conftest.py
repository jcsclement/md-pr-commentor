"""Hermetic tests (AGENTS.md rule 3): every test runs the same on any machine, in any order, offline.

- environment: only the variables below; anything the developer's shell sets for the app is removed
- no backend/.env: tests run with tests/ as the working directory
- no network: socket connects and DNS lookups to anything but loopback raise
- no shared state: settings, provider and observability recorder are reset around every test
- random order: pytest-randomly shuffles tests each run (the seed is printed; `-p randomly -p "randomly_seed=N"`)
- no leftovers: the session fails if the tests created or changed any file in the git working tree
"""

from __future__ import annotations

import os
import socket
import subprocess
from pathlib import Path

import pytest

TESTS_DIR = Path(__file__).resolve().parent
REPO_ROOT = TESTS_DIR.parents[1]
LOOPBACK = ("127.0.0.1", "::1", "localhost")

# Set before anything imports app.config: tests never read backend/.env, a real token or the developer's settings.
for _name in list(os.environ):
    if _name.upper().startswith(("GITHUB_", "PROVIDER", "OBSERVABILITY_")) or _name.upper() in (
        "HTTP_PROXY",
        "HTTPS_PROXY",
        "ALL_PROXY",
    ):
        del os.environ[_name]
os.environ["PROVIDER"] = "fake"
os.environ["GITHUB_TOKEN"] = ""
os.environ["OBSERVABILITY_LOG"] = ""
os.environ["TZ"] = "UTC"


def _git_status() -> str | None:
    try:
        out = subprocess.run(
            ["git", "status", "--porcelain", "--untracked-files=all"],
            cwd=REPO_ROOT,
            capture_output=True,
            text=True,
            check=True,
        )
    except (OSError, subprocess.CalledProcessError):
        return None
    return out.stdout


def pytest_sessionstart(session):
    session.config._git_status_before = _git_status()


def pytest_sessionfinish(session, exitstatus):
    before = getattr(session.config, "_git_status_before", None)
    after = _git_status()
    if before is not None and after is not None and before != after:
        changed = sorted(set(after.splitlines()) - set(before.splitlines()))
        session.config._hermetic_leftovers = changed
        session.exitstatus = 1


def pytest_terminal_summary(terminalreporter, exitstatus, config):
    leftovers = getattr(config, "_hermetic_leftovers", None)
    if leftovers:
        terminalreporter.write_line(
            f"HERMETIC FAILURE: tests left files in the working tree (use tmp_path): {leftovers}", red=True
        )


@pytest.fixture(autouse=True)
def _hermetic(monkeypatch):
    from app.config import get_settings
    from app.observability import reset_recorder
    from app.providers import registry

    monkeypatch.chdir(TESTS_DIR)  # no backend/.env in cwd
    monkeypatch.setattr(registry, "test_transport", None)
    get_settings.cache_clear()
    registry.get_provider.cache_clear()
    reset_recorder()

    real_connect = socket.socket.connect
    real_getaddrinfo = socket.getaddrinfo

    def _blocked_connect(self, address, *args, **kwargs):
        # Loopback stays allowed: asyncio's self-pipe on Windows is a loopback socketpair.
        if isinstance(address, tuple) and address[0] in LOOPBACK:
            return real_connect(self, address, *args, **kwargs)
        raise RuntimeError(f"Network access in tests is not allowed (tried {address!r}); use the fake provider.")

    def _blocked_getaddrinfo(host, *args, **kwargs):
        if host in LOOPBACK or host is None:
            return real_getaddrinfo(host, *args, **kwargs)
        raise RuntimeError(f"Network access in tests is not allowed (DNS lookup of {host!r}); use the fake provider.")

    monkeypatch.setattr(socket.socket, "connect", _blocked_connect)
    monkeypatch.setattr(socket, "getaddrinfo", _blocked_getaddrinfo)
    yield
    get_settings.cache_clear()
    registry.get_provider.cache_clear()


def _fake_sign_in(test_client) -> None:
    """WO-010: sign in through the fake provider's /api/auth/login (no network). Before WO-010 the route doesn't
    exist and this is a no-op, so the fixtures work on both sides of the change."""
    test_client.get("/api/auth/login", follow_redirects=False)


@pytest.fixture
def client():
    """Integration: the whole app with the fake provider, signed in as fake-reviewer (WO-010)."""
    from fastapi.testclient import TestClient

    from app.main import create_app

    test_client = TestClient(create_app())
    _fake_sign_in(test_client)
    return test_client


@pytest.fixture
def anon_client():
    """Integration: the whole app with the fake provider, not signed in (WO-010)."""
    from fastapi.testclient import TestClient

    from app.main import create_app

    return TestClient(create_app())


@pytest.fixture
def github_client(monkeypatch):
    """Integration: the whole app with the real GitHub provider, its HTTP answered by canned responses.

    ``client = github_client([httpx.Response(200, json=...), ...])`` - responses are returned in call order
    (an item may also be a function of the request that returns the response);
    each request is appended to ``client.github_requests``. Uses httpx.MockTransport: no network is touched.
    """
    import httpx
    from fastapi.testclient import TestClient

    from app.config import get_settings
    from app.main import create_app
    from app.providers import registry

    def factory(responses: list):
        it = iter(responses)
        requests: list = []

        def handler(request):
            requests.append(request)
            answer = next(it)
            return answer(request) if callable(answer) else answer

        monkeypatch.setenv("PROVIDER", "github")
        monkeypatch.setenv("GITHUB_TOKEN", "test-token")
        # WO-010: without a session the app uses the .env token only when this fallback is on.
        monkeypatch.setenv("ALLOW_ENV_TOKEN", "true")
        monkeypatch.setattr(registry, "test_transport", httpx.MockTransport(handler))
        get_settings.cache_clear()
        registry.get_provider.cache_clear()
        client = TestClient(create_app())
        client.github_requests = requests  # type: ignore[attr-defined]
        return client

    return factory
