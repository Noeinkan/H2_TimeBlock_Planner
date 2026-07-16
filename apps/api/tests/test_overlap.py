from datetime import datetime, timezone

from app.services.overlap import has_overlap, intervals_overlap, validate_duration_seconds
from app.services.overlap import IntervalBlock


def test_intervals_overlap():
    a_start = datetime(2026, 1, 1, 9, 0, tzinfo=timezone.utc)
    a_end = datetime(2026, 1, 1, 10, 0, tzinfo=timezone.utc)
    b_start = datetime(2026, 1, 1, 9, 30, tzinfo=timezone.utc)
    b_end = datetime(2026, 1, 1, 10, 30, tzinfo=timezone.utc)
    assert intervals_overlap(a_start, a_end, b_start, b_end)


def test_no_overlap_adjacent():
    a_start = datetime(2026, 1, 1, 9, 0, tzinfo=timezone.utc)
    a_end = datetime(2026, 1, 1, 10, 0, tzinfo=timezone.utc)
    b_start = datetime(2026, 1, 1, 10, 0, tzinfo=timezone.utc)
    b_end = datetime(2026, 1, 1, 11, 0, tzinfo=timezone.utc)
    assert not intervals_overlap(a_start, a_end, b_start, b_end)


def test_has_overlap_returns_block():
    blocks = [
        IntervalBlock(1, datetime(2026, 1, 1, 9, 0, tzinfo=timezone.utc),
                      datetime(2026, 1, 1, 10, 0, tzinfo=timezone.utc), "A"),
    ]
    start = datetime(2026, 1, 1, 9, 30, tzinfo=timezone.utc)
    end = datetime(2026, 1, 1, 10, 30, tzinfo=timezone.utc)
    conflict = has_overlap(blocks, start, end)
    assert conflict is not None
    assert conflict.title == "A"


def test_min_duration():
    start = datetime(2026, 1, 1, 9, 0, tzinfo=timezone.utc)
    end = datetime(2026, 1, 1, 9, 2, tzinfo=timezone.utc)
    try:
        validate_duration_seconds(start, end, 300)
        assert False
    except ValueError:
        pass
