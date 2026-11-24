"""Settings, read from the environment and backend/.env."""

from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    provider: Literal["github", "fake"] = "github"
    github_token: str = ""
    github_api_url: str = "https://api.github.com"
    observability_log: str = ""

    # WO-010: GitHub OAuth App settings
    github_oauth_client_id: str = ""
    github_oauth_client_secret: str = ""
    app_base_url: str = "http://localhost:5180"
    session_ttl_hours: float = 8.0
    allow_env_token: bool = False


@lru_cache
def get_settings() -> Settings:
    return Settings()
