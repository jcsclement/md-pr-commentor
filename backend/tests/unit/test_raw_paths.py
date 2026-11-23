"""Unit tests: path safety and media-type rules for repository images (WO-004, AC-2)."""

import pytest

from app.providers import ProviderError
from app.raw import image_media_type, normalize_repo_path


@pytest.mark.parametrize(
    ("raw", "clean"),
    [
        ("docs/images/flow.png", "docs/images/flow.png"),
        ("docs/./images/flow.png", "docs/images/flow.png"),
        ("docs/sub/../images/flow.png", "docs/images/flow.png"),
        ("docs//images/flow.png", "docs/images/flow.png"),
        ("a b/c%20d.png", "a b/c%20d.png"),
    ],
)
def test_normalize_keeps_paths_inside_the_repo(raw, clean):
    assert normalize_repo_path(raw) == clean


@pytest.mark.parametrize(
    "bad",
    [
        "",
        ".",
        "../secret.png",
        "docs/../../etc/passwd.png",
        "/etc/passwd",
        "C:\\Windows\\win.ini",
        "docs\\images\\flow.png",
        "https://evil.example/x.png",
        "//evil.example/x.png",
        "data:image/png;base64,AAAA",
        "javascript:alert(1)",
        "docs/flow.png\x00.txt",
    ],
)
def test_normalize_rejects_escapes_urls_and_absolute_paths(bad):
    with pytest.raises(ProviderError) as exc:
        normalize_repo_path(bad)
    assert exc.value.status == 400 and exc.value.code == "invalid_path"


@pytest.mark.parametrize(
    ("path", "media_type"),
    [
        ("a.png", "image/png"),
        ("a.JPG", "image/jpeg"),
        ("a.jpeg", "image/jpeg"),
        ("a.gif", "image/gif"),
        ("a.webp", "image/webp"),
        ("a.svg", "image/svg+xml"),
        ("a.bmp", "image/bmp"),
        ("a.ico", "image/x-icon"),
    ],
)
def test_image_media_types(path, media_type):
    assert image_media_type(path) == media_type


@pytest.mark.parametrize("path", ["src/app.py", "README.md", "page.html", "noext", ".env"])
def test_non_images_are_unsupported(path):
    with pytest.raises(ProviderError) as exc:
        image_media_type(path)
    assert exc.value.status == 415 and exc.value.code == "unsupported_media_type"
