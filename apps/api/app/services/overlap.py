from dataclasses import dataclass
from datetime import datetime
from typing import Optional, Protocol


class HasInterval(Protocol):
    id: Optional[int]
    start_utc: datetime
    end_utc: datetime
    title: str


@dataclass
class IntervalBlock:
    id: Optional[int]
    start_utc: datetime
    end_utc: datetime
    title: str = ""


from app.timeutils import ensure_utc


def intervals_overlap(a_start: datetime, a_end: datetime, b_start: datetime, b_end: datetime) -> bool:
    """Half-open [start, end) overlap."""
    a_start, a_end = ensure_utc(a_start), ensure_utc(a_end)
    b_start, b_end = ensure_utc(b_start), ensure_utc(b_end)
    return a_start < b_end and b_start < a_end


def has_overlap(
    blocks: list[HasInterval],
    start_utc: datetime,
    end_utc: datetime,
    exclude_id: Optional[int] = None,
) -> Optional[HasInterval]:
    for block in blocks:
        if exclude_id is not None and block.id == exclude_id:
            continue
        if intervals_overlap(start_utc, end_utc, block.start_utc, block.end_utc):
            return block
    return None


def validate_duration_seconds(start_utc: datetime, end_utc: datetime, min_seconds: int = 300) -> None:
    delta = (end_utc - start_utc).total_seconds()
    if delta < min_seconds:
        raise ValueError(f"Block must be at least {min_seconds // 60} minutes")
    if delta % 60 != 0:
        raise ValueError("Block duration must be a whole number of minutes")
