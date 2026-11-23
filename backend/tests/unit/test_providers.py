import pytest

from app.providers.base import ProviderError, PullRequestRef
from app.providers.fake import FakeProvider
from app.providers.github import GitHubProvider


@pytest.mark.parametrize("provider", [GitHubProvider("t"), FakeProvider()])
@pytest.mark.parametrize(
    "url",
    [
        "https://github.com/octo/docs/pull/42",
        "https://github.com/octo/docs/pull/42/files",
        "https://github.com/octo/docs/pull/42#discussion_r1",
        "  https://github.com/octo/docs/pull/42  ",
    ],
)
def test_parse_pr_url(provider, url):
    assert provider.parse_url(url) == PullRequestRef("octo", "docs", 42)


@pytest.mark.parametrize(
    "url",
    [
        "https://github.com/octo/docs/issues/42",
        "https://gitlab.com/octo/docs/pull/42",
        "github.com/octo/docs/pull/42",
        "",
    ],
)
def test_parse_pr_url_rejects_other_links(url):
    with pytest.raises(ProviderError) as exc:
        GitHubProvider("t").parse_url(url)
    assert exc.value.status == 422 and exc.value.code == "invalid_pr_url"
