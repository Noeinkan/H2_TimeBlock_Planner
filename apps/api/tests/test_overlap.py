from datetime import UTC, datetime

import pytest

from app.services.overlap import (
    IntervalBlock,
    has_overlap,
    intervals_overlap,
    validate_duration_seconds,
)


def test_intervals_overlap():
    a_start = datetime(2026, 1, 1, 9, 0, tzinfo=UTC)
    a_end = datetime(2026, 1, 1, 10, 0, tzinfo=UTC)
    b_start = datetime(2026, 1, 1, 9, 30, tzinfo=UTC)
    b_end = datetime(2026, 1, 1, 10, 30, tzinfo=UTC)
    assert intervals_overlap(a_start, a_end, b_start, b_end)


def test_no_overlap_adjacent():
    a_start = datetime(2026, 1, 1, 9, 0, tzinfo=UTC)
    a_end = datetime(2026, 1, 1, 10, 0, tzinfo=UTC)
    b_start = datetime(2026, 1, 1, 10, 0, tzinfo=UTC)
    b_end = datetime(2026, 1, 1, 11, 0, tzinfo=UTC)
    assert not intervals_overlap(a_start, a_end, b_start, b_end)


def test_has_overlap_returns_block():
    blocks = [
        IntervalBlock(1, datetime(2026, 1, 1, 9, 0, tzinfo=UTC),
                      datetime(2026, 1, 1, 10, 0, tzinfo=UTC), "A"),
    ]
    start = datetime(2026, 1, 1, 9, 30, tzinfo=UTC)
    end = datetime(2026, 1, 1, 10, 30, tzinfo=UTC)
    conflict = has_overlap(blocks, start, end)
    assert conflict is not None
    assert conflict.title == "A"


def test_min_duration():
    start = datetime(2026, 1, 1, 9, 0, tzinfo=UTC)
    end = datetime(2026, 1, 1, 9, 2, tzinfo=UTC)
    with pytest.raises(ValueError):
        validate_duration_seconds(start, end, 300)
