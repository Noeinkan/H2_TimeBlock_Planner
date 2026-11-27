def test_shutdown_with_warnings(auth_client):
    auth_client.post("/api/day/2026-07-01/inbox", json={"text": "untriaged"})
    auth_client.post("/api/day/2026-07-01/priorities", json={"text": "MIT 1"})
    r = auth_client.post("/api/day/2026-07-01/shutdown", json={"confirmed": True})
    assert r.status_code == 200
    data = r.json()
    assert data["ok"] is True
    assert len(data["warnings"]) >= 1
    assert data["streak"] >= 1


def test_shutdown_preview_does_not_commit(auth_client):
    auth_client.post("/api/day/2026-07-01/inbox", json={"text": "untriaged"})
    r = auth_client.post("/api/day/2026-07-01/shutdown", json={"confirmed": False})
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is False
    assert body["warnings"]
    day = auth_client.get("/api/day/2026-07-01").json()
    assert day["shutdown"]["done"] is False


def test_shutdown_idempotent_streak(auth_client):
    auth_client.post("/api/day/2026-07-01/shutdown", json={"confirmed": True})
    r = auth_client.post("/api/day/2026-07-01/shutdown", json={"confirmed": True})
    assert r.json()["streak"] >= 1


def _is_shut_down(client, date: str) -> bool:
    return client.get(f"/api/day/{date}").json()["shutdown"]["done"]


def test_unconfirmed_shutdown_with_warnings_records_nothing(auth_client):
    # The previous day is shut down, so the standing streak is 1.
    auth_client.post("/api/day/2026-06-30/shutdown", json={"confirmed": True})
    auth_client.post("/api/day/2026-07-01/inbox", json={"text": "untriaged"})

    r = auth_client.post("/api/day/2026-07-01/shutdown", json={"confirmed": False})
    assert r.status_code == 200
    data = r.json()
    assert data["ok"] is False
    assert data["warnings"] == ["Inbox has 1 untriaged item(s)"]
    assert data["streak"] == 1
    assert _is_shut_down(auth_client, "2026-07-01") is False

    # Confirming afterwards records the day and extends the streak.
    r2 = auth_client.post("/api/day/2026-07-01/shutdown", json={"confirmed": True})
    assert r2.json()["ok"] is True
    assert r2.json()["streak"] == 2
    assert _is_shut_down(auth_client, "2026-07-01") is True


def test_unconfirmed_shutdown_on_already_recorded_day_keeps_its_streak(auth_client):
    auth_client.post("/api/day/2026-07-01/shutdown", json={"confirmed": True})
    auth_client.post("/api/day/2026-07-01/inbox", json={"text": "added later"})
    r = auth_client.post("/api/day/2026-07-01/shutdown", json={"confirmed": False})
    assert r.json()["ok"] is False
    assert r.json()["streak"] == 1
    assert _is_shut_down(auth_client, "2026-07-01") is True


def test_unconfirmed_shutdown_without_warnings_records(auth_client):
    r = auth_client.post("/api/day/2026-07-01/shutdown", json={"confirmed": False})
    assert r.status_code == 200
    data = r.json()
    assert data["ok"] is True
    assert data["warnings"] == []
    assert data["streak"] == 1
    assert _is_shut_down(auth_client, "2026-07-01") is True


def test_confirmed_shutdown_with_warnings_records(auth_client):
    auth_client.post("/api/day/2026-07-01/inbox", json={"text": "untriaged"})
    r = auth_client.post("/api/day/2026-07-01/shutdown", json={"confirmed": True})
    assert r.json()["ok"] is True
    assert r.json()["warnings"] == ["Inbox has 1 untriaged item(s)"]
    assert _is_shut_down(auth_client, "2026-07-01") is True


def test_shutdown_confirmed_defaults_to_true(auth_client):
    auth_client.post("/api/day/2026-07-01/inbox", json={"text": "untriaged"})
    r = auth_client.post("/api/day/2026-07-01/shutdown", json={})
    assert r.json()["ok"] is True
    assert _is_shut_down(auth_client, "2026-07-01") is True
