from collections.abc import Generator
from contextlib import contextmanager

from sqlalchemy import event, inspect, text
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from app.config import Settings, get_settings, resolve_db_path
from app.models import User
from app.passwords import hash_password

_engine = None


def get_engine(database_url: str | None = None, *, settings: Settings | None = None):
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
        path = resolve_db_path(settings)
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


def init_db(engine=None, *, settings: Settings | None = None) -> None:
    eng = engine or get_engine(settings=settings)
    SQLModel.metadata.create_all(eng)
    _ensure_block_linear_columns(eng)
    _ensure_inbox_external_columns(eng)
    _retire_linear_inbox_items(eng)
    _ensure_admin(eng, settings or get_settings())


def _add_missing_columns(engine, table: str, columns: list[tuple[str, str]]) -> None:
    """ALTER TABLE for columns create_all will not add to an existing SQLite table."""
    if not inspect(engine).has_table(table):
        return
    present = {col["name"] for col in inspect(engine).get_columns(table)}
    missing = [(name, ddl) for name, ddl in columns if name not in present]
    if not missing:
        return
    with engine.begin() as conn:
        for name, ddl in missing:
            conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}"))


def _ensure_block_linear_columns(engine) -> None:
    """Add Linear link and dirty columns on databases created before they existed."""
    _add_missing_columns(
        engine,
        "block",
        [
            ("linear_issue_id", "VARCHAR NOT NULL DEFAULT ''"),
            ("linear_identifier", "VARCHAR NOT NULL DEFAULT ''"),
            ("linear_dirty", "INTEGER NOT NULL DEFAULT 0"),
            ("linear_remote_updated_at", "VARCHAR NOT NULL DEFAULT ''"),
        ],
    )


def _ensure_inbox_external_columns(engine) -> None:
    _add_missing_columns(
        engine,
        "captureinboxitem",
        [
            ("external_provider", "VARCHAR NOT NULL DEFAULT ''"),
            ("external_id", "VARCHAR NOT NULL DEFAULT ''"),
            ("external_url", "VARCHAR NOT NULL DEFAULT ''"),
        ],
    )


def _retire_linear_inbox_items(engine) -> None:
    """Triage inbox copies of Linear issues left by older Pulls.

    Open issues are listed live in the Linear issues panel, so these copies
    only duplicated it. Mail items always carry a provider, so a bare
    external id is an old Linear row. Idempotent: runs on every start.
    """
    if not inspect(engine).has_table("captureinboxitem"):
        return
    with engine.begin() as conn:
        conn.execute(
            text(
                "UPDATE captureinboxitem SET triaged_at = CURRENT_TIMESTAMP "
                "WHERE triaged_at IS NULL AND (external_provider = 'linear' "
                "OR (external_provider = '' AND external_id != ''))"
            )
        )


def _ensure_admin(engine, settings: Settings) -> None:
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
