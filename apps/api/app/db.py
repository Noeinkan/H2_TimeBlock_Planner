from collections.abc import Generator
from contextlib import contextmanager

from sqlalchemy import event, inspect, text
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from app.config import get_settings, resolve_db_path
from app.models import User
from app.passwords import hash_password

_engine = None


def get_engine(database_url: str | None = None):
    global _engine
    if database_url:
        connect_args = {"check_same_thread": False}
        if database_url.startswith("sqlite:///:memory:"):
            return create_engine(
                database_url,
                connect_args=connect_args,
                poolclass=StaticPool,
            )
        return create_engine(database_url, connect_args=connect_args)

    if _engine is None:
        path = resolve_db_path()
        _engine = create_engine(
            f"sqlite:///{path}",
            connect_args={"check_same_thread": False},
        )

        @event.listens_for(_engine, "connect")
        def set_sqlite_pragma(dbapi_conn, _):
            cursor = dbapi_conn.cursor()
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    return _engine


def init_db(engine=None) -> None:
    eng = engine or get_engine()
    SQLModel.metadata.create_all(eng)
    _ensure_block_linear_columns(eng)
    _ensure_admin(eng)


def _ensure_block_linear_columns(engine) -> None:
    """Add Linear link columns on databases created before they existed.

    create_all does not alter an existing SQLite table.
    """
    if not inspect(engine).has_table("block"):
        return
    present = {col["name"] for col in inspect(engine).get_columns("block")}
    statements = []
    if "linear_issue_id" not in present:
        statements.append(
            "ALTER TABLE block ADD COLUMN linear_issue_id VARCHAR NOT NULL DEFAULT ''"
        )
    if "linear_identifier" not in present:
        statements.append(
            "ALTER TABLE block ADD COLUMN linear_identifier VARCHAR NOT NULL DEFAULT ''"
        )
    if not statements:
        return
    with engine.begin() as conn:
        for statement in statements:
            conn.execute(text(statement))


def _ensure_admin(engine) -> None:
    settings = get_settings()
    if len(settings.admin_password) < 16:
        return
    with Session(engine) as session:
        existing = session.exec(
            __import__("sqlmodel").select(User).where(User.username == settings.admin_username)
        ).first()
        if existing:
            return
        user = User(
            username=settings.admin_username,
            password_hash=hash_password(settings.admin_password),
        )
        session.add(user)
        session.commit()


def get_session() -> Generator[Session, None, None]:
    engine = get_engine()
    with Session(engine) as session:
        yield session


@contextmanager
def session_scope(engine=None):
    eng = engine or get_engine()
    with Session(eng) as session:
        yield session
