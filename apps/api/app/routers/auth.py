from typing import Optional

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response, status
from sqlmodel import Session, select

from app.auth import (
    SESSION_COOKIE,
    _client_ip,
    check_rate_limit,
    clear_session_cookie,
    create_session,
    get_current_user,
    hash_password,
    record_login_attempt,
    set_session_cookie,
    verify_password,
)
from app.config import Settings, get_settings
from app.db import get_session
from app.models import SessionRecord, User
from app.schemas import LoginRequest, PasswordChangeRequest

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", status_code=status.HTTP_204_NO_CONTENT)
def login(
    body: LoginRequest,
    request: Request,
    response: Response,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
):
    ip = _client_ip(request)
    check_rate_limit(ip, settings)
    user = session.exec(select(User).where(User.username == body.username)).first()
    if not user or not verify_password(body.password, user.password_hash):
        record_login_attempt(ip, False, settings)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    record_login_attempt(ip, True, settings)
    record = create_session(
        session,
        user,
        ip,
        request.headers.get("user-agent", ""),
        settings,
    )
    set_session_cookie(response, record.id, settings)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    response: Response,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
    session_id: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
):
    if session_id:
        record = session.get(SessionRecord, session_id)
        if record:
            session.delete(record)
            session.commit()
    clear_session_cookie(response, settings)


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    return {"username": user.username}


@router.post("/password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(
    body: PasswordChangeRequest,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
):
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password incorrect")
    user.password_hash = hash_password(body.new_password, settings.bcrypt_rounds)
    session.add(user)
    session.commit()
