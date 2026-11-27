from datetime import UTC, datetime

from freezegun import freeze_time


@freeze_time("2026-07-01T12:00:00Z")
def test_stats_7d(auth_client):
    base = datetime(2026, 7, 1, tzinfo=UTC)
    auth_client.post(
        "/api/blocks",
        json={
            "date": "2026-07-01",
            "start_utc": base.replace(hour=9).isoformat(),
            "end_utc": base.replace(hour=11).isoformat(),
            "title": "Deep",
            "category": "deep",
        },
    )
    auth_client.post("/api/day/2026-07-01/shutdown", json={"confirmed": True})
    # The 7-day window ends "today": pin it so 2026-07-01 stays inside it.
    with freeze_time("2026-07-03 12:00:00"):
        r = auth_client.get("/api/stats?range=7d")
    assert r.status_code == 200
    data = r.json()
    assert data["range"] == "7d"
    assert data["deep_hours_planned"] >= 2.0
    assert data["shutdown_days"] >= 1
    assert "by_day" in data
