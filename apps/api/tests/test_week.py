from datetime import UTC, datetime

from sqlmodel import Session, select

from app.models import Day


def _utc(mo: int, d: int, h: int, mi: int = 0) -> datetime:
    return datetime(2026, mo, d, h, mi, tzinfo=UTC)


def _add_block(client, date_str: str, start: datetime, end: datetime, category: str = "deep"):
    r = client.post(
        "/api/blocks",
        json={
            "date": date_str,
            "start_utc": start.isoformat(),
            "end_utc": end.isoformat(),
            "title": f"{category} {start:%H:%M}",
            "category": category,
        },
    )
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _set_status(client, block_id: int, status: str) -> None:
    assert client.patch(f"/api/blocks/{block_id}", json={"status": status}).status_code == 200


def _count_days(engine) -> int:
    with Session(engine) as s:
        return len(s.exec(select(Day)).all())


def test_empty_week_returns_seven_empty_days(auth_client):
    r = auth_client.get("/api/week?start=2026-07-06")
    assert r.status_code == 200
    days = r.json()["days"]
    assert [d["date"] for d in days] == [f"2026-07-{n:02d}" for n in range(6, 13)]
    for d in days:
        assert d == {
            "date": d["date"],
            "blocks": [],
            "shutdown_done": False,
            "deep_planned_hours": 0.0,
            "deep_done_hours": 0.0,
        }


def test_blocks_land_on_their_date_in_start_order(auth_client):
    later = _add_block(auth_client, "2026-07-07", _utc(7, 7, 14), _utc(7, 7, 15), "shallow")
    earlier = _add_block(auth_client, "2026-07-07", _utc(7, 7, 9), _utc(7, 7, 10))
    other = _add_block(auth_client, "2026-07-09", _utc(7, 9, 9), _utc(7, 9, 10))

    days = auth_client.get("/api/week?start=2026-07-06").json()["days"]
    by_date = {d["date"]: d for d in days}
    assert [b["id"] for b in by_date["2026-07-07"]["blocks"]] == [earlier, later]
    assert [b["id"] for b in by_date["2026-07-09"]["blocks"]] == [other]
    assert by_date["2026-07-06"]["blocks"] == []
    # Blocks carry the full BlockOut shape.
    assert set(by_date["2026-07-09"]["blocks"][0]) == {
        "id",
        "day_id",
        "start_utc",
        "end_utc",
        "title",
        "category",
        "notes",
        "status",
        "linear_issue_id",
        "linear_identifier",
    }


def test_deep_hours_and_shutdown(auth_client):
    done = _add_block(auth_client, "2026-07-07", _utc(7, 7, 9), _utc(7, 7, 11))
    _set_status(auth_client, done, "done")
    _add_block(auth_client, "2026-07-07", _utc(7, 7, 12), _utc(7, 7, 13))  # planned
    shallow = _add_block(auth_client, "2026-07-07", _utc(7, 7, 14), _utc(7, 7, 16), "shallow")
    _set_status(auth_client, shallow, "done")
    partial = _add_block(auth_client, "2026-07-08", _utc(7, 8, 9), _utc(7, 8, 9, 30))
    _set_status(auth_client, partial, "partial")
    skipped = _add_block(auth_client, "2026-07-08", _utc(7, 8, 10), _utc(7, 8, 11))
    _set_status(auth_client, skipped, "skipped")
    auth_client.post("/api/day/2026-07-08/shutdown", json={"confirmed": True})

    by_date = {d["date"]: d for d in auth_client.get("/api/week?start=2026-07-06").json()["days"]}
    assert by_date["2026-07-07"]["deep_planned_hours"] == 3.0
    assert by_date["2026-07-07"]["deep_done_hours"] == 2.0
    assert by_date["2026-07-07"]["shutdown_done"] is False
    # Partial counts as done, as in /api/stats; skipped counts only as planned.
    assert by_date["2026-07-08"]["deep_planned_hours"] == 1.5
    assert by_date["2026-07-08"]["deep_done_hours"] == 0.5
    assert by_date["2026-07-08"]["shutdown_done"] is True


def test_days_parameter(auth_client):
    r = auth_client.get("/api/week?start=2026-12-30&days=3")
    assert r.status_code == 200
    assert [d["date"] for d in r.json()["days"]] == ["2026-12-30", "2026-12-31", "2027-01-01"]
    assert len(auth_client.get("/api/week?start=2026-07-06&days=1").json()["days"]) == 1
    assert len(auth_client.get("/api/week?start=2026-07-06&days=14").json()["days"]) == 14


def test_bad_parameters_are_400(auth_client):
    for query in ("days=0", "days=15", "days=-1", "days=abc"):
        r = auth_client.get(f"/api/week?start=2026-07-06&{query}")
        assert r.status_code == 400, query
        assert r.json()["detail"] == "days must be a whole number from 1 to 14"
    for query in ("start=2026-02-31", "start=nope", ""):
        r = auth_client.get(f"/api/week?{query}")
        assert r.status_code == 400, query
        assert r.json()["detail"] == "start must be a valid YYYY-MM-DD"
    assert auth_client.get("/api/week?start=9999-12-31").status_code == 400


def test_week_creates_no_day_rows(auth_client, engine):
    _add_block(auth_client, "2026-07-07", _utc(7, 7, 9), _utc(7, 7, 10))
    before = _count_days(engine)
    assert auth_client.get("/api/week?start=2026-07-06&days=14").status_code == 200
    assert _count_days(engine) == before


def test_week_requires_auth(client):
    assert client.get("/api/week?start=2026-07-06").status_code == 401
