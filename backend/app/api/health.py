from fastapi import APIRouter
from pydantic import BaseModel

from app import __version__
from app.providers import get_provider

router = APIRouter(prefix="/api", tags=["health"])


class Health(BaseModel):
    status: str
    version: str
    provider: str
    token_configured: bool


@router.get("/health", response_model=Health, summary="Liveness, provider in use and whether a token is set")
def health() -> Health:
    provider = get_provider()
    return Health(
        status="ok",
        version=__version__,
        provider=provider.name,
        token_configured=bool(getattr(provider, "configured", False)),
    )
