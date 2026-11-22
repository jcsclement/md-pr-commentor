"""Guardrails: tests are hermetic and the repo holds no secrets (AGENTS.md rules 3 and 4)."""

import re
import socket
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
TOKEN_PATTERN = re.compile(r"\b(ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|gho_[A-Za-z0-9]{30,})\b")


def test_sockets_are_blocked():
    with pytest.raises(RuntimeError, match="Network access"):
        socket.create_connection(("api.github.com", 443), timeout=1)


def test_provider_is_fake_in_tests():
    from app.providers import get_provider

    assert get_provider().name == "fake"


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
