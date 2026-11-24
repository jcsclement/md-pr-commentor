"""Authentication routes: login, OAuth callback, me, logout (WO-010)."""

from __future__ import annotations

from fastapi import APIRouter, Query, Request
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import BaseModel

from app.auth.dependencies import get_session_provider, validate_next
from app.config import get_settings
from app.providers import ProviderError

router = APIRouter(prefix="/api/auth", tags=["auth"])

_COOKIE_NAME = "mdprc_session"


def _session_cookie_kwargs(settings) -> dict:
    return dict(
        key=_COOKIE_NAME,
        httponly=True,
        samesite="lax",
        path="/",
        max_age=int(settings.session_ttl_hours * 3600),
        secure=settings.app_base_url.startswith("https"),
    )


@router.get("/login", summary="Start GitHub OAuth flow or sign in immediately (fake provider)")
async def auth_login(
    request: Request,
    next: str = Query(default=None),
    as_user: str = Query(default=None, alias="as"),
) -> RedirectResponse:
    """AC-1 (GitHub flow); AC-7 (fake mode: instant sign-in)."""
    settings = get_settings()
    next_path = validate_next(next)

    if settings.provider == "fake":
        login = as_user or "fake-reviewer"
        sid = request.app.state.session_store.create_session(login=login, name=login, avatar_url="", token="")
        resp = RedirectResponse(url=next_path, status_code=302)
        resp.set_cookie(value=sid, **_session_cookie_kwargs(settings))
        return resp

    if not settings.github_oauth_client_id:
        return RedirectResponse(url="/?auth_error=oauth_not_configured", status_code=302)

    state = request.app.state.state_store.create_state(next_path)
    redirect_uri = settings.app_base_url.rstrip("/") + "/api/auth/callback"
    from app.auth.oauth_client import get_authorize_url

    url = get_authorize_url(settings.github_oauth_client_id, state, redirect_uri)
    return RedirectResponse(url=url, status_code=302)


@router.get("/callback", summary="GitHub OAuth callback: exchange code, start session")
async def auth_callback(
    request: Request,
    code: str = Query(default=None),
    state: str = Query(default=None),
    error: str = Query(default=None),
) -> RedirectResponse:
    """AC-2."""
    if error == "access_denied":
        return RedirectResponse(url="/?auth_error=access_denied", status_code=302)

    if not code or not state:
        return RedirectResponse(url="/?auth_error=invalid_request", status_code=302)

    next_path = request.app.state.state_store.consume_state(state)
    if next_path is None:
        return RedirectResponse(url="/?auth_error=expired_state", status_code=302)

    settings = get_settings()
    from app.auth.oauth_client import OAuthClient
    from app.providers import registry

    oauth = OAuthClient(
        settings.github_oauth_client_id,
        settings.github_oauth_client_secret,
        settings.github_api_url,
        transport=registry.test_transport,
    )
    try:
        token = oauth.exchange_code(code, settings.app_base_url.rstrip("/") + "/api/auth/callback")
        user = oauth.get_user(token)
    except ProviderError as exc:
        return RedirectResponse(url=f"/?auth_error={exc.code}", status_code=302)

    sid = request.app.state.session_store.create_session(
        login=user["login"],
        name=user["name"],
        avatar_url=user["avatar_url"],
        token=token,
    )
    resp = RedirectResponse(url=next_path, status_code=302)
    resp.set_cookie(value=sid, **_session_cookie_kwargs(settings))
    return resp


class MeOut(BaseModel):
    login: str
    name: str
    avatar_url: str


@router.get("/me", response_model=MeOut, summary="Return the signed-in user, 401 when not signed in")
async def auth_me(request: Request) -> MeOut:
    """AC-3. Without a session, ALLOW_ENV_TOKEN=true signs the browser in as the token's user (AC-4 fallback),
    so the UI works before an OAuth App is registered."""
    sid = request.cookies.get(_COOKIE_NAME)
    session = request.app.state.session_store.get_session(sid) if sid else None
    if session is not None:
        return MeOut(login=session.login, name=session.name, avatar_url=session.avatar_url)
    if get_settings().allow_env_token:
        login = get_session_provider(request).current_login()  # 401 not_signed_in when there is no token either
        return MeOut(login=login, name=login, avatar_url="")
    raise ProviderError(401, "not_signed_in", "Not signed in." if not sid else "Session expired or not found.")


@router.post("/logout", summary="End the session and clear the session cookie")
async def auth_logout(request: Request) -> JSONResponse:
    """AC-3."""
    sid = request.cookies.get(_COOKIE_NAME)
    if sid:
        request.app.state.session_store.delete_session(sid)
    response = JSONResponse(content={"ok": True})
    response.delete_cookie(_COOKIE_NAME, path="/")
    return response
