"""Loopback-only API entry point for the local npm launcher."""

import re
from contextlib import asynccontextmanager
from secrets import token_urlsafe

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from sqlmodel import Session, select

from app.auth import get_current_user
from app.config import Settings, get_settings
from app.db import get_session, init_db
from app.main import create_app
from app.models import User

LOCAL_ORIGIN = re.compile(r"http://(?:localhost|127\.0\.0\.1)(?::[0-9]+)?")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings().model_copy()
    if "db_path" not in settings.model_fields_set:
        settings.db_path = "apps/api/data/dev.sqlite"
    if len(settings.admin_password) < 16:
        settings.admin_password = token_urlsafe(24)
    init_db(settings=settings)
    yield


def get_local_user(
    request: Request,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
) -> User:
    origin = request.headers.get("origin")
    if origin is not None and not LOCAL_ORIGIN.fullmatch(origin):
        raise HTTPException(status_code=403, detail="Invalid local origin")
    return session.exec(select(User).where(User.username == settings.admin_username)).one()


app = create_app(lifespan_context=lifespan)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1"])
app.dependency_overrides[get_current_user] = get_local_user
