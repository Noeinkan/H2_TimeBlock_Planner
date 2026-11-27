from datetime import datetime, timezone

from app.config import reset_settings_cache
from app.models import SyncOutbox


def _linked_block(auth_client):
    start = datetime(2026, 7, 1, 9, 0, tzinfo=timezone.utc)
    end = datetime(2026, 7, 1, 10, 0, tzinfo=timezone.utc)
    response = auth_client.post(
        "/api/blocks",
        json={
            "date": "2026-07-01",
            "start_utc": start.isoformat(),
            "end_utc": end.isoformat(),
            "title": "Draft",
            "category": "deep",
            "linear_issue_id": "issue-1",
            "linear_identifier": "ENG-1",
        },
    )
    assert response.status_code == 201
    return response.json()["id"]


def test_status_reports_unconfigured_providers(auth_client, monkeypatch):
    monkeypatch.delenv("LINEAR_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_CLIENT_ID", raising=False)
    monkeypatch.delenv("MS_CLIENT_ID", raising=False)
    reset_settings_cache()
    body = auth_client.get("/api/sync/status").json()
    assert body["push_pending"] == 0
    assert body["pull_pending"] == 0
    labels = {item["id"]: item for item in body["providers"]}
    assert labels["linear"]["connected"] is False
    assert labels["gmail"]["configured"] is False
    assert labels["outlook"]["connected"] is False


def test_title_edit_is_pending_until_push(auth_client, monkeypatch):
    monkeypatch.delenv("LINEAR_API_KEY", raising=False)
    reset_settings_cache()
    block_id = _linked_block(auth_client)
    patched = auth_client.patch(f"/api/blocks/{block_id}", json={"title": "Renamed"})
    assert patched.status_code == 200
    assert patched.json()["linear_issue_id"] == "issue-1"
    status = auth_client.get("/api/sync/status").json()
    assert status["push_pending"] == 1

    calls = []

    def fake_update(issue_id, title, settings=None):
        calls.append(("title", issue_id, title))

    monkeypatch.setattr("app.services.linear.update_issue_title", fake_update)
    monkeypatch.setenv("LINEAR_API_KEY", "lin_api_test")
    reset_settings_cache()
    pushed = auth_client.post("/api/sync/push").json()
    assert calls == [("title", "issue-1", "Renamed")]
    assert any("title" in line.lower() for line in pushed["summary"])
    assert auth_client.get("/api/sync/status").json()["push_pending"] == 0
    reset_settings_cache()


def test_pull_creates_inbox_item_from_linear(auth_client, monkeypatch):
    monkeypatch.setenv("LINEAR_API_KEY", "lin_api_test")
    reset_settings_cache()

    def fake_fetch(since, settings=None):
        return [
            {
                "id": "issue-9",
                "identifier": "ENG-9",
                "title": "Follow up",
                "url": "https://linear.app/issue/ENG-9",
                "updatedAt": "2026-11-27T15:00:00.000Z",
                "state": {"id": "s", "name": "Todo", "type": "unstarted"},
            }
        ]

    monkeypatch.setattr("app.services.linear.fetch_updated_assigned", fake_fetch)
    body = auth_client.post("/api/sync/pull").json()
    assert any("ENG-9" in line for line in body["summary"])
    day = auth_client.get("/api/day/" + __import__("app.timeutils", fromlist=["london_date_str"]).london_date_str()).json()
    assert any(item["external_id"] == "issue-9" for item in day["inbox"])
    reset_settings_cache()


def test_pull_skips_mail_when_not_connected(auth_client, monkeypatch):
    monkeypatch.delenv("LINEAR_API_KEY", raising=False)
    reset_settings_cache()
    body = auth_client.post("/api/sync/pull").json()
    text = " ".join(body["summary"])
    assert "Gmail not connected" in text
    assert "Outlook not connected" in text
    assert "Linear not connected" in text


def test_connect_gmail_requires_credentials(auth_client, monkeypatch):
    monkeypatch.delenv("GOOGLE_CLIENT_ID", raising=False)
    monkeypatch.delenv("GOOGLE_CLIENT_SECRET", raising=False)
    monkeypatch.delenv("GOOGLE_REDIRECT_URI", raising=False)
    reset_settings_cache()
    response = auth_client.get("/api/sync/connect/gmail", follow_redirects=False)
    assert response.status_code == 400
    assert "not connected" in response.json()["detail"].lower()


def test_connect_gmail_redirects_without_the_secret(auth_client, monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "google-client")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "google-secret")
    monkeypatch.setenv("GOOGLE_REDIRECT_URI", "http://127.0.0.1:5173/api/sync/callback/gmail")
    reset_settings_cache()
    response = auth_client.get("/api/sync/connect/gmail", follow_redirects=False)
    assert response.status_code == 302
    location = response.headers["location"]
    assert location.startswith("https://accounts.google.com/")
    assert "google-client" in location
    assert "google-secret" not in location
    reset_settings_cache()


def test_done_block_queues_complete(auth_client, monkeypatch):
    monkeypatch.setenv("LINEAR_SYNC_COMMENT", "false")
    monkeypatch.delenv("LINEAR_API_KEY", raising=False)
    reset_settings_cache()
    block_id = _linked_block(auth_client)
    response = auth_client.patch(f"/api/blocks/{block_id}", json={"status": "done"})
    assert response.status_code == 200
    status = auth_client.get("/api/sync/status").json()
    assert status["push_pending"] == 1
    # The outbox row is a complete, not a comment, when comments are off.
    from app.db import get_engine
    from sqlmodel import Session, select

    with Session(get_engine()) as session:
        ops = [row.op for row in session.exec(select(SyncOutbox)).all()]
    assert ops == ["complete"]
    reset_settings_cache()
