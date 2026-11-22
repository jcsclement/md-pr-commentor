"""Hermetic tests: fake provider, no .env, no network (AGENTS.md rule 3)."""

from __future__ import annotations

import os
import socket

import pytest

# Set before anything imports app.config: tests never read backend/.env or a real token.
os.environ["PROVIDER"] = "fake"
os.environ["GITHUB_TOKEN"] = ""
os.environ["OBSERVABILITY_LOG"] = ""


@pytest.fixture(autouse=True)
def _hermetic(monkeypatch):
    from app.config import get_settings
    from app.observability import reset_recorder
    from app.providers.registry import get_provider

    monkeypatch.chdir(os.path.join(os.path.dirname(__file__), "..", "tests"))  # no backend/.env in cwd
    get_settings.cache_clear()
    get_provider.cache_clear()
    reset_recorder()

    real_connect = socket.socket.connect

    def _blocked(self, address, *args, **kwargs):
        # Loopback stays allowed: asyncio's self-pipe on Windows is a loopback socketpair.
        if isinstance(address, tuple) and address[0] in ("127.0.0.1", "::1", "localhost"):
            return real_connect(self, address, *args, **kwargs)
        raise RuntimeError(f"Network access in tests is not allowed (tried {address!r}); use the fake provider.")

    monkeypatch.setattr(socket.socket, "connect", _blocked)
    yield
    get_settings.cache_clear()
    get_provider.cache_clear()


@pytest.fixture
def client():
    from fastapi.testclient import TestClient

    from app.main import create_app

    return TestClient(create_app())
