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


@lru_cache
def get_settings() -> Settings:
    return Settings()
