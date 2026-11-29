from app.services.sync_logic import apply_linear_pull, apply_mail_pull, plan_linear_push


def _issue(
    issue_id="i1", identifier="ENG-1", title="Plan", state="started", updated="2026-11-27T12:00:00Z"
):
    return {
        "id": issue_id,
        "identifier": identifier,
        "title": title,
        "url": f"https://linear.app/issue/{identifier}",
        "updatedAt": updated,
        "state": {"type": state, "name": state},
    }


def test_pull_does_not_copy_unscheduled_issues_into_the_inbox():
    result = apply_linear_pull([_issue()], [])
    assert "inbox" not in result
    assert result["notes"] == ["Nothing new from Linear."]


def test_pull_updates_a_clean_block_and_marks_closed_issues():
    blocks = [
        {
            "id": 7,
            "linear_issue_id": "i1",
            "linear_identifier": "ENG-1",
            "title": "Old",
            "status": "planned",
            "linear_dirty": False,
        }
    ]
    result = apply_linear_pull([_issue(title="New", state="completed")], blocks)
    assert blocks[0]["title"] == "New"
    assert blocks[0]["status"] == "done"
    assert blocks[0]["touched"] is True
    assert any("done" in note for note in result["notes"])


def test_pull_keeps_dirty_local_edits_and_says_so():
    blocks = [
        {
            "id": 7,
            "linear_issue_id": "i1",
            "linear_identifier": "ENG-1",
            "title": "Local title",
            "status": "planned",
            "linear_dirty": True,
        }
    ]
    result = apply_linear_pull([_issue(title="Remote title")], blocks)
    assert blocks[0]["title"] == "Local title"
    assert any("Kept local changes" in note for note in result["notes"])
    assert not blocks[0].get("touched")


def test_mail_pull_dedupes_by_message_id():
    messages = [
        {"id": "m1", "subject": "Hello", "sender": "a@b.c", "url": "https://mail/1"},
        {"id": "m1", "subject": "Hello again", "sender": "a@b.c", "url": "https://mail/1"},
        {"id": "m2", "subject": "Flagged", "sender": "d@e.f", "url": "https://mail/2"},
    ]
    first = apply_mail_pull("gmail", messages, {"m2"})
    assert len(first["inbox"]) == 1
    assert first["inbox"][0]["external_id"] == "m1"
    second = apply_mail_pull("gmail", messages, {"m1", "m2"})
    assert second["inbox"] == []
    assert any("No new Gmail" in note for note in second["notes"])


def test_push_plan_keeps_the_latest_title_and_orders_ops():
    rows = [
        {"id": 1, "op": "title", "external_id": "i1", "block_id": 4, "payload": {"title": "A"}},
        {"id": 2, "op": "complete", "external_id": "i1", "block_id": 4, "payload": {}},
        {"id": 3, "op": "title", "external_id": "i1", "block_id": 4, "payload": {"title": "B"}},
        {"id": 4, "op": "comment", "external_id": "i1", "block_id": 4, "payload": {"body": "when"}},
    ]
    plan = plan_linear_push(rows)
    assert plan[0]["ids"] == [1, 2, 3, 4]
    assert [step["op"] for step in plan[0]["steps"]] == ["title", "comment", "complete"]
    assert plan[0]["steps"][0]["payload"]["title"] == "B"


def test_startup_retires_linear_inbox_copies_but_keeps_mail_and_captures():
    from sqlmodel import Session, select

    from app.db import get_engine, init_db
    from app.models import CaptureInboxItem, Day, User

    engine = get_engine("sqlite:///:memory:")
    init_db(engine)
    with Session(engine) as session:
        user = User(username="u", password_hash="x")
        session.add(user)
        session.commit()
        day = Day(user_id=user.id, date="2026-11-29")
        session.add(day)
        session.commit()
        for provider, ext in [("linear", "i1"), ("", "i2"), ("gmail", "m1"), ("", "")]:
            session.add(
                CaptureInboxItem(day_id=day.id, text=ext or "note",
                                 external_provider=provider, external_id=ext)
            )
        session.commit()
    init_db(engine)
    with Session(engine) as session:
        items = {i.external_id or "note": i for i in session.exec(select(CaptureInboxItem))}
    assert items["i1"].triaged_at is not None
    assert items["i2"].triaged_at is not None
    assert items["m1"].triaged_at is None
    assert items["note"].triaged_at is None
