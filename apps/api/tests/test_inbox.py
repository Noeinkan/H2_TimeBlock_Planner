from datetime import UTC, datetime


def _block_payload(date: str, start_h: int, end_h: int):
    base = datetime(2026, 7, 1, tzinfo=UTC)
    return {
        "date": date,
        "start_utc": base.replace(hour=start_h, minute=0).isoformat(),
        "end_utc": base.replace(hour=end_h, minute=0).isoformat(),
        "category": "shallow",
    }


def test_inbox_add_and_triage(auth_client):
    r = auth_client.post("/api/day/2026-07-01/inbox", json={"text": "call dentist"})
    assert r.status_code == 201
    item_id = r.json()["id"]
    r2 = auth_client.post(f"/api/inbox/{item_id}/triage")
    assert r2.status_code == 200
    assert r2.json()["triaged_at"] is not None


def test_inbox_promote_creates_block_in_occupied_slot(auth_client):
    existing = auth_client.post("/api/blocks", json=_block_payload("2026-07-01", 14, 15))
    assert existing.status_code == 201
    r = auth_client.post("/api/day/2026-07-01/inbox", json={"text": "Write report"})
    item_id = r.json()["id"]
    base = datetime(2026, 7, 1, tzinfo=UTC)
    r2 = auth_client.post(
        f"/api/inbox/{item_id}/promote",
        json={
            "start_utc": base.replace(hour=14, minute=0).isoformat(),
            "end_utc": base.replace(hour=15, minute=0).isoformat(),
            "category": "deep",
        },
    )
    assert r2.status_code == 201
    day = auth_client.get("/api/day/2026-07-01").json()
    assert len(day["blocks"]) == 2
    assert day["inbox"][0]["promoted_block_id"] == r2.json()["id"]
