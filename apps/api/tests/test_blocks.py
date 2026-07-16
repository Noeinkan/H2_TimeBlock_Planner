from datetime import datetime, timedelta, timezone


def _block_payload(date: str, start_h: int, start_m: int, end_h: int, end_m: int, title: str = "Work"):
    base = datetime(2026, 7, 1, tzinfo=timezone.utc)
    start = base.replace(hour=start_h, minute=start_m)
    end = base.replace(hour=end_h, minute=end_m)
    return {
        "date": date,
        "start_utc": start.isoformat(),
        "end_utc": end.isoformat(),
        "title": title,
        "category": "deep",
    }


def test_create_and_get_block(auth_client):
    payload = _block_payload("2026-07-01", 9, 0, 10, 30, "Deep work: X")
    r = auth_client.post("/api/blocks", json=payload)
    assert r.status_code == 201
    block = r.json()
    assert block["title"] == "Deep work: X"
    day = auth_client.get("/api/day/2026-07-01").json()
    assert len(day["blocks"]) == 1


def test_overlap_returns_409(auth_client):
    auth_client.post("/api/blocks", json=_block_payload("2026-07-01", 9, 0, 10, 0))
    r = auth_client.post("/api/blocks", json=_block_payload("2026-07-01", 9, 30, 10, 30))
    assert r.status_code == 409
    assert "Overlaps" in r.json()["detail"]


def test_move_block(auth_client):
    r = auth_client.post("/api/blocks", json=_block_payload("2026-07-01", 9, 0, 10, 30))
    block_id = r.json()["id"]
    start = datetime(2026, 7, 1, 10, 0, tzinfo=timezone.utc)
    end = datetime(2026, 7, 1, 11, 15, tzinfo=timezone.utc)
    r2 = auth_client.patch(
        f"/api/blocks/{block_id}",
        json={"start_utc": start.isoformat(), "end_utc": end.isoformat()},
    )
    assert r2.status_code == 200
    assert r2.json()["start_utc"].startswith("2026-07-01T10:00")


def test_mark_done(auth_client):
    r = auth_client.post("/api/blocks", json=_block_payload("2026-07-01", 9, 0, 10, 0))
    block_id = r.json()["id"]
    r2 = auth_client.patch(f"/api/blocks/{block_id}", json={"status": "done"})
    assert r2.status_code == 200
    assert r2.json()["status"] == "done"


def test_redraw_from_now(auth_client):
    auth_client.post("/api/blocks", json=_block_payload("2026-07-01", 6, 0, 7, 0, "Morning"))
    from_dt = datetime(2026, 7, 1, 12, 0, tzinfo=timezone.utc)
    r = auth_client.post(
        "/api/blocks/redraw",
        json={"date": "2026-07-01", "from_utc": from_dt.isoformat()},
    )
    assert r.status_code == 200
    blocks = r.json()["blocks"]
    assert blocks[0]["status"] in ("done", "partial", "skipped")


def test_concurrent_creates_only_one_succeeds(auth_client):
    """B2: two simultaneous create_block calls for the same (user, date, slot)
    must serialize so exactly one succeeds and the other returns a structured 409.
    """
    import threading

    payload = _block_payload("2026-07-01", 9, 0, 10, 0, "Race")
    results: list[int] = []
    bodies: list[dict] = []

    barrier = threading.Barrier(2)

    def fire():
        barrier.wait()
        r = auth_client.post("/api/blocks", json=payload)
        results.append(r.status_code)
        try:
            bodies.append(r.json())
        except Exception:
            bodies.append({})

    t1 = threading.Thread(target=fire)
    t2 = threading.Thread(target=fire)
    t1.start()
    t2.start()
    t1.join()
    t2.join()

    assert sorted(results) == [201, 409], f"got {results}"
    conflict_body = bodies[results.index(409)]
    assert conflict_body.get("error") == "overlap"
    assert conflict_body.get("conflicting_block_id") is not None


def test_move_block_across_days(auth_client):
    """B3: PATCH a block to a different day with no overlap succeeds."""
    r = auth_client.post("/api/blocks", json=_block_payload("2026-07-01", 9, 0, 10, 0, "Move me"))
    block_id = r.json()["id"]
    start = datetime(2026, 7, 1, 9, 0, tzinfo=timezone.utc)
    end = datetime(2026, 7, 1, 10, 0, tzinfo=timezone.utc)
    r2 = auth_client.patch(
        f"/api/blocks/{block_id}",
        json={"date": "2026-07-02", "start_utc": start.isoformat(), "end_utc": end.isoformat()},
    )
    assert r2.status_code == 200, r2.text
    # Block is no longer in day 1, present in day 2.
    day1 = auth_client.get("/api/day/2026-07-01").json()
    day2 = auth_client.get("/api/day/2026-07-02").json()
    assert all(b["id"] != block_id for b in day1["blocks"])
    assert any(b["id"] == block_id for b in day2["blocks"])


def test_move_block_across_days_overlap_returns_409(auth_client):
    """B3: PATCH a block to a day that already has an overlapping block returns
    a structured 409 with conflicting_block_id."""
    auth_client.post("/api/blocks", json=_block_payload("2026-07-02", 9, 0, 10, 0, "Existing"))
    r = auth_client.post("/api/blocks", json=_block_payload("2026-07-01", 9, 0, 10, 0, "Moving"))
    block_id = r.json()["id"]
    start = datetime(2026, 7, 1, 9, 0, tzinfo=timezone.utc)
    end = datetime(2026, 7, 1, 10, 0, tzinfo=timezone.utc)
    r2 = auth_client.patch(
        f"/api/blocks/{block_id}",
        json={"date": "2026-07-02", "start_utc": start.isoformat(), "end_utc": end.isoformat()},
    )
    assert r2.status_code == 409
    body = r2.json()
    assert body["error"] == "overlap"
    assert body["conflicting_block_id"] is not None


def test_create_block_with_seconds_truncated(auth_client):
    """B4: BlockCreate truncates sub-minute seconds on start_utc/end_utc before
    duration checks so a perfectly-aligned block with `datetime.now()` noise
    doesn't 400."""
    payload = _block_payload("2026-07-01", 9, 0, 10, 0, "With seconds")
    # Inject seconds/microseconds that would fail the whole-minute duration check.
    base = datetime(2026, 7, 1, tzinfo=timezone.utc)
    payload["start_utc"] = base.replace(hour=9, minute=0, second=12, microsecond=345000).isoformat()
    payload["end_utc"] = base.replace(hour=10, minute=0, second=27, microsecond=789000).isoformat()
    r = auth_client.post("/api/blocks", json=payload)
    assert r.status_code == 201, r.text
    assert r.json()["start_utc"].startswith("2026-07-01T09:00:00")
    assert r.json()["end_utc"].startswith("2026-07-01T10:00:00")
