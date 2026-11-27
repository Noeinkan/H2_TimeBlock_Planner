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
