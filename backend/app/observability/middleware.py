"""Records every inbound API request and carries a correlation id (X-Request-ID) through it."""

from __future__ import annotations

import re
import uuid

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

from .recorder import record_call, set_correlation_id

_SAFE_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


class ObservabilityMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        incoming = request.headers.get("x-request-id", "")
        cid = incoming if _SAFE_ID.match(incoming) else uuid.uuid4().hex[:16]
        set_correlation_id(cid)
        with record_call("app", request.method, request.url.path, kind="inbound") as rec:
            response = await call_next(request)
            route = request.scope.get("route")
            if route is not None and getattr(route, "path", None):
                rec.route = route.path  # template, not the filled-in path
            rec.status = response.status_code
        response.headers["X-Request-ID"] = cid
        return response
