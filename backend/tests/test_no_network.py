"""Hermetic guardrails: tests are offline, isolated and deterministic; the repo holds no secrets (AGENTS.md rules 3, 4).

These tests check the guards in conftest.py themselves, so a broken guard fails loudly instead of silently letting
tests reach the network or the developer's environment.
"""

import os
import re
import socket
import subprocess
from pathlib import Path

import httpx
import pytest

ROOT = Path(__file__).resolve().parents[2]
TOKEN_PATTERN = re.compile(r"\b(ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|gho_[A-Za-z0-9]{30,})\b")


def test_sockets_are_blocked():
    with pytest.raises(RuntimeError, match="Network access"):
        socket.create_connection(("140.82.112.3", 443), timeout=1)


def test_dns_lookups_are_blocked():
    with pytest.raises(RuntimeError, match="DNS lookup"):
        socket.getaddrinfo("api.github.com", 443)


def test_real_http_client_cannot_reach_github():
    with pytest.raises((RuntimeError, httpx.ConnectError)):
        httpx.get("https://api.github.com/", timeout=2)


def test_provider_is_fake_in_tests():
    from app.providers import get_provider

    assert get_provider().name == "fake"


def test_environment_is_scrubbed():
    assert os.environ["PROVIDER"] == "fake"
    assert os.environ["GITHUB_TOKEN"] == ""
    assert os.environ["OBSERVABILITY_LOG"] == ""
    assert not {k for k in os.environ if k.upper() in ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY")}


def test_settings_do_not_read_backend_dotenv():
    from app.config import get_settings

    assert Path.cwd() == Path(__file__).resolve().parent
    assert not (Path.cwd() / ".env").exists()
    settings = get_settings()
    assert settings.github_token == "" and settings.provider == "fake" and settings.observability_log == ""


def test_observability_writes_no_file():
    from app.observability import get_recorder, record_call

    with record_call("fake", "GET", "/x"):
        pass
    assert get_recorder()._log_path is None


def test_no_tokens_in_tracked_files():
    try:
        files = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split()
    except (OSError, subprocess.CalledProcessError):
        pytest.skip("not a git checkout")
    offenders = []
    for name in files:
        path = ROOT / name
        if path.suffix.lower() in {".png", ".jpg", ".gif", ".ico"} or not path.is_file():
            continue
        if TOKEN_PATTERN.search(path.read_text(encoding="utf-8", errors="ignore")):
            offenders.append(name)
    assert not offenders, f"Possible GitHub tokens committed in: {offenders}"
    assert "backend/.env" not in files
