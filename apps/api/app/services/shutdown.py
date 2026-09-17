from datetime import timedelta

from sqlmodel import Session, select

from app.models import Block, BlockCategory, BlockStatus, Day
from app.timeutils import london_date_str, parse_london_date, utc_now


def get_or_create_day(session: Session, user_id: int, date_str: str) -> Day:
    day = session.exec(
        select(Day).where(Day.user_id == user_id, Day.date == date_str)
    ).first()
    if day:
        return day
    day = Day(user_id=user_id, date=date_str)
    session.add(day)
    session.commit()
    session.refresh(day)
    return day


def compute_shutdown_streak(session: Session, user_id: int, end_date: str) -> int:
    streak = 0
    current = parse_london_date(end_date)
    while True:
        d_str = london_date_str(current)
        day = session.exec(
            select(Day).where(Day.user_id == user_id, Day.date == d_str)
        ).first()
        if not day or not day.shutdown_done:
            break
        streak += 1
        current = current - timedelta(days=1)
    return streak


def check_shutdown_warnings(session: Session, day: Day) -> list[str]:
    warnings: list[str] = []
    now = utc_now()
    blocks = session.exec(select(Block).where(Block.day_id == day.id)).all()
    for block in blocks:
        start = (
            block.start_utc.replace(tzinfo=now.tzinfo)
            if block.start_utc.tzinfo is None
            else block.start_utc
        )
        if start < now and block.status == BlockStatus.planned:
            warnings.append(f"Past block '{block.title or 'Untitled'}' has no outcome")
    from app.models import CaptureInboxItem, TopPriority

    inbox = session.exec(
        select(CaptureInboxItem).where(
            CaptureInboxItem.day_id == day.id,
            CaptureInboxItem.triaged_at.is_(None),
        )
    ).all()
    if inbox:
        warnings.append(f"Inbox has {len(inbox)} untriaged item(s)")
    mits = session.exec(select(TopPriority).where(TopPriority.day_id == day.id)).all()
    undone = [m for m in mits if not m.done and m.text.strip()]
    if undone:
        warnings.append(f"{len(undone)} MIT(s) not marked done")
    return warnings


def deep_hours_for_blocks(
    blocks: list[Block], status_filter: set[BlockStatus] | None = None
) -> float:
    total = 0.0
    for b in blocks:
        if b.category != BlockCategory.deep:
            continue
        if status_filter and b.status not in status_filter:
            continue
        delta = (b.end_utc - b.start_utc).total_seconds() / 3600
        total += delta
    return round(total, 2)
