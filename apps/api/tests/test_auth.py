from fastapi.testclient import TestClient

from app import db
from local_api import app as local_app
from tests.conftest import login


def test_healthz(client):
    r = client.get("/api/healthz")
    assert r.status_code == 200
    assert r.json()["ok"] is True


def test_login_success(client):
    r = login(client)
    assert r.status_code == 204
    assert "session_id" in r.cookies


def test_login_failure(client):
    r = client.post("/api/auth/login", json={"username": "testuser", "password": "wrong"})
    assert r.status_code == 401


def test_login_rate_limit(client):
    for _ in range(5):
        client.post("/api/auth/login", json={"username": "testuser", "password": "wrong"})
    r = client.post("/api/auth/login", json={"username": "testuser", "password": "wrong"})
    assert r.status_code == 429
    assert "Retry-After" in r.headers


def test_me_requires_auth(client):
    assert client.get("/api/auth/me").status_code == 401


def test_me_authenticated(auth_client):
    r = auth_client.get("/api/auth/me")
    assert r.status_code == 200
    assert r.json()["username"] == "testuser"


def test_local_planner_uses_existing_account_without_session(engine, monkeypatch):
    monkeypatch.setattr(db, "_engine", engine)
    with TestClient(local_app, base_url="http://127.0.0.1:8000") as client:
        response = client.get("/api/auth/me")
        assert response.status_code == 200
        assert response.json()["username"] == "testuser"
        assert "session_id" not in client.cookies
        assert client.get("/api/day/2026-11-27").status_code == 200
        assert login(client).status_code == 204


def test_local_planner_creates_account_without_configured_password(settings, monkeypatch, tmp_path):
    monkeypatch.setattr(db, "_engine", None)
    monkeypatch.setattr(settings, "db_path", str(tmp_path / "local.sqlite"))
    monkeypatch.setattr(settings, "admin_password", "")
    try:
        with TestClient(local_app, base_url="http://localhost:8000") as client:
            assert client.get("/api/auth/me").json() == {"username": "testuser"}
            assert client.get("/api/day/2026-11-27").status_code == 200
    finally:
        db.get_engine().dispose()


def test_local_planner_rejects_other_hosts_and_origins(engine, monkeypatch):
    monkeypatch.setattr(db, "_engine", engine)
    with TestClient(local_app, base_url="http://127.0.0.1:8000") as client:
        assert client.get("/api/auth/me", headers={"Host": "example.com"}).status_code == 400
        assert client.get(
            "/api/auth/me", headers={"Origin": "https://example.com"}
        ).status_code == 403
        assert client.get(
            "/api/auth/me", headers={"Origin": "http://localhost:5174"}
        ).status_code == 200


def test_logout_revokes_session(client):
    assert login(client).status_code == 204
    session_id = client.cookies.get("session_id")
    assert session_id
    assert client.post("/api/auth/logout").status_code == 204
    client.cookies.set("session_id", session_id)
    assert client.get("/api/auth/me").status_code == 401


def test_password_change(auth_client):
    new_password = "test-pass12!"
    r = auth_client.post(
        "/api/auth/password",
        json={"current_password": "test-password-16ch", "new_password": new_password},
    )
    assert r.status_code == 204
    auth_client.post("/api/auth/logout")
    assert login(auth_client, password=new_password).status_code == 204
