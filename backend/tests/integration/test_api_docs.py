"""docs/apis must match the code (AGENTS.md rule 2). Fix a failure with scripts\\api-docs.ps1."""

from app.cli import DOCS_DIR, build_docs


def test_api_docs_are_up_to_date():
    stale = [
        name
        for name, content in build_docs().items()
        if not (DOCS_DIR / name).exists() or (DOCS_DIR / name).read_text(encoding="utf-8") != content
    ]
    assert not stale, f"API docs are stale: {stale}. Run scripts\\api-docs.ps1 and commit docs/apis."
