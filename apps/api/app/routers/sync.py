from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import RedirectResponse
from sqlmodel import Session

from app.auth import get_current_user
from app.config import Settings, get_settings
from app.db import get_session
from app.models import User
from app.services.mail_sync import (
    MailAPIError,
    MailNotConfigured,
    exchange_gmail_code,
    exchange_outlook_code,
    gmail_authorize_url,
    gmail_configured,
    gmail_profile_email,
    outlook_authorize_url,
    outlook_configured,
    outlook_profile_email,
)
from app.services.sync_run import (
    consume_oauth_state,
    count_pull_pending,
    last_synced_at,
    new_oauth_state,
    provider_status,
    pull_all,
    push_linear,
    push_pending,
    save_refresh_token,
)

router = APIRouter(prefix="/sync", tags=["sync"])


def _stamp(value):
    return value.isoformat() if value else None


def _status_body(
    session: Session, user: User, settings: Settings, summary: list[str] | None = None
) -> dict:
    body = {
        "last_synced_at": _stamp(last_synced_at(session, user.id)),
        "pull_pending": count_pull_pending(session, user, settings),
        "push_pending": push_pending(session, user.id),
        "providers": provider_status(session, user, settings),
    }
    if summary is not None:
        body["summary"] = summary
    return body


@router.get("/status")
def sync_status(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
):
    return _status_body(session, user, settings)


@router.post("/pull")
def sync_pull(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
):
    summary = pull_all(session, user, settings)
    return _status_body(session, user, settings, summary)


@router.post("/push")
def sync_push(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
):
    summary = push_linear(session, user, settings)
    return _status_body(session, user, settings, summary)


@router.get("/connect/{provider}")
def sync_connect(
    provider: str,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
):
    if provider not in ("gmail", "outlook"):
        raise HTTPException(status_code=404, detail="Unknown provider")
    try:
        state = new_oauth_state(session, user.id, provider)
        if provider == "gmail":
            url = gmail_authorize_url(state, settings)
        else:
            url = outlook_authorize_url(state, settings)
    except MailNotConfigured as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return RedirectResponse(url, status_code=302)


@router.get("/callback/{provider}")
def sync_callback(
    provider: str,
    code: str = "",
    state: str = "",
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
    user: User = Depends(get_current_user),
):
    if provider not in ("gmail", "outlook"):
        raise HTTPException(status_code=404, detail="Unknown provider")
    saved = consume_oauth_state(session, state, provider)
    if not saved or saved.user_id != user.id or not code:
        return RedirectResponse("/?sync_error=1", status_code=302)
    try:
        if provider == "gmail":
            if not gmail_configured(settings):
                raise MailNotConfigured("Gmail is not connected")
            tokens = exchange_gmail_code(code, settings)
            access = tokens.get("access_token") or ""
            email = gmail_profile_email(access) if access else ""
        else:
            if not outlook_configured(settings):
                raise MailNotConfigured("Outlook is not connected")
            tokens = exchange_outlook_code(code, settings)
            access = tokens.get("access_token") or ""
            email = outlook_profile_email(access) if access else ""
        refresh = tokens.get("refresh_token") or ""
        if not refresh:
            raise MailAPIError("Reconnect and allow offline access so Pull can run later")
        save_refresh_token(session, user.id, provider, refresh, email)
    except (MailNotConfigured, MailAPIError):
        return RedirectResponse("/?sync_error=1", status_code=302)
    return RedirectResponse(f"/?sync={provider}", status_code=302)
