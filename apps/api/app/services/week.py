from collections import defaultdict
from datetime import date, timedelta

from sqlmodel import Session, select

from app.models import Block, BlockStatus, Day
from app.schemas import BlockOut, WeekDay, WeekResponse
from app.services.shutdown import deep_hours_for_blocks

# Same definition as the stats endpoint (services/stats.py): a partially
# completed deep block counts in full towards the hours done.
DEEP_DONE_STATUSES = {BlockStatus.done, BlockStatus.partial}


def build_week(session: Session, user_id: int, start: date, days: int) -> WeekResponse:
    """Summarise `days` consecutive dates from `start`.

    Read-only: it never creates Day rows, and it runs one query per table
    whatever the number of days.
    """
    dates = [(start + timedelta(days=i)).isoformat() for i in range(days)]

    day_rows = session.exec(
        select(Day).where(Day.user_id == user_id, Day.date.in_(dates)).order_by(Day.id)
    ).all()
    days_by_date: dict[str, Day] = {}
    for day in day_rows:
        # Keep the first row per date, as get_or_create_day would.
        days_by_date.setdefault(day.date, day)

    blocks_by_day: dict[int, list[Block]] = defaultdict(list)
    day_ids = [day.id for day in days_by_date.values()]
    if day_ids:
        blocks = session.exec(
            select(Block).where(Block.day_id.in_(day_ids)).order_by(Block.start_utc)
        ).all()
        for block in blocks:
            blocks_by_day[block.day_id].append(block)

    week: list[WeekDay] = []
    for date_str in dates:
        day = days_by_date.get(date_str)
        blocks = blocks_by_day[day.id] if day else []
        week.append(
            WeekDay(
                date=date_str,
                blocks=[BlockOut.model_validate(b) for b in blocks],
                shutdown_done=bool(day and day.shutdown_done),
                deep_planned_hours=deep_hours_for_blocks(blocks),
                deep_done_hours=deep_hours_for_blocks(blocks, DEEP_DONE_STATUSES),
            )
        )
    return WeekResponse(days=week)
