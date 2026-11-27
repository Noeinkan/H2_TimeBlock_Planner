from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from app.auth import hash_password, reset_rate_limits
from app.config import Settings, get_settings, reset_settings_cache
from app.db import get_session
from app.main import create_app
from app.models import User

TEST_PASSWORD = "test-password-16ch"
TEST_USER = "testuser"


@pytest.fixture()
def settings(monkeypatch) -> Settings:
    reset_settings_cache()
    reset_rate_limits()
    monkeypatch.setitem(Settings.model_config, "env_file", None)
    monkeypatch.setenv("ADMIN_USERNAME", TEST_USER)
    monkeypatch.setenv("ADMIN_PASSWORD", TEST_PASSWORD)
    monkeypatch.setenv("COOKIE_SECURE", "false")
    monkeypatch.setenv("DB_PATH", "sqlite:///:memory:")
    monkeypatch.setenv("RATE_LIMIT_MAX_FAILURES", "5")
    monkeypatch.setenv("RATE_LIMIT_WINDOW_SECONDS", "900")
    reset_settings_cache()
    return get_settings()


@pytest.fixture()
def engine(settings):
    eng = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    SQLModel.metadata.create_all(eng)
    with Session(eng) as session:
        user = User(username=TEST_USER, password_hash=hash_password(TEST_PASSWORD))
        session.add(user)
        session.commit()
        session.close()
    yield eng
    eng.dispose()


@pytest.fixture()
def client(engine, monkeypatch) -> Generator[TestClient, None, None]:
    import app.db as db_module

    monkeypatch.setattr(db_module, "_engine", engine)

    def override_session():
        with Session(engine) as session:
            yield session

    app = create_app()
    app.dependency_overrides[get_session] = override_session
    try:
        with TestClient(app) as c:
            yield c
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def login(client: TestClient, username: str = TEST_USER, password: str = TEST_PASSWORD):
    return client.post("/api/auth/login", json={"username": username, "password": password})


@pytest.fixture()
def auth_client(client: TestClient) -> TestClient:
    resp = login(client)
    assert resp.status_code == 204
    return client
