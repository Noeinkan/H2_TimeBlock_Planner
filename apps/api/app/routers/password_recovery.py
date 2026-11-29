import hashlib
import logging
import secrets
import smtplib
import ssl
from datetime import UTC, datetime, timedelta
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
from urllib.parse import urlsplit

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from sqlalchemy import delete
from sqlalchemy.dialects.sqlite import insert
from sqlmodel import Session, select

from app.auth import _client_ip, check_rate_limit, clear_session_cookie, record_login_attempt
from app.config import Settings, get_settings
from app.db import get_session, session_scope
from app.models import PasswordReset, SessionRecord, User
from app.passwords import MIN_PASSWORD_LENGTH, hash_password
from app.schemas import PasswordResetRequest, PasswordResetSubmission

router = APIRouter()
logger = logging.getLogger(__name__)
RESET_MINUTES = 30


def recovery_enabled(settings: Settings) -> bool:
    origin = urlsplit(settings.recovery_origin)
    return (
        origin.scheme == "https"
        and bool(origin.hostname)
        and not (origin.username or origin.password or origin.query or origin.fragment)
        and origin.path in ("", "/")
        and bool(
            settings.recovery_email
            and settings.smtp_host
            and settings.smtp_user
            and settings.smtp_pass.get_secret_value()
            and settings.email_from
        )
    )


def send_email(settings: Settings, subject: str, body: str) -> None:
    message = EmailMessage()
    message["From"] = settings.email_from
    message["To"] = settings.recovery_email
    message["Subject"] = subject
    message["Date"] = formatdate(usegmt=True)
    message["Message-ID"] = make_msgid(domain=urlsplit(settings.recovery_origin).hostname)
    message.set_content(body)
    tls = ssl.create_default_context()
    if settings.smtp_port == 465:
        connection = smtplib.SMTP_SSL(
            settings.smtp_host, settings.smtp_port, timeout=10, context=tls
        )
    else:
        connection = smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10)
    with connection:
        if settings.smtp_port != 465:
            connection.starttls(context=tls)
        connection.login(settings.smtp_user, settings.smtp_pass.get_secret_value())
        connection.send_message(message, to_addrs=[settings.recovery_email])


def notify_password_changed(settings: Settings) -> None:
    try:
        send_email(
            settings,
            "Your TimeBlock password was changed",
            "Your TimeBlock Planner password was changed. If you didn't make this change, "
            "request a new reset link from the TimeBlock sign-in page.",
        )
    except (OSError, ValueError) as exc:
        logger.warning("TimeBlock password notification failed (%s)", type(exc).__name__)


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def issue_reset(settings: Settings, username: str) -> None:
    if username != settings.admin_username:
        return
    token = secrets.token_urlsafe(32)
    digest = _digest(token)
    now = datetime.now(UTC)
    expires = now + timedelta(minutes=RESET_MINUTES)
    with session_scope() as session:
        user_id = session.exec(select(User.id).where(User.username == username)).first()
        if user_id is None:
            return
        # Keep the current link usable for its full lifetime, even if someone requests another.
        statement = insert(PasswordReset).values(user_id=user_id, digest=digest, expires_at=expires)
        issued = session.execute(
            statement.on_conflict_do_update(
                index_elements=["user_id"],
                set_={"digest": digest, "expires_at": expires},
                where=PasswordReset.expires_at <= now,
            ).returning(PasswordReset.user_id)
        ).scalar_one_or_none()
        session.commit()
    if issued is None:
        return
    url = f"{settings.recovery_origin.rstrip('/')}/#reset-password={token}"
    try:
        send_email(
            settings,
            "Reset your TimeBlock password",
            f"Choose a new password using this link within {RESET_MINUTES} minutes.\n\n"
            f"{url}\n\nIf you didn't request this, you can ignore this email.",
        )
    except (OSError, ValueError) as exc:
        logger.warning("TimeBlock password reset email failed (%s)", type(exc).__name__)
        with session_scope() as session:
            session.execute(delete(PasswordReset).where(PasswordReset.digest == digest))
            session.commit()


@router.get("/password-recovery")
def recovery_status(response: Response, settings: Settings = Depends(get_settings)):
    response.headers["Cache-Control"] = "no-store"
    return {"enabled": recovery_enabled(settings)}


@router.post("/password-recovery", status_code=204)
def request_reset(
    body: PasswordResetRequest,
    request: Request,
    background: BackgroundTasks,
    settings: Settings = Depends(get_settings),
):
    if not recovery_enabled(settings):
        raise HTTPException(503, "Password recovery is unavailable.")
    rate_key = f"password-recovery:{_client_ip(request)}"
    check_rate_limit(rate_key, settings)
    record_login_attempt(rate_key, False, settings)
    background.add_task(issue_reset, settings, body.username.strip())


@router.post("/password-recovery/complete", status_code=204)
def complete_reset(
    body: PasswordResetSubmission,
    response: Response,
    background: BackgroundTasks,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
):
    if not recovery_enabled(settings):
        raise HTTPException(503, "Password recovery is unavailable.")
    password = body.new_password.get_secret_value()
    if len(password) < MIN_PASSWORD_LENGTH or len(password.encode()) > 72:
        raise HTTPException(
            400, f"Use at least {MIN_PASSWORD_LENGTH} characters and at most 72 UTF-8 bytes."
        )
    token = body.token.get_secret_value()
    if len(token) != 43:
        raise HTTPException(400, "This reset link is invalid or expired.")
    user_id = session.execute(
        delete(PasswordReset)
        .where(PasswordReset.digest == _digest(token), PasswordReset.expires_at > datetime.now(UTC))
        .returning(PasswordReset.user_id)
    ).scalar_one_or_none()
    user = session.get(User, user_id) if user_id is not None else None
    if user is None or user.username != settings.admin_username:
        raise HTTPException(400, "This reset link is invalid or expired.")
    user.password_hash = hash_password(password, settings.bcrypt_rounds)
    session.execute(delete(SessionRecord).where(SessionRecord.user_id == user_id))
    session.commit()
    clear_session_cookie(response, settings)
    background.add_task(notify_password_changed, settings)
