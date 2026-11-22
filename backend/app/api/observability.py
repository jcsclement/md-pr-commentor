from dataclasses import asdict
from typing import Literal

from fastapi import APIRouter, Query
from pydantic import BaseModel

from app.observability import get_recorder

router = APIRouter(prefix="/api/observability", tags=["observability"])


class CallRecordOut(BaseModel):
    kind: Literal["inbound", "outbound"]
    target: str
    method: str
    route: str
    correlation_id: str
    started_at: str
    status: int | None
    duration_ms: float | None
    rate_limit_remaining: int | None
    error: str | None


@router.get("/calls", response_model=list[CallRecordOut], summary="Recent recorded calls, newest first")
def recent_calls(
    limit: int = Query(100, ge=1, le=1000),
    kind: Literal["inbound", "outbound"] | None = None,
) -> list[CallRecordOut]:
    return [CallRecordOut(**asdict(r)) for r in get_recorder().recent(limit, kind)]
