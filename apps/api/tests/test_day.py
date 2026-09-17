from datetime import datetime

from fastapi import HTTPException

from app.routers.day import _validate_date


def _iso(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")


def test_empty_day_initialized(auth_client):
    r = auth_client.get("/api/day/2026-07-01")
    assert r.status_code == 200
    data = r.json()
    assert data["date"] == "2026-07-01"
    assert data["blocks"] == []
    assert data["top_priorities"] == []
    assert data["inbox"] == []


def test_per_day_scoping(auth_client):
    auth_client.post("/api/day/2026-07-01/inbox", json={"text": "today task"})
    auth_client.post("/api/day/2026-07-02/inbox", json={"text": "tomorrow task"})
    today = auth_client.get("/api/day/2026-07-01").json()
    tomorrow = auth_client.get("/api/day/2026-07-02").json()
    assert len(today["inbox"]) == 1
    assert today["inbox"][0]["text"] == "today task"
    assert len(tomorrow["inbox"]) == 1
    assert tomorrow["inbox"][0]["text"] == "tomorrow task"


def test_update_notes(auth_client):
    auth_client.put("/api/day/2026-07-01", json={"notes": "hello", "grateful": "sun"})
    data = auth_client.get("/api/day/2026-07-01").json()
    assert data["notes"] == "hello"
    assert data["grateful"] == "sun"


def test_validate_date_accepts_valid():
    # Should not raise.
    _validate_date("2026-07-01")
    _validate_date("2024-02-29")  # leap year
    _validate_date("1999-12-31")


def test_validate_date_rejects_impossible_dates():
    for bad in ("2026-13-40", "2026-02-31", "2026-04-31", "2026-00-15", "2026-07-00"):
        try:
            _validate_date(bad)
        except HTTPException as e:
            assert e.status_code == 400
        else:
            raise AssertionError(f"_validate_date should have rejected {bad!r}")


def test_validate_date_rejects_garbage():
    for bad in ("not-a-date", "2026/07/01", "", "2026-07-01T00:00:00", "2026-07-01 "):
        try:
            _validate_date(bad)
        except HTTPException as e:
            assert e.status_code == 400
        else:
            raise AssertionError(f"_validate_date should have rejected {bad!r}")


def test_invalid_date_path_returns_400(auth_client):
    """B1 end-to-end: an invalid date in the URL path returns a structured 400."""
    r = auth_client.get("/api/day/2026-13-40")
    assert r.status_code == 400
    r2 = auth_client.get("/api/day/2026-02-31")
    assert r2.status_code == 400


def test_datetimes_are_serialised_with_utc_offset(auth_client):
    # Browsers parse a timestamp without an offset as local time, which moved
    # blocks by an hour during British Summer Time.
    r = auth_client.post(
        "/api/blocks",
        json={
            "date": "2026-08-22",
            "start_utc": "2026-08-22T06:00:00Z",
            "end_utc": "2026-08-22T07:00:00Z",
            "title": "Summer block",
            "category": "deep",
        },
    )
    assert r.status_code == 201
    assert r.json()["start_utc"] == "2026-08-22T06:00:00Z"
    auth_client.post("/api/day/2026-08-22/inbox", json={"text": "note"})
    bundle = auth_client.get("/api/day/2026-08-22").json()
    assert bundle["blocks"][0]["start_utc"] == "2026-08-22T06:00:00Z"
    assert bundle["blocks"][0]["end_utc"] == "2026-08-22T07:00:00Z"
    assert bundle["inbox"][0]["created_at"].endswith("Z")
