from datetime import timedelta

from sqlmodel import Session, select

from app.models import Block, BlockCategory, BlockStatus, Day
from app.schemas import StatsDay, StatsResponse
from app.services.shutdown import compute_shutdown_streak, deep_hours_for_blocks
from app.timeutils import london_date_str, parse_london_date, utc_now


def parse_range(range_str: str) -> int:
    if range_str == "7d":
        return 7
    if range_str == "30d":
        return 30
    raise ValueError("range must be 7d or 30d")


def compute_stats(session: Session, user_id: int, range_str: str = "7d") -> StatsResponse:
    days_count = parse_range(range_str)
    end = utc_now()
    end_date = london_date_str(end)
    start_date = london_date_str(end - timedelta(days=days_count - 1))

    by_day: list[StatsDay] = []
    deep_planned = 0.0
    deep_done = 0.0
    shutdown_days = 0

    current = parse_london_date(start_date)
    end_dt = parse_london_date(end_date) + timedelta(days=1)

    while current < end_dt:
        d_str = london_date_str(current)
        day = session.exec(
            select(Day).where(Day.user_id == user_id, Day.date == d_str)
        ).first()
        blocks: list[Block] = []
        if day:
            blocks = list(session.exec(select(Block).where(Block.day_id == day.id)).all())
        planned = deep_hours_for_blocks(blocks)
        done = deep_hours_for_blocks(blocks, {BlockStatus.done, BlockStatus.partial})
        shutdown = bool(day and day.shutdown_done)
        if shutdown:
            shutdown_days += 1
        deep_planned += planned
        deep_done += done
        by_day.append(StatsDay(date=d_str, planned=planned, done=done, shutdown=shutdown))
        current += timedelta(days=1)

    streak = compute_shutdown_streak(session, user_id, end_date)

    return StatsResponse(
        range=range_str,
        deep_hours_planned=round(deep_planned, 2),
        deep_hours_done=round(deep_done, 2),
        shutdown_days=shutdown_days,
        streak=streak,
        by_day=by_day,
    )
