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


def test_logout_revokes_session(client):
    assert login(client).status_code == 204
    session_id = client.cookies.get("session_id")
    assert session_id
    assert client.post("/api/auth/logout").status_code == 204
    client.cookies.set("session_id", session_id)
    assert client.get("/api/auth/me").status_code == 401


def test_password_change(auth_client):
    r = auth_client.post(
        "/api/auth/password",
        json={"current_password": "test-password-16ch", "new_password": "new-password-16chars"},
    )
    assert r.status_code == 204
    auth_client.post("/api/auth/logout")
    assert login(auth_client, password="new-password-16chars").status_code == 204
