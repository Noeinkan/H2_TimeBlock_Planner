from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from app.config import get_settings

LONDON = ZoneInfo("Europe/London")


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def to_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        raise ValueError("naive datetime not allowed")
    return dt.astimezone(timezone.utc)


def to_london(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(LONDON)


def london_date_str(dt: datetime | None = None) -> str:
    d = to_london(dt or utc_now())
    return d.strftime("%Y-%m-%d")


def parse_london_date(date_str: str) -> datetime:
    """Return midnight London on that date as UTC-aware datetime."""
    naive = datetime.strptime(date_str, "%Y-%m-%d")
    local = naive.replace(tzinfo=LONDON)
    return local.astimezone(timezone.utc)


def london_day_bounds(date_str: str) -> tuple[datetime, datetime]:
    start = parse_london_date(date_str)
    from datetime import timedelta

    end = start + timedelta(days=1)
    return start, end
