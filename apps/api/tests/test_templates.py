from datetime import UTC, date, datetime

from sqlmodel import Session, select

from app.models import Day, DayTemplate, DayTemplateBlock, User
from app.services.templates import local_minute_to_utc, utc_to_local_minute


def _add_block(client, date_str: str, start: datetime, end: datetime, **extra):
    payload = {
        "date": date_str,
        "start_utc": start.isoformat(),
        "end_utc": end.isoformat(),
        "title": extra.pop("title", "Work"),
        "category": extra.pop("category", "deep"),
        **extra,
    }
    r = client.post("/api/blocks", json=payload)
    assert r.status_code == 201, r.text
    return r.json()


def _utc(y: int, mo: int, d: int, h: int, mi: int = 0) -> datetime:
    return datetime(y, mo, d, h, mi, tzinfo=UTC)


def _winter_day(client, date_str: str = "2026-01-14") -> None:
    """Two blocks on a GMT day, where London wall-clock equals UTC. Added out
    of order to check that the template sorts them."""
    _add_block(
        client,
        date_str,
        _utc(2026, 1, 14, 13, 0),
        _utc(2026, 1, 14, 13, 45),
        title="Standup",
        category="meeting",
    )
    _add_block(
        client,
        date_str,
        _utc(2026, 1, 14, 9, 0),
        _utc(2026, 1, 14, 10, 30),
        title="Deep work",
        category="deep",
        notes="no slack",
    )


def _count_days(engine) -> int:
    with Session(engine) as s:
        return len(s.exec(select(Day)).all())


def _insert_template(engine, name: str, spans: list[tuple[int, int]], user_id: int = 1) -> int:
    """Insert a template directly, for shapes a real day cannot produce."""
    with Session(engine) as s:
        template = DayTemplate(user_id=user_id, name=name)
        s.add(template)
        s.flush()
        for i, (start, end) in enumerate(spans):
            s.add(
                DayTemplateBlock(
                    template_id=template.id,
                    start_minute=start,
                    end_minute=end,
                    title=f"B{i}",
                    category="shallow",
                )
            )
        s.commit()
        return template.id


# --- conversions ------------------------------------------------------------


def test_utc_to_local_minute_handles_bst_and_next_midnight():
    july = date(2026, 7, 1)
    assert utc_to_local_minute(_utc(2026, 7, 1, 8, 0), july) == 9 * 60
    # 23:00Z on 1 July is 00:00 BST on 2 July: the end of the local day.
    assert utc_to_local_minute(_utc(2026, 7, 1, 23, 0), july) == 1440
    # Before local midnight clamps to 0.
    assert utc_to_local_minute(_utc(2026, 6, 30, 20, 0), july) == 0


def test_local_minute_to_utc_is_dst_aware_and_tolerates_gaps():
    assert local_minute_to_utc(date(2026, 1, 14), 540) == _utc(2026, 1, 14, 9, 0)
    assert local_minute_to_utc(date(2026, 7, 15), 540) == _utc(2026, 7, 15, 8, 0)
    assert local_minute_to_utc(date(2026, 7, 15), 1440) == _utc(2026, 7, 15, 23, 0)
    # 01:30 on 29 March 2026 does not exist in London; it must not raise.
    assert local_minute_to_utc(date(2026, 3, 29), 90) == _utc(2026, 3, 29, 1, 30)


# --- create / list ----------------------------------------------------------


def test_create_and_list_template(auth_client):
    _winter_day(auth_client)
    r = auth_client.post(
        "/api/templates", json={"name": "  Workday  ", "from_date": "2026-01-14"}
    )
    assert r.status_code == 201, r.text
    created = r.json()
    assert created["name"] == "Workday"
    assert isinstance(created["id"], int)
    assert created["created_at"]
    assert created["blocks"] == [
        {
            "start_minute": 540,
            "end_minute": 630,
            "title": "Deep work",
            "category": "deep",
            "notes": "no slack",
        },
        {
            "start_minute": 780,
            "end_minute": 825,
            "title": "Standup",
            "category": "meeting",
            "notes": "",
        },
    ]

    listed = auth_client.get("/api/templates")
    assert listed.status_code == 200
    assert listed.json() == [created]


def test_list_orders_by_name_case_insensitively(auth_client):
    _winter_day(auth_client)
    for name in ("beta", "Alpha", "gamma"):
        r = auth_client.post("/api/templates", json={"name": name, "from_date": "2026-01-14"})
        assert r.status_code == 201
    names = [t["name"] for t in auth_client.get("/api/templates").json()]
    assert names == ["Alpha", "beta", "gamma"]


def test_snapshot_block_ending_at_next_midnight(auth_client):
    # 22:00-23:00Z on a BST day is 23:00-00:00 London local.
    _add_block(auth_client, "2026-07-01", _utc(2026, 7, 1, 22, 0), _utc(2026, 7, 1, 23, 0))
    r = auth_client.post("/api/templates", json={"name": "Late", "from_date": "2026-07-01"})
    assert r.status_code == 201
    block = r.json()["blocks"][0]
    assert (block["start_minute"], block["end_minute"]) == (1380, 1440)


def test_duplicate_name_is_409(auth_client):
    _winter_day(auth_client)
    auth_client.post("/api/templates", json={"name": "Workday", "from_date": "2026-01-14"})
    r = auth_client.post("/api/templates", json={"name": " WORKDAY ", "from_date": "2026-01-14"})
    assert r.status_code == 409
    assert r.json()["detail"] == "A template with that name already exists"


def test_empty_day_is_400_and_creates_no_day(auth_client, engine):
    before = _count_days(engine)
    r = auth_client.post("/api/templates", json={"name": "Nothing", "from_date": "2026-02-02"})
    assert r.status_code == 400
    assert r.json()["detail"] == "That day has no blocks to save"
    assert _count_days(engine) == before

    # An existing day with no blocks is empty too.
    auth_client.put("/api/day/2026-02-03", json={"notes": "just notes"})
    r2 = auth_client.post("/api/templates", json={"name": "Nothing", "from_date": "2026-02-03"})
    assert r2.status_code == 400


def test_bad_name_is_400(auth_client):
    _winter_day(auth_client)
    blank = auth_client.post("/api/templates", json={"name": "   ", "from_date": "2026-01-14"})
    assert blank.status_code == 400
    assert blank.json()["detail"] == "Template name is required"

    too_long = auth_client.post(
        "/api/templates", json={"name": "x" * 81, "from_date": "2026-01-14"}
    )
    assert too_long.status_code == 400
    assert "80" in too_long.json()["detail"]

    just_fits = auth_client.post(
        "/api/templates", json={"name": "x" * 80, "from_date": "2026-01-14"}
    )
    assert just_fits.status_code == 201


def test_bad_from_date_is_400(auth_client):
    r = auth_client.post("/api/templates", json={"name": "X", "from_date": "2026-02-31"})
    assert r.status_code == 400
    assert r.json()["detail"] == "from_date must be a valid YYYY-MM-DD"


# --- delete -----------------------------------------------------------------


def test_delete_template(auth_client, engine):
    _winter_day(auth_client)
    template_id = auth_client.post(
        "/api/templates", json={"name": "Workday", "from_date": "2026-01-14"}
    ).json()["id"]

    r = auth_client.delete(f"/api/templates/{template_id}")
    assert r.status_code == 204
    assert auth_client.get("/api/templates").json() == []
    with Session(engine) as s:
        assert s.exec(select(DayTemplateBlock)).all() == []

    assert auth_client.delete(f"/api/templates/{template_id}").status_code == 404
    assert auth_client.delete("/api/templates/9999").status_code == 404


def test_other_users_template_is_404(auth_client, engine):
    with Session(engine) as s:
        other = User(username="someone-else", password_hash="x")
        s.add(other)
        s.commit()
        other_id = other.id
    template_id = _insert_template(engine, "Theirs", [(540, 600)], user_id=other_id)

    assert auth_client.get("/api/templates").json() == []
    assert auth_client.delete(f"/api/templates/{template_id}").status_code == 404
    r = auth_client.post(f"/api/templates/{template_id}/apply", json={"date": "2026-07-15"})
    assert r.status_code == 404


# --- apply ------------------------------------------------------------------


def test_apply_onto_empty_day(auth_client):
    _winter_day(auth_client)
    template_id = auth_client.post(
        "/api/templates", json={"name": "Workday", "from_date": "2026-01-14"}
    ).json()["id"]

    r = auth_client.post(f"/api/templates/{template_id}/apply", json={"date": "2026-01-21"})
    assert r.status_code == 200, r.text
    data = r.json()
    assert (data["created"], data["skipped"]) == (2, 0)
    bundle = data["bundle"]
    assert bundle == auth_client.get("/api/day/2026-01-21").json()
    blocks = bundle["blocks"]
    assert [b["title"] for b in blocks] == ["Deep work", "Standup"]
    assert blocks[0]["start_utc"].startswith("2026-01-21T09:00")
    assert blocks[0]["end_utc"].startswith("2026-01-21T10:30")
    assert blocks[0]["notes"] == "no slack"
    assert {b["status"] for b in blocks} == {"planned"}


def test_apply_skips_blocks_overlapping_existing_ones(auth_client):
    _winter_day(auth_client)
    template_id = auth_client.post(
        "/api/templates", json={"name": "Workday", "from_date": "2026-01-14"}
    ).json()["id"]
    # Covers the template's 09:00-10:30 slot on the target day.
    _add_block(
        auth_client,
        "2026-01-21",
        _utc(2026, 1, 21, 10, 0),
        _utc(2026, 1, 21, 11, 0),
        title="Dentist",
        category="buffer",
    )

    r = auth_client.post(f"/api/templates/{template_id}/apply", json={"date": "2026-01-21"})
    data = r.json()
    assert (data["created"], data["skipped"]) == (1, 1)
    assert [b["title"] for b in data["bundle"]["blocks"]] == ["Dentist", "Standup"]


def test_apply_skips_blocks_overlapping_ones_created_in_same_apply(auth_client, engine):
    template_id = _insert_template(engine, "Clashing", [(540, 600), (570, 630), (600, 660)])
    r = auth_client.post(f"/api/templates/{template_id}/apply", json={"date": "2026-01-21"})
    data = r.json()
    assert (data["created"], data["skipped"]) == (2, 1)
    assert [b["title"] for b in data["bundle"]["blocks"]] == ["B0", "B2"]


def test_apply_across_dst_keeps_london_wall_clock(auth_client):
    _winter_day(auth_client)
    template_id = auth_client.post(
        "/api/templates", json={"name": "Workday", "from_date": "2026-01-14"}
    ).json()["id"]

    r = auth_client.post(f"/api/templates/{template_id}/apply", json={"date": "2026-07-15"})
    blocks = r.json()["bundle"]["blocks"]
    # 09:00 and 13:00 London in July (BST) are 08:00 and 12:00 UTC.
    assert blocks[0]["start_utc"].startswith("2026-07-15T08:00")
    assert blocks[0]["end_utc"].startswith("2026-07-15T09:30")
    assert blocks[1]["start_utc"].startswith("2026-07-15T12:00")
    assert blocks[1]["end_utc"].startswith("2026-07-15T12:45")


def test_apply_on_spring_forward_day_does_not_crash(auth_client, engine):
    # On 29 March 2026 London jumps from 01:00 to 02:00, so the local 01:00-02:00
    # block collapses to zero length (01:00Z-01:00Z) and is skipped for that
    # reason alone: its neighbours only touch it, they do not overlap.
    template_id = _insert_template(engine, "Night", [(0, 60), (60, 120), (120, 180)])
    r = auth_client.post(f"/api/templates/{template_id}/apply", json={"date": "2026-03-29"})
    assert r.status_code == 200, r.text
    data = r.json()
    assert (data["created"], data["skipped"]) == (2, 1)
    first, last = data["bundle"]["blocks"]
    assert (first["title"], last["title"]) == ("B0", "B2")
    assert first["start_utc"].startswith("2026-03-29T00:00")
    assert first["end_utc"].startswith("2026-03-29T01:00")
    assert last["start_utc"].startswith("2026-03-29T01:00")
    assert last["end_utc"].startswith("2026-03-29T02:00")


def test_apply_errors(auth_client, engine):
    assert (
        auth_client.post("/api/templates/9999/apply", json={"date": "2026-07-15"}).status_code
        == 404
    )
    template_id = _insert_template(engine, "Any", [(540, 600)])
    bad = auth_client.post(f"/api/templates/{template_id}/apply", json={"date": "15/07/2026"})
    assert bad.status_code == 400
    assert bad.json()["detail"] == "date must be a valid YYYY-MM-DD"


def test_templates_require_auth(client):
    assert client.get("/api/templates").status_code == 401
    assert (
        client.post("/api/templates", json={"name": "X", "from_date": "2026-01-14"}).status_code
        == 401
    )
    assert client.delete("/api/templates/1").status_code == 401
    assert client.post("/api/templates/1/apply", json={"date": "2026-01-14"}).status_code == 401
