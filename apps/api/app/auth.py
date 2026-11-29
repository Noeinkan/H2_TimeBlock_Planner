import hashlib
from collections import defaultdict
from datetime import UTC, datetime, timedelta

from fastapi import Cookie, Depends, HTTPException, Request, Response, status
from sqlalchemy import insert, literal
from sqlmodel import Session, select

from app.config import Settings
from app.db import get_session
from app.models import SessionRecord, User
from app.passwords import hash_password, verify_password  # noqa: F401 — re-exported for tests

SESSION_COOKIE = "session_id"

# In-memory rate limit store: ip_hash -> list of failure timestamps
_failure_log: dict[str, list[datetime]] = defaultdict(list)

def _ip_hash(ip: str) -> str:
    return hashlib.sha256(ip.encode()).hexdigest()


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def check_rate_limit(ip: str, settings: Settings) -> None:
    key = _ip_hash(ip)
    now = datetime.now(UTC)
    window = timedelta(seconds=settings.rate_limit_window_seconds)
    failures = [t for t in _failure_log[key] if now - t < window]
    _failure_log[key] = failures
    if len(failures) >= settings.rate_limit_max_failures:
        retry_after = int((failures[0] + window - now).total_seconds())
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed login attempts. Try again later.",
            headers={"Retry-After": str(max(retry_after, 1))},
        )


def record_login_attempt(ip: str, success: bool, settings: Settings) -> None:
    key = _ip_hash(ip)
    now = datetime.now(UTC)
    if not success:
        _failure_log[key].append(now)
    else:
        _failure_log[key] = []


def create_session(
    session: Session,
    user: User,
    ip: str,
    user_agent: str,
    settings: Settings,
) -> SessionRecord | None:
    expires = datetime.now(UTC) + timedelta(days=settings.session_days)
    record = SessionRecord(
        user_id=user.id,
        expires_at=expires,
        ip=ip,
        user_agent=user_agent,
    )
    # A reset can commit after login verifies the old password but before it writes
    # the session. Only create a session if that password hash is still current.
    inserted = session.execute(
        insert(SessionRecord).from_select(
            ["id", "user_id", "created_at", "expires_at", "ip", "user_agent"],
            select(
                literal(record.id),
                User.id,
                literal(record.created_at),
                literal(record.expires_at),
                literal(ip),
                literal(user_agent),
            ).where(User.id == user.id, User.password_hash == user.password_hash),
        ).returning(SessionRecord.id)
    ).scalar_one_or_none()
    session.commit()
    return record if inserted else None


def set_session_cookie(response: Response, session_id: str, settings: Settings) -> None:
    response.set_cookie(
        key=SESSION_COOKIE,
        value=session_id,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=settings.session_days * 86400,
        path="/",
    )


def clear_session_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        SESSION_COOKIE,
        path="/",
        secure=settings.cookie_secure,
        httponly=True,
        samesite="lax",
    )


def get_user_from_session(
    session: Session,
    session_id: str | None,
) -> User | None:
    if not session_id:
        return None
    record = session.get(SessionRecord, session_id)
    if not record:
        return None
    if record.expires_at.replace(tzinfo=UTC) < datetime.now(UTC):
        session.delete(record)
        session.commit()
        return None
    return session.get(User, record.user_id)


def get_current_user(
    request: Request,
    session: Session = Depends(get_session),
    session_id: str | None = Cookie(default=None, alias=SESSION_COOKIE),
) -> User:
    user = get_user_from_session(session, session_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    return user


def reset_rate_limits() -> None:
    _failure_log.clear()
